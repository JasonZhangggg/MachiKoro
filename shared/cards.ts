export type Kind = 'tide' | 'shop' | 'tavern' | 'grand';
export type Tag = 'sea' | 'farm' | 'craft';

export type Effect =
  | { t: 'gain'; amount: number }
  | { t: 'gainPer'; amount: number; per: Tag }
  | { t: 'steal'; amount: number }
  | { t: 'taxAll'; amount: number }
  | { t: 'taxRichest'; amount: number };

export interface BuildingDef {
  id: BuildingId;
  name: string;
  kind: Kind;
  rolls: readonly number[];
  cost: number;
  effect: Effect;
  tag?: Tag;
  marketBoost?: true;
  blurb: string;
}

export const BUILDING_IDS = [
  'kelp', 'goats', 'bakery', 'tavern', 'store', 'pines', 'festival', 'customs',
  'workshop', 'boat', 'cannery', 'quarry', 'chowder', 'orchard', 'fruitstand',
] as const;
export type BuildingId = (typeof BUILDING_IDS)[number];

export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  kelp: { id: 'kelp', name: 'Kelp Bed', kind: 'tide', rolls: [1], cost: 1, tag: 'sea', effect: { t: 'gain', amount: 1 }, blurb: 'Earn 1 on anyone’s roll.' },
  goats: { id: 'goats', name: 'Goat Meadow', kind: 'tide', rolls: [2], cost: 1, tag: 'farm', effect: { t: 'gain', amount: 1 }, blurb: 'Earn 1 on anyone’s roll.' },
  bakery: { id: 'bakery', name: 'Bakehouse', kind: 'shop', rolls: [2, 3], cost: 1, marketBoost: true, effect: { t: 'gain', amount: 1 }, blurb: 'Earn 1 on your roll.' },
  tavern: { id: 'tavern', name: 'Harbor Tavern', kind: 'tavern', rolls: [3], cost: 2, marketBoost: true, effect: { t: 'steal', amount: 1 }, blurb: 'Take 1 from the roller.' },
  store: { id: 'store', name: 'Corner Store', kind: 'shop', rolls: [4], cost: 2, marketBoost: true, effect: { t: 'gain', amount: 3 }, blurb: 'Earn 3 on your roll.' },
  pines: { id: 'pines', name: 'Pine Grove', kind: 'tide', rolls: [5], cost: 3, tag: 'craft', effect: { t: 'gain', amount: 1 }, blurb: 'Earn 1 on anyone’s roll.' },
  festival: { id: 'festival', name: 'Festival Plaza', kind: 'grand', rolls: [6], cost: 6, effect: { t: 'taxAll', amount: 2 }, blurb: 'Take 2 from every rival on your roll.' },
  customs: { id: 'customs', name: 'Customs House', kind: 'grand', rolls: [6], cost: 7, effect: { t: 'taxRichest', amount: 4 }, blurb: 'Take 4 from the richest rival on your roll.' },
  workshop: { id: 'workshop', name: 'Boat Workshop', kind: 'shop', rolls: [7], cost: 4, effect: { t: 'gainPer', amount: 2, per: 'craft' }, blurb: 'Earn 2 per Pine Grove and Quarry you own.' },
  boat: { id: 'boat', name: 'Fishing Boat', kind: 'tide', rolls: [8], cost: 4, tag: 'sea', effect: { t: 'gain', amount: 2 }, blurb: 'Earn 2 on anyone’s roll.' },
  cannery: { id: 'cannery', name: 'Cannery', kind: 'shop', rolls: [8], cost: 5, effect: { t: 'gainPer', amount: 2, per: 'sea' }, blurb: 'Earn 2 per Kelp Bed and Fishing Boat you own.' },
  quarry: { id: 'quarry', name: 'Stone Quarry', kind: 'tide', rolls: [9], cost: 6, tag: 'craft', effect: { t: 'gain', amount: 4 }, blurb: 'Earn 4 on anyone’s roll.' },
  chowder: { id: 'chowder', name: 'Chowder Shack', kind: 'tavern', rolls: [9, 10], cost: 3, marketBoost: true, effect: { t: 'steal', amount: 2 }, blurb: 'Take 2 from the roller.' },
  orchard: { id: 'orchard', name: 'Lemon Orchard', kind: 'tide', rolls: [10], cost: 3, tag: 'farm', effect: { t: 'gain', amount: 3 }, blurb: 'Earn 3 on anyone’s roll.' },
  fruitstand: { id: 'fruitstand', name: 'Fruit Stand', kind: 'shop', rolls: [11, 12], cost: 2, effect: { t: 'gainPer', amount: 2, per: 'farm' }, blurb: 'Earn 2 per Goat Meadow and Lemon Orchard you own.' },
};

export const LANDMARK_IDS = ['lighthouse', 'market', 'windmill', 'observatory'] as const;
export type LandmarkId = (typeof LANDMARK_IDS)[number];

export interface LandmarkDef {
  id: LandmarkId;
  name: string;
  cost: number;
  blurb: string;
}

export const LANDMARKS: Record<LandmarkId, LandmarkDef> = {
  lighthouse: { id: 'lighthouse', name: 'Lighthouse', cost: 5, blurb: 'You may roll two dice.' },
  market: { id: 'market', name: 'Harbor Market', cost: 9, blurb: 'Bakehouse, Corner Store and taverns earn 1 more.' },
  windmill: { id: 'windmill', name: 'Windmill', cost: 15, blurb: 'Roll doubles to take another turn.' },
  observatory: { id: 'observatory', name: 'Observatory', cost: 20, blurb: 'Once per turn you may reroll.' },
};

export type CardId = BuildingId | LandmarkId;

export const isLandmark = (id: string): id is LandmarkId => id in LANDMARKS;
export const isBuilding = (id: string): id is BuildingId => id in BUILDINGS;

export const SUPPLY_PER_CARD = 6;
export const STARTING_COINS = 3;
export const STARTING_BUILDINGS: readonly BuildingId[] = ['kelp', 'bakery'];
export const MAX_PLAYERS = 4;
