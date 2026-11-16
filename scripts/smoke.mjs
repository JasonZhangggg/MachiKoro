const BASE = process.env.BASE ?? 'ws://localhost:8787';
let code = process.argv[2] ?? Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');

function client(name, token) {
  const ws = new WebSocket(`${BASE}/ws/${code}`);
  const c = { ws, you: undefined, state: null, rejects: [], updates: 0, waiters: [] };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') { c.you = m.you; c.state = m.state; }
    if (m.t === 'update') { c.state = m.state; c.updates++; }
    if (m.t === 'reject') c.rejects.push(m.error);
    for (const w of c.waiters.splice(0)) w();
  };
  c.open = new Promise((r) => (ws.onopen = r)).then(() => ws.send(JSON.stringify({ t: 'hello', name, token })));
  c.act = (action) => ws.send(JSON.stringify({ t: 'act', action, nonce: Date.now() }));
  c.until = async (pred, ms = 15000) => {
    const end = Date.now() + ms;
    while (!pred(c)) {
      if (Date.now() > end) throw new Error(`timeout waiting in ${name}: phase=${c.state?.phase.t} cur=${c.state?.players[c.state.current]?.name} rejects=${JSON.stringify(c.rejects)} others=${JSON.stringify(humansDebug())}`);
      await new Promise((r) => { c.waiters.push(r); setTimeout(r, 200); });
    }
  };
  return c;
}

const humansDebug = () => (globalThis.__humans ?? []).map((h) => ({ you: h.you, rejects: h.rejects, seq: h.state?.seq }));
const assert = (cond, msg) => { if (!cond) { console.error('FAIL', msg); process.exit(1); } console.log('ok', msg); };

const a = client('Ana', 'token-ana-123456');
await a.open; await a.until((c) => c.you !== undefined);
assert(a.you && a.state.hostId === a.you, 'first joiner is host');

const b = client('Ben', 'token-ben-123456');
await b.open; await b.until((c) => c.you !== undefined);
await a.until((c) => c.state.players.length === 2);
assert(true, 'host sees second player join');

a.act({ t: 'addBot' });
await a.until((c) => c.state.players.length === 3);
assert(a.state.players.some((p) => p.isBot), 'bot added');

b.act({ t: 'start' });
await b.until((c) => c.rejects.length > 0);
assert(b.rejects[0] === 'Only the host can start', 'non-host start rejected');

a.act({ t: 'start' });
await a.until((c) => c.state.phase.t !== 'lobby');
assert(true, 'game started');

const late = client('Late', 'token-late-12345');
await late.open; await late.until((c) => c.you !== undefined);
assert(late.you === null, 'late joiner spectates');
late.ws.close();

const humans = [a, b];
globalThis.__humans = humans;
const seen = new Set();
let botTurns = 0;
const t0 = Date.now();
while (seen.size < 3 || botTurns < 2) {
  if (Date.now() - t0 > 60000) throw new Error('game did not advance');
  const s = a.state;
  const cur = s.players[s.current];
  seen.add(cur.id);
  const me = humans.find((h) => h.you === cur.id);
  const before = s.seq;
  if (me) {
    const rival = s.players.find((p) => p.id !== cur.id);
    const act = s.phase.t === 'setup' ? { t: 'pass' }
      : s.phase.t === 'give' ? { t: 'give', card: Object.keys(s.players[s.current].buildings).find((b) => s.players[s.current].buildings[b] > 0) }
      : s.phase.t === 'roll' ? { t: 'roll', dice: 1 }
      : s.phase.t === 'confirm' ? { t: 'keep' }
      : s.phase.t === 'choose' ? (s.phase.card === 'customs' ? { t: 'rob', target: rival.id } : { t: 'skip' })
      : { t: 'pass' };
    me.act(act);
  } else botTurns += s.phase.t === 'roll' ? 1 : 0;
  await a.until((c) => c.state.seq > before);
}
assert(true, `turns rotated through all players including ${botTurns} bot actions`);

const bId = b.you;
b.ws.close();
await a.until((c) => c.state.players.find((p) => p.id === bId)?.connected === false);
assert(true, 'disconnect visible to others');
const b2 = client('Ben', 'token-ben-123456');
await b2.open; await b2.until((c) => c.you !== undefined);
assert(b2.you === bId, 'reconnect with token restores seat');
await a.until((c) => c.state.players.find((p) => p.id === bId)?.connected === true);
assert(true, 'reconnect visible to others');
code = code.slice(0, 3) + (code[3] === 'Z' ? 'A' : String.fromCharCode(code.charCodeAt(3) + 1));
const host = client('Host', 'token-host-kick-1');
await host.open; await host.until((c) => c.you !== undefined);
const kicked = client('Kicked', 'token-kicked-12345');
await kicked.open; await kicked.until((c) => c.you !== undefined);
const kickedId = kicked.you;
host.act({ t: 'kick', player: kickedId });
await kicked.until((c) => c.you === null);
await host.until((c) => !c.state.players.some((p) => p.id === kickedId));
assert(true, 'kicked player is removed and told they are spectating');
kicked.ws.close();
const again = client('Kicked', 'token-kicked-12345');
await again.open; await again.until((c) => c.you !== undefined);
assert(again.you === null && again.state.players.length === 1, 'kicked player cannot rejoin by reconnecting');
console.log('SMOKE PASS', code);
process.exit(0);
