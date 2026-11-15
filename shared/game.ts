import {
  BUILDINGS, BUILDING_IDS, LANDMARKS, LANDMARK_IDS, MAX_PLAYERS, STARTING_BUILDINGS, STARTING_COINS, SUPPLY_PER_CARD,
  isBuilding, isLandmark,
  type BuildingDef, type BuildingId, type CardId, type LandmarkId, type Tag,
} from './cards';

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  seat: number;
  isBot: boolean;
  connected: boolean;
  coins: number;
  buildings: Record<BuildingId, number>;
  landmarks: Record<LandmarkId, boolean>;
}

export type Phase =
  | { t: 'lobby' }
  | { t: 'roll' }
  | { t: 'confirm'; dice: number[] }
  | { t: 'build'; dice: number[] }
  | { t: 'over'; winner: PlayerId };

export interface GameState {
  hostId: PlayerId | null;
  players: Player[];
  current: number;
  phase: Phase;
  supply: Record<BuildingId, number>;
  turn: number;
  seq: number;
}

export type Action =
  | { t: 'addBot' }
  | { t: 'kick'; player: PlayerId }
  | { t: 'start' }
  | { t: 'roll'; dice: 1 | 2 }
  | { t: 'keep' }
  | { t: 'reroll' }
  | { t: 'build'; card: CardId }
  | { t: 'pass' }
  | { t: 'rematch' }
  | { t: 'rename'; name: string };

export type Source = PlayerId | 'bank';

export type GameEvent =
  | { t: 'joined'; player: PlayerId }
  | { t: 'left'; player: PlayerId }
  | { t: 'started' }
  | { t: 'rolled'; player: PlayerId; dice: number[]; reroll: boolean }
  | { t: 'income'; card: BuildingId; from: Source; to: PlayerId; amount: number }
  | { t: 'driftwood'; player: PlayerId }
  | { t: 'built'; player: PlayerId; card: CardId; cost: number }
  | { t: 'passed'; player: PlayerId }
  | { t: 'extraTurn'; player: PlayerId }
  | { t: 'turn'; player: PlayerId }
  | { t: 'won'; player: PlayerId };

export type Result =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

export type Rng = () => number;

const BOT_NAMES = ['Gull', 'Pebble', 'Marlin', 'Juniper', 'Skipper', 'Coral'];

export function newGame(): GameState {
  return {
    hostId: null,
    players: [],
    current: 0,
    phase: { t: 'lobby' },
    supply: Object.fromEntries(BUILDING_IDS.map((id) => [id, 0])) as Record<BuildingId, number>,
    turn: 0,
    seq: 0,
  };
}

function freshPlayer(id: PlayerId, name: string, seat: number, isBot: boolean): Player {
  const buildings = Object.fromEntries(BUILDING_IDS.map((b) => [b, 0])) as Record<BuildingId, number>;
  for (const b of STARTING_BUILDINGS) buildings[b] += 1;
  return {
    id, name, seat, isBot, connected: true,
    coins: STARTING_COINS,
    buildings,
    landmarks: Object.fromEntries(LANDMARK_IDS.map((l) => [l, false])) as Record<LandmarkId, boolean>,
  };
}

function freeSeat(state: GameState): number {
  const taken = new Set(state.players.map((p) => p.seat));
  let s = 0;
  while (taken.has(s)) s++;
  return s;
}

export function join(state: GameState, id: PlayerId, name: string, isBot = false): Result {
  if (state.phase.t !== 'lobby') return { ok: false, error: 'Game already started' };
  if (state.players.length >= MAX_PLAYERS) return { ok: false, error: 'Room is full' };
  if (state.players.some((p) => p.id === id)) return { ok: false, error: 'Already joined' };
  const next = structuredClone(state);
  next.players.push(freshPlayer(id, cleanName(name), freeSeat(next), isBot));
  if (!isBot && next.hostId === null) next.hostId = id;
  next.seq++;
  return { ok: true, state: next, events: [{ t: 'joined', player: id }] };
}

export function leave(state: GameState, id: PlayerId): Result {
  const next = structuredClone(state);
  const p = next.players.find((x) => x.id === id);
  if (!p) return { ok: false, error: 'Not in game' };
  if (next.phase.t === 'lobby') {
    next.players = next.players.filter((x) => x.id !== id);
    if (next.hostId === id) next.hostId = next.players.find((x) => !x.isBot)?.id ?? null;
  } else {
    p.connected = false;
  }
  next.seq++;
  return { ok: true, state: next, events: [{ t: 'left', player: id }] };
}

export function setConnected(state: GameState, id: PlayerId, connected: boolean): GameState {
  const next = structuredClone(state);
  const p = next.players.find((x) => x.id === id);
  if (p) p.connected = connected;
  if (connected && next.hostId === null && p && !p.isBot) next.hostId = id;
  next.seq++;
  return next;
}

function cleanName(name: string): string {
  const n = name.replace(/[^\p{L}\p{N} _'.-]/gu, '').trim().slice(0, 16);
  return n || 'Sailor';
}

export const currentPlayer = (s: GameState): Player | undefined => s.players[s.current];

export const hasLandmark = (p: Player, l: LandmarkId) => p.landmarks[l];

export function diceAllowed(p: Player): (1 | 2)[] {
  return hasLandmark(p, 'lighthouse') ? [1, 2] : [1];
}

function tagCount(p: Player, tag: Tag): number {
  let n = 0;
  for (const id of BUILDING_IDS) if (BUILDINGS[id].tag === tag) n += p.buildings[id];
  return n;
}

function payout(def: BuildingDef, owner: Player): number {
  const e = def.effect;
  const base = e.t === 'gainPer' ? e.amount * tagCount(owner, e.per) : e.amount;
  return base + (def.marketBoost && hasLandmark(owner, 'market') ? 1 : 0);
}

/** Seats in payout order for taverns: walking backwards from the roller. */
function rivalsBackwards(s: GameState, rollerIdx: number): Player[] {
  const out: Player[] = [];
  const n = s.players.length;
  for (let k = 1; k < n; k++) out.push(s.players[(rollerIdx - k + n) % n]);
  return out;
}

const triggered = (def: BuildingDef, sum: number) => def.rolls.includes(sum);

/** Mutates `s` (a private clone). Returns the income events in the order they resolved. */
function resolveIncome(s: GameState, sum: number): GameEvent[] {
  const events: GameEvent[] = [];
  const roller = s.players[s.current];

  for (const owner of rivalsBackwards(s, s.current)) {
    for (const id of BUILDING_IDS) {
      const def = BUILDINGS[id];
      const count = owner.buildings[id];
      if (def.kind !== 'tavern' || !count || !triggered(def, sum)) continue;
      const amount = Math.min(payout(def, owner) * count, roller.coins);
      if (amount <= 0) continue;
      roller.coins -= amount;
      owner.coins += amount;
      events.push({ t: 'income', card: id, from: roller.id, to: owner.id, amount });
    }
  }

  for (const owner of s.players) {
    for (const id of BUILDING_IDS) {
      const def = BUILDINGS[id];
      const count = owner.buildings[id];
      if (!count || !triggered(def, sum)) continue;
      const fires = def.kind === 'tide' || (def.kind === 'shop' && owner === roller);
      if (!fires) continue;
      const amount = payout(def, owner) * count;
      if (amount <= 0) continue;
      owner.coins += amount;
      events.push({ t: 'income', card: id, from: 'bank', to: owner.id, amount });
    }
  }

  for (const id of BUILDING_IDS) {
    const def = BUILDINGS[id];
    if (def.kind !== 'grand' || !roller.buildings[id] || !triggered(def, sum)) continue;
    const rivals = s.players.filter((p) => p !== roller);
    const victims = def.effect.t === 'taxRichest'
      ? rivals.reduce<Player[]>((best, p) => (p.coins > (best[0]?.coins ?? 0) ? [p] : best), [])
      : rivals;
    for (const v of victims) {
      const amount = Math.min(def.effect.amount, v.coins);
      if (amount <= 0) continue;
      v.coins -= amount;
      roller.coins += amount;
      events.push({ t: 'income', card: id, from: v.id, to: roller.id, amount });
    }
  }

  if (roller.coins === 0) {
    roller.coins = 1;
    events.push({ t: 'driftwood', player: roller.id });
  }
  return events;
}

function rollDice(n: number, rng: Rng): number[] {
  return Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
}

const isDoubles = (d: number[]) => d.length === 2 && d[0] === d[1];

function settleRoll(s: GameState, dice: number[], reroll: boolean): GameEvent[] {
  const roller = s.players[s.current];
  const events: GameEvent[] = [{ t: 'rolled', player: roller.id, dice, reroll }];
  if (!reroll && hasLandmark(roller, 'observatory')) {
    s.phase = { t: 'confirm', dice };
    return events;
  }
  events.push(...resolveIncome(s, dice.reduce((a, b) => a + b, 0)));
  s.phase = { t: 'build', dice };
  return events;
}

function endTurn(s: GameState, dice: number[]): GameEvent[] {
  const p = s.players[s.current];
  if (LANDMARK_IDS.every((l) => p.landmarks[l])) {
    s.phase = { t: 'over', winner: p.id };
    return [{ t: 'won', player: p.id }];
  }
  s.phase = { t: 'roll' };
  if (isDoubles(dice) && hasLandmark(p, 'windmill')) return [{ t: 'extraTurn', player: p.id }];
  s.current = (s.current + 1) % s.players.length;
  s.turn++;
  return [{ t: 'turn', player: s.players[s.current].id }];
}

export function canBuild(s: GameState, p: Player, card: CardId): string | null {
  if (isLandmark(card)) {
    if (p.landmarks[card]) return 'Already built';
    if (p.coins < LANDMARKS[card].cost) return 'Not enough coins';
    return null;
  }
  if (!isBuilding(card)) return 'Unknown card';
  const def = BUILDINGS[card];
  if (s.supply[card] <= 0) return 'Sold out';
  if (def.kind === 'grand' && p.buildings[card] > 0) return 'Only one of each grand building';
  if (p.coins < def.cost) return 'Not enough coins';
  return null;
}

export function costOf(card: CardId): number {
  return isLandmark(card) ? LANDMARKS[card].cost : BUILDINGS[card].cost;
}

export function apply(state: GameState, actor: PlayerId, action: Action, rng: Rng): Result {
  const s = structuredClone(state);
  const me = s.players.find((p) => p.id === actor);
  if (!me) return { ok: false, error: 'Not a player' };
  const fail = (error: string): Result => ({ ok: false, error });
  const done = (events: GameEvent[]): Result => {
    s.seq++;
    return { ok: true, state: s, events };
  };
  const ph = s.phase;

  switch (action.t) {
    case 'addBot': {
      if (ph.t !== 'lobby') return fail('Game already started');
      if (actor !== s.hostId) return fail('Only the host can add bots');
      const used = new Set(s.players.map((p) => p.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) ?? 'Bot';
      const id = `bot-${s.seq}-${s.players.length}`;
      const r = join(s, id, name, true);
      return r.ok ? { ok: true, state: r.state, events: r.events } : r;
    }
    case 'kick': {
      if (ph.t !== 'lobby') return fail('Game already started');
      if (actor !== s.hostId || action.player === actor) return fail('Only the host can remove players');
      return leave(s, action.player);
    }
    case 'start': {
      if (ph.t !== 'lobby') return fail('Game already started');
      if (actor !== s.hostId) return fail('Only the host can start');
      if (s.players.length < 2) return fail('Need at least 2 players');
      const n = s.players.length;
      for (const id of BUILDING_IDS) s.supply[id] = BUILDINGS[id].kind === 'grand' ? n : SUPPLY_PER_CARD;
      s.players.sort((a, b) => a.seat - b.seat);
      s.current = Math.floor(rng() * n);
      s.phase = { t: 'roll' };
      s.turn = 1;
      return done([{ t: 'started' }, { t: 'turn', player: s.players[s.current].id }]);
    }
    case 'rename': {
      if (me.isBot) return fail('Bots keep their names');
      me.name = cleanName(action.name);
      return done([]);
    }
    case 'rematch': {
      if (ph.t !== 'over') return fail('Game is not over');
      if (actor !== s.hostId) return fail('Only the host can restart');
      const fresh = newGame();
      fresh.hostId = s.hostId;
      fresh.players = s.players.map((p) => ({ ...freshPlayer(p.id, p.name, p.seat, p.isBot), connected: p.connected }));
      fresh.seq = s.seq;
      return apply(fresh, actor, { t: 'start' }, rng);
    }
  }

  if (s.players[s.current] !== me) return fail('Not your turn');

  switch (action.t) {
    case 'roll': {
      if (ph.t !== 'roll') return fail('Not time to roll');
      if (!diceAllowed(me).includes(action.dice)) return fail('Build the Lighthouse to roll two dice');
      return done(settleRoll(s, rollDice(action.dice, rng), false));
    }
    case 'reroll': {
      if (ph.t !== 'confirm') return fail('Nothing to reroll');
      return done(settleRoll(s, rollDice(ph.dice.length, rng), true));
    }
    case 'keep': {
      if (ph.t !== 'confirm') return fail('Nothing to keep');
      const events = resolveIncome(s, ph.dice.reduce((a, b) => a + b, 0));
      s.phase = { t: 'build', dice: ph.dice };
      return done(events);
    }
    case 'build': {
      if (ph.t !== 'build') return fail('Not time to build');
      const why = canBuild(s, me, action.card);
      if (why) return fail(why);
      const cost = costOf(action.card);
      me.coins -= cost;
      if (isLandmark(action.card)) me.landmarks[action.card] = true;
      else {
        me.buildings[action.card] += 1;
        s.supply[action.card] -= 1;
      }
      return done([{ t: 'built', player: me.id, card: action.card, cost }, ...endTurn(s, ph.dice)]);
    }
    case 'pass': {
      if (ph.t !== 'build') return fail('Not time to pass');
      return done([{ t: 'passed', player: me.id }, ...endTurn(s, ph.dice)]);
    }
  }
}

/** Coins `p` would collect if the current roller rolled `sum`. Used by bots and UI hints. */
export function previewIncome(s: GameState, sum: number): Record<PlayerId, number> {
  const before = Object.fromEntries(s.players.map((p) => [p.id, p.coins]));
  const sim = structuredClone(s);
  resolveIncome(sim, sum);
  return Object.fromEntries(sim.players.map((p) => [p.id, p.coins - before[p.id]]));
}
