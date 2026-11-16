import { DurableObject } from 'cloudflare:workers';
import { isBuilding, isLandmark } from '../shared/cards';
import { botAction } from '../shared/bot';
import { apply, join, leave, newGame, setConnected, upgrade, type Action, type GameState, type PlayerId, type Result } from '../shared/game';
import type { ClientMsg, ServerMsg } from '../shared/protocol';
import { AWAY_AUTOPLAY_MS, BOT_THINK_MS, IDLE_AUTOPLAY_MS, LOBBY_DROP_MS, NUDGE_COOLDOWN_MS, playbackMs } from '../shared/timing';
import type { Env } from './index';

interface Meta {
  tokens: Record<string, PlayerId>;
  /** Tokens of players the host removed; they may watch but not rejoin. */
  banned?: string[];
  awaySince: Record<PlayerId, number>;
  /** When clients finish animating the latest broadcast. */
  readyAt: number;
  lastActionAt: number;
}

interface Attachment {
  token: string;
  you: PlayerId | null;
}

const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

export class Room extends DurableObject<Env> {
  private state: GameState = newGame();
  private meta: Meta = { tokens: {}, awaySince: {}, readyAt: 0, lastActionAt: 0 };
  private lastNudge = new Map<PlayerId, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<GameState>('state');
      this.state = saved ? upgrade(saved) : newGame();
      this.meta = (await ctx.storage.get<Meta>('meta')) ?? this.meta;
    });
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const msg = parseClientMsg(raw);
    if (!msg) return;
    if (msg.t === 'ping') return send(ws, { t: 'pong', at: msg.at });
    if (msg.t === 'hello') return this.hello(ws, msg.name, msg.token);

    const att = ws.deserializeAttachment() as Attachment | null;
    if (msg.t === 'nudge') return this.nudge(att?.you ?? null);
    if (!att?.you) return send(ws, { t: 'reject', nonce: msg.nonce, error: 'You are watching this game' });
    const r = apply(this.state, att.you, msg.action, rng);
    if (!r.ok) return send(ws, { t: 'reject', nonce: msg.nonce, error: r.error });
    const removed = msg.action.t === 'kick' ? this.ban(msg.action.player) : [];
    await this.commit(r, att.you);
    for (const sock of removed) send(sock, { t: 'welcome', you: null, state: this.state });
  }

  /** Pokes the human whose turn it is, at most once per cooldown per sender. */
  private nudge(from: PlayerId | null) {
    const s = this.state;
    const cur = s.players[s.current];
    if (!from || !cur || cur.isBot || cur.id === from) return;
    if (s.phase.t === 'lobby' || s.phase.t === 'over') return;
    const now = Date.now();
    if (now - (this.lastNudge.get(from) ?? 0) < NUDGE_COOLDOWN_MS) return;
    this.lastNudge.set(from, now);
    this.broadcast({ t: 'nudge', from, to: cur.id });
  }

  /** Forgets a removed player's seat tokens and turns their open sockets into spectators. */
  private ban(pid: PlayerId): WebSocket[] {
    const banned = (this.meta.banned ??= []);
    for (const [token, id] of Object.entries(this.meta.tokens)) {
      if (id !== pid) continue;
      delete this.meta.tokens[token];
      banned.push(token);
    }
    const socks = this.ctx.getWebSockets().filter((w) => (w.deserializeAttachment() as Attachment | null)?.you === pid);
    for (const w of socks) w.serializeAttachment({ token: (w.deserializeAttachment() as Attachment).token, you: null } satisfies Attachment);
    return socks;
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropSocket(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.dropSocket(ws);
  }

  async alarm() {
    const now = Date.now();
    const s = this.state;

    if (s.phase.t === 'lobby') {
      for (const p of s.players) {
        const since = this.meta.awaySince[p.id];
        if (!p.isBot && since && now - since >= LOBBY_DROP_MS) {
          const r = leave(this.state, p.id);
          if (r.ok) await this.commit(r, null);
        }
      }
    } else if (s.phase.t !== 'over') {
      const cur = s.players[s.current];
      if (cur && now >= this.autoplayAt() - 50) {
        const action = botAction(s, cur, rng);
        if (action) {
          const r = apply(s, cur.id, action, rng);
          if (r.ok) await this.commit(r, cur.id);
        }
      }
    }

    if (this.ctx.getWebSockets().length === 0 && now - this.meta.lastActionAt > ROOM_TTL_MS) {
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.schedule();
  }

  private async hello(ws: WebSocket, name: string, token: string) {
    let you: PlayerId | null = this.meta.tokens[token] ?? null;
    if (you && !this.state.players.some((p) => p.id === you)) {
      delete this.meta.tokens[token];
      you = null;
    }

    if (you) {
      delete this.meta.awaySince[you];
      this.state = setConnected(this.state, you, true);
      ws.serializeAttachment({ token, you } satisfies Attachment);
      send(ws, { t: 'welcome', you, state: this.state });
      await this.persist();
      this.broadcast({ t: 'update', state: this.state, events: [], actor: null }, ws);
      return;
    }

    const id = crypto.randomUUID().slice(0, 8);
    const r = this.meta.banned?.includes(token) ? null : join(this.state, id, name);
    if (r?.ok) {
      this.meta.tokens[token] = id;
      ws.serializeAttachment({ token, you: id } satisfies Attachment);
      this.state = r.state;
      send(ws, { t: 'welcome', you: id, state: this.state });
      await this.commit(r, id, ws);
      return;
    }
    ws.serializeAttachment({ token, you: null } satisfies Attachment);
    send(ws, { t: 'welcome', you: null, state: this.state });
  }

  private async dropSocket(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment | null;
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    if (!att?.you) return;
    const stillHere = this.ctx.getWebSockets().some((o) => o !== ws && (o.deserializeAttachment() as Attachment | null)?.you === att.you);
    if (stillHere) return;
    this.meta.awaySince[att.you] = Date.now();
    this.state = setConnected(this.state, att.you, false);
    await this.persist();
    this.broadcast({ t: 'update', state: this.state, events: [], actor: null });
    await this.schedule();
  }

  private async commit(r: Extract<Result, { ok: true }>, actor: PlayerId | null, skip?: WebSocket) {
    const now = Date.now();
    this.state = r.state;
    this.meta.lastActionAt = now;
    this.meta.readyAt = now + playbackMs(r.events);
    for (const e of r.events) if (e.t === 'left') delete this.meta.awaySince[e.player];
    await this.persist();
    this.broadcast({ t: 'update', state: this.state, events: r.events, actor }, skip);
    await this.schedule();
  }

  /** When the current player should be moved for them: bots after animations, absent humans after a grace period. */
  private autoplayAt(): number {
    const cur = this.state.players[this.state.current];
    if (!cur) return Infinity;
    const ready = this.meta.readyAt + BOT_THINK_MS;
    if (cur.isBot) return ready;
    if (!cur.connected) return Math.max(ready, (this.meta.awaySince[cur.id] ?? 0) + AWAY_AUTOPLAY_MS);
    return Math.max(ready, this.meta.lastActionAt + IDLE_AUTOPLAY_MS);
  }

  private async schedule() {
    const s = this.state;
    let at = this.meta.lastActionAt + ROOM_TTL_MS;
    if (s.phase.t === 'lobby') {
      for (const p of s.players) {
        const since = this.meta.awaySince[p.id];
        if (since) at = Math.min(at, since + LOBBY_DROP_MS);
      }
    } else if (s.phase.t !== 'over') {
      at = Math.min(at, this.autoplayAt());
    }
    await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 10));
  }

  private async persist() {
    await this.ctx.storage.put({ state: this.state, meta: this.meta });
  }

  private broadcast(msg: ServerMsg, skip?: WebSocket) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip || !ws.deserializeAttachment()) continue;
      try {
        ws.send(data);
      } catch {
        /* socket closing */
      }
    }
  }
}

function send(ws: WebSocket, msg: ServerMsg) {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* socket closing */
  }
}

function parseClientMsg(raw: string | ArrayBuffer): ClientMsg | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  if (o.t === 'ping' && typeof o.at === 'number') return { t: 'ping', at: o.at };
  if (o.t === 'hello' && typeof o.name === 'string' && typeof o.token === 'string' && o.token.length >= 8 && o.token.length <= 64) {
    return { t: 'hello', name: o.name, token: o.token };
  }
  if (o.t === 'nudge') return { t: 'nudge' };
  if (o.t === 'act' && typeof o.nonce === 'number') {
    const action = parseAction(o.action);
    return action ? { t: 'act', action, nonce: o.nonce } : null;
  }
  return null;
}

function parseAction(a: unknown): Action | null {
  if (!a || typeof a !== 'object') return null;
  const o = a as Record<string, unknown>;
  const str = (v: unknown): v is string => typeof v === 'string' && v.length <= 64;
  switch (o.t) {
    case 'addBot':
    case 'start':
    case 'keep':
    case 'reroll':
    case 'skip':
    case 'pass':
    case 'rematch':
      return { t: o.t };
    case 'version':
      return o.version === 'v1' || o.version === 'v2' ? { t: 'version', version: o.version } : null;
    case 'kick':
      return str(o.player) ? { t: 'kick', player: o.player } : null;
    case 'rename':
      return str(o.name) ? { t: 'rename', name: o.name } : null;
    case 'roll':
      return o.dice === 1 || o.dice === 2 ? { t: 'roll', dice: o.dice } : null;
    case 'build':
      return str(o.card) && (isBuilding(o.card) || isLandmark(o.card)) ? { t: 'build', card: o.card } : null;
    case 'rob':
      return str(o.target) ? { t: 'rob', target: o.target } : null;
    case 'swap':
      return str(o.target) && str(o.give) && str(o.take) && isBuilding(o.give) && isBuilding(o.take)
        ? { t: 'swap', target: o.target, give: o.give, take: o.take }
        : null;
    case 'give':
      return str(o.card) && isBuilding(o.card) ? { t: 'give', card: o.card } : null;
    default:
      return null;
  }
}

