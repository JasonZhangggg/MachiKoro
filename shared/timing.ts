import type { GameEvent } from './game';

/** Animation budget in ms per event. The client plays events with these durations; the server waits this long before a bot acts. */
export const EVENT_MS: Record<GameEvent['t'], number> = {
  joined: 300,
  left: 200,
  version: 0,
  started: 900,
  rolled: 1200,
  income: 1250,
  bonus: 1000,
  pooled: 1400,
  swapped: 1600,
  gave: 1400,
  skipped: 250,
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
/** The server drops nudges closer together than this from one sender. */
export const NUDGE_COOLDOWN_MS = 420;
/** The client fires at most this often; presses in between queue one more, so mashing keeps a steady beat. */
export const NUDGE_EVERY_MS = 500;
/** Nudges closer together than this count as one streak: the combo and the pitch keep climbing. */
export const NUDGE_STREAK_MS = 2600;
