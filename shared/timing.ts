import type { GameEvent } from './game';

/** Animation budget in ms per event. The client plays events with these durations; the server waits this long before a bot acts. */
export const EVENT_MS: Record<GameEvent['t'], number> = {
  joined: 300,
  left: 200,
  started: 900,
  rolled: 1200,
  income: 900,
  driftwood: 500,
  built: 1400,
  passed: 250,
  extraTurn: 700,
  turn: 600,
  won: 7000,
};

/** Extra time for coins taken from another player: the camera pulls back so both islands are in view first. */
export const STEAL_LEAD_MS = 450;

export const eventMs = (e: GameEvent) => EVENT_MS[e.t] + (e.t === 'income' && e.from !== 'bank' ? STEAL_LEAD_MS : 0);

export const playbackMs = (events: GameEvent[]) => events.reduce((ms, e) => ms + eventMs(e), 0);

export const BOT_THINK_MS = 650;
export const AWAY_AUTOPLAY_MS = 20_000;
export const IDLE_AUTOPLAY_MS = 90_000;
export const LOBBY_DROP_MS = 30_000;
export const NUDGE_COOLDOWN_MS = 8_000;
