import type { BuildingId } from '../../shared/cards';

/** Island-local frame: +z faces away from the central raft (towards the default camera), y=0 is sea level. */
export const ISLAND_TOP = 0.7;
export const ISLAND_RADIUS = 6.5;
export const RING_RADIUS = 15;

export interface Lot {
  x: number;
  z: number;
  /** Footprint radius; models are authored to fit inside it. */
  r: number;
  water?: true;
}

const B = 0.9;
/** Landmark lots: also the footprint landmark models are scaled to. */
export const LANDMARK_R = 1.1;
/** Hex-grid spacing for building lots: neighbours just touch. */
const DX = 1.8, DZ = 1.56;

/** Landmarks take these spots along the back of the island in the order they are built. */
export const LANDMARK_SLOTS: readonly Lot[] = [
  { x: -1.2, z: -4.75, r: LANDMARK_R },
  { x: 1.2, z: -4.75, r: LANDMARK_R },
  { x: -3.5, z: -3.75, r: LANDMARK_R },
  { x: 3.5, z: -3.75, r: LANDMARK_R },
];

/** One lot per establishment. Cards used by both versions sit in the middle; version-only ones fill the edges. */
export const LOTS: Record<BuildingId, Lot> = {
  pines: { x: -1.5 * DX, z: -DZ, r: B },
  festival: { x: -0.5 * DX, z: -DZ, r: B },
  exchange: { x: 0.5 * DX, z: -DZ, r: B },
  customs: { x: 1.5 * DX, z: -DZ, r: B },
  tollhouse: { x: 0, z: -2 * DZ, r: B },

  quarry: { x: -2 * DX, z: 0, r: B },
  orchard: { x: -DX, z: 0, r: B },
  fruitstand: { x: 0, z: 0, r: B },
  creamery: { x: DX, z: 0, r: B },
  workshop: { x: 2 * DX, z: 0, r: B },

  goats: { x: -1.5 * DX, z: DZ, r: B },
  tavern: { x: -0.5 * DX, z: DZ, r: B },
  chowder: { x: 0.5 * DX, z: DZ, r: B },
  store: { x: 1.5 * DX, z: DZ, r: B },

  bakery: { x: -DX, z: 2 * DZ, r: B },

  flowers: { x: -2.5 * DX, z: -DZ, r: B },
  berries: { x: 2.5 * DX, z: -DZ, r: B },
  florist: { x: -2.5 * DX, z: DZ, r: B },
  barley: { x: 2.5 * DX, z: DZ, r: B },
  warehouse: { x: -2 * DX, z: 2 * DZ, r: B },
  oysters: { x: 0, z: 2 * DZ, r: B },
  crabroll: { x: DX, z: 2 * DZ, r: B },
  cidery: { x: 2 * DX, z: 2 * DZ, r: B },

  kelp: { x: -5.6, z: 5.6, r: 1.0, water: true },
};

/** Decorative scenery that must stay clear of every lot (checked by tests/layout.test.ts). */
export const DOCK = { x: 3.15, z0: 5.0, z1: 8.4, w: 1.0 };

/** The gold ring on the sand where coins land. */
export const COIN_PAD = { x: 0.3, z: 5.0, r: 0.5 };

/** Open sand where the winner's missile silo rises at game over. */
export const SILO = { x: -1.1, z: 4.95, r: 0.62 };

export const DECOR_PINES: readonly { x: number; z: number; r: number; h: number }[] = [
  { x: -5.6, z: -2.9, r: 0.45, h: 1.9 },
  { x: -5.2, z: -4.5, r: 0.4, h: 1.5 },
  { x: -2.2, z: -5.9, r: 0.42, h: 1.7 },
  { x: 0.0, z: -6.0, r: 0.4, h: 2.1 },
  { x: 2.3, z: -5.85, r: 0.38, h: 1.6 },
  { x: 5.6, z: -3.0, r: 0.42, h: 1.8 },
  { x: 5.9, z: 0.0, r: 0.36, h: 1.4 },
  { x: -5.9, z: 1.2, r: 0.38, h: 1.5 },
];

/** Positions of up to three copies inside a lot (relative to its centre, in units of lot radius) and their scale. */
export const COPY_LAYOUT: readonly (readonly { x: number; z: number; s: number }[])[] = [
  [],
  [{ x: 0, z: 0, s: 1 }],
  [{ x: -0.505, z: 0, s: 0.49 }, { x: 0.505, z: 0, s: 0.49 }],
  [{ x: 0, z: -0.54, s: 0.46 }, { x: -0.466, z: 0.27, s: 0.46 }, { x: 0.466, z: 0.27, s: 0.46 }],
];
