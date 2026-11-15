import type { GameEvent } from './game';

/** Animation budget in ms per event. The client plays events with these durations; the server waits this long before a bot acts. */
export const EVENT_MS: Record<GameEvent['t'], number> = {
  joined: 300,
  left: 200,
  started: 900,
  rolled: 1200,
  income: 650,
  driftwood: 500,
  built: 900,
  passed: 250,
  extraTurn: 700,
  turn: 600,
  won: 2500,
};

export const playbackMs = (events: GameEvent[]) => events.reduce((ms, e) => ms + EVENT_MS[e.t], 0);

export const BOT_THINK_MS = 650;
export const AWAY_AUTOPLAY_MS = 20_000;
export const IDLE_AUTOPLAY_MS = 90_000;
export const LOBBY_DROP_MS = 30_000;
