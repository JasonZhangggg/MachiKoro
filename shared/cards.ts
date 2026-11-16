/**
 * Every card either ruleset can use, and the two rulesets' card tables.
 * Ids are global so the island, its 3D models and the market share one set; each version picks its cards and their numbers.
 */

export type Version = 'v1' | 'v2';
export const VERSIONS: Record<Version, { name: string; blurb: string }> = {
  v1: { name: 'Version 1', blurb: 'Classic rules. Start with a Kelp Bed and a Bakehouse; build your four landmarks to win.' },
  v2: { name: 'Version 2', blurb: 'Shared market rows, three opening build rounds, and 20 landmarks with three prices. Build any three to win.' },
};

export type Kind = 'tide' | 'shop' | 'tavern' | 'grand';
/** Card icons that other cards and landmarks count or boost. */
export type Icon = 'harvest' | 'fruit' | 'flower' | 'herd' | 'gear' | 'bread' | 'cup' | 'combo' | 'major';

export type Effect =
  | { t: 'gain'; amount: number }
  /** Earn `amount` per establishment you own with one of these icons. */
  | { t: 'gainPer'; amount: number; per: readonly Icon[] }
  /** Take from the roller (taverns). */
  | { t: 'steal'; amount: number }
  /** Take `amount` from every rival. */
  | { t: 'taxAll'; amount: number }
  /** The owner picks one rival to take `amount` from. */
  | { t: 'robOne'; amount: number }
  /** Take half (rounded down) from every rival with more than `over` coins. */
  | { t: 'halve'; over: number }
  /** The owner may swap one of their establishments for one a rival owns. */
  | { t: 'swap' };

export const BUILDING_IDS = [
  'oysters', 'kelp', 'goats', 'berries', 'bakery', 'tavern', 'flowers', 'store', 'pines', 'florist', 'festival', 'customs', 'exchange',
  'barley', 'creamery', 'workshop', 'crabroll', 'tollhouse', 'cidery', 'quarry', 'chowder', 'orchard', 'warehouse', 'fruitstand',
] as const;
export type BuildingId = (typeof BUILDING_IDS)[number];

export const LANDMARK_IDS = [
  'lighthouse', 'market', 'windmill', 'observatory',
  'ferry', 'carousel', 'inn', 'exhibition', 'smithy', 'bistro', 'rocket', 'bank', 'barge', 'museum', 'townhall', 'gazette',
  'brewery', 'lab', 'chapel', 'customhouse',
] as const;
export type LandmarkId = (typeof LANDMARK_IDS)[number];

export type CardId = BuildingId | LandmarkId;
export const isLandmark = (id: string): id is LandmarkId => (LANDMARK_IDS as readonly string[]).includes(id);
export const isBuilding = (id: string): id is BuildingId => (BUILDING_IDS as readonly string[]).includes(id);

export interface BuildingDef {
  id: BuildingId;
  name: string;
  kind: Kind;
  icon: Icon;
  rolls: readonly number[];
  cost: number;
  /** Copies in the game. */
  copies: number;
  effect: Effect;
  blurb: string;
}

export interface LandmarkDef {
  id: LandmarkId;
  name: string;
  /** Price as your 1st, 2nd and 3rd landmark (Version 1 landmarks have one price). */
  costs: readonly [number, number, number];
  /** 'now' happens once when built; 'ongoing' lasts the rest of the game. */
  timing: 'now' | 'ongoing';
  /** Who the effect is for. */
  scope: 'builder' | 'all';
  /** Card types this landmark works on, shown as tags on its card. */
  affects?: readonly Icon[];
  blurb: string;
}

/** How each card type is shown: an icon and a name. */
export const ICONS: Record<Icon, { emoji: string; name: string }> = {
  harvest: { emoji: '🌾', name: 'Crop' },
  fruit: { emoji: '🍇', name: 'Fruit' },
  flower: { emoji: '🌸', name: 'Flower' },
  herd: { emoji: '🐄', name: 'Livestock' },
  gear: { emoji: '⚙️', name: 'Gear' },
  bread: { emoji: '🍞', name: 'Shop' },
  cup: { emoji: '☕', name: 'Restaurant' },
  combo: { emoji: '🏭', name: 'Factory' },
  major: { emoji: '🗼', name: 'Major' },
};

export interface Ruleset {
  version: Version;
  buildings: Partial<Record<BuildingId, BuildingDef>>;
  landmarks: Partial<Record<LandmarkId, LandmarkDef>>;
  buildingIds: BuildingId[];
  landmarkIds: LandmarkId[];
  startingCoins: number;
  startingBuildings: BuildingId[];
  maxPlayers: number;
  /** Landmarks needed to win. */
  goal: number;
}

type B = Omit<BuildingDef, 'id'>;
type L = Omit<LandmarkDef, 'id'>;

function ruleset(version: Version, buildings: Partial<Record<BuildingId, B>>, landmarks: Partial<Record<LandmarkId, L>>, rest: Omit<Ruleset, 'version' | 'buildings' | 'landmarks' | 'buildingIds' | 'landmarkIds'>): Ruleset {
  const b = Object.fromEntries(Object.entries(buildings).map(([id, d]) => [id, { id, ...d }])) as Partial<Record<BuildingId, BuildingDef>>;
  const l = Object.fromEntries(Object.entries(landmarks).map(([id, d]) => [id, { id, ...d }])) as Partial<Record<LandmarkId, LandmarkDef>>;
  return {
    version,
    buildings: b,
    landmarks: l,
    buildingIds: BUILDING_IDS.filter((id) => b[id]),
    landmarkIds: LANDMARK_IDS.filter((id) => l[id]),
    ...rest,
  };
}

const one = (c: number): [number, number, number] => [c, c, c];

/** Version 1: the classic base game. */
export const V1 = ruleset('v1', {
  kelp: { name: 'Kelp Bed', kind: 'tide', icon: 'harvest', rolls: [1], cost: 1, copies: 6, effect: { t: 'gain', amount: 1 }, blurb: 'When anyone rolls 1, earn 1 coin.' },
  goats: { name: 'Goat Meadow', kind: 'tide', icon: 'herd', rolls: [2], cost: 1, copies: 6, effect: { t: 'gain', amount: 1 }, blurb: 'When anyone rolls 2, earn 1 coin.' },
  bakery: { name: 'Bakehouse', kind: 'shop', icon: 'bread', rolls: [2, 3], cost: 1, copies: 6, effect: { t: 'gain', amount: 1 }, blurb: 'When you roll 2 or 3, earn 1 coin.' },
  tavern: { name: 'Harbor Tavern', kind: 'tavern', icon: 'cup', rolls: [3], cost: 2, copies: 6, effect: { t: 'steal', amount: 1 }, blurb: 'When a rival rolls 3, take 1 coin from them.' },
  store: { name: 'Corner Store', kind: 'shop', icon: 'bread', rolls: [4], cost: 2, copies: 6, effect: { t: 'gain', amount: 3 }, blurb: 'When you roll 4, earn 3 coins.' },
  pines: { name: 'Pine Grove', kind: 'tide', icon: 'gear', rolls: [5], cost: 3, copies: 6, effect: { t: 'gain', amount: 1 }, blurb: 'When anyone rolls 5, earn 1 coin.' },
  festival: { name: 'Festival Plaza', kind: 'grand', icon: 'major', rolls: [6], cost: 6, copies: 4, effect: { t: 'taxAll', amount: 2 }, blurb: 'When you roll 6, take 2 coins from every rival.' },
  customs: { name: 'Customs House', kind: 'grand', icon: 'major', rolls: [6], cost: 7, copies: 4, effect: { t: 'robOne', amount: 5 }, blurb: 'When you roll 6, take 5 coins from a rival of your choice.' },
  exchange: { name: 'Trading House', kind: 'grand', icon: 'major', rolls: [6], cost: 8, copies: 4, effect: { t: 'swap' }, blurb: 'When you roll 6, you may swap one of your establishments for one of a rival’s. 🗼 Major cards can’t be swapped.' },
  creamery: { name: 'Creamery', kind: 'shop', icon: 'combo', rolls: [7], cost: 5, copies: 6, effect: { t: 'gainPer', amount: 3, per: ['herd'] }, blurb: 'When you roll 7, earn 3 for each 🐄 Livestock card you own (Goat Meadow).' },
  workshop: { name: 'Boat Workshop', kind: 'shop', icon: 'combo', rolls: [8], cost: 3, copies: 6, effect: { t: 'gainPer', amount: 3, per: ['gear'] }, blurb: 'When you roll 8, earn 3 for each ⚙️ Gear card you own (Pine Grove, Stone Quarry).' },
  quarry: { name: 'Stone Quarry', kind: 'tide', icon: 'gear', rolls: [9], cost: 6, copies: 6, effect: { t: 'gain', amount: 5 }, blurb: 'When anyone rolls 9, earn 5 coins.' },
  chowder: { name: 'Chowder Shack', kind: 'tavern', icon: 'cup', rolls: [9, 10], cost: 3, copies: 6, effect: { t: 'steal', amount: 2 }, blurb: 'When a rival rolls 9 or 10, take 2 coins from them.' },
  orchard: { name: 'Lemon Orchard', kind: 'tide', icon: 'harvest', rolls: [10], cost: 3, copies: 6, effect: { t: 'gain', amount: 3 }, blurb: 'When anyone rolls 10, earn 3 coins.' },
  fruitstand: { name: 'Fruit Stand', kind: 'shop', icon: 'combo', rolls: [11, 12], cost: 2, copies: 6, effect: { t: 'gainPer', amount: 2, per: ['harvest'] }, blurb: 'When you roll 11 or 12, earn 2 for each 🌾 Crop card you own (Kelp Bed, Lemon Orchard).' },
}, {
  lighthouse: { name: 'Lighthouse', costs: one(4), timing: 'ongoing', scope: 'builder', blurb: 'You may roll one or two dice.' },
  market: { name: 'Harbor Market', costs: one(10), timing: 'ongoing', scope: 'builder', affects: ['bread', 'cup'], blurb: 'Your 🍞 Shops and ☕ Restaurants earn 1 more each.' },
  windmill: { name: 'Windmill', costs: one(16), timing: 'ongoing', scope: 'builder', blurb: 'Roll doubles to take another turn after this one.' },
  observatory: { name: 'Observatory', costs: one(22), timing: 'ongoing', scope: 'builder', blurb: 'Once per turn you may reroll.' },
}, { startingCoins: 3, startingBuildings: ['kelp', 'bakery'], maxPlayers: 4, goal: 4 });

const STD: [number, number, number] = [12, 16, 22];
const LOW: [number, number, number] = [10, 14, 22];

/** Version 2: shared market rows, opening build rounds, and 20 landmarks with tiered prices. */
export const V2 = ruleset('v2', {
  oysters: { name: 'Oyster Bar', kind: 'tavern', icon: 'cup', rolls: [1], cost: 2, copies: 5, effect: { t: 'steal', amount: 3 }, blurb: 'When a rival rolls 1, take 3 coins from them.' },
  kelp: { name: 'Kelp Bed', kind: 'tide', icon: 'harvest', rolls: [1, 2], cost: 1, copies: 5, effect: { t: 'gain', amount: 1 }, blurb: 'When anyone rolls 1 or 2, earn 1 coin.' },
  berries: { name: 'Berry Bushes', kind: 'tide', icon: 'fruit', rolls: [2], cost: 1, copies: 5, effect: { t: 'gain', amount: 2 }, blurb: 'When anyone rolls 2, earn 2 coins.' },
  bakery: { name: 'Bakehouse', kind: 'shop', icon: 'bread', rolls: [2, 3], cost: 1, copies: 5, effect: { t: 'gain', amount: 2 }, blurb: 'When you roll 2 or 3, earn 2 coins.' },
  tavern: { name: 'Harbor Tavern', kind: 'tavern', icon: 'cup', rolls: [3], cost: 1, copies: 5, effect: { t: 'steal', amount: 2 }, blurb: 'When a rival rolls 3, take 2 coins from them.' },
  flowers: { name: 'Flower Beds', kind: 'tide', icon: 'flower', rolls: [4], cost: 2, copies: 5, effect: { t: 'gain', amount: 2 }, blurb: 'When anyone rolls 4, earn 2 coins.' },
  store: { name: 'Corner Store', kind: 'shop', icon: 'bread', rolls: [4], cost: 1, copies: 5, effect: { t: 'gain', amount: 3 }, blurb: 'When you roll 4, earn 3 coins.' },
  pines: { name: 'Pine Grove', kind: 'tide', icon: 'gear', rolls: [5], cost: 3, copies: 5, effect: { t: 'gain', amount: 2 }, blurb: 'When anyone rolls 5, earn 2 coins.' },
  florist: { name: 'Florist', kind: 'shop', icon: 'combo', rolls: [6], cost: 1, copies: 3, effect: { t: 'gainPer', amount: 3, per: ['flower'] }, blurb: 'When you roll 6, earn 3 for each 🌸 Flower card you own (Flower Beds).' },
  exchange: { name: 'Trading House', kind: 'grand', icon: 'major', rolls: [6], cost: 3, copies: 3, effect: { t: 'swap' }, blurb: 'When you roll 6, you may swap one of your establishments (even this one) for one a rival owns.' },
  barley: { name: 'Barley Field', kind: 'tide', icon: 'harvest', rolls: [7], cost: 2, copies: 5, effect: { t: 'gain', amount: 3 }, blurb: 'When anyone rolls 7, earn 3 coins.' },
  festival: { name: 'Festival Plaza', kind: 'grand', icon: 'major', rolls: [7], cost: 3, copies: 3, effect: { t: 'taxAll', amount: 3 }, blurb: 'When you roll 7, take 3 coins from every rival.' },
  workshop: { name: 'Boat Workshop', kind: 'shop', icon: 'combo', rolls: [8], cost: 4, copies: 3, effect: { t: 'gainPer', amount: 4, per: ['gear'] }, blurb: 'When you roll 8, earn 4 for each ⚙️ Gear card you own (Pine Grove, Stone Quarry).' },
  crabroll: { name: 'Crab Roll Stand', kind: 'tavern', icon: 'cup', rolls: [8], cost: 1, copies: 5, effect: { t: 'steal', amount: 2 }, blurb: 'When a rival rolls 8, take 2 coins from them.' },
  tollhouse: { name: 'Tollhouse', kind: 'grand', icon: 'major', rolls: [8, 9], cost: 3, copies: 3, effect: { t: 'halve', over: 10 }, blurb: 'When you roll 8 or 9, take half the coins (rounded down) of every rival with more than 10.' },
  cidery: { name: 'Cider Press', kind: 'shop', icon: 'combo', rolls: [9], cost: 3, copies: 3, effect: { t: 'gainPer', amount: 3, per: ['fruit'] }, blurb: 'When you roll 9, earn 3 for each 🍇 Fruit card you own (Berry Bushes, Lemon Orchard).' },
  chowder: { name: 'Chowder Shack', kind: 'tavern', icon: 'cup', rolls: [9, 10], cost: 2, copies: 5, effect: { t: 'steal', amount: 2 }, blurb: 'When a rival rolls 9 or 10, take 2 coins from them.' },
  orchard: { name: 'Lemon Orchard', kind: 'tide', icon: 'fruit', rolls: [10], cost: 1, copies: 5, effect: { t: 'gain', amount: 3 }, blurb: 'When anyone rolls 10, earn 3 coins.' },
  warehouse: { name: 'Supply Depot', kind: 'shop', icon: 'combo', rolls: [10, 11], cost: 2, copies: 3, effect: { t: 'gainPer', amount: 2, per: ['cup'] }, blurb: 'When you roll 10 or 11, earn 2 for each ☕ Restaurant you own.' },
  quarry: { name: 'Stone Quarry', kind: 'tide', icon: 'gear', rolls: [11, 12], cost: 4, copies: 5, effect: { t: 'gain', amount: 6 }, blurb: 'When anyone rolls 11 or 12, earn 6 coins.' },
}, {
  ferry: { name: 'Ferry Terminal', costs: STD, timing: 'ongoing', scope: 'all', blurb: 'Anyone who builds nothing on their turn takes 5 coins from the bank.' },
  carousel: { name: 'Carousel', costs: STD, timing: 'ongoing', scope: 'all', blurb: 'Anyone who rolls doubles takes another turn after this one.' },
  inn: { name: 'Sailors’ Inn', costs: STD, timing: 'ongoing', scope: 'all', blurb: 'Anyone who rolls two dice and gets no coins from the roll takes 3 coins from the bank.' },
  exhibition: { name: 'Great Exhibition', costs: STD, timing: 'now', scope: 'builder', blurb: 'When built: take half the coins (rounded down) of every rival with more than 10.' },
  windmill: { name: 'Windmill', costs: LOW, timing: 'ongoing', scope: 'all', affects: ['harvest'], blurb: 'Every 🌾 Crop card (Kelp Bed, Barley Field) earns 1 more, for everyone.' },
  smithy: { name: 'Smithy', costs: STD, timing: 'ongoing', scope: 'all', affects: ['gear'], blurb: 'Every ⚙️ Gear card (Pine Grove, Stone Quarry) earns 1 more, for everyone.' },
  bistro: { name: 'Bistro', costs: LOW, timing: 'now', scope: 'builder', blurb: 'When built: take 2 coins from every rival.' },
  rocket: { name: 'Rocket Silo', costs: [45, 38, 25], timing: 'now', scope: 'builder', blurb: 'When built: you win the game!' },
  bank: { name: 'Savings Bank', costs: one(10), timing: 'ongoing', scope: 'builder', blurb: 'Your later landmarks cost 2 less. Only if you have no landmarks and every rival has one.' },
  barge: { name: 'Moving Barge', costs: LOW, timing: 'ongoing', scope: 'all', blurb: 'After a roll of doubles, the roller must give one of their establishments to the player on their right.' },
  museum: { name: 'Maritime Museum', costs: STD, timing: 'now', scope: 'builder', blurb: 'When built: take 3 coins from every rival for each landmark they have.' },
  observatory: { name: 'Observatory', costs: LOW, timing: 'ongoing', scope: 'all', blurb: 'The Rocket Silo costs everyone 5 less.' },
  townhall: { name: 'Town Hall', costs: STD, timing: 'now', scope: 'all', blurb: 'When built: pool everyone’s coins and share them out evenly. The bank rounds up.' },
  gazette: { name: 'Harbor Gazette', costs: LOW, timing: 'now', scope: 'builder', affects: ['bread'], blurb: 'When built: take 1 coin from every rival for each 🍞 Shop they own.' },
  lighthouse: { name: 'Lighthouse', costs: STD, timing: 'now', scope: 'builder', blurb: 'When built: take another turn after this one.' },
  market: { name: 'Harbor Market', costs: LOW, timing: 'ongoing', scope: 'all', affects: ['bread'], blurb: 'Every 🍞 Shop (Bakehouse, Corner Store) earns 1 more, for everyone.' },
  brewery: { name: 'Brewery', costs: STD, timing: 'ongoing', scope: 'all', affects: ['cup'], blurb: 'Every ☕ Restaurant takes 1 more, for everyone.' },
  lab: { name: 'Inventor’s Lab', costs: LOW, timing: 'ongoing', scope: 'all', blurb: 'Anyone who rolls 12 takes 8 coins from the bank.' },
  chapel: { name: 'Bell Chapel', costs: STD, timing: 'ongoing', scope: 'all', blurb: 'Anyone who rolls doubles takes 2 coins from every rival.' },
  customhouse: { name: 'Customs House', costs: STD, timing: 'now', scope: 'builder', affects: ['cup'], blurb: 'When built: take 1 coin from every rival for each ☕ Restaurant they own.' },
}, { startingCoins: 5, startingBuildings: [], maxPlayers: 5, goal: 3 });

export const RULESETS: Record<Version, Ruleset> = { v1: V1, v2: V2 };

/** Version 2 landmarks that add 1 per activation of an icon, for everyone, once anyone has built them. */
export const BOOSTS: Partial<Record<Icon, LandmarkId>> = { harvest: 'windmill', gear: 'smithy', bread: 'market', cup: 'brewery' };

/** Display name of any card, whichever version it comes from. */
export function cardName(id: CardId): string {
  return (isLandmark(id) ? V2.landmarks[id]?.name ?? V1.landmarks[id]?.name : V2.buildings[id]?.name ?? V1.buildings[id]?.name) ?? id;
}

/** Version 2's establishment decks: activation 1–6 and 7–12. */
export type Deck = 'low' | 'high';
export const deckOf = (b: BuildingDef): Deck => (b.rolls[0] <= 6 ? 'low' : 'high');
/** Kinds of card on display in each Version 2 market row. */
export const ROW_SIZE = 5;
/** Version 2's opening build rounds. */
export const SETUP_ROUNDS = 3;
