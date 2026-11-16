import { isLandmark, type BuildingId, type CardId, type LandmarkId } from './cards';
import { bdef, canBuild, diceAllowed, hasWon, previewIncome, priceOf, rules, tradeable, type Action, type GameState, type Player } from './game';

const SUMS_1 = [1, 2, 3, 4, 5, 6].map((v) => ({ v, p: 1 / 6 }));
const SUMS_2 = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((v) => ({ v, p: (6 - Math.abs(7 - v)) / 36 }));

function expectedOwnIncome(s: GameState, me: Player, sums: { v: number; p: number }[]): number {
  return sums.reduce((acc, { v, p }) => acc + p * (previewIncome(s, v)[me.id] ?? 0), 0);
}

const cheapest = (s: GameState, ids: BuildingId[]) => [...ids].sort((a, b) => bdef(s, a).cost - bdef(s, b).cost)[0];

/** Pure policy: decides a bot's next action, or null when it is not the bot's move. */
export function botAction(s: GameState, me: Player, rng: () => number): Action | null {
  if (s.players[s.current]?.id !== me.id) return null;
  const ph = s.phase;
  const buildable = rules(s).buildingIds.filter((b) => !canBuild(s, me, b));
  const pickBuilding = (): Action => {
    const weighted = buildable.map((b) => ({ b, w: bdef(s, b).cost + 1 + rng() * 3 }));
    weighted.sort((a, b) => b.w - a.w);
    return { t: 'build', card: weighted[0].b };
  };

  if (ph.t === 'setup') {
    if (!buildable.length || rng() < 0.08) return { t: 'pass' };
    return pickBuilding();
  }

  if (ph.t === 'roll') {
    if (!diceAllowed(s, me).includes(2)) return { t: 'roll', dice: 1 };
    return { t: 'roll', dice: expectedOwnIncome(s, me, SUMS_2) >= expectedOwnIncome(s, me, SUMS_1) ? 2 : 1 };
  }

  if (ph.t === 'confirm') {
    const sum = ph.dice.reduce((a, b) => a + b, 0);
    const got = previewIncome(s, sum)[me.id] ?? 0;
    const avg = expectedOwnIncome(s, me, ph.dice.length === 2 ? SUMS_2 : SUMS_1);
    return got < avg ? { t: 'reroll' } : { t: 'keep' };
  }

  if (ph.t === 'choose') {
    const rivals = s.players.filter((p) => p.id !== me.id);
    if (bdef(s, ph.card).effect.t === 'robOne') {
      const richest = rivals.reduce((a, b) => (b.coins > a.coins ? b : a));
      return { t: 'rob', target: richest.id };
    }
    const give = cheapest(s, tradeable(s, me));
    let best: { target: string; take: BuildingId } | null = null;
    for (const r of rivals) {
      for (const b of tradeable(s, r)) {
        if (!best || bdef(s, b).cost > bdef(s, best.take).cost) best = { target: r.id, take: b };
      }
    }
    if (!give || !best || bdef(s, best.take).cost <= bdef(s, give).cost) return { t: 'skip' };
    return { t: 'swap', target: best.target, give, take: best.take };
  }

  if (ph.t === 'give') return { t: 'give', card: cheapest(s, tradeable(s, me)) };

  if (ph.t === 'build') {
    const landmarks = rules(s).landmarkIds.filter((l) => !canBuild(s, me, l));
    // A landmark that wins on the spot is always worth it.
    const winner = landmarks.find((l) => {
      const sim = { ...me, landmarks: [...me.landmarks, l] };
      return hasWon(s, sim);
    });
    if (winner) return { t: 'build', card: winner };
    if (landmarks.length) {
      const pick = [...landmarks].sort((a, b) => priceOf(s, me, a) - priceOf(s, me, b) + (rng() - 0.5) * 4)[0];
      if (pick !== 'rocket' || rng() < 0.5) return { t: 'build', card: pick as CardId };
    }

    const target = rules(s).landmarkIds
      .filter((l: LandmarkId) => !me.landmarks.includes(l) && (s.version === 'v1' || s.landmarkRow.includes(l)))
      .map((l) => priceOf(s, me, l))
      .sort((a, b) => a - b)[0];
    const saving = target !== undefined && me.coins + 3 >= target && rng() < 0.7;
    if (saving) return { t: 'pass' };

    if (!buildable.length || rng() < 0.12) return { t: 'pass' };
    const choice = pickBuilding();
    return isLandmark((choice as { card: string }).card) ? { t: 'pass' } : choice;
  }

  return null;
}
