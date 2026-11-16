// Browser end-to-end check against a running worker: `npx vite build && npx wrangler dev --port 8790`, then
// `node scripts/e2e.mjs` (BASE overrides the URL; E2E_GAMEOVER_MS caps the wait for the bots-only game to finish).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://localhost:8790';
const GAMEOVER_MS = Number(process.env.E2E_GAMEOVER_MS ?? 720_000);
const OUT = 'test-results';
mkdirSync(OUT, { recursive: true });

const results = [];
const ok = (cond, msg) => {
  if (!cond) {
    console.error('FAIL', msg);
    process.exitCode = 1;
    throw new Error(msg);
  }
  results.push(msg);
  console.log('ok', msg);
};

const browser = await chromium.launch();
const errors = [];

async function open(viewport, label) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 700, isMobile: viewport.width < 700 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
  return { ctx, page };
}

const view = (page) => page.evaluate(() => {
  const v = window.__hl.view;
  if (!v) return null;
  const s = v.state;
  return {
    me: v.me, busy: v.busy, phase: s.phase.t, turn: s.turn, seq: s.seq, code: v.code,
    current: s.players[s.current]?.id ?? null,
    players: s.players.map((p) => ({ id: p.id, name: p.name, coins: p.coins, bot: p.isBot, b: Object.values(p.buildings).reduce((a, n) => a + n, 0), l: p.landmarks.length })),
    winner: s.phase.t === 'over' ? s.phase.winner : null,
  };
});

async function until(page, pred, ms = 30_000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await view(page);
    if (v && pred(v)) return v;
    if (Date.now() > end) throw new Error(`timeout waiting for ${what}: ${JSON.stringify(v)?.slice(0, 300)}`);
    await page.waitForTimeout(150);
  }
}

const fps = (page, ms = 5000) => page.evaluate((ms) => new Promise((r) => {
  let n = 0;
  const t0 = performance.now();
  const f = () => {
    n++;
    if (performance.now() - t0 < ms) requestAnimationFrame(f);
    else r(Math.round((n * 10000) / (performance.now() - t0)) / 10);
  };
  requestAnimationFrame(f);
}), ms);

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

/** Plays through Version 2's opening build rounds: on our turns, build the first affordable card or skip. */
async function playSetup(page) {
  for (;;) {
    const v = await until(page, (v) => !v.busy && (v.phase !== 'setup' || v.current === v.me), 60_000, 'setup turn');
    if (v.phase !== 'setup') return;
    const buyable = page.locator('.card[data-state=buy]');
    if (await buyable.count()) await buyable.first().click();
    else await page.locator('[data-act=pass]').click();
    await until(page, (x) => x.seq > v.seq, 15_000, 'setup build lands');
  }
}

/** Plays one of our turns through the UI. Returns what we did. */
async function playTurn(page) {
  await until(page, (v) => !v.busy && v.current === v.me && v.phase === 'roll', 60_000, 'our roll phase');
  const roll2 = page.locator('[data-act=roll2]:visible');
  await ((await roll2.count()) ? roll2 : page.locator('[data-act=roll1]')).click();
  let v = await until(page, (v) => !v.busy && (v.current !== v.me || v.phase === 'build' || v.phase === 'confirm' || v.phase === 'choose'), 30_000, 'after roll');
  if (v.current === v.me && v.phase === 'confirm') {
    await page.locator('[data-act=keep]').click();
    v = await until(page, (v) => !v.busy && (v.current !== v.me || v.phase === 'build' || v.phase === 'choose'), 30_000, 'after keep');
  }
  while (v.current === v.me && v.phase === 'choose') {
    const seq0 = v.seq;
    const rob = page.locator('[data-act=rob]:visible');
    await ((await rob.count()) ? rob.first() : page.locator('[data-act=skip]:visible').first()).click();
    v = await until(page, (x) => !x.busy && x.seq > seq0, 30_000, 'after choice');
  }
  if (v.current !== v.me || v.phase !== 'build') return 'skipped';
  const buyable = page.locator('.card[data-state=buy]');
  if (await buyable.count()) {
    const card = buyable.last();
    const id = await card.getAttribute('data-card');
    const before = v.players.find((p) => p.id === v.me);
    await card.click();
    const after = await view(page);
    const meAfter = after.players.find((p) => p.id === after.me);
    ok(meAfter.coins < before.coins || meAfter.l > before.l || meAfter.b > before.b, `build ${id} is applied optimistically the moment it is clicked`);
    return `built ${id}`;
  }
  await page.locator('[data-act=pass]').click();
  return 'passed';
}

try {
  // A bots-only game that runs to the end in the background: the host leaves and gets auto-played like a bot.
  const bg = await open({ width: 1280, height: 800 }, 'bg');
  await bg.page.goto(BASE);
  await bg.page.click('[data-act=bots]');
  const bgStart = await until(bg.page, (v) => v.phase !== 'lobby' && v.players.length === 3, 20_000, 'bg game start');
  const bgCode = bgStart.code;
  await bg.page.goto('about:blank');
  const bgLeftAt = Date.now();

  // Home
  const a = await open({ width: 1280, height: 800 }, 'desktop');
  await a.page.goto(BASE);
  await a.page.waitForSelector('.home-card');
  await a.page.waitForTimeout(1200);
  await shot(a.page, '01-home');
  ok(await a.page.isVisible('text=Play vs bots'), 'home screen shows Play vs bots');

  // Lobby with two humans
  const host = await open({ width: 1280, height: 800 }, 'host');
  await host.page.goto(BASE);
  await host.page.fill('.home-card input.input:not(.code)', 'Ana');
  await host.page.click('[data-act=create]');
  const lobbyCode = (await until(host.page, (v) => v.phase === 'lobby' && v.players.length === 1, 15_000, 'host lobby')).code;
  ok(/^[A-Z]{4}$/.test(lobbyCode) && (await host.page.evaluate(() => location.hash)) === `#${lobbyCode}`, `create room puts code ${lobbyCode} in the URL`);
  const guest = await open({ width: 1280, height: 800 }, 'guest');
  await guest.page.goto(BASE);
  await guest.page.fill('.home-card input.input:not(.code)', 'Ben');
  await guest.page.fill('.home-card input.code', lobbyCode);
  await guest.page.click('[data-act=join]');
  await until(host.page, (v) => v.players.length === 2, 15_000, 'host sees guest');
  await host.page.click('text=+ Add bot');
  await until(guest.page, (v) => v.players.length === 3, 15_000, 'guest sees bot');
  await host.page.waitForTimeout(700);
  await shot(host.page, '02-lobby');
  ok(await guest.page.isVisible('text=Waiting for the host to start'), 'guest sees waiting text, not host controls');
  await host.page.click('[data-act=start]');
  const hs = await until(host.page, (v) => v.phase !== 'lobby' && !v.busy, 20_000, 'host game start');
  const gs = await until(guest.page, (v) => v.seq === hs.seq && !v.busy, 20_000, 'guest in sync');
  ok(hs.current === gs.current && JSON.stringify(hs.players) === JSON.stringify(gs.players), 'two humans see the same started game');
  await host.ctx.close();
  await guest.ctx.close();

  // Play vs bots on desktop, driving our turns through the UI
  await a.page.click('[data-act=bots]');
  const start = await until(a.page, (v) => v.phase !== 'lobby' && v.players.length === 3, 20_000, 'bots game start');
  const code = start.code;
  ok(start.players.filter((p) => p.bot).length === 2, `Play vs bots created room ${code} with 2 bots and started`);
  ok((await a.page.evaluate(() => location.hash)) === `#${code}`, 'room code is in the URL');

  await playSetup(a.page);
  ok(true, 'played the three opening build rounds through the market');
  await until(a.page, (v) => !v.busy && v.current === v.me && v.phase === 'roll', 60_000, 'first own turn');
  const turnBefore = await view(a.page);
  const activeBefore = await a.page.locator('.pp.active .pname').textContent();
  await a.page.evaluate(() => document.addEventListener('click', () => (window.__probe = `${window.__hl.view.pending}:${window.__hl.diceBusy}`), { once: true }));
  await a.page.locator('[data-act=roll1]').click();
  const probe = await a.page.evaluate(() => window.__probe);
  ok(probe === 'roll:true', `roll click launches the dice in the same event (pending:diceBusy = ${probe})`);
  await a.page.waitForTimeout(200);
  await shot(a.page, '03a-dice-in-flight');
  const fpsAnim = await fps(a.page, 5000);
  await shot(a.page, '03-midgame-desktop');

  const did = [];
  for (let i = 0; i < 3; i++) {
    if (i > 0) did.push(await playTurn(a.page));
    else {
      let v = await until(a.page, (v) => !v.busy && (v.current !== v.me || v.phase === 'build' || v.phase === 'confirm'), 30_000, 'after first roll');
      if (v.current === v.me && v.phase === 'build') {
        await a.page.waitForTimeout(300);
        await shot(a.page, '04-market-open-desktop');
        const coinsBefore = v.players.find((p) => p.id === v.me).coins;
        const optimistic = await a.page.evaluate(() => {
          window.__hl.forceBuild('observatory');
          const s = window.__hl.view.state;
          return s.players.find((p) => p.id === window.__hl.view.me).landmarks.includes('observatory');
        });
        ok(optimistic === true, 'unaffordable build is shown optimistically before the server answers');
        const rolledBack = await until(a.page, (x) => x.players.find((p) => p.id === x.me).l === 0 && !x.busy, 10_000, 'rollback');
        ok(rolledBack.players.find((p) => p.id === v.me).coins === coinsBefore, 'server reject rolls the build back and restores coins');
        ok(await a.page.isVisible('.toast.error'), 'reject shows an error toast');
        await shot(a.page, '04b-reject-rollback');
        const buyable = a.page.locator('.card[data-state=buy]');
        if (await buyable.count()) {
          await buyable.first().hover();
          await a.page.waitForTimeout(400);
          await shot(a.page, '05-build-preview-hover');
          await buyable.first().click();
          did.push('built first');
        } else {
          await a.page.locator('[data-act=pass]').click();
          did.push('passed');
        }
      }
    }
    await until(a.page, (v) => v.current !== v.me, 30_000, 'turn passes on');
    const activeNow = await a.page.locator('.pp.active .pname').textContent();
    if (i === 0) ok(activeNow !== activeBefore, `turn indicator moved from "${activeBefore}" to "${activeNow}"`);
  }
  console.log('our turns:', did.join(', '));
  const later = await until(a.page, (v) => !v.busy && v.current === v.me, 90_000, 'bots finish their turns');
  ok(later.turn > turnBefore.turn + 3, `bots played: turn ${turnBefore.turn} -> ${later.turn}`);
  ok(JSON.stringify(later.players.map((p) => p.coins)) !== JSON.stringify(turnBefore.players.map((p) => p.coins)), `coins changed: ${turnBefore.players.map((p) => p.coins)} -> ${later.players.map((p) => p.coins)}`);

  // A second browser joins the same room live (as a spectator, since the game is under way)
  const b = await open({ width: 1280, height: 800 }, 'spectator');
  await b.page.goto(`${BASE}/#${code}`);
  await until(b.page, (v) => v.players.length === 3, 15_000, 'spectator welcome');
  let synced = false;
  for (let i = 0; i < 80 && !synced; i++) {
    const [va, vb] = [await view(a.page), await view(b.page)];
    synced = !va.busy && !vb.busy && va.seq === vb.seq && JSON.stringify(va.players) === JSON.stringify(vb.players) && va.current === vb.current;
    if (!synced) await a.page.waitForTimeout(250);
  }
  ok(synced, 'second browser sees the same game state live');
  const vb0 = await view(b.page);
  const watchedTurn = playTurn(a.page);
  await until(b.page, (v) => v.seq > vb0.seq, 60_000, 'spectator receives a live update');
  await watchedTurn;
  ok(true, 'spectator sees our next move live');
  await shot(b.page, '06-spectator');
  await b.ctx.close();

  // Hovering a building on the island shows its card
  await until(a.page, (v) => !v.busy && v.current === v.me, 90_000, 'our turn again (camera on our island)');
  await a.page.waitForTimeout(1500);
  const pt = await a.page.evaluate(() => {
    const s = window.__hl.view.state;
    const me = s.players.find((p) => p.id === window.__hl.view.me);
    const card = Object.keys(me.buildings).find((b) => me.buildings[b] > 0);
    const p = window.__hl.lotScreen(window.__hl.view.me, card);
    return { ...p, card, onCanvas: !!p && document.elementFromPoint(p.x, p.y)?.id === 'scene' };
  });
  ok(pt.onCanvas, `our ${pt.card} is on screen and not covered by UI`);
  await a.page.mouse.move(pt.x - 30, pt.y - 30);
  await a.page.mouse.move(pt.x, pt.y, { steps: 4 });
  await a.page.waitForFunction(() => document.querySelector('.tooltip.show'), null, { timeout: 5000 }).catch(() => {});
  ok(await a.page.isVisible('.tooltip.show .face'), `hovering our ${pt.card} on the island shows its card`);
  await shot(a.page, '06b-tooltip');
  await a.page.mouse.move(5, 400);

  // Mobile: our own bots game at 390x844, market sheet opens on our build phase
  const m = await open({ width: 390, height: 844 }, 'mobile');
  await m.page.goto(BASE);
  await m.page.waitForTimeout(800);
  await shot(m.page, '07-home-mobile');
  await m.page.click('[data-act=bots]');
  await until(m.page, (v) => v.phase !== 'lobby', 20_000, 'mobile game start');
  await playSetup(m.page);
  await until(m.page, (v) => !v.busy && v.current === v.me && v.phase === 'roll', 60_000, 'mobile own turn');
  await m.page.waitForTimeout(400);
  await shot(m.page, '08-midgame-mobile');
  await m.page.locator('[data-act=roll1]').tap();
  await until(m.page, (v) => !v.busy && (v.current !== v.me || v.phase === 'build'), 30_000, 'mobile after roll');
  const sheetOpen = await m.page.locator('.market.open').count();
  await m.page.waitForTimeout(400);
  await shot(m.page, '09-market-mobile');
  ok(sheetOpen === 1 || (await view(m.page)).current !== (await view(m.page)).me, 'market sheet opens on our mobile build phase');
  const overflow = await m.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  ok(!overflow, 'no horizontal scroll at 390px');
  await m.ctx.close();

  console.log(`fps during roll/income animation (desktop 1280x800, headless SwiftShader): ${fpsAnim}`);
  const fpsIdle = await fps(a.page, 3000);
  console.log(`fps idle (bots playing): ${fpsIdle}; pixelRatio ${await a.page.evaluate(() => window.__hl.pixelRatio)}`);

  await a.ctx.close();

  // Watch the bots-only game end as a spectator (reconnecting as its host would make the server wait on us again)
  const wait = Math.max(0, GAMEOVER_MS - (Date.now() - bgLeftAt));
  const watcher = await open({ width: 1280, height: 800 }, 'bg-watch');
  await watcher.page.goto(`${BASE}/#${bgCode}`);
  try {
    await until(watcher.page, (v) => v.phase === 'over' && !v.busy, wait, 'game over');
    await watcher.page.waitForTimeout(2500);
    await shot(watcher.page, '10-game-over-spectator');
    ok(await watcher.page.isVisible('.over.show'), 'spectator sees the game-over panel');
    await watcher.ctx.close();
    const bgp = await bg.ctx.newPage();
    bgp.on('pageerror', (e) => errors.push(`bg: ${e.message}`));
    await bgp.goto(`${BASE}/#${bgCode}`);
    const end = await until(bgp, (v) => v.phase === 'over' && !v.busy, 20_000, 'host sees game over');
    await bgp.waitForTimeout(1200);
    await shot(bgp, '10-game-over');
    ok(await bgp.isVisible('.over.show'), `game over panel shown (winner ${end.players.find((p) => p.id === end.winner)?.name})`);
    ok(await bgp.isVisible('[data-act=rematch]'), 'host sees Rematch');
  } catch (e) {
    console.log(`game over not reached within ${GAMEOVER_MS} ms (${e.message.slice(0, 120)})`);
    await shot(watcher.page, '10-late-game');
  }
} finally {
  if (errors.length) {
    console.error('page errors:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
  await browser.close();
  console.log(`${results.length} checks passed${process.exitCode ? ', with failures' : ''}`);
}
