import * as THREE from 'three';
import { BUILDINGS, isLandmark, type CardId } from '../shared/cards';
import { canBuild, costOf, diceAllowed, type Action, type GameEvent, type GameState, type Player, type PlayerId } from '../shared/game';
import { EVENT_MS, STEAL_LEAD_MS, eventMs } from '../shared/timing';
import { Connection, type NetStatus } from './net';
import { sound } from './sound';
import type { World } from './scene/world';
import { SEAT_COLORS } from './scene/world';
import type { Ui } from './ui/ui';
import { nameOf } from './ui/dom';

interface Batch {
  state: GameState;
  events: GameEvent[];
  actor: PlayerId | null;
}

type Pending =
  | { kind: 'roll'; nonce: number }
  | { kind: 'build'; nonce: number; card: CardId; cost: number; confirmedSeq?: number }
  | { kind: 'act'; nonce: number };

/** What an event player returns: 'early' means the visual is already done and the remaining budget can be skipped. */
type Played = void | 'early';
type EventPlayer<K extends GameEvent['t']> = (e: Extract<GameEvent, { t: K }>, b: Batch) => Played | Promise<Played>;
type EventPlayers = { [K in GameEvent['t']]: EventPlayer<K> };

/** Queue depth at which playback gives up animating and jumps to the newest state. */
const MAX_BACKLOG = 2;
/** Back-to-back payouts start this far apart instead of waiting for each other, so a busy roll unlocks the market sooner. */
const INCOME_OVERLAP_MS = 260;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

function applyBuild(s: GameState, pid: PlayerId, card: CardId, sign: 1 | -1) {
  const p = s.players.find((x) => x.id === pid);
  if (!p) return;
  p.coins -= sign * costOf(card);
  if (isLandmark(card)) p.landmarks[card] = sign > 0;
  else {
    p.buildings[card] += sign;
    s.supply[card] -= sign;
  }
}

export interface ViewModel {
  code: string;
  state: GameState;
  me: PlayerId | null;
  /** Local input is locked: playback is running or an action is awaiting the server. */
  busy: boolean;
  pending: Pending['kind'] | null;
  status: NetStatus;
  latency: number;
}

/**
 * Owns the connection, the authoritative state, and the display model (`shown`) that playback mutates
 * event by event so the HUD and the 3D world change exactly when the animations land.
 */
export class GameController {
  me: PlayerId | null = null;
  private shown: GameState | null = null;
  private queue: Batch[] = [];
  private playing = false;
  private gen = 0;
  private pending: Pending | null = null;
  private conn: Connection;
  private status: NetStatus = 'connecting';
  private refreshQueued = false;
  private welcomed = false;
  /** Tween clock time of the last build shown, so the camera lingers on it before panning to the next player. */
  private lastBuildAt = -Infinity;
  /** Bumped by each payout so only the latest steal returns the camera to the roller. */
  private framing = 0;
  private autoBots: boolean;

  constructor(readonly code: string, name: string, private world: World, private ui: Ui, opts: { autoBots: boolean; onSpectatorAutostart: () => void }) {
    this.autoBots = opts.autoBots;
    this.conn = new Connection(code, name, {
      welcome: (you, state) => {
        if (this.autoBots && you === null) {
          this.autoBots = false;
          opts.onSpectatorAutostart();
          return;
        }
        if (this.me && you === null) this.ui.toast('The host removed you. You are watching now.', 'error');
        this.me = you;
        this.reset(state);
        if (this.autoBots && you && state.hostId === you && state.phase.t === 'lobby') {
          this.autoBots = false;
          for (let i = state.players.length; i < 3; i++) this.conn.act({ t: 'addBot' });
          this.conn.act({ t: 'start' });
        }
      },
      update: (state, events, actor) => this.enqueue({ state, events, actor }),
      reject: (nonce, error) => this.rejected(nonce, error),
      nudge: (from, to) => this.nudged(from, to),
      status: (s) => {
        this.status = s;
        this.refresh();
      },
    });
  }

  dispose() {
    this.gen++;
    this.conn.close();
  }

  get view(): ViewModel | null {
    if (!this.shown) return null;
    return {
      code: this.code,
      state: this.shown,
      me: this.me,
      busy: this.playing || this.queue.length > 0 || this.pending !== null,
      pending: this.pending?.kind ?? null,
      status: this.status,
      latency: this.conn.latency,
    };
  }

  private get meP(): Player | undefined {
    return this.shown?.players.find((p) => p.id === this.me);
  }

  private get myTurn(): boolean {
    const s = this.shown;
    return !!s && !!this.me && s.players[s.current]?.id === this.me;
  }

  get canAct() {
    const v = this.view;
    return !!v && !v.busy && this.status === 'open' && this.myTurn;
  }

  // ---- local actions -------------------------------------------------------------------------

  roll(dice?: 1 | 2) {
    const me = this.meP;
    if (!me || !this.canAct || this.shown!.phase.t !== 'roll') return this.nope();
    const allowed = diceAllowed(me);
    const n = dice && allowed.includes(dice) ? dice : (allowed[allowed.length - 1] as 1 | 2);
    this.world.dice.throw(this.world.diceFrom(me.id), this.world.diceSpots(me.id, n));
    sound.whoosh();
    this.pending = { kind: 'roll', nonce: this.conn.act({ t: 'roll', dice: n }) };
    this.refresh();
  }

  reroll() {
    const me = this.meP;
    const ph = this.shown?.phase;
    if (!me || !this.canAct || ph?.t !== 'confirm') return this.nope();
    this.world.dice.throw(this.world.diceFrom(me.id), this.world.diceSpots(me.id, ph.dice.length));
    sound.whoosh();
    this.pending = { kind: 'roll', nonce: this.conn.act({ t: 'reroll' }) };
    this.refresh();
  }

  keep() {
    if (!this.canAct || this.shown?.phase.t !== 'confirm') return this.nope();
    this.send({ t: 'keep' });
  }

  pass() {
    if (!this.canAct || this.shown?.phase.t !== 'build') return this.nope();
    this.send({ t: 'pass' });
  }

  /** `skipCheck` sends the build even if the local rules say no; only the e2e test uses it, to exercise rollback. */
  build(card: CardId, skipCheck = false) {
    const s = this.shown, me = this.meP;
    if (!s || !me || !this.canAct || s.phase.t !== 'build') return this.nope();
    const why = skipCheck ? null : canBuild(s, me, card);
    if (why) {
      sound.error();
      this.ui.toast(why, 'error');
      this.ui.shake(card);
      return;
    }
    const cost = costOf(card);
    const nonce = this.conn.act({ t: 'build', card });
    this.pending = { kind: 'build', nonce, card, cost };
    this.world.preview(this.me, null);
    this.showBuild(me.id, card, cost);
    this.refresh();
  }

  host(action: Extract<Action, { t: 'addBot' | 'kick' | 'start' | 'rematch' | 'rename' }>) {
    this.conn.act(action);
  }

  previewCard(card: CardId | null) {
    this.world.preview(this.me, card && this.meP && this.shown?.phase.t !== 'lobby' ? card : null);
  }

  private send(action: Action) {
    this.pending = { kind: 'act', nonce: this.conn.act(action) };
    this.refresh();
  }

  nudge() {
    this.conn.nudge();
  }

  private nudged(from: PlayerId, to: PlayerId) {
    if (to === this.me) {
      sound.nudge();
      this.ui.toast(`${this.name(from, true)} nudged you. It’s your turn!`, 'turn');
      this.ui.shake(null);
    } else {
      this.ui.log(`${this.name(from, true)} nudged ${this.name(to)}`);
    }
  }

  private nope() {
    this.ui.shake(null);
  }

  private rejected(nonce: number, error: string) {
    const p = this.pending;
    if (p && p.nonce === nonce) {
      this.pending = null;
      if (p.kind === 'build' && this.shown && this.me) {
        applyBuild(this.shown, this.me, p.card, -1);
        this.syncIsland(this.me, true);
      }
      if (p.kind === 'roll') this.world.dice.fizzle();
      this.ui.shake(p.kind === 'build' ? p.card : null);
    }
    sound.error();
    this.ui.toast(error, 'error');
    this.refresh();
  }

  // ---- playback ------------------------------------------------------------------------------

  private reset(state: GameState) {
    this.gen++;
    this.queue = [];
    this.pending = null;
    this.world.stage.tweens.flush();
    this.world.coins.flush();
    this.playing = false;
    this.world.hideShowcase();
    this.snap(state, true);
    const cur = state.players[state.current];
    this.world.focus(state.phase.t === 'lobby' ? (this.me ?? cur?.id ?? '') : (cur?.id ?? this.me ?? ''), !this.welcomed);
    this.welcomed = true;
    this.showEnding(state);
  }

  private enqueue(b: Batch) {
    const p = this.pending;
    if (p?.kind === 'build' && b.actor === this.me && b.events.some((e) => e.t === 'built')) p.confirmedSeq = b.state.seq;
    this.queue.push(b);
    if (this.queue.length > MAX_BACKLOG) this.fastForward();
    else void this.pump();
  }

  private fastForward() {
    const last = this.queue[this.queue.length - 1];
    if (this.queue.some((b) => b.actor !== null && b.actor === this.me)) this.pending = null;
    this.gen++;
    this.queue = [];
    this.playing = false;
    this.world.stage.tweens.flush();
    this.world.coins.flush();
    this.snap(last.state, true);
    const cur = last.state.players[last.state.current];
    if (cur) this.world.focus(cur.id);
    this.showEnding(last.state);
  }

  /** Puts the board in its finished or unfinished look without animating, after a reconnect or fast-forward. */
  private showEnding(state: GameState) {
    if (state.phase.t === 'over') {
      this.world.finaleAftermath(state.phase.winner);
      this.ui.showOver(this.view!);
    } else this.world.resetFinale();
  }

  private async pump() {
    if (this.playing) return;
    this.playing = true;
    const gen = this.gen;
    try {
      while (this.queue.length && gen === this.gen) {
        const b = this.queue[0];
        await this.playBatch(b, gen);
        if (gen !== this.gen) return;
        this.queue.shift();
        this.world.coins.flush();
        if (b.actor !== null && b.actor === this.me && this.pending?.kind !== 'build') this.pending = null;
        this.snap(b.state, false);
      }
    } finally {
      if (gen === this.gen) {
        this.playing = false;
        this.refresh();
      }
    }
  }

  private async playBatch(b: Batch, gen: number) {
    const tw = this.world.stage.tweens;
    for (const [i, e] of b.events.entries()) {
      const t0 = tw.now;
      const play = this.players[e.t] as EventPlayer<typeof e.t>;
      const r = await play(e as never, b);
      if (gen !== this.gen) return;
      this.refresh();
      const next = b.events[i + 1];
      const overlaps = e.t === 'income' && e.from === 'bank' && next?.t === 'income' && next.from === 'bank';
      const left = (r === 'early' ? 120 : overlaps ? INCOME_OVERLAP_MS : eventMs(e)) - (tw.now - t0);
      if (left > 0) await tw.wait(left);
      if (gen !== this.gen) return;
    }
  }

  /** Replaces the display model with authoritative state, keeping an unconfirmed optimistic build visible. */
  private snap(state: GameState, hard: boolean) {
    const s = structuredClone(state);
    const p = this.pending;
    if (p?.kind === 'build' && this.me && (p.confirmedSeq === undefined || s.seq < p.confirmedSeq)) applyBuild(s, this.me, p.card, 1);
    this.shown = s;
    this.world.syncPlayers(s.players, this.me, false);
    const cur = s.phase.t === 'lobby' ? null : (s.players[s.current]?.id ?? null);
    this.world.setActive(cur);
    if (hard) {
      const ph = s.phase;
      const dice = ph.t === 'build' || ph.t === 'confirm' ? ph.dice : null;
      this.world.dice.place(dice, cur && dice ? this.world.diceSpots(cur, dice.length) : []);
      if (dice && cur) this.ui.rollBanner(dice, this.name(cur, true), false);
    }
    this.refresh();
  }

  private syncIsland(pid: PlayerId, animate: boolean) {
    const p = this.shown?.players.find((x) => x.id === pid);
    if (p) this.world.syncBuildings(p, animate);
  }

  private showBuild(pid: PlayerId, card: CardId, cost: number) {
    const s = this.shown!;
    applyBuild(s, pid, card, 1);
    this.lastBuildAt = this.world.stage.tweens.now;
    this.ui.coinPop(pid, -cost);
    if (isLandmark(card)) sound.landmark();
    else sound.build();
    const isl = this.world.island(pid);
    if (!isl) return;
    this.syncIsland(pid, true);
    if (isLandmark(card)) {
      isl.lotWorld(card, v1);
      this.world.stage.tweens.add(1, null, () => {
        this.world.fx.confetti(v1, 90, 1);
        this.world.fx.ring(v1, '#f2c14e', 2.6, 0.8);
      }, 330);
    }
  }

  private name(pid: PlayerId | 'bank', cap = false): string {
    if (pid === 'bank') return 'the bank';
    if (pid === this.me) return cap ? 'You' : 'you';
    return this.shown?.players.find((p) => p.id === pid)?.name ?? 'Someone';
  }

  private seatColor(pid: PlayerId) {
    const p = this.shown?.players.find((x) => x.id === pid);
    return SEAT_COLORS[(p?.seat ?? 0) % SEAT_COLORS.length];
  }

  private player(pid: PlayerId) {
    return this.shown?.players.find((p) => p.id === pid);
  }

  private players: EventPlayers = {
    joined: (e, b) => {
      const s = this.shown!;
      const p = b.state.players.find((x) => x.id === e.player);
      if (p && !s.players.some((x) => x.id === p.id)) s.players.push(structuredClone(p));
      s.hostId = b.state.hostId;
      this.world.syncPlayers(s.players, this.me, true);
      if (e.player !== this.me) this.ui.toast(`${p?.name ?? 'A sailor'} joined`, 'info');
    },
    left: (e, b) => {
      const s = this.shown!;
      const name = this.name(e.player, true);
      const still = b.state.players.find((x) => x.id === e.player);
      if (still) {
        const p = this.player(e.player);
        if (p) p.connected = false;
      } else s.players = s.players.filter((x) => x.id !== e.player);
      s.hostId = b.state.hostId;
      this.world.syncPlayers(s.players, this.me, true);
      this.ui.log(`${name} left`);
    },
    started: (_e, b) => {
      this.world.resetFinale();
      const s = structuredClone(b.state);
      this.shown = s;
      this.ui.rollBanner([], '', false);
      this.world.dice.place(null, []);
      this.ui.hideOver();
      this.world.syncPlayers(s.players, this.me, true);
      for (const p of s.players) this.world.syncBuildings(p, true);
      this.ui.toast('Set sail! First to build all four landmarks wins.', 'big');
      this.ui.log('The game began');
    },
    rolled: async (e) => {
      const mine = this.pending?.kind === 'roll' && e.player === this.me;
      if (mine) this.pending = null;
      else sound.whoosh();
      this.world.focus(e.player);
      const sum = e.dice.reduce((a, b) => a + b, 0);
      const spots = this.world.diceSpots(e.player, e.dice.length);
      await Promise.race([this.world.dice.settle(e.dice, spots, this.world.diceFrom(e.player)), this.world.stage.tweens.wait(EVENT_MS.rolled - 80)]);
      this.ui.rollBanner(e.dice, this.name(e.player, true), e.reroll);
      this.ui.log(`${this.name(e.player, true)} ${e.reroll ? 'rerolled' : 'rolled'} ${e.dice.length > 1 ? `${e.dice.join(' + ')} = ${sum}` : sum}`);
    },
    income: (e) => {
      const isl = this.world.island(e.to);
      if (!isl) return;
      isl.pulse(e.card, this.seatColor(e.to));
      const from = e.from === 'bank' ? this.world.bankPos(v1) : this.world.island(e.from)?.anchor(v1);
      const to = isl.anchor(v2);
      if (!from) return;
      const n = Math.min(e.amount, 6);
      const parts = Array.from({ length: n }, (_, i) => Math.floor(e.amount / n) + (i < e.amount % n ? 1 : 0));
      const payer = e.from === 'bank' ? null : this.player(e.from);
      const payee = this.player(e.to);
      const cardName = BUILDINGS[e.card].name;
      const landAt = to.clone();
      const fromAt = from.clone();
      const steal = e.from !== 'bank';
      const framing = ++this.framing;
      const unframe = steal ? this.world.frameBetween(e.from as PlayerId, e.to) : null;
      this.world.stage.tweens.add(1, null, () => {
        this.world.coins.fly({
          from: from.clone(),
          to: to.clone(),
          count: n,
          stagger: n > 1 ? Math.min(80, 240 / (n - 1)) : 0,
          dur: 600,
          onLaunch: (i) => {
            if (!payer) return;
            payer.coins -= parts[i];
            if (i === 0) {
              this.ui.coinPop(payer.id, -e.amount);
              this.ui.floatAt(this.world.screenOf(fromAt.clone().setY(fromAt.y + 2.2)), -e.amount, `${payee?.name ?? ''}’s ${cardName}`);
              this.world.fx.ring(fromAt, '#e05a43', 2.4, 0.5);
            }
            this.refresh();
          },
          onLand: (i) => {
            if (!payee) return;
            payee.coins += parts[i];
            sound.coin();
            if (i === 0) {
              this.ui.coinPop(payee.id, e.amount);
              this.ui.floatAt(this.world.screenOf(landAt.clone().setY(landAt.y + 2.6)), e.amount, cardName);
              this.world.fx.ring(landAt, '#f2c14e', 2.6, 0.55);
            }
            this.world.fx.sparkle(landAt, 6);
            this.refresh();
            if (unframe && i === n - 1) {
              this.world.stage.tweens.add(1, null, () => {
                if (framing !== this.framing) return;
                unframe();
                const roller = this.shown?.players[this.shown.current];
                if (roller) this.world.focus(roller.id);
              }, 450);
            }
          },
        });
      }, steal ? STEAL_LEAD_MS : 60);
      const card = BUILDINGS[e.card].name;
      const def = BUILDINGS[e.card];
      let text: string;
      if (def.kind === 'tavern') text = `${this.name(e.to, true)}’s ${card} took ${e.amount} from ${this.name(e.from)}`;
      else if (def.kind === 'grand') text = `${this.name(e.to, true)}’s ${card} collected ${e.amount} from ${this.name(e.from)}`;
      else text = `${this.name(e.to, true)} earned ${e.amount} from ${card}`;
      this.ui.log(text);
      if (e.to === this.me || e.from === this.me) this.ui.toast(text, e.to === this.me ? 'good' : 'bad');
    },
    driftwood: (e) => {
      const isl = this.world.island(e.player);
      const p = this.player(e.player);
      if (!isl || !p) return;
      isl.anchor(v2);
      v1.copy(v2).multiplyScalar(1.12);
      v1.y = 0;
      this.world.coins.fly({ from: v1.clone(), to: v2.clone(), count: 1, stagger: 0, dur: 420, onLand: () => {
        p.coins += 1;
        sound.coin();
        this.ui.coinPop(p.id, 1);
        this.refresh();
      } });
      this.ui.log(`${this.name(e.player, true)} found driftwood worth 1 coin`);
      if (e.player === this.me) this.ui.toast('Broke! You found driftwood worth 1 coin.', 'good');
    },
    built: (e) => {
      const p = this.pending;
      this.ui.log(`${this.name(e.player, true)} built ${nameOf(e.card)}`);
      if (e.player === this.me && p?.kind === 'build' && p.card === e.card) {
        this.pending = null;
        return 'early';
      }
      this.showBuild(e.player, e.card, e.cost);
      if (e.player !== this.me) this.ui.toast(`${this.name(e.player, true)} built ${nameOf(e.card)}`, isLandmark(e.card) ? 'big' : 'info');
    },
    passed: (e) => {
      if (this.pending?.kind === 'act' && e.player === this.me) this.pending = null;
      this.ui.log(`${this.name(e.player, true)} passed`);
    },
    extraTurn: (e) => {
      if (this.pending?.kind === 'act' && e.player === this.me) this.pending = null;
      this.ui.toast(`Doubles! ${this.name(e.player, true)} ${e.player === this.me ? 'go' : 'goes'} again`, 'big');
      this.ui.log(`${this.name(e.player, true)} rolled doubles and takes another turn`);
      const isl = this.world.island(e.player);
      if (isl) this.world.fx.ring(isl.anchor(v1), this.seatColor(e.player), 6, 0.7);
    },
    turn: async (e) => {
      const tw = this.world.stage.tweens;
      const linger = this.lastBuildAt + EVENT_MS.built - tw.now;
      if (linger > 0) await tw.wait(linger);
      if (this.pending?.kind === 'act') this.pending = null;
      const s = this.shown!;
      const idx = s.players.findIndex((p) => p.id === e.player);
      if (idx >= 0) s.current = idx;
      s.phase = { t: 'roll' };
      this.world.setActive(e.player);
      this.world.focus(e.player);
      if (e.player === this.me) {
        sound.turn();
        this.ui.toast('Your turn — roll the dice!', 'turn');
      }
    },
    won: async (e) => {
      const gen = this.gen;
      const s = this.shown!;
      s.phase = { t: 'over', winner: e.player };
      this.ui.log(`${this.name(e.player, true)} won!`);
      this.ui.toast(`${this.name(e.player, true)} ${e.player === this.me ? 'launch' : 'launches'} the missiles!`, 'big');
      await this.world.playFinale(e.player, { launch: () => sound.launch(), impact: () => sound.boom() });
      if (gen !== this.gen) return;
      const isl = this.world.island(e.player);
      if (isl) {
        this.world.fx.fireworks(isl.anchor(v1).clone(), 7);
        this.world.fx.confetti(isl.anchor(v1), 120, 1.2);
      }
      sound.win();
      this.ui.showOver(this.view!);
    },
  };

  /** Coalesces UI refreshes to one per microtask. */
  refresh() {
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    queueMicrotask(() => {
      this.refreshQueued = false;
      const v = this.view;
      if (v) this.ui.render(v);
    });
  }
}
