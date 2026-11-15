import { BUILDINGS, BUILDING_IDS, LANDMARKS, LANDMARK_IDS, type CardId } from './cards';
import { canBuild, previewIncome, type Action, type GameState, type Player } from './game';

const SUMS_1 = [1, 2, 3, 4, 5, 6].map((v) => ({ v, p: 1 / 6 }));
const SUMS_2 = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((v) => ({ v, p: (6 - Math.abs(7 - v)) / 36 }));

function expectedOwnIncome(s: GameState, me: Player, sums: { v: number; p: number }[]): number {
  return sums.reduce((acc, { v, p }) => acc + p * (previewIncome(s, v)[me.id] ?? 0), 0);
}

/** Pure policy: decides a bot's next action, or null when it is not the bot's move. */
export function botAction(s: GameState, me: Player, rng: () => number): Action | null {
  if (s.players[s.current]?.id !== me.id) return null;
  const ph = s.phase;

  if (ph.t === 'roll') {
    if (!me.landmarks.lighthouse) return { t: 'roll', dice: 1 };
    return { t: 'roll', dice: expectedOwnIncome(s, me, SUMS_2) >= expectedOwnIncome(s, me, SUMS_1) ? 2 : 1 };
  }

  if (ph.t === 'confirm') {
    const sum = ph.dice.reduce((a, b) => a + b, 0);
    const got = previewIncome(s, sum)[me.id] ?? 0;
    const avg = expectedOwnIncome(s, me, ph.dice.length === 2 ? SUMS_2 : SUMS_1);
    return got < avg ? { t: 'reroll' } : { t: 'keep' };
  }

  if (ph.t === 'build') {
    const landmark = LANDMARK_IDS.find((l) => !canBuild(s, me, l));
    if (landmark) return { t: 'build', card: landmark };

    const nextLandmark = LANDMARK_IDS.find((l) => !me.landmarks[l]);
    const saving = nextLandmark && me.coins + 3 >= LANDMARKS[nextLandmark].cost && rng() < 0.7;
    if (saving) return { t: 'pass' };

    const options = BUILDING_IDS.filter((b) => !canBuild(s, me, b));
    if (!options.length || rng() < 0.12) return { t: 'pass' };
    const weighted = options.map((b) => ({ b, w: BUILDINGS[b].cost + 1 + rng() * 3 }));
    weighted.sort((a, b) => b.w - a.w);
    return { t: 'build', card: weighted[0].b as CardId };
  }

  return null;
}
