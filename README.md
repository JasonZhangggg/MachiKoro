# Harborlight

A multiplayer 3D dice-and-building game for 2 to 5 players. Each player grows a harbor town on their own island and races to build landmarks. Live at https://harborlight.jasonxyz.workers.dev.

## Rules

The host picks the rules in the lobby:

- **Version 1 (classic), 2–4 players.** Everyone starts with a Wheat Field, a Bakery and 3 coins. Every establishment is for sale. You roll one die until you build the Radio Tower, and the first to build all four landmarks (Radio Tower, Shopping Mall, Farmers Market, Observatory) wins.
- **Version 2, 2–5 players.** Everyone starts with 5 coins and nothing built, then plays three opening build rounds. The market shows three rows of five different cards: establishments for rolls 1–6, for rolls 7–12, and landmarks. You may roll one or two dice from the first turn. Landmarks get dearer with each one you own (for example 10 / 14 / 22). Some act once when built, others last all game, and many help everyone. The first to build three landmarks wins, or whoever builds the Launch Pad. A player with no coins takes 1 before building.

In both versions taverns pay first, counter-clockwise from the roller, then tide buildings and shops, then grand buildings (then, in Version 2, ongoing landmarks). Nobody ever pays more than they have. `shared/cards.ts` holds both card tables.

## How it fits together

- `shared/` holds the game itself. `cards.ts` holds both versions' card tables over one shared set of card ids, `game.ts` is a pure rules reducer (`apply(state, actor, action, rng)` returns the next state plus events), and `bot.ts` is the bot policy. `timing.ts` sets how long each event animates, which both sides read.
- `worker/room.ts` is one Durable Object per four-letter room code. It owns the authoritative state, talks to browsers over hibernating WebSockets, and uses alarms to move bots once animations finish and to auto-play humans who disconnect for 20 seconds.
- `client/` is Three.js with a plain DOM overlay. `game.ts` keeps the server state and a separate display copy that playback changes event by event, so coin counters tick as coins land. Rolls and builds animate on click and roll back if the server rejects them.

## Commands

```bash
npm install
```

```bash
npm test
```

```bash
npm run dev
```

`npm run dev` builds the client and serves everything with `wrangler dev` on port 8787. With that running, `npm run smoke` checks the multiplayer protocol and `node scripts/e2e.mjs` drives real browsers through a full game (set `BASE` to target another URL).

```bash
npm run deploy
```

## Why the client is embedded in the Worker

`npm run build` writes `dist/` and then `scripts/embed-assets.mjs` turns it into `worker/assets.gen.ts`, which the Worker serves with immutable caching for hashed files. This replaced Workers static assets because the cloud session that deployed it could not authenticate asset uploads. From a normal machine you can switch back by restoring an `assets` block in `wrangler.jsonc` and dropping the embed step.
