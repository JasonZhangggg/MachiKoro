import type { Action, GameEvent, GameState, PlayerId } from '../shared/game';
import type { ClientMsg, ServerMsg } from '../shared/protocol';

export type NetStatus = 'connecting' | 'open' | 'reconnecting';

export interface NetHandlers {
  welcome(you: PlayerId | null, state: GameState): void;
  update(state: GameState, events: GameEvent[], actor: PlayerId | null): void;
  reject(nonce: number, error: string): void;
  status(s: NetStatus): void;
}

function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return value ?? null;
  }
}

export const savedName = () => store('hl:name') ?? '';
export const saveName = (n: string) => store('hl:name', n);

function roomToken(code: string): string {
  const key = `hl:token:${code}`;
  const existing = store(key);
  if (existing && existing.length >= 8) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return store(key, Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')) ?? 'anon-token-0000';
}

export class Connection {
  latency = 0;
  status: NetStatus = 'connecting';
  private ws: WebSocket | null = null;
  private nonce = 1;
  private attempts = 0;
  private closed = false;
  private pingTimer = 0;
  private retryTimer = 0;
  private readonly token: string;

  constructor(readonly code: string, private name: string, private h: NetHandlers) {
    this.token = roomToken(code);
    this.open();
  }

  act(action: Action): number {
    const nonce = this.nonce++;
    this.send({ t: 'act', action, nonce });
    return nonce;
  }

  close() {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    this.ws?.close();
  }

  private send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private setStatus(s: NetStatus) {
    this.status = s;
    this.h.status(s);
  }

  private open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws/${this.code}`);
    this.ws = ws;
    // The room broadcasts to every accepted socket, so updates can arrive before our welcome; the welcome state supersedes them.
    let welcomed = false;
    ws.onopen = () => {
      this.attempts = 0;
      this.send({ t: 'hello', name: this.name, token: this.token });
      this.ping();
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.ping(), 4000);
    };
    ws.onmessage = (ev) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data as string) as ServerMsg;
      } catch {
        return;
      }
      switch (m.t) {
        case 'welcome':
          welcomed = true;
          this.setStatus('open');
          this.h.welcome(m.you, m.state);
          break;
        case 'update':
          if (welcomed) this.h.update(m.state, m.events, m.actor);
          break;
        case 'reject':
          this.h.reject(m.nonce, m.error);
          break;
        case 'pong':
          this.latency = Math.round(performance.now() - m.at);
          break;
      }
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (this.closed || this.ws !== ws) return;
      this.setStatus('reconnecting');
      const delay = Math.min(8000, 400 * 2 ** this.attempts++) * (0.75 + Math.random() * 0.5);
      this.retryTimer = window.setTimeout(() => this.open(), delay);
    };
  }

  private ping() {
    this.send({ t: 'ping', at: performance.now() });
  }
}
