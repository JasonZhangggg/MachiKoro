import type { CardId } from '../../shared/cards';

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

const B = 1.0;
const L = 1.2;

export const LOTS: Record<CardId, Lot> = {
  lighthouse: { x: -3.5, z: -3.6, r: L },
  market: { x: -1.2, z: -4.5, r: L },
  windmill: { x: 1.2, z: -4.5, r: L },
  observatory: { x: 3.5, z: -3.6, r: L },

  pines: { x: -4.2, z: -1.4, r: B },
  quarry: { x: -2.1, z: -1.4, r: B },
  festival: { x: 0, z: -1.4, r: B },
  customs: { x: 2.1, z: -1.4, r: B },
  cannery: { x: 4.2, z: -1.4, r: B },

  orchard: { x: -4.4, z: 0.75, r: B },
  tavern: { x: -2.2, z: 0.75, r: B },
  fruitstand: { x: 0, z: 0.75, r: B },
  chowder: { x: 2.2, z: 0.75, r: B },
  workshop: { x: 4.4, z: 0.75, r: B },

  goats: { x: -2.4, z: 2.95, r: B },
  bakery: { x: -0.3, z: 2.95, r: B },
  store: { x: 1.8, z: 2.95, r: B },

  kelp: { x: -5.6, z: 5.6, r: B, water: true },
  boat: { x: 4.75, z: 6.3, r: B, water: true },
};

/** Decorative scenery that must stay clear of every lot (checked by tests/layout.test.ts). */
export const DOCK = { x: 3.15, z0: 5.0, z1: 8.4, w: 1.0 };

/** Open sand where the winner's missile silo rises at game over. */
export const SILO = { x: -1.1, z: 4.95, r: 0.62 };

export const DECOR_PINES: readonly { x: number; z: number; r: number; h: number }[] = [
  { x: -5.6, z: -2.9, r: 0.45, h: 1.9 },
  { x: -5.2, z: -4.5, r: 0.4, h: 1.5 },
  { x: -2.2, z: -5.9, r: 0.42, h: 1.7 },
  { x: 0.0, z: -6.0, r: 0.4, h: 2.1 },
  { x: 2.3, z: -5.85, r: 0.38, h: 1.6 },
  { x: 5.5, z: -2.2, r: 0.42, h: 1.8 },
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
