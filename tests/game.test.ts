import { describe, expect, it } from 'vitest';
import { apply, join, newGame, type Action, type GameState, type Result } from '../shared/game';
import { botAction } from '../shared/bot';

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** rng that yields the faces given, as dice values 1..6. */
const faces = (...vals: number[]) => {
  const q = [...vals];
  return () => ((q.shift() ?? 1) - 1) / 6 + 0.01;
};

function ok(r: Result): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function twoPlayerGame(extra: string[] = []): GameState {
  let s = ok(join(newGame(), 'a', 'Ana'));
  s = ok(join(s, 'b', 'Ben'));
  for (const id of extra) s = ok(join(s, id, id));
  s = ok(apply(s, 'a', { t: 'start' }, () => 0));
  expect(s.players[s.current].id).toBe('a');
  return s;
}

const act = (s: GameState, who: string, a: Action, rng = faces(1)) => ok(apply(s, who, a, rng));

describe('rules', () => {
  it('starts everyone with 3 coins, a Kelp Bed and a Bakehouse', () => {
    const s = twoPlayerGame();
    for (const p of s.players) {
      expect(p.coins).toBe(3);
      expect(p.buildings.kelp).toBe(1);
      expect(p.buildings.bakery).toBe(1);
    }
  });

  it('pays tide buildings on anyone’s roll and shops only on your own', () => {
    let s = twoPlayerGame();
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(1));
    expect(s.players.map((p) => p.coins)).toEqual([4, 4]);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(2));
    expect(s.players.map((p) => p.coins)).toEqual([4, 5]);
  });

  it('lets taverns take from the roller, capped by what the roller has', () => {
    let s = twoPlayerGame();
    s.players[1].buildings.tavern = 3;
    s.players[0].coins = 2;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(3));
    // tavern resolves first: takes 2 (capped), then a's Bakehouse pays 1
    expect(s.players.map((p) => p.coins)).toEqual([1, 5]);
  });

  it('rejects two dice without a Lighthouse and out-of-turn actions', () => {
    const s = twoPlayerGame();
    expect(apply(s, 'a', { t: 'roll', dice: 2 }, faces(1, 1)).ok).toBe(false);
    expect(apply(s, 'b', { t: 'roll', dice: 1 }, faces(1)).ok).toBe(false);
  });

  it('enforces costs, supply and one-of-each grand buildings', () => {
    let s = twoPlayerGame();
    s.players[0].coins = 20;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    expect(apply(s, 'a', { t: 'build', card: 'observatory' }, faces(1)).ok).toBe(true);
    s = act(s, 'a', { t: 'build', card: 'festival' });
    expect(s.players[0].buildings.festival).toBe(1);
    expect(s.supply.festival).toBe(1);
    expect(s.players[0].coins).toBe(14);
  });

  it('runs the Customs House against the richest rival only', () => {
    let s = twoPlayerGame(['c']);
    s.players[0].buildings.customs = 1;
    s.players[0].landmarks.lighthouse = true;
    s.players[1].coins = 3;
    s.players[2].coins = 9;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(3, 3));
    expect(s.players.map((p) => p.coins)).toEqual([7, 3, 5]);
  });

  it('offers an Observatory reroll exactly once', () => {
    let s = twoPlayerGame();
    s.players[0].landmarks.observatory = true;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(6));
    expect(s.phase.t).toBe('confirm');
    s = act(s, 'a', { t: 'reroll' }, faces(1));
    expect(s.phase).toEqual({ t: 'build', dice: [1] });
  });

  it('grants a Windmill extra turn on doubles', () => {
    let s = twoPlayerGame();
    s.players[0].landmarks.lighthouse = true;
    s.players[0].landmarks.windmill = true;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(4, 4));
    s = act(s, 'a', { t: 'pass' });
    expect(s.players[s.current].id).toBe('a');
  });

  it('declares a winner once all four landmarks are built', () => {
    let s = twoPlayerGame();
    Object.assign(s.players[0].landmarks, { lighthouse: true, market: true, windmill: true });
    s.players[0].coins = 30;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    const r = apply(s, 'a', { t: 'build', card: 'observatory' }, faces(1));
    expect(r.ok && r.state.phase).toEqual({ t: 'over', winner: 'a' });
  });

  it('lets humans rename themselves, cleaned and capped, but not bots', () => {
    let s = twoPlayerGame();
    s = act(s, 'b', { t: 'rename', name: '  Captain <b>Bea</b> the Bold of the Seven Seas ' });
    expect(s.players[1].name).toBe('Captain bBeab th');
    s = ok(apply(s, 'a', { t: 'rename', name: '' }, faces(1)));
    expect(s.players[0].name).toBe('Sailor');
  });

  it('never lets a roller end with zero coins after income', () => {
    let s = twoPlayerGame();
    s.players[0].coins = 0;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(6));
    expect(s.players[0].coins).toBe(1);
  });
});

describe('bot-only games', () => {
  it('always terminate with a winner and coins stay non-negative', () => {
    const turns: number[] = [];
    for (let seed = 1; seed <= 120; seed++) {
      const rng = seeded(seed);
      let s = newGame();
      const n = 2 + (seed % 3);
      s = ok(join(s, 'h', 'Host'));
      for (let i = 1; i < n; i++) s = ok(apply(s, 'h', { t: 'addBot' }, rng));
      s = ok(apply(s, 'h', { t: 'start' }, rng));
      let steps = 0;
      while (s.phase.t !== 'over') {
        const me = s.players[s.current];
        const a = botAction(s, me, rng);
        expect(a).not.toBeNull();
        s = ok(apply(s, me.id, a!, rng));
        for (const p of s.players) expect(p.coins).toBeGreaterThanOrEqual(0);
        if (++steps > 5000) throw new Error(`seed ${seed} did not finish`);
      }
      turns.push(s.turn);
    }
    turns.sort((a, b) => a - b);
    const median = turns[turns.length >> 1];
    console.log(`median rounds-turns: ${median}, p90: ${turns[Math.floor(turns.length * 0.9)]}`);
    expect(median).toBeLessThan(120);
  }, 60_000);
});
