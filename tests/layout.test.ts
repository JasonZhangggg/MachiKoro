import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILDING_IDS, LANDMARK_IDS, type CardId } from '../shared/cards';
import { COPY_LAYOUT, DECOR_PINES, DOCK, ISLAND_RADIUS, LOTS, SILO } from '../client/scene/layout';
import { model } from '../client/scene/models';

const ALL: CardId[] = [...BUILDING_IDS, ...LANDMARK_IDS];

function horizontalExtent(g: THREE.BufferGeometry, ox = 0, oz = 0): number {
  const p = g.attributes.position;
  let m = 0;
  for (let i = 0; i < p.count; i++) m = Math.max(m, Math.hypot(p.getX(i) + ox, p.getZ(i) + oz));
  return m;
}

describe('island layout', () => {
  it('has exactly one lot per card', () => {
    expect(Object.keys(LOTS).sort()).toEqual([...ALL].sort());
  });

  it('lots never overlap each other', () => {
    for (let i = 0; i < ALL.length; i++) {
      for (let j = i + 1; j < ALL.length; j++) {
        const a = LOTS[ALL[i]], b = LOTS[ALL[j]];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        expect(d, `${ALL[i]} vs ${ALL[j]}`).toBeGreaterThanOrEqual(a.r + b.r - 1e-9);
      }
    }
  });

  it('land lots sit inside the island top', () => {
    for (const id of ALL) {
      const l = LOTS[id];
      if (!l.water) expect(Math.hypot(l.x, l.z) + l.r, id).toBeLessThanOrEqual(ISLAND_RADIUS - 0.2);
    }
  });

  it('scenery stays clear of lots', () => {
    for (const id of ALL) {
      const l = LOTS[id];
      for (const p of DECOR_PINES) expect(Math.hypot(l.x - p.x, l.z - p.z), `${id} vs pine`).toBeGreaterThanOrEqual(l.r + p.r);
      expect(Math.hypot(l.x - SILO.x, l.z - SILO.z), `${id} vs silo`).toBeGreaterThanOrEqual(l.r + SILO.r);
      const nx = Math.max(DOCK.x - DOCK.w / 2, Math.min(l.x, DOCK.x + DOCK.w / 2));
      const nz = Math.max(DOCK.z0, Math.min(l.z, DOCK.z1));
      expect(Math.hypot(l.x - nx, l.z - nz), `${id} vs dock`).toBeGreaterThanOrEqual(l.r);
    }
  });

  it('the missile silo sits on the island, clear of the dock and crates', () => {
    expect(Math.hypot(SILO.x, SILO.z) + SILO.r).toBeLessThanOrEqual(ISLAND_RADIUS - 0.4);
    expect(SILO.x + SILO.r).toBeLessThan(DOCK.x - DOCK.w / 2);
    expect(Math.hypot(SILO.x - 1.4, SILO.z - 4.9)).toBeGreaterThan(SILO.r + 0.4);
  });

  it('copies of a building stay inside their lot without touching', () => {
    for (const copies of COPY_LAYOUT) {
      for (const c of copies) expect(Math.hypot(c.x, c.z) + c.s).toBeLessThanOrEqual(1 + 1e-9);
      for (let i = 0; i < copies.length; i++) {
        for (let j = i + 1; j < copies.length; j++) {
          const a = copies[i], b = copies[j];
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(a.s + b.s - 1e-9);
        }
      }
    }
  });

  it('every model fits its lot footprint', () => {
    for (const id of ALL) {
      const m = model(id);
      expect(horizontalExtent(m.geo), id).toBeLessThanOrEqual(LOTS[id].r);
      if (m.spinner?.kind === 'solid') {
        expect(horizontalExtent(m.spinner.geo, m.spinner.pos[0], m.spinner.pos[2]) , `${id} spinner`).toBeLessThanOrEqual(LOTS[id].r);
      }
    }
  });
});
