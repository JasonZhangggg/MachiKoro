import { describe, expect, it } from 'vitest';
import { apply, join, newGame, priceOf, type Action, type GameState, type Result } from '../shared/game';
import { botAction } from '../shared/bot';
import { V2, deckOf, type LandmarkId, type Version } from '../shared/cards';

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

/** A started game where player 'a' moves first. Version 2 skips its opening rounds unless `setup` is true. */
function game(version: Version, extra: string[] = [], setup = false): GameState {
  let s = ok(join(newGame(), 'a', 'Ana'));
  s = ok(join(s, 'b', 'Ben'));
  for (const id of extra) s = ok(join(s, id, id));
  s = ok(apply(s, 'a', { t: 'version', version }, () => 0));
  s = ok(apply(s, 'a', { t: 'start' }, () => 0));
  expect(s.players[s.current].id).toBe('a');
  if (version === 'v2' && !setup) {
    while (s.phase.t === 'setup') s = ok(apply(s, s.players[s.current].id, { t: 'pass' }, () => 0));
  }
  return s;
}

const act = (s: GameState, who: string, a: Action, rng = faces(1)) => ok(apply(s, who, a, rng));
const coins = (s: GameState) => s.players.map((p) => p.coins);
/** Puts a landmark on display so a test can build it. */
const offer = (s: GameState, l: LandmarkId) => {
  if (!s.landmarkRow.includes(l)) s.landmarkRow.push(l);
  return s;
};
const rollAndBuild = (s: GameState, who: string, card: Action & { t: 'build' }, die = 5) => act(act(s, who, { t: 'roll', dice: 1 }, faces(die)), who, card);

describe('lobby', () => {
  it('lets only the host pick the version, before the game, within the seat limit', () => {
    let s = ok(join(newGame(), 'a', 'Ana'));
    s = ok(join(s, 'b', 'Ben'));
    expect(s.version).toBe('v2');
    expect(apply(s, 'b', { t: 'version', version: 'v1' }, faces(1)).ok).toBe(false);
    for (const id of ['c', 'd', 'e']) s = ok(join(s, id, id));
    expect(join(s, 'f', 'f').ok).toBe(false);
    expect(apply(s, 'a', { t: 'version', version: 'v1' }, faces(1)).ok).toBe(false);
  });

  it('lets humans rename themselves, cleaned and capped, but not bots', () => {
    let s = game('v1');
    s = act(s, 'b', { t: 'rename', name: '  Captain <b>Bea</b> the Bold of the Seven Seas ' });
    expect(s.players[1].name).toBe('Captain bBeab th');
    s = act(s, 'a', { t: 'rename', name: '' });
    expect(s.players[0].name).toBe('Sailor');
  });
});

describe('version 1', () => {
  it('starts everyone with 3 coins, a Kelp Bed and a Bakehouse', () => {
    const s = game('v1');
    expect(s.phase.t).toBe('roll');
    for (const p of s.players) {
      expect(p.coins).toBe(3);
      expect(p.buildings).toMatchObject({ kelp: 1, bakery: 1 });
    }
  });

  it('pays tide buildings on anyone’s roll and shops only on your own', () => {
    let s = game('v1');
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(1));
    expect(coins(s)).toEqual([4, 4]);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(2));
    expect(coins(s)).toEqual([4, 5]);
  });

  it('lets taverns take from the roller, capped by what the roller has', () => {
    let s = game('v1');
    s.players[1].buildings.tavern = 3;
    s.players[0].coins = 2;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(3));
    expect(coins(s)).toEqual([1, 5]);
  });

  it('needs the Lighthouse for two dice', () => {
    const s = game('v1');
    expect(apply(s, 'a', { t: 'roll', dice: 2 }, faces(1, 1)).ok).toBe(false);
    expect(apply(s, 'b', { t: 'roll', dice: 1 }, faces(1)).ok).toBe(false);
  });

  it('enforces landmark prices, supply and one of each grand building', () => {
    let s = game('v1');
    s.players[0].coins = 20;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    expect(apply(s, 'a', { t: 'build', card: 'observatory' }, faces(1)).ok).toBe(false);
    expect(apply(s, 'a', { t: 'build', card: 'ferry' }, faces(1)).ok).toBe(false);
    expect(apply(s, 'a', { t: 'build', card: 'berries' }, faces(1)).ok).toBe(false);
    s = act(s, 'a', { t: 'build', card: 'festival' });
    expect(s.players[0].buildings.festival).toBe(1);
    expect(s.supply.festival).toBe(3);
    expect(s.players[0].coins).toBe(14);
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(5));
    s = act(s, 'b', { t: 'pass' });
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    expect(apply(s, 'a', { t: 'build', card: 'festival' }, faces(1)).ok).toBe(false);
  });

  it('lets the Customs House take 5 from the rival the roller picks', () => {
    let s = game('v1', ['c']);
    s.players[0].buildings.customs = 1;
    s.players[0].landmarks = ['lighthouse'];
    s.players[1].coins = 3;
    s.players[2].coins = 9;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(3, 3));
    expect(s.phase).toMatchObject({ t: 'choose', card: 'customs' });
    expect(apply(s, 'a', { t: 'skip' }, faces(1)).ok).toBe(false);
    s = act(s, 'a', { t: 'rob', target: 'b' });
    expect(coins(s)).toEqual([6, 0, 9]);
    expect(s.phase.t).toBe('build');
  });

  it('runs the Festival Plaza, then Customs, then the Trading House, which never trades grand buildings', () => {
    let s = game('v1', ['c']);
    Object.assign(s.players[0].buildings, { festival: 1, customs: 1, exchange: 1 });
    s.players[0].landmarks = ['lighthouse'];
    s.players[1].coins = 8;
    s.players[2].coins = 1;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(2, 4));
    expect(coins(s)).toEqual([6, 6, 0]);
    s = act(s, 'a', { t: 'rob', target: 'b' });
    expect(s.phase).toMatchObject({ t: 'choose', card: 'exchange' });
    expect(apply(s, 'a', { t: 'swap', target: 'c', give: 'festival', take: 'kelp' }, faces(1)).ok).toBe(false);
    s = act(s, 'a', { t: 'swap', target: 'c', give: 'kelp', take: 'bakery' });
    expect(s.players[0].buildings).toMatchObject({ kelp: 0, bakery: 2 });
    expect(s.players[2].buildings).toMatchObject({ kelp: 2, bakery: 0 });
  });

  it('pays factories per matching building', () => {
    let s = game('v1');
    s.players[0].landmarks = ['lighthouse'];
    Object.assign(s.players[0].buildings, { creamery: 1, goats: 2 });
    s.players[0].coins = 0;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(3, 4));
    expect(s.players[0].coins).toBe(6);
  });

  it('boosts bread and cup buildings with the Harbor Market and pays 5 for the Stone Quarry', () => {
    let s = game('v1');
    s.players[0].landmarks = ['market', 'lighthouse'];
    s.players[1].buildings.quarry = 1;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(3));
    expect(s.players[0].coins).toBe(5);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(1));
    s = act(s, 'b', { t: 'pass' });
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(4, 5));
    expect(s.players[1].coins).toBe(4 + 5);
  });

  it('offers an Observatory reroll exactly once, and a Windmill turn on doubles', () => {
    let s = game('v1');
    s.players[0].landmarks = ['observatory', 'lighthouse', 'windmill'];
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(6));
    expect(s.phase.t).toBe('confirm');
    s = act(s, 'a', { t: 'reroll' }, faces(2));
    expect(s.phase).toEqual({ t: 'build', dice: [2] });
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(1));
    s = act(s, 'b', { t: 'pass' });
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(4, 4));
    s = act(s, 'a', { t: 'keep' });
    s = act(s, 'a', { t: 'pass' });
    expect(s.players[s.current].id).toBe('a');
  });

  it('leaves a broke roller at zero, and wins on the fourth landmark', () => {
    let s = game('v1');
    s.players[0].coins = 0;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(6));
    expect(s.players[0].coins).toBe(0);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(6));
    s = act(s, 'b', { t: 'pass' });
    s.players[0].landmarks = ['lighthouse', 'market', 'windmill'];
    s.players[0].coins = 22;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    const r = apply(s, 'a', { t: 'build', card: 'observatory' }, faces(1));
    expect(r.ok && r.state.phase).toEqual({ t: 'over', winner: 'a' });
  });
});

describe('version 2', () => {
  it('deals three decks into rows of five different cards, with 5 coins and nothing built', () => {
    const s = game('v2', [], true);
    expect(s.phase).toEqual({ t: 'setup', round: 1, step: 0 });
    for (const p of s.players) {
      expect(p.coins).toBe(5);
      expect(Object.values(p.buildings).every((n) => n === 0)).toBe(true);
    }
    for (const deck of ['low', 'high'] as const) {
      const shown = V2.buildingIds.filter((b) => deckOf(V2.buildings[b]!) === deck && s.supply[b] > 0);
      expect(shown.length).toBe(5);
    }
    expect(s.landmarkRow.length).toBe(5);
    const cards = Object.values(s.supply).reduce((a, n) => a + n, 0) + s.decks.low.length + s.decks.high.length;
    expect(cards).toBe(86);
    expect(s.landmarkRow.length + s.decks.landmarks.length).toBe(20);
  });

  it('runs three opening build rounds of establishments only, then the first player rolls', () => {
    let s = game('v2', ['c'], true);
    const order: string[] = [];
    while (s.phase.t === 'setup') {
      const who = s.players[s.current].id;
      order.push(who);
      const card = s.landmarkRow[0];
      expect(apply(s, who, { t: 'build', card }, faces(1)).ok).toBe(false);
      expect(apply(s, who, { t: 'roll', dice: 1 }, faces(1)).ok).toBe(false);
      const cheap = V2.buildingIds.find((b) => s.supply[b] > 0 && V2.buildings[b]!.cost <= s.players[s.current].coins);
      s = cheap ? act(s, who, { t: 'build', card: cheap }) : act(s, who, { t: 'pass' });
    }
    expect(order).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'a', 'b', 'c']);
    expect(s.phase.t).toBe('roll');
    expect(s.players[s.current].id).toBe('a');
    for (const deck of ['low', 'high'] as const) {
      expect(V2.buildingIds.filter((b) => deckOf(V2.buildings[b]!) === deck && s.supply[b] > 0).length).toBe(5);
    }
  });

  it('allows two dice from the first turn, and gives a broke player 1 coin before building', () => {
    let s = game('v2');
    s.players[0].coins = 0;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(1, 2));
    expect(s.players[0].coins).toBe(1);
  });

  it('pays taverns counter-clockwise until the roller runs dry (the rulebook’s example)', () => {
    let s = game('v2', ['c']);
    // a rolls 3 with 3 coins; c (on a's right) has one Harbor Tavern, b has two.
    s.players[2].buildings.tavern = 1;
    s.players[1].buildings.tavern = 2;
    s.players[0].coins = 3;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(3));
    expect(coins(s)).toEqual([0 + 1, 5 + 1, 5 + 2]);
  });

  it('prices landmarks by how many you own, with the Savings Bank and Observatory discounts', () => {
    const s = game('v2', ['c']);
    const a = s.players[0];
    expect(priceOf(s, a, 'bistro')).toBe(10);
    a.landmarks = ['ferry'];
    expect(priceOf(s, a, 'bistro')).toBe(14);
    expect(priceOf(s, a, 'rocket')).toBe(38);
    a.landmarks = ['ferry', 'bank'];
    expect(priceOf(s, a, 'bistro')).toBe(20);
    expect(priceOf(s, a, 'rocket')).toBe(23);
    s.players[1].landmarks = ['observatory'];
    expect(priceOf(s, a, 'rocket')).toBe(18);
  });

  it('allows the Savings Bank only before your first landmark once every rival has one', () => {
    let s = game('v2', ['c']);
    offer(s, 'bank');
    s.players[0].coins = 20;
    s.players[1].landmarks = ['ferry'];
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    expect(apply(s, 'a', { t: 'build', card: 'bank' }, faces(1)).ok).toBe(false);
    s.players[2].landmarks = ['lab'];
    s = act(s, 'a', { t: 'build', card: 'bank' });
    expect(s.players[0].landmarks).toEqual(['bank']);
    expect(s.landmarkRow).not.toContain('bank');
    expect(s.landmarkRow.length).toBe(5);
  });

  it('boosts every copy for everyone once anyone builds the matching landmark', () => {
    let s = game('v2');
    s.players[1].landmarks = ['market'];
    s.players[0].buildings.bakery = 2;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(2));
    expect(s.players[0].coins).toBe(5 + 6);
  });

  it('pays the Inventor’s Lab on 12, the Bell Chapel on doubles, and the Sailors’ Inn on a fruitless two-dice roll', () => {
    let s = game('v2');
    s.players[1].landmarks = ['lab', 'chapel'];
    s.players[0].landmarks = ['inn'];
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(6, 6));
    expect(coins(s)).toEqual([5 + 8 + 2, 3]);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 2 }, faces(1, 3));
    expect(coins(s)).toEqual([15, 3 + 3]);
    s = act(s, 'b', { t: 'pass' });
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(4));
    expect(coins(s)[0]).toBe(15);
  });

  it('gives one extra turn for doubles with the Carousel and for building the Lighthouse, never two', () => {
    let s = game('v2');
    s.players[1].landmarks = ['carousel'];
    offer(s, 'lighthouse');
    s.players[0].coins = 12;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(5, 5));
    s = act(s, 'a', { t: 'build', card: 'lighthouse' });
    expect(s.players[s.current].id).toBe('a');
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(4));
    s = act(s, 'a', { t: 'pass' });
    expect(s.players[s.current].id).toBe('b');
  });

  it('makes the roller give an establishment to their right after doubles with the Moving Barge', () => {
    let s = game('v2', ['c']);
    s.players[2].landmarks = ['barge'];
    s.players[0].buildings.kelp = 1;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(3, 3));
    expect(s.phase).toMatchObject({ t: 'give', to: 'c' });
    expect(apply(s, 'a', { t: 'pass' }, faces(1)).ok).toBe(false);
    s = act(s, 'a', { t: 'give', card: 'kelp' });
    expect(s.players[0].buildings.kelp).toBe(0);
    expect(s.players[2].buildings.kelp).toBe(1);
    expect(s.phase.t).toBe('build');
  });

  it('pays 5 to anyone who builds nothing once the Ferry Terminal is up', () => {
    let s = game('v2');
    s.players[1].landmarks = ['ferry'];
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(5));
    s = act(s, 'a', { t: 'pass' });
    expect(s.players[0].coins).toBe(10);
  });

  it('resolves landmarks that act when built', () => {
    const build = (l: LandmarkId, setup: (s: GameState) => void) => {
      const s = offer(game('v2', ['c']), l);
      s.players[0].coins = 30;
      setup(s);
      return rollAndBuild(s, 'a', { t: 'build', card: l });
    };
    let s = build('bistro', () => {});
    expect(coins(s)).toEqual([30 - 10 + 4, 3, 3]);
    s = build('museum', (s) => (s.players[1].landmarks = ['ferry', 'lab']));
    expect(coins(s)).toEqual([30 - 12 + 5, 0, 5]);
    s = build('gazette', (s) => (s.players[1].buildings.bakery = 2));
    expect(coins(s)).toEqual([30 - 10 + 2, 3, 5]);
    s = build('customhouse', (s) => (s.players[2].buildings.chowder = 3));
    expect(coins(s)).toEqual([30 - 12 + 3, 5, 2]);
    s = build('exhibition', (s) => {
      s.players[1].coins = 11;
      s.players[2].coins = 10;
    });
    expect(coins(s)).toEqual([30 - 12 + 5, 6, 10]);
    s = build('townhall', (s) => (s.players[1].coins = 0));
    // 18 + 0 + 5 = 23 coins, shared as 8 each with the bank topping up.
    expect(coins(s)).toEqual([8, 8, 8]);
  });

  it('halves rivals with more than 10 coins with the Tollhouse, and runs each grand copy', () => {
    let s = game('v2', ['c']);
    s.players[0].buildings.tollhouse = 1;
    s.players[0].buildings.festival = 2;
    s.players[1].coins = 11;
    s.players[2].coins = 10;
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(4, 4));
    expect(coins(s)).toEqual([5 + 5, 6, 10]);
    s = act(s, 'a', { t: 'pass' });
    s = act(s, 'b', { t: 'roll', dice: 1 }, faces(1));
    s = act(s, 'b', { t: 'pass' });
    s = act(s, 'c', { t: 'roll', dice: 1 }, faces(1));
    s = act(s, 'c', { t: 'pass' });
    s = act(s, 'a', { t: 'roll', dice: 2 }, faces(3, 4));
    expect(coins(s)).toEqual([10 + 12, 0, 4]);
  });

  it('lets the Trading House give itself away', () => {
    let s = game('v2');
    s.players[0].buildings.exchange = 1;
    s.players[1].buildings.quarry = 1;
    s = act(s, 'a', { t: 'roll', dice: 1 }, faces(6));
    s = act(s, 'a', { t: 'swap', target: 'b', give: 'exchange', take: 'quarry' });
    expect(s.players[0].buildings).toMatchObject({ exchange: 0, quarry: 1 });
    expect(s.players[1].buildings).toMatchObject({ exchange: 1, quarry: 0 });
  });

  it('wins on the third landmark, or at once with the Rocket Silo', () => {
    let s = offer(game('v2'), 'bistro');
    s.players[0].landmarks = ['ferry', 'lab'];
    s.players[0].coins = 22;
    s = rollAndBuild(s, 'a', { t: 'build', card: 'bistro' });
    expect(s.phase).toEqual({ t: 'over', winner: 'a' });
    s = offer(game('v2'), 'rocket');
    s.players[0].coins = 45;
    s = rollAndBuild(s, 'a', { t: 'build', card: 'rocket' });
    expect(s.phase).toEqual({ t: 'over', winner: 'a' });
  });
});

describe('bot-only games', () => {
  for (const version of ['v1', 'v2'] as const) {
    it(`always finish in ${version} with coins never negative`, () => {
      const turns: number[] = [];
      for (let seed = 1; seed <= 80; seed++) {
        const rng = seeded(seed);
        let s = ok(join(newGame(), 'h', 'Host'));
        s = ok(apply(s, 'h', { t: 'version', version }, rng));
        const n = 2 + (seed % (version === 'v1' ? 3 : 4));
        for (let i = 1; i < n; i++) s = ok(apply(s, 'h', { t: 'addBot' }, rng));
        s = ok(apply(s, 'h', { t: 'start' }, rng));
        let steps = 0;
        while (s.phase.t !== 'over') {
          const me = s.players[s.current];
          const a = botAction(s, me, rng);
          expect(a, JSON.stringify(s.phase)).not.toBeNull();
          s = ok(apply(s, me.id, a!, rng));
          for (const p of s.players) expect(p.coins).toBeGreaterThanOrEqual(0);
          if (++steps > 6000) throw new Error(`seed ${seed} did not finish`);
        }
        turns.push(s.turn);
      }
      turns.sort((a, b) => a - b);
      console.log(`${version} median turns: ${turns[turns.length >> 1]}, p90: ${turns[Math.floor(turns.length * 0.9)]}`);
      expect(turns[turns.length >> 1]).toBeLessThan(150);
    }, 60_000);
  }
});
