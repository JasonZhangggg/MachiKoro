import type { Action, GameEvent, GameState, PlayerId } from './game';

export type ClientMsg =
  | { t: 'hello'; name: string; token: string }
  | { t: 'act'; action: Action; nonce: number }
  | { t: 'nudge' }
  | { t: 'ping'; at: number };

export type ServerMsg =
  | { t: 'welcome'; you: PlayerId | null; state: GameState }
  | { t: 'update'; state: GameState; events: GameEvent[]; actor: PlayerId | null }
  | { t: 'reject'; nonce: number; error: string }
  | { t: 'nudge'; from: PlayerId; to: PlayerId }
  | { t: 'pong'; at: number };

export const ROOM_CODE = /^[A-Z]{4}$/;
