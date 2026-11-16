import {
  BOOSTS, BUILDING_IDS, ROW_SIZE, RULESETS, SETUP_ROUNDS, deckOf, isBuilding, isLandmark,
  type BuildingDef, type BuildingId, type CardId, type Deck, type LandmarkDef, type LandmarkId, type Ruleset, type Version,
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
  /** Landmarks in the order they were built (the order sets Version 2 prices and island spots). */
  landmarks: LandmarkId[];
}

export type Phase =
  | { t: 'lobby' }
  /** Version 2's opening rounds: each player in turn may build one establishment or pass. */
  | { t: 'setup'; round: number; step: number }
  | { t: 'roll' }
  /** Version 1's Observatory: keep this roll or throw again. */
  | { t: 'confirm'; dice: number[] }
  /** A grand building the roller must act on (TV Station) or may act on (Business Center); `later` queues the rest. */
  | { t: 'choose'; dice: number[]; card: BuildingId; later: BuildingId[] }
  /** Version 2's Moving Company: the roller must give an establishment to `to`. */
  | { t: 'give'; dice: number[]; to: PlayerId }
  | { t: 'build'; dice: number[] }
  | { t: 'over'; winner: PlayerId };

export interface GameState {
  hostId: PlayerId | null;
  version: Version;
  players: Player[];
  current: number;
  /** Seat that took the first turn (Version 2's opening rounds start there too). */
  first: number;
  phase: Phase;
  /** Establishments for sale. In Version 2 only the cards showing in the two rows are counted here. */
  supply: Record<BuildingId, number>;
  /** Version 2's face-down decks. */
  decks: { low: BuildingId[]; high: BuildingId[]; landmarks: LandmarkId[] };
  /** Version 2's landmark row. */
  landmarkRow: LandmarkId[];
  /** The roller has earned another turn this turn (only one, however many effects grant it). */
  bonusTurn: boolean;
  turn: number;
  seq: number;
}

export type Action =
  | { t: 'addBot' }
  | { t: 'kick'; player: PlayerId }
  | { t: 'version'; version: Version }
  | { t: 'start' }
  | { t: 'roll'; dice: 1 | 2 }
  | { t: 'keep' }
  | { t: 'reroll' }
  | { t: 'build'; card: CardId }
  | { t: 'rob'; target: PlayerId }
  | { t: 'swap'; target: PlayerId; give: BuildingId; take: BuildingId }
  | { t: 'give'; card: BuildingId }
  | { t: 'skip' }
  | { t: 'pass' }
  | { t: 'rematch' }
  | { t: 'rename'; name: string };

export type Source = PlayerId | 'bank';

export type GameEvent =
  | { t: 'joined'; player: PlayerId }
  | { t: 'left'; player: PlayerId }
  | { t: 'version' }
  | { t: 'started' }
  | { t: 'rolled'; player: PlayerId; dice: number[]; reroll: boolean }
  /** Coins moving because of a card: an establishment's payout or a landmark's effect. */
  | { t: 'income'; card: CardId; from: Source; to: PlayerId; amount: number }
  /** Coins from the bank granted by a landmark, or by being broke at build time (`card` null). */
  | { t: 'bonus'; player: PlayerId; card: LandmarkId | null; amount: number }
  /** The Park shared everyone's coins out evenly. */
  | { t: 'pooled'; player: PlayerId; coins: Record<PlayerId, number> }
  | { t: 'swapped'; player: PlayerId; target: PlayerId; gave: BuildingId; took: BuildingId }
  | { t: 'gave'; player: PlayerId; to: PlayerId; card: BuildingId }
  | { t: 'skipped'; player: PlayerId; card: BuildingId }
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

const zeroes = () => Object.fromEntries(BUILDING_IDS.map((id) => [id, 0])) as Record<BuildingId, number>;

export const rules = (s: { version: Version }): Ruleset => RULESETS[s.version];
export const bdef = (s: { version: Version }, id: BuildingId): BuildingDef => rules(s).buildings[id]!;
export const ldef = (s: { version: Version }, id: LandmarkId): LandmarkDef => rules(s).landmarks[id]!;

export function newGame(version: Version = 'v2'): GameState {
  return {
    hostId: null,
    version,
    players: [],
    current: 0,
    first: 0,
    phase: { t: 'lobby' },
    supply: zeroes(),
    decks: { low: [], high: [], landmarks: [] },
    landmarkRow: [],
    bonusTurn: false,
    turn: 0,
    seq: 0,
  };
}

/** Rooms saved by older builds: a game in progress under the old shape goes back to the lobby with the same people. */
export function upgrade(s: GameState): GameState {
  const fresh = !s.version || !s.decks || s.players.some((p) => !Array.isArray(p.landmarks));
  if (!fresh) return s;
  const next = newGame();
  next.hostId = s.hostId ?? null;
  next.seq = s.seq ?? 0;
  next.players = (s.players ?? []).slice(0, rules(next).maxPlayers).map((p) => ({ ...freshPlayer(p.id, p.name, p.seat, p.isBot, next), connected: !!p.connected }));
  return next;
}

function freshPlayer(id: PlayerId, name: string, seat: number, isBot: boolean, s: { version: Version }): Player {
  const buildings = zeroes();
  for (const b of rules(s).startingBuildings) buildings[b] += 1;
  return { id, name, seat, isBot, connected: true, coins: rules(s).startingCoins, buildings, landmarks: [] };
}

function freeSeat(state: GameState): number {
  const taken = new Set(state.players.map((p) => p.seat));
  let s = 0;
  while (taken.has(s)) s++;
  return s;
}

export function join(state: GameState, id: PlayerId, name: string, isBot = false): Result {
  if (state.phase.t !== 'lobby') return { ok: false, error: 'Game already started' };
  if (state.players.length >= rules(state).maxPlayers) return { ok: false, error: 'Room is full' };
  if (state.players.some((p) => p.id === id)) return { ok: false, error: 'Already joined' };
  const next = structuredClone(state);
  next.players.push(freshPlayer(id, cleanName(name), freeSeat(next), isBot, next));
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
export const hasLandmark = (p: Player, l: LandmarkId) => p.landmarks.includes(l);
/** Version 2's "all players" landmarks work for everyone once anyone has built them. */
export const anyoneHas = (s: GameState, l: LandmarkId) => s.players.some((p) => p.landmarks.includes(l));

export function diceAllowed(s: GameState, p: Player): (1 | 2)[] {
  if (s.version === 'v2') return [1, 2];
  return hasLandmark(p, 'lighthouse') ? [1, 2] : [1];
}

const sumOf = (dice: number[]) => dice.reduce((a, b) => a + b, 0);
const isDoubles = (d: number[]) => d.length === 2 && d[0] === d[1];

function iconCount(s: GameState, p: Player, icons: readonly string[]): number {
  let n = 0;
  for (const id of rules(s).buildingIds) if (icons.includes(bdef(s, id).icon)) n += p.buildings[id];
  return n;
}

/** What one copy pays when it activates, including landmark boosts. */
function payout(s: GameState, def: BuildingDef, owner: Player): number {
  const e = def.effect;
  const base = e.t === 'gainPer' ? e.amount * iconCount(s, owner, e.per) : e.t === 'gain' || e.t === 'steal' ? e.amount : 0;
  if (s.version === 'v1') return base + ((def.icon === 'bread' || def.icon === 'cup') && hasLandmark(owner, 'market') ? 1 : 0);
  const boost = BOOSTS[def.icon];
  return base + (boost && anyoneHas(s, boost) ? 1 : 0);
}

/** Seats in payout order for taverns: walking backwards (counter-clockwise) from the roller. */
function rivalsBackwards(s: GameState, rollerIdx: number): Player[] {
  const out: Player[] = [];
  const n = s.players.length;
  for (let k = 1; k < n; k++) out.push(s.players[(rollerIdx - k + n) % n]);
  return out;
}

const fires = (def: BuildingDef, owner: Player, sum: number) => def.rolls.includes(sum) && owner.buildings[def.id] > 0;

/** Moves up to `amount` coins from `from` to `to`, never more than `from` has. */
function take(card: CardId, from: Player, to: Player, amount: number): GameEvent[] {
  const n = Math.min(amount, from.coins);
  if (n <= 0) return [];
  from.coins -= n;
  to.coins += n;
  return [{ t: 'income', card, from: from.id, to: to.id, amount: n }];
}

function fromBank(card: CardId, to: Player, amount: number): GameEvent[] {
  if (amount <= 0) return [];
  to.coins += amount;
  return [{ t: 'income', card, from: 'bank', to: to.id, amount }];
}

/**
 * Mutates `s` (a private clone). Resolves red, then blue and green, then purple, then (Version 2) ongoing landmarks.
 * Returns the events in order and the grand buildings that wait on the roller's choice.
 */
function resolveIncome(s: GameState, dice: number[]): { events: GameEvent[]; choices: BuildingId[] } {
  const events: GameEvent[] = [];
  const roller = s.players[s.current];
  const sum = sumOf(dice);
  const ids = rules(s).buildingIds;

  for (const owner of rivalsBackwards(s, s.current)) {
    for (const id of ids) {
      const def = bdef(s, id);
      if (def.kind !== 'tavern' || !fires(def, owner, sum)) continue;
      events.push(...take(id, roller, owner, payout(s, def, owner) * owner.buildings[id]));
    }
  }

  for (const owner of s.players) {
    for (const id of ids) {
      const def = bdef(s, id);
      if (!fires(def, owner, sum)) continue;
      if (!(def.kind === 'tide' || (def.kind === 'shop' && owner === roller))) continue;
      events.push(...fromBank(id, owner, payout(s, def, owner) * owner.buildings[id]));
    }
  }

  const choices: BuildingId[] = [];
  for (const id of ids) {
    const def = bdef(s, id);
    if (def.kind !== 'grand' || !fires(def, roller, sum)) continue;
    const e = def.effect;
    // Each copy activates separately; Version 1 allows only one of each.
    for (let k = 0; k < roller.buildings[id]; k++) {
      if (e.t === 'robOne' || e.t === 'swap') {
        choices.push(id);
        continue;
      }
      for (const v of s.players) {
        if (v === roller) continue;
        const amount = e.t === 'taxAll' ? e.amount : e.t === 'halve' ? (v.coins > e.over ? Math.floor(v.coins / 2) : 0) : 0;
        events.push(...take(id, v, roller, amount));
      }
    }
  }

  if (s.version === 'v2') {
    if (sum === 12 && anyoneHas(s, 'lab')) events.push(...fromBank('lab', roller, 8));
    if (isDoubles(dice) && anyoneHas(s, 'chapel')) for (const v of s.players) if (v !== roller) events.push(...take('chapel', v, roller, 2));
    const got = events.some((e) => e.t === 'income' && e.to === roller.id);
    if (dice.length === 2 && !got && anyoneHas(s, 'inn')) events.push(...fromBank('inn', roller, 3));
  }
  return { events, choices };
}

/** Establishments a player could hand over (Business Center, Moving Company). Version 1 keeps grand buildings out of trades. */
export function tradeable(s: GameState, p: Player): BuildingId[] {
  return rules(s).buildingIds.filter((b) => p.buildings[b] > 0 && (s.version === 'v2' || bdef(s, b).kind !== 'grand'));
}

/** Whether a triggered choice card has anything to decide; if not it is skipped silently. */
function choiceOpen(s: GameState, card: BuildingId): boolean {
  const roller = s.players[s.current];
  const rivals = s.players.filter((p) => p !== roller);
  if (bdef(s, card).effect.t === 'robOne') return rivals.some((p) => p.coins > 0);
  return tradeable(s, roller).length > 0 && rivals.some((p) => tradeable(s, p).length > 0);
}

/** The player on the roller's right: the previous seat, since play goes clockwise. */
const rightOf = (s: GameState) => s.players[(s.current - 1 + s.players.length) % s.players.length];

/** Moves to the next pending grand-building choice, then the Moving Company, then building. */
function nextChoice(s: GameState, dice: number[], queue: BuildingId[], bargeDone = false): GameEvent[] {
  const open = queue.filter((c) => choiceOpen(s, c));
  if (open.length) {
    s.phase = { t: 'choose', dice, card: open[0], later: open.slice(1) };
    return [];
  }
  const p = s.players[s.current];
  if (!bargeDone && s.version === 'v2' && isDoubles(dice) && anyoneHas(s, 'barge') && tradeable(s, p).length && s.players.length > 1) {
    s.phase = { t: 'give', dice, to: rightOf(s).id };
    return [];
  }
  s.phase = { t: 'build', dice };
  if (s.version === 'v2' && p.coins === 0) {
    p.coins = 1;
    return [{ t: 'bonus', player: p.id, card: null, amount: 1 }];
  }
  return [];
}

function earn(s: GameState, dice: number[]): GameEvent[] {
  const { events, choices } = resolveIncome(s, dice);
  return [...events, ...nextChoice(s, dice, choices)];
}

function rollDice(n: number, rng: Rng): number[] {
  return Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
}

function settleRoll(s: GameState, dice: number[], reroll: boolean): GameEvent[] {
  const roller = s.players[s.current];
  const events: GameEvent[] = [{ t: 'rolled', player: roller.id, dice, reroll }];
  if (s.version === 'v1' && !reroll && hasLandmark(roller, 'observatory')) {
    s.phase = { t: 'confirm', dice };
    return events;
  }
  return [...events, ...earn(s, dice)];
}

function shuffle<T>(a: T[], rng: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Version 2: reveal from each deck until its row shows five different cards, or the deck runs out. */
function restock(s: GameState) {
  if (s.version !== 'v2') return;
  for (const deck of ['low', 'high'] as Deck[]) {
    const shown = () => rules(s).buildingIds.filter((b) => deckOf(bdef(s, b)) === deck && s.supply[b] > 0).length;
    while (shown() < ROW_SIZE && s.decks[deck].length) s.supply[s.decks[deck].shift()!] += 1;
  }
  while (s.landmarkRow.length < ROW_SIZE && s.decks.landmarks.length) s.landmarkRow.push(s.decks.landmarks.shift()!);
}

/** Whether `card` is on sale right now. */
export function inMarket(s: GameState, card: CardId): boolean {
  if (isLandmark(card)) return s.version === 'v2' ? s.landmarkRow.includes(card) : !!rules(s).landmarks[card];
  return !!rules(s).buildings[card] && s.supply[card] > 0;
}

/** What `p` would pay for `card` now: Version 2 landmarks get dearer with each one you own. */
export function priceOf(s: GameState, p: Player, card: CardId): number {
  if (!isLandmark(card)) return rules(s).buildings[card]?.cost ?? 0;
  const def = rules(s).landmarks[card];
  if (!def) return 0;
  if (s.version === 'v1') return def.costs[0];
  let cost = def.costs[Math.min(p.landmarks.length, 2)];
  if (card === 'rocket' && anyoneHas(s, 'observatory')) cost -= 5;
  if (card !== 'bank' && hasLandmark(p, 'bank')) cost -= 2;
  return Math.max(0, cost);
}

export const hasWon = (s: GameState, p: Player) => p.landmarks.length >= rules(s).goal || hasLandmark(p, 'rocket');

export function canBuild(s: GameState, p: Player, card: CardId): string | null {
  if (isLandmark(card)) {
    if (!rules(s).landmarks[card]) return 'Not in this game';
    if (s.phase.t === 'setup') return 'Only establishments in the opening rounds';
    if (p.landmarks.includes(card)) return 'Already built';
    if (!inMarket(s, card)) return 'Not in the market';
    if (card === 'bank' && (p.landmarks.length > 0 || s.players.some((o) => o !== p && o.landmarks.length === 0))) {
      return 'Only before your first landmark, once every rival has one';
    }
    if (p.coins < priceOf(s, p, card)) return 'Not enough coins';
    return null;
  }
  if (!isBuilding(card) || !rules(s).buildings[card]) return 'Not in this game';
  if (s.supply[card] <= 0) return s.version === 'v2' ? 'Not in the market' : 'Sold out';
  if (s.version === 'v1' && bdef(s, card).kind === 'grand' && p.buildings[card] > 0) return 'Only one of each grand building';
  if (p.coins < priceOf(s, p, card)) return 'Not enough coins';
  return null;
}

/** Version 2 landmarks that act the moment they're built. */
function landmarkNow(s: GameState, me: Player, card: LandmarkId): GameEvent[] {
  const rivals = s.players.filter((p) => p !== me);
  const per = (icon: string) => (v: Player) => iconCount(s, v, [icon]);
  const each = (amount: (v: Player) => number) => rivals.flatMap((v) => take(card, v, me, amount(v)));
  switch (card) {
    case 'exhibition':
      return each((v) => (v.coins > 10 ? Math.floor(v.coins / 2) : 0));
    case 'bistro':
      return each(() => 2);
    case 'museum':
      return each((v) => 3 * v.landmarks.length);
    case 'gazette':
      return each(per('bread'));
    case 'customhouse':
      return each(per('cup'));
    case 'lighthouse':
      s.bonusTurn = true;
      return [];
    case 'townhall': {
      const total = s.players.reduce((a, p) => a + p.coins, 0);
      const share = Math.ceil(total / s.players.length);
      for (const p of s.players) p.coins = share;
      return [{ t: 'pooled', player: me.id, coins: Object.fromEntries(s.players.map((p) => [p.id, p.coins])) }];
    }
    default:
      return [];
  }
}

function endTurn(s: GameState, dice: number[]): GameEvent[] {
  const p = s.players[s.current];
  if (hasWon(s, p)) {
    s.phase = { t: 'over', winner: p.id };
    return [{ t: 'won', player: p.id }];
  }
  s.phase = { t: 'roll' };
  const doublesAgain = isDoubles(dice) && (s.version === 'v1' ? hasLandmark(p, 'windmill') : anyoneHas(s, 'carousel'));
  const again = s.bonusTurn || doublesAgain;
  s.bonusTurn = false;
  if (again) return [{ t: 'extraTurn', player: p.id }];
  s.current = (s.current + 1) % s.players.length;
  s.turn++;
  return [{ t: 'turn', player: s.players[s.current].id }];
}

/** Version 2's opening rounds: move to the next player, and after the third round start the first real turn. */
function nextSetup(s: GameState): GameEvent[] {
  const ph = s.phase;
  if (ph.t !== 'setup') return [];
  const n = s.players.length;
  let { round, step } = ph;
  step++;
  if (step >= n) {
    step = 0;
    round++;
  }
  if (round > SETUP_ROUNDS) {
    s.current = s.first;
    s.phase = { t: 'roll' };
    s.turn = 1;
    return [{ t: 'turn', player: s.players[s.current].id }];
  }
  s.current = (s.first + step) % n;
  s.phase = { t: 'setup', round, step };
  return [{ t: 'turn', player: s.players[s.current].id }];
}

function buy(s: GameState, me: Player, card: CardId, cost: number) {
  me.coins -= cost;
  if (isLandmark(card)) {
    me.landmarks.push(card);
    s.landmarkRow = s.landmarkRow.filter((l) => l !== card);
  } else {
    me.buildings[card] += 1;
    s.supply[card] -= 1;
  }
  restock(s);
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
    case 'version': {
      if (ph.t !== 'lobby') return fail('Game already started');
      if (actor !== s.hostId) return fail('Only the host can change the rules');
      if (!RULESETS[action.version]) return fail('Unknown version');
      if (s.players.length > RULESETS[action.version].maxPlayers) return fail(`Only ${RULESETS[action.version].maxPlayers} players in that version`);
      s.version = action.version;
      return done([{ t: 'version' }]);
    }
    case 'start': {
      if (ph.t !== 'lobby') return fail('Game already started');
      if (actor !== s.hostId) return fail('Only the host can start');
      if (s.players.length < 2) return fail('Need at least 2 players');
      s.players = s.players
        .sort((a, b) => a.seat - b.seat)
        .map((p) => ({ ...freshPlayer(p.id, p.name, p.seat, p.isBot, s), connected: p.connected }));
      s.supply = zeroes();
      s.decks = { low: [], high: [], landmarks: [] };
      s.landmarkRow = [];
      s.bonusTurn = false;
      const r = rules(s);
      if (s.version === 'v2') {
        for (const id of r.buildingIds) {
          const d = bdef(s, id);
          for (let k = 0; k < d.copies; k++) s.decks[deckOf(d)].push(id);
        }
        shuffle(s.decks.low, rng);
        shuffle(s.decks.high, rng);
        s.decks.landmarks = shuffle([...r.landmarkIds], rng);
        restock(s);
      } else {
        for (const id of r.buildingIds) s.supply[id] = bdef(s, id).copies;
      }
      s.first = s.current = Math.floor(rng() * s.players.length);
      s.turn = s.version === 'v2' ? 0 : 1;
      s.phase = s.version === 'v2' ? { t: 'setup', round: 1, step: 0 } : { t: 'roll' };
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
      const fresh = newGame(s.version);
      fresh.hostId = s.hostId;
      fresh.players = s.players;
      fresh.seq = s.seq;
      return apply(fresh, actor, { t: 'start' }, rng);
    }
  }

  if (s.players[s.current] !== me) return fail('Not your turn');

  if (ph.t === 'setup') {
    if (action.t === 'pass') return done([{ t: 'passed', player: me.id }, ...nextSetup(s)]);
    if (action.t !== 'build') return fail('Build an establishment or pass');
    if (!isBuilding(action.card)) return fail('Only establishments in the opening rounds');
    const why = canBuild(s, me, action.card);
    if (why) return fail(why);
    const cost = priceOf(s, me, action.card);
    buy(s, me, action.card, cost);
    return done([{ t: 'built', player: me.id, card: action.card, cost }, ...nextSetup(s)]);
  }

  switch (action.t) {
    case 'roll': {
      if (ph.t !== 'roll') return fail('Not time to roll');
      if (!diceAllowed(s, me).includes(action.dice)) return fail('Build the Radio Tower to roll two dice');
      return done(settleRoll(s, rollDice(action.dice, rng), false));
    }
    case 'reroll': {
      if (ph.t !== 'confirm') return fail('No reroll left');
      return done(settleRoll(s, rollDice(ph.dice.length, rng), true));
    }
    case 'keep': {
      if (ph.t !== 'confirm') return fail('Nothing to keep');
      return done(earn(s, ph.dice));
    }
    case 'rob': {
      if (ph.t !== 'choose') return fail('Nothing to take');
      const effect = bdef(s, ph.card).effect;
      if (effect.t !== 'robOne') return fail('Nothing to take');
      const victim = s.players.find((p) => p.id === action.target);
      if (!victim || victim === me) return fail('Pick a rival');
      return done([...take(ph.card, victim, me, effect.amount), ...nextChoice(s, ph.dice, ph.later)]);
    }
    case 'swap': {
      if (ph.t !== 'choose' || bdef(s, ph.card).effect.t !== 'swap') return fail('Nothing to swap');
      const rival = s.players.find((p) => p.id === action.target);
      if (!rival || rival === me) return fail('Pick a rival');
      if (!tradeable(s, me).includes(action.give)) return fail('You don’t have that building to give');
      if (!tradeable(s, rival).includes(action.take)) return fail(`${rival.name} doesn’t have that building`);
      me.buildings[action.give] -= 1;
      rival.buildings[action.give] += 1;
      rival.buildings[action.take] -= 1;
      me.buildings[action.take] += 1;
      const ev: GameEvent = { t: 'swapped', player: me.id, target: rival.id, gave: action.give, took: action.take };
      return done([ev, ...nextChoice(s, ph.dice, ph.later)]);
    }
    case 'give': {
      if (ph.t !== 'give') return fail('Nothing to give');
      const to = s.players.find((p) => p.id === ph.to)!;
      if (!tradeable(s, me).includes(action.card)) return fail('You don’t have that building');
      me.buildings[action.card] -= 1;
      to.buildings[action.card] += 1;
      const ev: GameEvent = { t: 'gave', player: me.id, to: to.id, card: action.card };
      return done([ev, ...nextChoice(s, ph.dice, [], true)]);
    }
    case 'skip': {
      if (ph.t !== 'choose') return fail('Nothing to skip');
      if (bdef(s, ph.card).effect.t === 'robOne') return fail('You must pick a rival');
      const ev: GameEvent = { t: 'skipped', player: me.id, card: ph.card };
      return done([ev, ...nextChoice(s, ph.dice, ph.later)]);
    }
    case 'build': {
      if (ph.t !== 'build') return fail('Not time to build');
      const why = canBuild(s, me, action.card);
      if (why) return fail(why);
      const cost = priceOf(s, me, action.card);
      buy(s, me, action.card, cost);
      const events: GameEvent[] = [{ t: 'built', player: me.id, card: action.card, cost }];
      if (s.version === 'v2' && isLandmark(action.card)) events.push(...landmarkNow(s, me, action.card));
      return done([...events, ...endTurn(s, ph.dice)]);
    }
    case 'pass': {
      if (ph.t !== 'build') return fail('Not time to pass');
      const events: GameEvent[] = [{ t: 'passed', player: me.id }];
      if (s.version === 'v2' && anyoneHas(s, 'ferry')) {
        me.coins += 5;
        events.push({ t: 'bonus', player: me.id, card: 'ferry', amount: 5 });
      }
      return done([...events, ...endTurn(s, ph.dice)]);
    }
  }
  return fail('Not allowed now');
}

/** Coins each player would gain or lose if the current roller's dice came to `sum` (as one die, or two non-doubles). */
export function previewIncome(s: GameState, sum: number): Record<PlayerId, number> {
  const before = Object.fromEntries(s.players.map((p) => [p.id, p.coins]));
  const sim = structuredClone(s);
  const dice = sum <= 6 ? [sum] : [Math.min(6, sum - 1), sum - Math.min(6, sum - 1)];
  if (dice.length === 2 && dice[0] === dice[1]) dice.splice(0, 2, dice[0] + 1, dice[1] - 1);
  resolveIncome(sim, dice);
  return Object.fromEntries(sim.players.map((p) => [p.id, p.coins - before[p.id]]));
}

