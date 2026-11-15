import { BUILDINGS, BUILDING_IDS, LANDMARKS, LANDMARK_IDS, isLandmark, type CardId } from '../../shared/cards';
import { sound } from '../sound';
import { NUDGE_COOLDOWN_MS } from '../../shared/timing';
import { canBuild, costOf, diceAllowed, type Player, type PlayerId } from '../../shared/game';
import type { ViewModel } from '../game';
import { SEAT_COLORS } from '../scene/world';
import { cardFace, coin, dieFace, h, kindOf, nameOf, rollsOf, setText, thumbs, toggle } from './dom';

export interface UiHandlers {
  playBots(name: string): void;
  create(name: string): void;
  join(name: string, code: string): void;
  roll(dice?: 1 | 2): void;
  keep(): void;
  reroll(): void;
  pass(): void;
  build(card: CardId): void;
  preview(card: CardId | null): void;
  addBot(): void;
  kick(id: PlayerId): void;
  rename(name: string): void;
  nudge(): void;
  start(): void;
  rematch(): void;
  home(): void;
  recenter(): void;
}

export type ToastTone = 'info' | 'good' | 'bad' | 'error' | 'big' | 'turn';

const MARKET_ORDER: CardId[] = [...LANDMARK_IDS, ...[...BUILDING_IDS].sort((a, b) => BUILDINGS[a].rolls[0] - BUILDINGS[b].rolls[0] || BUILDINGS[a].cost - BUILDINGS[b].cost)];

interface PanelEls {
  root: HTMLElement;
  name: HTMLElement;
  coins: HTMLElement;
  coinBox: HTMLElement;
  marks: HTMLElement[];
  badges: HTMLElement;
}

interface CardEls {
  root: HTMLButtonElement;
  foot: HTMLElement;
  supply: HTMLElement;
  owned: HTMLElement;
}

const COARSE = window.matchMedia('(pointer: coarse)').matches;
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

export class Ui {
  readonly root = h('div', { id: 'ui' });
  private home: HTMLElement;
  private homeName: HTMLInputElement;
  private homeCode: HTMLInputElement;
  private topbar: HTMLElement;
  private recenterBtn: HTMLElement;
  private muteBtn: HTMLElement;
  private roomChip: HTMLElement;
  private netDot: HTMLElement;
  private netText: HTMLElement;
  private marketBtn: HTMLButtonElement;
  private playersEl: HTMLElement;
  private panels = new Map<PlayerId, PanelEls>();
  private panelKey = '';
  private lobby: HTMLElement;
  private lobbyList: HTMLElement;
  private lobbyName: HTMLInputElement;
  /** Set when the player's name was picked for them, so the lobby asks them to choose one. */
  promptName = false;
  private lobbyKey = '';
  private lobbyHost: HTMLElement;
  private lobbyWait: HTMLElement;
  private startBtn: HTMLButtonElement;
  private addBotBtn: HTMLButtonElement;
  private bar: HTMLElement;
  private status: HTMLElement;
  private sub: HTMLElement;
  private btns: Record<'roll1' | 'roll2' | 'keep' | 'reroll' | 'pass' | 'nudge' | 'market', HTMLButtonElement>;
  private nudgeReadyAt = 0;
  private readout: HTMLElement;
  private market: HTMLElement;
  private marketCoins: HTMLElement;
  private marketHint: HTMLElement;
  private cards = new Map<CardId, CardEls>();
  private grid: HTMLElement;
  private toasts: HTMLElement;
  private logEl: HTMLElement;
  private tooltip: HTMLElement;
  private over: HTMLElement;
  private marketOpen = !isMobile();
  private marketAuto = false;
  private hoverCard: CardId | null = null;
  private v: ViewModel | null = null;
  private lastTurnKey = '';
  onInsets: (x: number, y: number) => void = () => {};

  constructor(private hnd: UiHandlers) {
    this.homeName = h('input', { class: 'input', maxlength: 16, placeholder: 'Captain name', autocomplete: 'nickname', 'aria-label': 'Your name', enterkeyhint: 'go' });
    this.homeCode = h('input', { class: 'input code', maxlength: 4, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, 'aria-label': 'Room code', enterkeyhint: 'go' });
    this.homeCode.addEventListener('input', () => (this.homeCode.value = this.homeCode.value.toUpperCase().replace(/[^A-Z]/g, '')));
    const join = () => this.homeCode.value.length === 4 ? hnd.join(this.nameVal(), this.homeCode.value) : this.shakeEl(this.homeCode);
    this.homeCode.addEventListener('keydown', (e) => e.key === 'Enter' && join());
    this.homeName.addEventListener('keydown', (e) => e.key === 'Enter' && hnd.playBots(this.nameVal()));
    this.home = h('section', { class: 'home' },
      h('div', { class: 'home-card' },
        h('h1', null, 'Harborlight'),
        h('p', { class: 'tag' }, 'Roll the dice, grow a little harbor town, and light all four landmarks before your rivals.'),
        h('label', { class: 'field' }, h('span', null, 'Your name'), this.homeName),
        h('button', { class: 'btn primary big', 'data-act': 'bots', onclick: () => hnd.playBots(this.nameVal()) }, 'Play vs bots'),
        h('div', { class: 'or' }, h('span', null, 'or play with friends')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', 'data-act': 'create', onclick: () => hnd.create(this.nameVal()) }, 'Create room'),
          h('div', { class: 'join' }, this.homeCode, h('button', { class: 'btn', 'data-act': 'join', onclick: join }, 'Join')),
        ),
      ),
    );

    this.roomChip = h('button', { class: 'chip room', title: 'Copy invite link', onclick: () => this.copyInvite() });
    this.netDot = h('i', { class: 'dot' });
    this.netText = h('span', { class: 'net-text' });
    this.marketBtn = h('button', { class: 'chip', onclick: () => this.toggleMarket(), title: 'Market (M)' }, 'Market');
    this.recenterBtn = h('button', { class: 'chip recenter', onclick: () => hnd.recenter(), title: 'Recenter camera (C)' }, '◎ Recenter');
    this.muteBtn = h('button', { class: 'chip icon', onclick: () => this.toggleMute(), title: 'Sound on or off' });
    this.renderMute();
    this.topbar = h('header', { class: 'topbar' },
      h('button', { class: 'chip icon', title: 'Leave to home', 'aria-label': 'Home', onclick: () => hnd.home() }, '⌂'),
      this.roomChip,
      h('span', { class: 'chip net' }, this.netDot, this.netText),
      h('span', { class: 'spacer' }),
      this.recenterBtn,
      this.muteBtn,
      this.marketBtn,
    );
    this.playersEl = h('div', { class: 'players' });

    this.lobbyList = h('ul', { class: 'lobby-list' });
    this.lobbyName = h('input', { class: 'input name-edit', maxlength: '16', 'aria-label': 'Your name', autocomplete: 'nickname', enterkeyhint: 'done' }) as HTMLInputElement;
    const commitName = () => {
      const n = this.lobbyName.value.trim();
      if (n) hnd.rename(n);
    };
    this.lobbyName.addEventListener('change', commitName);
    this.lobbyName.addEventListener('keydown', (e) => e.key === 'Enter' && this.lobbyName.blur());
    this.addBotBtn = h('button', { class: 'btn', onclick: () => hnd.addBot() }, '+ Add bot');
    this.startBtn = h('button', { class: 'btn primary', 'data-act': 'start', onclick: () => hnd.start() }, 'Start game');
    this.lobbyHost = h('div', { class: 'row' }, this.addBotBtn, this.startBtn);
    this.lobbyWait = h('p', { class: 'muted wait' }, 'Waiting for the host to start…');
    this.lobby = h('section', { class: 'lobby panel' },
      h('h2', null, 'Harbor lobby'),
      h('div', { class: 'invite' },
        h('span', { class: 'muted' }, 'Room code'),
        h('strong', { class: 'code-big' }),
        h('button', { class: 'btn small', onclick: () => this.copyInvite() }, 'Copy invite link'),
      ),
      this.lobbyList,
      this.lobbyHost,
      this.lobbyWait,
    );

    const b = (label: string, act: string, fn: () => void, cls = '') => h('button', { class: `btn ${cls}`, 'data-act': act, onclick: fn }, label);
    this.btns = {
      roll1: b('Roll 1 die', 'roll1', () => hnd.roll(1), 'primary'),
      roll2: b('Roll 2 dice', 'roll2', () => hnd.roll(2), 'primary'),
      keep: b('Keep', 'keep', () => hnd.keep(), 'primary'),
      reroll: b('Reroll', 'reroll', () => hnd.reroll()),
      pass: b('Pass', 'pass', () => hnd.pass()),
      nudge: b('👋 Nudge', 'nudge', () => this.sendNudge()),
      market: b('Market', 'market', () => this.toggleMarket(), 'ghost market-toggle'),
    };
    this.status = h('div', { class: 'status' });
    this.sub = h('div', { class: 'sub' });
    this.readout = h('div', { class: 'readout' });
    this.bar = h('section', { class: 'bar' },
      this.readout,
      h('div', { class: 'bar-text' }, this.status, this.sub),
      h('div', { class: 'bar-btns' }, Object.values(this.btns)),
    );

    this.marketCoins = coin(0, 'big market-coins');
    this.marketCoins.replaceChildren(h('i'), h('span'));
    this.marketHint = h('div', { class: 'market-hint muted' });
    const grid = (this.grid = h('div', { class: 'market-grid' }));
    for (const id of MARKET_ORDER) {
      const supply = h('span', { class: 'supply' });
      const owned = h('span', { class: 'owned' });
      const foot = h('div', { class: 'foot' }, supply, owned);
      const root = h('button', { class: 'card', 'data-card': id }, cardFace(id, costOf(id)), foot);
      root.addEventListener('click', () => hnd.build(id));
      root.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.cardHover(id));
      root.addEventListener('pointerleave', () => this.cardHover(null));
      root.addEventListener('focus', () => this.cardHover(id));
      root.addEventListener('blur', () => this.cardHover(null));
      grid.append(root);
      this.cards.set(id, { root, foot, supply, owned });
    }
    this.market = h('aside', { class: 'market' },
      h('div', { class: 'market-head' },
        h('div', { class: 'grip' }),
        h('h3', null, 'Market'),
        this.marketCoins,
        h('button', { class: 'chip icon close', 'aria-label': 'Close market', onclick: () => this.toggleMarket(false) }, '✕'),
      ),
      this.marketHint,
      grid,
    );

    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    this.logEl = h('ol', { class: 'log' });
    this.tooltip = h('div', { class: 'tooltip' });
    this.over = h('section', { class: 'over' });

    this.root.append(this.home, this.topbar, this.playersEl, this.lobby, this.bar, this.market, this.toasts, this.logEl, this.tooltip, this.over);
    document.body.append(this.root);
    document.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('resize', () => this.updateInsets());
    this.mode('home');
  }

  private nameVal() {
    return this.homeName.value.trim();
  }

  setName(n: string) {
    this.homeName.value = n;
  }

  /** Which top-level layer is visible. */
  mode(m: 'home' | 'lobby' | 'game' | 'loading') {
    const changed = this.root.dataset.mode !== m;
    this.root.dataset.mode = m;
    if (changed) this.updateInsets();
    if (m === 'home') {
      this.over.classList.remove('show');
      this.tooltip.classList.remove('show');
      this.panelKey = '';
      this.lobbyKey = '';
      this.logEl.replaceChildren();
      this.readout.replaceChildren();
      this.lastTurnKey = '';
    }
  }

  refreshThumbs() {
    for (const [id, els] of this.cards) {
      const t = els.root.querySelector<HTMLElement>('.thumb');
      const src = thumbs.get(id);
      if (t && src) t.style.backgroundImage = `url(${src})`;
    }
  }

  // ---- rendering -----------------------------------------------------------------------------

  render(v: ViewModel) {
    this.v = v;
    const s = v.state;
    const inLobby = s.phase.t === 'lobby';
    this.mode(inLobby ? 'lobby' : 'game');
    setText(this.roomChip, `Room ${v.code}`);
    this.netDot.className = `dot ${v.status}`;
    setText(this.netText, v.status === 'open' ? `${v.latency || '–'} ms` : v.status === 'connecting' ? 'Connecting…' : 'Reconnecting…');
    this.renderPlayers(v);
    if (inLobby) this.renderLobby(v);
    else {
      this.renderBar(v);
      this.renderMarket(v);
    }
  }

  private renderPlayers(v: ViewModel) {
    const s = v.state;
    const key = s.players.map((p) => p.id).join('|');
    if (key !== this.panelKey) {
      this.panelKey = key;
      this.playersEl.style.setProperty('--n', String(s.players.length));
      this.panels.clear();
      this.playersEl.replaceChildren(...s.players.map((p) => this.makePanel(p)));
    }
    s.players.forEach((p, i) => {
      const el = this.panels.get(p.id)!;
      setText(el.name, p.name);
      setText(el.coins, p.coins);
      toggle(el.root, 'active', s.phase.t !== 'lobby' && s.phase.t !== 'over' && i === s.current);
      toggle(el.root, 'me', p.id === v.me);
      toggle(el.root, 'winner', s.phase.t === 'over' && s.phase.winner === p.id);
      LANDMARK_IDS.forEach((l, k) => toggle(el.marks[k], 'on', p.landmarks[l]));
      const badges = [p.id === v.me ? 'You' : '', p.id === s.hostId ? 'Host' : '', p.isBot ? 'Bot' : '', !p.connected && !p.isBot ? 'Away' : ''].filter(Boolean).join(' · ');
      setText(el.badges, badges);
    });
  }

  private makePanel(p: Player): HTMLElement {
    const name = h('span', { class: 'pname' });
    const coins = h('b');
    const coinBox = h('span', { class: 'coin big' }, h('i'), coins);
    const marks = LANDMARK_IDS.map((l) => h('i', { class: `mark mark-${l}`, title: LANDMARKS[l].name }));
    const badges = h('span', { class: 'badges' });
    const root = h('div', { class: 'pp', style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}` },
      h('div', { class: 'pp-top' }, h('i', { class: 'seat' }), name),
      h('div', { class: 'pp-mid' }, coinBox, h('span', { class: 'marks', title: 'Landmarks built' }, marks)),
      badges,
    );
    this.panels.set(p.id, { root, name, coins, coinBox, marks, badges });
    return root;
  }

  private renderLobby(v: ViewModel) {
    const s = v.state;
    const isHost = v.me !== null && s.hostId === v.me;
    setText(this.lobby.querySelector('.code-big')!, v.code);
    const me = s.players.find((p) => p.id === v.me);
    if (me && document.activeElement !== this.lobbyName) this.lobbyName.value = me.name;
    // Own name stays out of the key: rebuilding the list would steal focus from the name field mid-edit.
    const key = `${isHost}|${s.players.map((p) => `${p.id}:${p.connected}:${p.id === v.me ? '' : p.name}`).join(',')}`;
    if (key !== this.lobbyKey) {
      this.lobbyKey = key;
      this.lobbyList.replaceChildren(...s.players.map((p) => h('li', { style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}` },
        h('i', { class: 'seat' }),
        p.id === v.me
          ? h('label', { class: 'pname mine' }, this.lobbyName, h('em', null, 'you · tap to rename'))
          : h('span', { class: 'pname' }, p.name),
        h('span', { class: 'muted' }, [p.id === s.hostId ? 'Host' : '', p.isBot ? 'Bot' : '', !p.connected && !p.isBot ? 'Away' : ''].filter(Boolean).join(' · ')),
        isHost && p.id !== v.me ? h('button', { class: 'chip icon', 'aria-label': `Remove ${p.name}`, onclick: () => this.hnd.kick(p.id) }, '✕') : null,
      )), ...Array.from({ length: Math.max(0, 4 - s.players.length) }, () => h('li', { class: 'empty' }, h('i', { class: 'seat' }), h('span', { class: 'muted' }, 'Open seat'))));
    }
    if (me && this.promptName) {
      this.promptName = false;
      this.lobbyName.focus();
      this.lobbyName.select();
    }
    toggle(this.lobbyHost, 'hidden', !isHost);
    toggle(this.lobbyWait, 'hidden', isHost);
    if (v.me === null) setText(this.lobbyWait, 'Room is full — you are watching.');
    this.addBotBtn.disabled = s.players.length >= 4;
    this.startBtn.disabled = s.players.length < 2;
    setText(this.startBtn, s.players.length < 2 ? 'Need 2 players' : 'Start game');
  }

  private renderBar(v: ViewModel) {
    const s = v.state;
    const cur = s.players[s.current];
    const me = s.players.find((p) => p.id === v.me);
    const mine = !!me && cur?.id === me.id;
    const ph = s.phase;
    const live = mine && !v.busy && v.status === 'open';
    const show = (k: keyof typeof this.btns, on: boolean, enabled = live) => {
      toggle(this.btns[k], 'hidden', !on);
      this.btns[k].disabled = !enabled;
    };
    const two = !!me && diceAllowed(me).includes(2);
    show('roll1', mine && ph.t === 'roll');
    show('roll2', mine && ph.t === 'roll' && two);
    show('keep', mine && ph.t === 'confirm');
    show('reroll', mine && ph.t === 'confirm');
    show('pass', mine && ph.t === 'build');
    const canNudge = !!me && !mine && !!cur && !cur.isBot && ph.t !== 'lobby' && ph.t !== 'over';
    show('nudge', canNudge, performance.now() >= this.nudgeReadyAt);
    show('market', true, true);
    toggle(this.btns.roll1, 'primary', !two);
    toggle(this.btns.roll1, 'pending', v.pending === 'roll');

    const turnKey = `${s.turn}:${cur?.id}`;
    if (turnKey !== this.lastTurnKey) {
      this.lastTurnKey = turnKey;
      this.bar.classList.remove('flash');
      void this.bar.offsetWidth;
      this.bar.classList.add('flash');
    }
    let status = '', sub = '';
    if (ph.t === 'over') {
      const w = s.players.find((p) => p.id === ph.winner);
      status = w?.id === v.me ? 'You lit every landmark!' : `${w?.name ?? 'Someone'} wins`;
    } else if (!me) {
      status = `Watching · ${cur?.name ?? ''}’s turn`;
    } else if (!mine) {
      status = `Waiting for ${cur?.name ?? '…'}…`;
      sub = cur?.isBot ? 'Bot is thinking' : !cur?.connected ? 'They are away — autoplay soon' : '';
    } else if (v.pending) {
      status = v.pending === 'roll' ? 'Rolling…' : v.pending === 'build' ? 'Building…' : '…';
    } else if (v.busy) {
      status = 'Collecting income…';
    } else if (ph.t === 'roll') {
      status = 'Your turn — roll!';
      sub = COARSE ? (two ? 'Two dice reach the big buildings' : 'Tap Roll to throw the die') : two ? 'Space rolls 2 dice · Shift+Space rolls 1' : 'Press Space to roll';
    } else if (ph.t === 'confirm') {
      status = `You rolled ${ph.dice.reduce((a, b) => a + b, 0)} — keep it?`;
      sub = 'Observatory: one reroll per turn (K keep · R reroll)';
    } else if (ph.t === 'build') {
      status = 'Build something, or pass';
      sub = this.hoverCard ? hintFor(this.hoverCard) : `You have ${me.coins} coins · P to pass`;
    }
    setText(this.status, status);
    setText(this.sub, sub);
    toggle(this.bar, 'mine', mine);
    toggle(this.root, 'my-build', live && ph.t === 'build');

    if (isMobile() && live && ph.t === 'build' && !this.marketOpen && !this.marketAuto) {
      this.marketAuto = true;
      this.toggleMarket(true);
      requestAnimationFrame(() => this.grid.querySelector('[data-state=buy]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
    if (!(mine && ph.t === 'build') && this.marketAuto) {
      this.marketAuto = false;
      if (isMobile()) this.toggleMarket(false);
    }
  }

  private renderMarket(v: ViewModel) {
    const s = v.state;
    const me = s.players.find((p) => p.id === v.me);
    const myBuild = !!me && s.players[s.current]?.id === me.id && s.phase.t === 'build' && !v.busy;
    if (this.market.classList.contains('open') !== this.marketOpen) {
      toggle(this.market, 'open', this.marketOpen);
      this.updateInsets();
    }
    toggle(this.marketBtn, 'on', this.marketOpen);
    toggle(this.root, 'market-open', this.marketOpen);
    toggle(this.marketCoins, 'hidden', !me);
    if (me) setText(this.marketCoins.lastChild as Element, me.coins);
    setText(this.marketHint, s.phase.t === 'over' ? 'Game over' : myBuild ? 'Tap a card to build it' : me ? 'You can build after you roll' : 'Spectating');
    for (const [id, el] of this.cards) {
      const why = me ? canBuild(s, me, id) : 'Spectating';
      const owned = me ? (isLandmark(id) ? (me.landmarks[id] ? 1 : 0) : me.buildings[id]) : 0;
      const soldOut = !isLandmark(id) && s.supply[id] <= 0;
      const built = isLandmark(id) && owned > 0;
      const state = built ? 'built' : soldOut ? 'soldout' : why === 'Only one of each grand building' ? 'built' : why ? 'poor' : myBuild ? 'buy' : 'idle';
      if (el.root.dataset.state !== state) el.root.dataset.state = state;
      el.root.setAttribute('aria-disabled', String(state !== 'buy'));
      setText(el.supply, isLandmark(id) ? (built ? 'Built ✓' : 'Landmark') : soldOut ? 'Sold out' : `${s.supply[id]} left`);
      setText(el.owned, !isLandmark(id) && owned ? `You own ${owned}` : state === 'poor' && me ? `Need ${costOf(id) - me.coins} more` : '');
    }
  }

  // ---- effects -------------------------------------------------------------------------------

  /** A label that rises and fades above a point on the board, e.g. "+3 Bakehouse" over an island. */
  floatAt(at: { x: number; y: number } | null, amount: number, label: string) {
    if (!at) return;
    const f = h('div', { class: `float3d ${amount > 0 ? 'up' : 'down'}`, style: `left:${at.x}px;top:${at.y}px` },
      h('b', null, `${amount > 0 ? '+' : '−'}${Math.abs(amount)}`, h('i', { class: 'coin-dot' })),
      h('span', null, label),
    );
    this.root.append(f);
    f.addEventListener('animationend', () => f.remove());
  }

  coinPop(pid: PlayerId, delta: number) {
    const el = this.panels.get(pid);
    if (!el || !delta) return;
    const f = h('span', { class: `float ${delta > 0 ? 'up' : 'down'}` }, `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
    el.coinBox.append(f);
    f.addEventListener('animationend', () => f.remove());
    el.coinBox.classList.remove('tick');
    void el.coinBox.offsetWidth;
    el.coinBox.classList.add('tick');
  }

  rollBanner(dice: number[], who: string, reroll: boolean) {
    if (!dice.length) return this.readout.replaceChildren();
    const sum = dice.reduce((a, b) => a + b, 0);
    this.readout.replaceChildren(
      h('span', { class: 'who' }, `${who}${reroll ? ' rerolled' : ''}`),
      h('span', { class: 'faces' }, dice.map((d) => dieFace(d, 'big'))),
      ...(dice.length > 1 ? [h('b', { class: 'sum' }, `= ${sum}`)] : []),
    );
    this.readout.classList.remove('pop');
    void this.readout.offsetWidth;
    this.readout.classList.add('pop');
  }

  toast(text: string, tone: ToastTone = 'info') {
    const t = h('div', { class: `toast ${tone}` }, text);
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastElementChild!.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 220);
    }, tone === 'big' || tone === 'turn' ? 2600 : 2200);
  }

  log(text: string) {
    this.logEl.prepend(h('li', null, text));
    while (this.logEl.children.length > 30) this.logEl.lastElementChild!.remove();
  }

  shake(card: CardId | null) {
    this.shakeEl(card ? (this.cards.get(card)?.root ?? this.bar) : this.bar);
  }

  private shakeEl(el: HTMLElement) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  showTooltip(card: CardId, owner: string, count: number, x: number, y: number) {
    const t = this.tooltip;
    t.replaceChildren(cardFace(card, costOf(card)), h('div', { class: 'tip-owner' }, isLandmark(card) ? `${owner} · ${count ? 'built' : 'not built yet'}` : `${owner} · owns ${count}`));
    t.classList.add('show');
    const w = 220, hgt = t.offsetHeight || 260;
    const px = Math.min(window.innerWidth - w - 8, Math.max(8, x + 16));
    const py = Math.min(window.innerHeight - hgt - 8, Math.max(8, y - hgt / 2));
    t.style.transform = `translate(${px}px, ${py}px)`;
  }

  hideTooltip() {
    this.tooltip.classList.remove('show');
  }

  showOver(v: ViewModel) {
    const s = v.state;
    if (s.phase.t !== 'over') return;
    const winner = s.phase.winner;
    const w = s.players.find((p) => p.id === winner);
    const isHost = v.me !== null && v.me === s.hostId;
    const ranked = [...s.players].sort((a, b) => score(b, winner) - score(a, winner));
    this.over.replaceChildren(h('div', { class: 'over-card panel' },
      h('div', { class: 'trophy' }, '🏆'),
      h('h2', null, winner === v.me ? 'You win!' : `${w?.name ?? 'Someone'} wins!`),
      h('p', { class: 'muted' }, 'All four landmarks are lit.'),
      h('ol', { class: 'standings' }, ranked.map((p) => h('li', { style: `--seat:${SEAT_COLORS[p.seat % SEAT_COLORS.length]}` },
        h('i', { class: 'seat' }),
        h('span', { class: 'pname' }, p.id === v.me ? `${p.name} (you)` : p.name),
        h('span', { class: 'muted' }, `${LANDMARK_IDS.filter((l) => p.landmarks[l]).length}/4`),
        coin(p.coins),
      ))),
      h('div', { class: 'row' },
        isHost ? h('button', { class: 'btn primary', 'data-act': 'rematch', onclick: () => this.hnd.rematch() }, 'Rematch') : h('span', { class: 'muted' }, 'Waiting for the host to rematch…'),
        h('button', { class: 'btn', onclick: () => this.hnd.home() }, 'Home'),
      ),
    ));
    this.marketOpen = false;
    this.over.classList.add('show');
    this.render(v);
    this.updateInsets();
  }

  hideOver() {
    this.over.classList.remove('show');
    this.updateInsets();
  }

  private sendNudge() {
    if (performance.now() < this.nudgeReadyAt) return;
    this.hnd.nudge();
    this.nudgeReadyAt = performance.now() + NUDGE_COOLDOWN_MS;
    this.toast('Nudge sent', 'info');
    if (this.v) this.renderBar(this.v);
    setTimeout(() => this.v && this.renderBar(this.v), NUDGE_COOLDOWN_MS + 50);
  }

  setManualCamera(on: boolean) {
    toggle(this.recenterBtn, 'show', on);
  }

  private toggleMute() {
    sound.setMuted(!sound.muted);
    this.renderMute();
  }

  private renderMute() {
    this.muteBtn.textContent = sound.muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off');
    this.muteBtn.setAttribute('aria-pressed', String(sound.muted));
  }

  /** Tells the camera how much of the screen the panels cover so the action stays centred in what's left. */
  updateInsets() {
    const m = this.root.dataset.mode;
    const mobile = isMobile();
    if (m === 'home') return this.onInsets(mobile ? 0 : -Math.min(260, window.innerWidth * 0.18), mobile ? window.innerHeight * 0.18 : 0);
    if (m !== 'game') return this.onInsets(0, 0);
    const over = this.over.classList.contains('show');
    if (mobile) {
      if (over) return this.onInsets(0, window.innerHeight * 0.26);
      return this.onInsets(0, this.marketOpen ? Math.min(window.innerHeight * 0.66, 560) / 2 : -24);
    }
    if (over) return this.onInsets(110, 20);
    this.onInsets(this.marketOpen ? 76 : -100, 20);
  }

  toggleMarket(on = !this.marketOpen) {
    this.marketOpen = on;
    if (!on) this.cardHover(null);
    if (this.v) this.render(this.v);
  }

  private cardHover(id: CardId | null) {
    if (this.hoverCard === id) return;
    this.hoverCard = id;
    this.hnd.preview(id);
    for (const [cid, el] of this.cards) toggle(el.root, 'hover', cid === id);
    if (this.v && this.v.state.phase.t !== 'lobby') this.renderBar(this.v);
  }

  private async copyInvite() {
    const url = `${location.origin}/#${this.v?.code ?? ''}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast('Invite link copied', 'good');
    } catch {
      this.toast(url, 'info');
    }
  }

  private key(e: KeyboardEvent) {
    const tgt = e.target as HTMLElement;
    if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA') return;
    const mode = this.root.dataset.mode;
    if (e.key === 'Escape') {
      this.hideTooltip();
      if (this.marketOpen) this.toggleMarket(false);
      this.hideOver();
      return;
    }
    if (mode !== 'game' || e.metaKey || e.ctrlKey || e.altKey) return;
    switch (e.key) {
      case ' ':
      case 'Enter':
        if (tgt.tagName === 'BUTTON' && e.key === 'Enter') return;
        e.preventDefault();
        if (!e.repeat) this.hnd.roll(e.shiftKey ? 1 : undefined);
        break;
      case 'k':
      case 'K':
        this.hnd.keep();
        break;
      case 'r':
      case 'R':
        this.hnd.reroll();
        break;
      case 'p':
      case 'P':
        this.hnd.pass();
        break;
      case 'm':
      case 'M':
        this.toggleMarket();
        break;
      case 'c':
      case 'C':
        this.hnd.recenter();
        break;
    }
  }
}

function score(p: Player, winner: PlayerId) {
  return (p.id === winner ? 1000 : 0) + LANDMARK_IDS.filter((l) => p.landmarks[l]).length * 100 + p.coins;
}

function hintFor(id: CardId): string {
  const rolls = rollsOf(id);
  if (!rolls.length) return `${nameOf(id)} · ${LANDMARKS[id as keyof typeof LANDMARKS].blurb}`;
  const when = kindOf(id) === 'tide' ? 'anyone’s roll' : kindOf(id) === 'tavern' ? 'a rival’s roll' : 'your roll';
  return `${nameOf(id)} fires on ${rolls.join(' or ')} · ${when}`;
}

