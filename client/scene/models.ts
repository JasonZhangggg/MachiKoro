import * as THREE from 'three';
import { isLandmark, type CardId } from '../../shared/cards';
import { mulberry32 } from '../anim';
import { C, Geo, box, cone, cyl, dodeca, gable, ico, jitter, paintByFacing } from './geo';
import { LANDMARK_R, LOTS } from './layout';

export interface Spinner {
  geo: THREE.BufferGeometry;
  kind: 'beam' | 'solid';
  pos: readonly [number, number, number];
  axis: 'y' | 'z';
  speed: number;
}

export interface ModelDef {
  geo: THREE.BufferGeometry;
  height: number;
  spinner?: Spinner;
  /** Floats on the water and should bob. */
  bob?: boolean;
}

const PI = Math.PI;

export function pine(g: Geo, x: number, z: number, k: number, col: string) {
  g.add(cyl(0.05 * k, 0.08 * k, 0.28 * k, 5), C.woodDark, [x, 0, z]);
  g.add(cone(0.4 * k, 0.75 * k, 7), col, [x, 0.22 * k, z]);
  g.add(cone(0.3 * k, 0.6 * k, 7), col, [x, 0.6 * k, z]);
  g.add(cone(0.18 * k, 0.42 * k, 6), col, [x, 0.95 * k, z]);
}

function windowAt(g: Geo, x: number, y: number, z: number, w = 0.18, h = 0.16, rotY = 0) {
  g.add(box(w + 0.05, h + 0.05, 0.02), C.white, [x, y - 0.025, z], [0, rotY, 0]);
  g.add(box(w, h, 0.03), C.glass, [x, y, z], [0, rotY, 0]);
}

function goat(g: Geo, x: number, z: number, ry: number, col: string) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  g.add(box(0.34, 0.18, 0.18), col, at(0, 0.13, 0), [0, ry, 0]);
  for (const [lx, lz] of [[-0.12, -0.06], [0.12, -0.06], [-0.12, 0.06], [0.12, 0.06]]) g.add(box(0.05, 0.13, 0.05), C.ink, at(lx, 0, lz), [0, ry, 0]);
  g.add(box(0.13, 0.13, 0.12), col, at(0.2, 0.26, 0), [0, ry, 0]);
  g.add(cone(0.025, 0.09, 4), C.ink, at(0.19, 0.38, -0.035), [0, ry, -0.4]);
  g.add(cone(0.025, 0.09, 4), C.ink, at(0.19, 0.38, 0.035), [0, ry, -0.4]);
  g.add(box(0.05, 0.05, 0.05), C.ink, at(-0.18, 0.24, 0), [0, ry, 0]);
}

function stripedCanopy(g: Geo, w: number, z: number, y: number, tilt: number, depth: number, n: number, col: string = C.roof) {
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    g.add(box(sw, 0.035, depth), i % 2 ? C.white : col, [-w / 2 + sw * (i + 0.5), y, z], [tilt, 0, 0]);
  }
}

function crate(g: Geo, x: number, y: number, z: number, s: number, ry = 0) {
  g.add(box(s, s, s), C.wood, [x, y, z], [0, ry, 0]);
  g.add(box(s + 0.012, s * 0.16, s + 0.012), C.woodDark, [x, y + s * 0.42, z], [0, ry, 0]);
}

function barrel(g: Geo, x: number, y: number, z: number, r = 0.08, h = 0.2) {
  g.add(cyl(r * 0.92, r * 0.92, h, 8), C.wood, [x, y, z]);
  for (const t of [0.18, 0.7]) g.add(cyl(r, r, h * 0.12, 8), C.woodDark, [x, y + h * t, z]);
}

function churn(g: Geo, x: number, z: number, k = 1) {
  g.add(cyl(0.07 * k, 0.075 * k, 0.17 * k, 7), C.milk, [x, 0, z]);
  g.add(cyl(0.035 * k, 0.07 * k, 0.07 * k, 7), C.milk, [x, 0.17 * k, z]);
  g.add(cyl(0.045 * k, 0.045 * k, 0.04 * k, 7), C.stoneDark, [x, 0.24 * k, z]);
}

function bollard(g: Geo, x: number, y: number, z: number) {
  g.add(cyl(0.045, 0.055, 0.1, 6), C.slate, [x, y, z]);
  g.add(cyl(0.065, 0.065, 0.03, 6), C.slate, [x, y + 0.1, z]);
}

/** An eight-sided hull stretched `sx` times along x, base at `y`, with a deck-coloured top. */
function hull(g: Geo, x: number, y: number, z: number, rt: number, rb: number, h: number, sx: number, deck: string, side: string) {
  const hg = new Geo().add(new THREE.CylinderGeometry(rt, rb, h, 8, 1).scale(sx, 1, 1), side).build();
  paintByFacing(hg, deck, side, 0.7);
  g.addGeo(hg, [x, y + h / 2, z]);
}

/** Half-cylinder vault of radius `r` running `len` along x, springing from y=0. */
function vault(r: number, len: number, seg = 12): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, len, seg, 1, false, 0, PI).rotateZ(PI / 2);
}

/** A ship's anchor standing on a plinth, facing +z, about 0.7 tall. */
function anchor(g: Geo, x: number, z: number, ry = 0) {
  const a = new Geo();
  a.add(box(0.36, 0.08, 0.16), C.stoneDark);
  a.add(box(0.05, 0.5, 0.05), C.slate, [0, 0.08, 0]);
  a.add(new THREE.TorusGeometry(0.06, 0.018, 4, 8), C.slate, [0, 0.64, 0]);
  a.add(box(0.26, 0.045, 0.045), C.slate, [0, 0.5, 0]);
  a.add(new THREE.TorusGeometry(0.16, 0.026, 4, 10, PI), C.slate, [0, 0.3, 0], [0, 0, PI]);
  for (const s of [-1, 1]) a.add(cone(0.045, 0.11, 4), C.slate, [s * 0.16, 0.27, 0]);
  g.addGeo(a.build(), [x, 0, z], [0, ry, 0]);
}

/** A carousel horse centred on its pole at height `y`, nose towards local +x. */
function horse(g: Geo, x: number, y: number, z: number, ry: number, k: number, col: string, saddle: string) {
  const h = new Geo();
  h.add(box(0.26, 0.1, 0.08), col, [0, -0.05, 0]);
  h.add(box(0.06, 0.14, 0.06), col, [0.11, 0, 0], [0, 0, -0.5]);
  h.add(box(0.12, 0.06, 0.06), col, [0.17, 0.11, 0], [0, 0, -0.3]);
  h.add(box(0.03, 0.12, 0.065), C.ink, [0.08, 0.04, 0], [0, 0, -0.5]);
  for (const [lx, lz, t] of [[0.1, -0.025, 0.7], [0.1, 0.025, 0.4], [-0.1, -0.025, -0.5], [-0.1, 0.025, -0.3]]) {
    h.add(box(0.025, 0.12, 0.025).translate(0, -0.12, 0), col, [lx, -0.04, lz], [0, 0, t]);
  }
  h.add(box(0.025, 0.12, 0.025).translate(0, -0.12, 0), C.ink, [-0.13, 0.04, 0], [0, 0, -0.6]);
  h.add(box(0.09, 0.025, 0.09), saddle, [-0.01, 0.05, 0]);
  g.addGeo(h.build(), [x, y, z], [0, ry, 0], k);
}

/** A bound sheaf of grain, waisted in the middle. */
function sheaf(g: Geo, x: number, z: number, k = 1) {
  g.add(cyl(0.05 * k, 0.1 * k, 0.16 * k, 7), C.barleyDark, [x, 0.04, z]);
  g.add(cyl(0.056 * k, 0.056 * k, 0.03 * k, 7), C.woodDark, [x, 0.04 + 0.14 * k, z]);
  g.add(cyl(0.11 * k, 0.05 * k, 0.14 * k, 7), C.barley, [x, 0.04 + 0.16 * k, z]);
  g.add(cone(0.1 * k, 0.08 * k, 7), C.barleyDark, [x, 0.04 + 0.3 * k, z]);
}

function lampPost(g: Geo, x: number, y: number, z: number, h = 0.5) {
  g.add(cyl(0.015, 0.022, h, 5), C.ink, [x, y, z]);
  g.add(ico(0.045), '#ffe9a8', [x, y + h + 0.02, z]);
  g.add(cone(0.05, 0.05, 5), C.ink, [x, y + h + 0.05, z]);
}

function customsHouse(): ModelDef {
  const g = new Geo();
  g.add(box(1.2, 0.12, 0.88), C.stone);
  g.add(box(0.6, 0.06, 0.12), C.stone, [0, 0, 0.5]);
  g.add(box(1.0, 0.56, 0.42), C.cream, [0, 0.12, -0.18]);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) g.add(cyl(0.055, 0.065, 0.5, 7), C.white, [x, 0.12, 0.3]);
  g.add(box(1.14, 0.1, 0.84), C.white, [0, 0.62, 0.02]);
  g.add(gable(1.14, 0.26, 0.84), C.white, [0, 0.72, 0.02]);
  g.add(box(0.22, 0.32, 0.03), C.woodDark, [0, 0.12, 0.035]);
  g.add(cyl(0.015, 0.015, 0.55, 4), C.ink, [0.42, 0.72, -0.25]);
  g.add(box(0.26, 0.15, 0.015), C.teal, [0.56, 1.07, -0.25]);
  return { geo: g.build(), height: 1.3 };
}

/** Rescales a finished model, e.g. a building's design reused at landmark size. */
function grown(m: ModelDef, k: number): ModelDef {
  m.geo.scale(k, k, k);
  m.geo.computeBoundingSphere();
  m.geo.computeBoundingBox();
  m.height *= k;
  return m;
}

/** Models are authored to fit 0.9 (building) / 1.1 (landmark) footprints and scaled to the lots they occupy. */
const AUTHORED_R = { building: 0.9, landmark: 1.1 };

const BUILDERS: Record<CardId, () => ModelDef> = {
  kelp() {
    const g = new Geo();
    const r = mulberry32(11);
    g.add(jitter(dodeca(0.3), 0.08, 3), C.stoneDark, [-0.35, -0.05, -0.25], [0, 0, 0], [1, 0.7, 1]);
    g.add(jitter(dodeca(0.2), 0.06, 4), C.stone, [0.4, -0.04, 0.3], [0, 0, 0], [1, 0.7, 1]);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * PI * 2 + r() * 0.5;
      const d = 0.12 + r() * 0.48;
      const h = 0.7 + r() * 0.7;
      g.add(cone(0.1, h, 4), i % 2 ? C.kelp : C.kelp2, [Math.cos(a) * d, -0.05, Math.sin(a) * d], [(r() - 0.5) * 0.45, r() * PI, (r() - 0.5) * 0.45]);
    }
    for (let i = 0; i < 4; i++) {
      const a = r() * PI * 2;
      g.add(cyl(0.13, 0.13, 0.03, 7), C.kelp2, [Math.cos(a) * 0.6, 0.02, Math.sin(a) * 0.6]);
    }
    return { geo: g.build(), height: 1.1 };
  },

  goats() {
    const g = new Geo();
    g.add(cyl(0.85, 0.85, 0.04, 12), C.grass);
    const f = 0.58;
    for (const [x, z] of [[-f, -f], [f, -f], [-f, f], [f, f], [0, -f], [-f, 0], [f, 0]]) g.add(box(0.07, 0.34, 0.07), C.wood, [x, 0, z]);
    for (const y of [0.14, 0.27]) {
      g.add(box(2 * f, 0.045, 0.04), C.wood, [0, y, -f]);
      g.add(box(0.04, 0.045, 2 * f), C.wood, [-f, y, 0]);
      g.add(box(0.04, 0.045, 2 * f), C.wood, [f, y, 0]);
      g.add(box(0.36, 0.045, 0.04), C.wood, [-f + 0.18, y, f]);
      g.add(box(0.36, 0.045, 0.04), C.wood, [f - 0.18, y, f]);
    }
    goat(g, -0.2, -0.12, 0.5, C.white);
    goat(g, 0.18, 0.2, -2.4, '#d9c2a2');
    g.add(cyl(0.12, 0.12, 0.2, 8), '#e8c96a', [0.3, 0.12, -0.32], [PI / 2, 0, 0.3]);
    return { geo: g.build(), height: 0.6 };
  },

  bakery() {
    const g = new Geo();
    g.add(box(1.0, 0.6, 0.72), C.cream);
    g.add(gable(1.12, 0.42, 0.9), '#c96f3d', [0, 0.6, 0]);
    g.add(box(0.15, 0.5, 0.15), C.brick, [0.3, 0.55, -0.2]);
    g.add(box(0.19, 0.06, 0.19), C.stoneDark, [0.3, 1.05, -0.2]);
    g.add(box(0.2, 0.32, 0.03), C.woodDark, [-0.22, 0, 0.36]);
    windowAt(g, 0.22, 0.26, 0.365);
    g.add(box(0.5, 0.05, 0.22), C.wood, [0.15, 0.24, 0.55]);
    g.add(box(0.05, 0.24, 0.05), C.woodDark, [-0.05, 0, 0.55]);
    g.add(box(0.05, 0.24, 0.05), C.woodDark, [0.35, 0, 0.55]);
    for (const x of [0.0, 0.14, 0.28]) g.add(ico(0.065), C.goldDark, [x, 0.33, 0.55], [0, 0, 0], [1.3, 0.8, 1]);
    g.add(box(0.26, 0.16, 0.03), C.gold, [-0.22, 0.42, 0.38]);
    return { geo: g.build(), height: 1.1 };
  },

  tavern() {
    const g = new Geo();
    g.add(box(1.0, 0.62, 0.7), C.cabin);
    for (const x of [-0.49, 0.49]) for (const z of [-0.34, 0.34]) g.add(box(0.06, 0.62, 0.06), C.white, [x, 0, z]);
    g.add(gable(1.14, 0.48, 0.92), C.darkRoof, [0, 0.62, 0]);
    g.add(box(0.13, 0.4, 0.13), C.brick, [-0.3, 0.7, -0.15]);
    g.add(box(0.24, 0.38, 0.03), C.white, [0.18, 0, 0.355]);
    g.add(box(0.18, 0.34, 0.035), C.woodDark, [0.18, 0, 0.36]);
    windowAt(g, -0.2, 0.26, 0.355);
    windowAt(g, 0.505, 0.26, 0.0, 0.18, 0.16, PI / 2);
    g.add(box(1.0, 0.06, 0.26), C.wood, [0, 0, 0.48]);
    for (const x of [-0.47, -0.2, 0.45]) g.add(box(0.04, 0.22, 0.04), C.woodDark, [x, 0.06, 0.6]);
    g.add(box(0.55, 0.035, 0.03), C.woodDark, [-0.2, 0.25, 0.6]);
    g.add(box(0.2, 0.14, 0.03), C.gold, [-0.2, 0.5, 0.37]);
    return { geo: g.build(), height: 1.15 };
  },

  store() {
    const g = new Geo();
    g.add(box(0.95, 0.66, 0.68), '#9fd0e0');
    g.add(box(1.03, 0.08, 0.76), C.white, [0, 0.66, 0]);
    g.add(box(0.62, 0.22, 0.05), C.white, [0, 0.74, 0.2]);
    g.add(box(0.5, 0.12, 0.06), C.roof, [0, 0.79, 0.2]);
    g.add(box(0.5, 0.3, 0.03), C.glass, [-0.15, 0.13, 0.345]);
    g.add(box(0.18, 0.4, 0.03), C.woodDark, [0.3, 0, 0.345]);
    stripedCanopy(g, 0.95, 0.5, 0.52, 0.45, 0.32, 7);
    g.add(box(0.2, 0.16, 0.2), C.wood, [-0.32, 0, 0.55]);
    g.add(box(0.16, 0.13, 0.16), C.woodDark, [-0.1, 0, 0.6]);
    return { geo: g.build(), height: 0.96 };
  },

  pines() {
    const g = new Geo();
    pine(g, -0.38, -0.2, 1.15, C.pine);
    pine(g, 0.37, -0.28, 0.95, C.pine2);
    pine(g, 0.02, 0.38, 0.8, C.pineDark);
    g.add(cyl(0.09, 0.1, 0.12, 7), C.wood, [0.45, 0, 0.35]);
    return { geo: g.build(), height: 1.6 };
  },

  festival() {
    const g = new Geo();
    g.add(cyl(0.84, 0.86, 0.05, 12), '#efe5d4');
    const p = 0.55;
    const corners: [number, number][] = [[-p, -p], [p, -p], [p, p], [-p, p]];
    for (const [x, z] of corners) {
      g.add(cyl(0.03, 0.035, 1.0, 5), C.white, [x, 0, z]);
      g.add(ico(0.05), C.gold, [x, 1.02, z]);
    }
    const flags = [C.roof, C.gold, C.teal, C.sky, C.pine2, C.plum];
    let k = 0;
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = corners[i];
      const [x1, z1] = corners[(i + 1) % 4];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(-(z1 - z0), x1 - x0);
      g.add(box(len, 0.015, 0.015), C.ink, [(x0 + x1) / 2, 0.93, (z0 + z1) / 2], [0, ang, 0]);
      for (let j = 1; j < 6; j++) {
        const t = j / 6;
        const sag = Math.sin(t * PI) * 0.05;
        g.add(new THREE.ConeGeometry(0.06, 0.13, 3).rotateX(PI), flags[k++ % flags.length], [x0 + (x1 - x0) * t, 0.88 - sag, z0 + (z1 - z0) * t], [0, ang, 0], [1, 1, 0.3]);
      }
    }
    g.add(cyl(0.26, 0.3, 0.18, 8), C.stone, [0, 0.05, 0]);
    g.add(cyl(0.2, 0.2, 0.03, 8), C.sky, [0, 0.22, 0]);
    g.add(cyl(0.035, 0.035, 0.6, 6), C.white, [0, 0.2, 0]);
    g.add(ico(0.08), C.roof, [0, 0.82, 0]);
    return { geo: g.build(), height: 1.1 };
  },

  customs: customsHouse,
  /** The Version 2 landmark of the same name: the Customs House, grown to a landmark footprint. */
  customhouse: () => grown(customsHouse(), AUTHORED_R.landmark / AUTHORED_R.building),

  workshop() {
    const g = new Geo();
    g.add(box(1.16, 0.05, 0.86), C.wood);
    for (const x of [-0.53, 0.53]) for (const z of [-0.37, 0.37]) g.add(box(0.07, 0.72, 0.07), C.woodDark, [x, 0.05, z]);
    g.add(box(1.0, 0.5, 0.04), C.woodDark, [0, 0.05, -0.38]);
    g.add(gable(1.22, 0.36, 0.96), C.darkRoof, [0, 0.77, 0]);
    g.add(box(0.86, 0.06, 0.07), C.wood, [0, 0.12, 0.05]);
    for (let i = 0; i < 5; i++) {
      const x = -0.32 + i * 0.16;
      const r = 0.2 - Math.abs(i - 2) * 0.03;
      g.add(new THREE.TorusGeometry(r, 0.022, 3, 8, PI), '#e6b985', [x, 0.15 + r, 0.05], [0, PI / 2, PI]);
    }
    g.add(box(0.3, 0.26, 0.18), C.wood, [0.38, 0.05, -0.22]);
    return { geo: g.build(), height: 1.13 };
  },

  quarry() {
    const g = new Geo();
    g.add(jitter(dodeca(0.45), 0.12, 21), C.stone, [-0.22, 0.2, -0.2], [0, 0, 0], [1, 0.85, 1]);
    g.add(jitter(dodeca(0.34), 0.1, 22), C.stoneDark, [0.3, 0.15, -0.3]);
    g.add(jitter(dodeca(0.26), 0.08, 23), '#a9a49e', [-0.45, 0.1, 0.32]);
    for (const [x, z, ry] of [[0.25, 0.3, 0.2], [0.48, 0.18, -0.3], [0.36, 0.3, 0.6]] as const) {
      g.add(box(0.2, 0.16, 0.2), '#d6d1ca', [x, ry === 0.6 ? 0.16 : 0, z], [0, ry, 0]);
    }
    g.add(box(0.04, 0.5, 0.04), C.wood, [0.02, 0.0, 0.42], [0.3, 0, 0.5]);
    g.add(box(0.26, 0.05, 0.05), C.slate, [-0.09, 0.42, 0.53], [0.3, 0, 0.5]);
    return { geo: g.build(), height: 0.85 };
  },

  chowder() {
    const g = new Geo();
    g.add(cyl(0.38, 0.4, 0.45, 8), C.cream, [-0.15, 0, -0.12]);
    g.add(cone(0.56, 0.5, 8), '#d9b36a', [-0.15, 0.45, -0.12]);
    g.add(box(0.18, 0.3, 0.03), C.woodDark, [-0.15, 0, 0.27]);
    g.add(box(0.3, 0.12, 0.03), C.sky, [-0.15, 0.33, 0.27]);
    for (const a of [0, 1.2, 2.4]) g.add(box(0.28, 0.05, 0.05), C.woodDark, [0.45, 0.02, 0.35], [0, a, 0]);
    g.add(cone(0.1, 0.18, 5), C.orange, [0.45, 0.04, 0.35]);
    g.add(cyl(0.17, 0.12, 0.17, 8), C.slate, [0.45, 0.12, 0.35]);
    g.add(cyl(0.15, 0.15, 0.02, 8), '#f0e2c0', [0.45, 0.28, 0.35]);
    g.add(ico(0.07), C.white, [0.42, 0.42, 0.33]);
    g.add(ico(0.05), C.white, [0.48, 0.53, 0.3]);
    return { geo: g.build(), height: 0.95 };
  },

  orchard() {
    const g = new Geo();
    const r = mulberry32(7);
    for (const [x, z, k] of [[-0.42, -0.22, 1.05], [0.42, -0.2, 0.95], [0.0, 0.42, 0.85]] as const) {
      g.add(cyl(0.05, 0.07, 0.38 * k, 5), C.woodDark, [x, 0, z]);
      const cr = 0.32 * k;
      g.add(jitter(ico(cr), 0.07, Math.round(x * 100 + 5)), '#7cb85f', [x, 0.38 * k + cr * 0.8, z]);
      for (let i = 0; i < 5; i++) {
        const a = r() * PI * 2;
        const el = (r() - 0.3) * 1.1;
        g.add(ico(0.055), C.lemon, [x + Math.cos(a) * Math.cos(el) * cr, 0.38 * k + cr * 0.8 + Math.sin(el) * cr, z + Math.sin(a) * Math.cos(el) * cr]);
      }
    }
    g.add(cyl(0.12, 0.09, 0.12, 7), C.wood, [0.42, 0, 0.38]);
    for (const [x, z] of [[0.38, 0.38], [0.46, 0.36], [0.42, 0.44]]) g.add(ico(0.05), C.lemon, [x, 0.14, z]);
    return { geo: g.build(), height: 1.1 };
  },

  fruitstand() {
    const g = new Geo();
    g.add(box(0.9, 0.38, 0.4), C.wood, [0, 0, 0.02]);
    g.add(box(0.94, 0.04, 0.44), C.woodDark, [0, 0.38, 0.02]);
    for (const x of [-0.43, 0.43]) for (const z of [-0.2, 0.24]) g.add(box(0.04, z < 0 ? 0.95 : 0.8, 0.04), C.woodDark, [x, 0, z]);
    stripedCanopy(g, 0.98, 0.04, 0.88, -0.3, 0.6, 6);
    const fruit = [C.orange, C.roof, C.pine2];
    for (let i = 0; i < 3; i++) {
      const x = -0.28 + i * 0.28;
      g.add(box(0.22, 0.1, 0.22), C.wood, [x, 0.42, 0.06]);
      for (const [dx, dz] of [[-0.05, -0.04], [0.05, -0.04], [0, 0.05]]) g.add(ico(0.05), fruit[i], [x + dx, 0.55, 0.06 + dz]);
    }
    g.add(box(0.2, 0.14, 0.2), C.wood, [-0.35, 0, 0.45]);
    return { geo: g.build(), height: 1.0 };
  },

  creamery() {
    const g = new Geo();
    g.add(box(1.0, 0.66, 0.68), C.brick);
    g.add(gable(1.08, 0.3, 0.78), C.slate, [0, 0.66, 0]);
    g.add(cyl(0.1, 0.13, 1.35, 8), '#9c4634', [0.33, 0.2, -0.18]);
    g.add(cyl(0.11, 0.11, 0.09, 8), C.white, [0.33, 1.25, -0.18]);
    g.add(box(0.32, 0.4, 0.03), C.slate, [-0.2, 0, 0.345]);
    for (const x of [0.18, 0.38]) windowAt(g, x, 0.36, 0.345, 0.13, 0.14);
    // Milk sign: a cream board with a blue drop over the door.
    g.add(box(0.3, 0.17, 0.03), C.milk, [-0.2, 0.44, 0.35]);
    g.add(ico(0.04), C.sky, [-0.2, 0.505, 0.375], [0, 0, 0], [1, 1.15, 0.5]);
    g.add(cone(0.03, 0.06, 5), C.sky, [-0.2, 0.52, 0.375], [0, 0, 0], [1, 1, 0.5]);
    for (const [x, z, k] of [[0.08, 0.5, 1], [0.25, 0.53, 1], [0.4, 0.47, 0.8], [-0.45, 0.46, 0.85]] as const) churn(g, x, z, k);
    return { geo: g.build(), height: 1.55 };
  },

  exchange() {
    const g = new Geo();
    g.add(box(1.24, 0.1, 0.92), C.stone);
    g.add(box(0.5, 0.05, 0.12), C.stone, [0, 0, 0.52]);
    g.add(box(1.04, 0.5, 0.56), C.cream, [0, 0.1, -0.12]);
    g.add(box(1.1, 0.06, 0.62), C.plum, [0, 0.6, -0.12]);
    g.add(box(0.98, 0.42, 0.5), C.cream, [0, 0.66, -0.12]);
    g.add(box(1.06, 0.06, 0.58), C.white, [0, 1.08, -0.12]);
    g.add(gable(1.06, 0.24, 0.58), C.plum, [0, 1.14, -0.12]);
    g.add(box(0.28, 0.38, 0.03), C.white, [0, 0.1, 0.16]);
    g.add(box(0.22, 0.34, 0.035), C.woodDark, [0, 0.1, 0.165]);
    for (const x of [-0.34, 0.34]) windowAt(g, x, 0.3, 0.165, 0.2, 0.2);
    for (const x of [-0.3, 0, 0.3]) windowAt(g, x, 0.8, 0.135, 0.14, 0.18);
    // Balance-scale finial on the ridge.
    g.add(cyl(0.018, 0.018, 0.34, 5), C.gold, [0, 1.3, -0.12]);
    g.add(box(0.4, 0.025, 0.025), C.goldDark, [0, 1.6, -0.12]);
    g.add(cone(0.04, 0.06, 5), C.gold, [0, 1.63, -0.12]);
    for (const x of [-0.18, 0.18]) {
      g.add(box(0.01, 0.12, 0.01), C.ink, [x, 1.49, -0.12]);
      g.add(cyl(0.08, 0.04, 0.035, 8), C.gold, [x, 1.46, -0.12]);
    }
    crate(g, 0.4, 0.1, 0.38, 0.17, 0.2);
    crate(g, 0.41, 0.27, 0.37, 0.12, -0.2);
    crate(g, 0.23, 0.1, 0.42, 0.12, 0.5);
    barrel(g, -0.42, 0.1, 0.38);
    barrel(g, -0.26, 0.1, 0.42, 0.07, 0.17);
    return { geo: g.build(), height: 1.7 };
  },

  oysters() {
    const g = new Geo();
    g.add(box(0.94, 0.05, 0.92), C.wood);
    g.add(box(0.8, 0.55, 0.5), C.navy, [0, 0.05, -0.18]);
    g.add(gable(0.9, 0.3, 0.64), C.white, [0, 0.6, -0.18]);
    g.add(box(0.5, 0.2, 0.03), C.glass, [-0.1, 0.3, 0.075]);
    g.add(box(0.16, 0.38, 0.03), C.woodDark, [0.28, 0.05, 0.075]);
    stripedCanopy(g, 0.82, 0.2, 0.52, 0.42, 0.26, 6, C.teal);
    // Scallop sign on the gable end.
    const shell = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 7, 1, false, -PI / 2, PI);
    g.add(shell, '#f4b9a6', [0, 0.635, 0.16], [-PI / 2, 0, 0]);
    for (const a of [-1.0, -0.5, 0, 0.5, 1.0]) g.add(box(0.014, 0.13, 0.012), '#d98a74', [0, 0.635, 0.18], [0, 0, a]);
    g.add(box(0.09, 0.04, 0.035), '#d98a74', [0, 0.6, 0.165]);
    // Counter, stools and a plate of oysters.
    g.add(box(0.78, 0.26, 0.1), C.wood, [0, 0.05, 0.16]);
    g.add(box(0.84, 0.04, 0.16), C.woodDark, [0, 0.31, 0.17]);
    for (const x of [-0.26, 0.0, 0.26]) {
      g.add(cyl(0.025, 0.035, 0.18, 5), C.slate, [x, 0.05, 0.38]);
      g.add(cyl(0.07, 0.07, 0.035, 7), C.roof, [x, 0.23, 0.38]);
    }
    g.add(cyl(0.1, 0.1, 0.015, 8), C.white, [-0.15, 0.35, 0.17]);
    for (const [dx, dz] of [[-0.04, 0], [0.04, 0.02], [0, -0.04]]) g.add(ico(0.035), C.stone, [-0.15 + dx, 0.37, 0.17 + dz], [0, 0, 0], [1.3, 0.5, 1]);
    g.add(ico(0.035), C.lemon, [-0.06, 0.37, 0.2]);
    return { geo: g.build(), height: 0.96 };
  },

  flowers() {
    const g = new Geo();
    g.add(cyl(0.85, 0.85, 0.04, 12), C.grass);
    const cols = [C.roof, C.lemon, C.plum, C.pink, C.white, C.orange, C.sky];
    const r = mulberry32(17);
    for (let row = 0; row < 3; row++) {
      const z = -0.36 + row * 0.36;
      const w = row === 1 ? 1.2 : 1.0;
      g.add(box(w, 0.08, 0.24), C.soil, [0, 0.04, z]);
      g.add(box(w + 0.03, 0.05, 0.03), C.wood, [0, 0.04, z + 0.13]);
      const n = row === 1 ? 7 : 6;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.1 + (i * (w - 0.2)) / (n - 1);
        const zz = z + (r() - 0.5) * 0.06;
        g.add(cone(0.065, 0.12, 4), i % 2 ? C.pine2 : C.pine, [x, 0.08, zz], [0, r() * PI, 0]);
        g.add(ico(0.05), cols[(i * 2 + row * 3) % cols.length], [x + (r() - 0.5) * 0.03, 0.22 + r() * 0.05, zz]);
      }
    }
    // Watering can by the path.
    g.add(cyl(0.06, 0.07, 0.12, 7), C.teal, [0.48, 0.04, 0.56]);
    g.add(cyl(0.012, 0.018, 0.14, 4), C.teal, [0.52, 0.1, 0.56], [0, 0, -0.9]);
    g.add(box(0.012, 0.06, 0.08), C.teal, [0.48, 0.16, 0.56]);
    return { geo: g.build(), height: 0.35 };
  },

  florist() {
    const g = new Geo();
    g.add(box(0.92, 0.66, 0.62), C.blush, [0, 0, -0.1]);
    g.add(box(1.0, 0.07, 0.7), C.white, [0, 0.66, -0.1]);
    g.add(box(0.56, 0.2, 0.05), C.white, [0, 0.73, 0.17]);
    g.add(box(0.44, 0.1, 0.06), C.pine, [0, 0.78, 0.17]);
    for (const [x, c] of [[-0.12, C.pink], [0, C.lemon], [0.12, C.roof]] as const) g.add(ico(0.035), c, [x, 0.84, 0.21]);
    g.add(box(0.5, 0.3, 0.03), C.glass, [-0.15, 0.13, 0.215]);
    g.add(box(0.18, 0.4, 0.03), C.woodDark, [0.3, 0, 0.215]);
    stripedCanopy(g, 0.92, 0.36, 0.52, 0.45, 0.3, 7, C.pink);
    // Window box under the glass.
    g.add(box(0.52, 0.06, 0.08), C.wood, [-0.15, 0.06, 0.26]);
    for (let i = 0; i < 5; i++) g.add(ico(0.03), i % 2 ? C.lemon : C.plum, [-0.35 + i * 0.1, 0.13, 0.26]);
    // Flower buckets out front.
    const r = mulberry32(5);
    const buckets: [number, number, string][] = [[-0.36, 0.5, C.roof], [-0.17, 0.54, C.lemon], [0.05, 0.53, C.plum], [0.24, 0.5, C.pink]];
    for (const [x, z, c] of buckets) {
      g.add(cyl(0.07, 0.055, 0.12, 7), C.slate, [x, 0, z]);
      g.add(ico(0.06), C.pine2, [x, 0.16, z], [0, 0, 0], [1, 0.7, 1]);
      for (let i = 0; i < 3; i++) {
        const a = r() * PI * 2;
        g.add(ico(0.035), c, [x + Math.cos(a) * 0.035, 0.2 + r() * 0.06, z + Math.sin(a) * 0.035]);
      }
    }
    return { geo: g.build(), height: 1.0 };
  },

  crabroll() {
    const g = new Geo();
    g.add(box(0.62, 0.62, 0.52), C.sky, [0, 0, -0.12]);
    g.add(box(0.66, 0.08, 0.56), C.white, [0, 0, -0.12]);
    g.add(box(0.44, 0.22, 0.03), C.ink, [0, 0.3, 0.145]);
    g.add(box(0.54, 0.04, 0.16), C.wood, [0, 0.28, 0.2]);
    g.add(box(0.76, 0.06, 0.68), C.white, [0, 0.62, -0.08]);
    g.add(box(0.78, 0.05, 0.7), C.roof, [0, 0.6, -0.08]);
    // Rolls on the counter.
    for (const x of [-0.14, 0.04]) {
      g.add(cyl(0.04, 0.04, 0.16, 6), C.goldDark, [x + 0.08, 0.34, 0.21], [0, 0, PI / 2]);
      g.add(box(0.12, 0.025, 0.04), '#f08a6c', [x, 0.37, 0.21]);
    }
    // Red crab sign on the roof.
    const cy = 0.82;
    g.add(box(0.06, 0.12, 0.06), C.woodDark, [0, 0.68, -0.08]);
    g.add(ico(0.15), C.cabin, [0, cy, -0.04], [0, 0, 0], [1.3, 0.55, 0.95]);
    for (const s of [-1, 1]) {
      g.add(cyl(0.012, 0.012, 0.08, 4), C.cabin, [s * 0.05, cy + 0.04, 0.06]);
      g.add(ico(0.025), C.ink, [s * 0.05, cy + 0.12, 0.06]);
      g.add(box(0.16, 0.03, 0.03), C.cabin, [s * 0.2, cy, 0.05], [0, -s * 0.6, s * 0.5]);
      g.add(ico(0.06), C.roof, [s * 0.27, cy + 0.08, 0.13], [0, 0, 0], [1, 0.8, 1.3]);
      for (const z of [-0.12, -0.04, 0.03]) g.add(box(0.14, 0.025, 0.025), C.cabin, [s * 0.2, cy - 0.06, z - 0.02], [0, -s * 0.3 * (z + 0.04) * 6, -s * 0.6]);
    }
    // Table and stool.
    g.add(cyl(0.025, 0.04, 0.26, 5), C.slate, [0.42, 0, 0.42]);
    g.add(cyl(0.13, 0.13, 0.03, 8), C.white, [0.42, 0.26, 0.42]);
    g.add(cyl(0.06, 0.07, 0.16, 6), C.wood, [0.2, 0, 0.55]);
    g.add(cyl(0.05, 0.05, 0.16, 6), C.wood, [0.6, 0, 0.22]);
    return { geo: g.build(), height: 1.05 };
  },

  gazette() {
    const g = new Geo();
    g.add(box(1.2, 0.08, 0.86), C.stone);
    g.add(box(1.06, 0.62, 0.58), C.cream, [0, 0.08, -0.1]);
    g.add(box(1.12, 0.06, 0.64), C.plum, [0, 0.7, -0.1]);
    g.add(box(1.0, 0.42, 0.54), C.cream, [0, 0.76, -0.1]);
    g.add(box(1.08, 0.06, 0.62), C.white, [0, 1.18, -0.1]);
    g.add(box(0.3, 0.42, 0.03), C.white, [0, 0.08, 0.195]);
    g.add(box(0.24, 0.38, 0.035), C.woodDark, [0, 0.08, 0.2]);
    for (const x of [-0.35, 0.35]) windowAt(g, x, 0.32, 0.195, 0.24, 0.22);
    for (const x of [-0.32, 0, 0.32]) windowAt(g, x, 0.9, 0.175, 0.14, 0.18);
    // Masthead sign above the roofline.
    for (const x of [-0.3, 0.3]) g.add(box(0.04, 0.2, 0.04), C.slate, [x, 1.22, 0.1]);
    g.add(box(0.8, 0.26, 0.05), C.plum, [0, 1.36, 0.1]);
    g.add(box(0.72, 0.18, 0.06), C.white, [0, 1.4, 0.1]);
    for (const [x, w] of [[-0.24, 0.12], [-0.08, 0.1], [0.07, 0.12], [0.23, 0.1]]) g.add(box(w, 0.08, 0.065), C.ink, [x, 1.45, 0.1]);
    g.add(box(0.6, 0.015, 0.065), C.ink, [0, 1.42, 0.1]);
    // Press-room chimney with smoke.
    g.add(cyl(0.09, 0.11, 0.6, 8), C.brick, [0.36, 1.18, -0.24]);
    g.add(cyl(0.12, 0.12, 0.06, 8), C.slate, [0.36, 1.76, -0.24]);
    g.add(ico(0.08), C.white, [0.36, 1.9, -0.26]);
    g.add(ico(0.06), C.white, [0.3, 2.02, -0.3]);
    // Bundled papers out front.
    for (const [x, y, z, ry] of [[0.38, 0.08, 0.38, 0.2], [0.4, 0.17, 0.37, -0.3], [-0.38, 0.08, 0.38, 0.1]] as const) {
      g.add(box(0.2, 0.09, 0.14), C.white, [x, y, z], [0, ry, 0]);
      g.add(box(0.03, 0.095, 0.145), C.ink, [x, y, z], [0, ry, 0]);
    }
    return { geo: g.build(), height: 2.05 };
  },

  tollhouse() {
    const g = new Geo();
    g.add(box(0.34, 0.03, 1.1), C.sand, [0.42, 0, 0]);
    g.add(box(0.72, 0.08, 0.72), C.stoneDark, [-0.3, 0, -0.06]);
    g.add(box(0.62, 0.62, 0.62), C.stone, [-0.3, 0.08, -0.06]);
    g.add(box(0.68, 0.06, 0.68), C.stoneDark, [-0.3, 0.7, -0.06]);
    g.add(new THREE.ConeGeometry(0.5, 0.44, 4).translate(0, 0.22, 0), C.slate, [-0.3, 0.76, -0.06], [0, PI / 4, 0]);
    g.add(cyl(0.012, 0.012, 0.3, 4), C.ink, [-0.3, 1.18, -0.06]);
    g.add(box(0.16, 0.1, 0.012), C.plum, [-0.21, 1.36, -0.06]);
    g.add(box(0.2, 0.3, 0.03), C.woodDark, [-0.3, 0.08, 0.255]);
    // Coin emblem over the door.
    g.add(cyl(0.12, 0.12, 0.03, 12), C.gold, [-0.3, 0.53, 0.25], [PI / 2, 0, 0]);
    g.add(cyl(0.08, 0.08, 0.04, 12), C.goldDark, [-0.3, 0.53, 0.25], [PI / 2, 0, 0]);
    // Toll window facing the road, with a little ledge.
    windowAt(g, 0.015, 0.38, -0.06, 0.24, 0.2, PI / 2);
    g.add(box(0.08, 0.03, 0.3), C.wood, [0.04, 0.3, -0.06]);
    // Barrier gate across the road.
    g.add(box(0.1, 0.36, 0.1), C.white, [0.15, 0, 0.36]);
    g.add(box(0.1, 0.1, 0.07), C.slate, [0.06, 0.28, 0.36]);
    for (let i = 0; i < 4; i++) g.add(box(0.12, 0.045, 0.045), i % 2 ? C.white : C.roof, [0.26 + i * 0.12, 0.3, 0.36]);
    g.add(box(0.06, 0.3, 0.06), C.slate, [0.66, 0, 0.36]);
    return { geo: g.build(), height: 1.46 };
  },

  warehouse() {
    const g = new Geo();
    g.add(box(1.34, 0.08, 0.76), C.stone, [0, 0, -0.08]);
    g.add(box(1.28, 0.62, 0.68), C.wood, [0, 0.08, -0.08]);
    for (const x of [-0.62, 0.62]) g.add(box(0.06, 0.62, 0.72), C.woodDark, [x, 0.08, -0.08]);
    g.add(gable(1.34, 0.32, 0.8), C.darkRoof, [0, 0.7, -0.08]);
    // Big doors with cross braces.
    g.add(box(0.86, 0.06, 0.05), C.slate, [0, 0.62, 0.27]);
    for (const x of [-0.21, 0.21]) {
      g.add(box(0.4, 0.5, 0.03), C.woodDark, [x, 0.08, 0.265]);
      g.add(box(0.035, 0.62, 0.02).translate(0, -0.31, 0), C.wood, [x, 0.33, 0.285], [0, 0, x > 0 ? 0.67 : -0.67]);
    }
    g.add(box(0.42, 0.14, 0.02), C.gold, [0, 0.76, 0.24], [-0.9, 0, 0]);
    // Crates and barrels.
    crate(g, -0.45, 0.0, 0.46, 0.18, 0.15);
    crate(g, -0.45, 0.18, 0.45, 0.14, -0.2);
    crate(g, -0.25, 0.0, 0.52, 0.14, 0.4);
    barrel(g, 0.38, 0.0, 0.46);
    barrel(g, 0.54, 0.0, 0.38);
    barrel(g, 0.46, 0.2, 0.42, 0.075, 0.18);
    return { geo: g.build(), height: 1.1 };
  },

  lighthouse() {
    const g = new Geo();
    g.add(jitter(dodeca(0.55), 0.12, 31), C.sandSide, [-0.45, 0.05, -0.35], [0, 0, 0], [1, 0.6, 1]);
    g.add(cyl(0.64, 0.68, 0.5, 8), C.slate);
    g.add(cyl(0.42, 0.58, 2.3, 8), C.white, [0, 0.5, 0]);
    g.add(cyl(0.62, 0.62, 0.08, 8), C.slate, [0, 2.8, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      g.add(box(0.03, 0.22, 0.03), C.slate, [Math.cos(a) * 0.58, 2.88, Math.sin(a) * 0.58]);
    }
    g.add(new THREE.TorusGeometry(0.58, 0.018, 3, 16), C.slate, [0, 3.1, 0], [PI / 2, 0, 0]);
    g.add(cyl(0.34, 0.34, 0.42, 8), C.glass, [0, 2.88, 0]);
    g.add(cyl(0.2, 0.2, 0.3, 8), '#ffe9a8', [0, 2.94, 0]);
    g.add(cone(0.5, 0.55, 8), C.roof, [0, 3.3, 0]);
    g.add(ico(0.07), C.slate, [0, 3.88, 0]);
    g.add(box(0.24, 0.4, 0.05), C.white, [0, 0, 0.64]);
    g.add(box(0.18, 0.34, 0.06), C.woodDark, [0, 0, 0.645]);
    g.add(new THREE.TorusGeometry(0.11, 0.035, 4, 10), C.roof, [0.32, 0.3, 0.6], [0, 0.45, 0]);
    for (const y of [1.2, 1.9]) g.add(box(0.12, 0.18, 0.03), C.glass, [0, y, 0.52 - (y - 0.5) * 0.07], [-0.07, 0, 0]);
    const beam = new THREE.ConeGeometry(0.42, 5.2, 10, 1, true);
    beam.translate(0, -2.6, 0);
    beam.rotateZ(PI / 2);
    const beam2 = beam.clone().rotateY(PI);
    const beams = mergeBeams(beam, beam2);
    return { geo: g.build(), height: 3.95, spinner: { geo: beams, kind: 'beam', pos: [0, 3.0, 0], axis: 'y', speed: 1.1 } };
  },

  market() {
    const g = new Geo();
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + PI / n;
      const w = 2 * 0.8 * Math.sin(PI / n);
      g.add(box(w + 0.02, 0.58, 0.04), i % 2 ? C.white : C.roof, [Math.sin(a) * 0.76, 0, Math.cos(a) * 0.76], [0, a, 0]);
    }
    for (let i = 0; i < n; i++) {
      g.add(new THREE.ConeGeometry(1.0, 0.8, 1, 1, false, (i / n) * PI * 2, (PI * 2) / n), i % 2 ? C.white : C.roof, [0, 0.98, 0]);
    }
    g.add(box(0.36, 0.46, 0.06), C.glass, [0, 0, 0.8]);
    g.add(cyl(0.025, 0.025, 0.5, 5), C.ink, [0, 1.35, 0]);
    g.add(box(0.28, 0.16, 0.015), C.gold, [0.14, 1.67, 0]);
    g.add(cyl(0.72, 0.72, 0.02, 8), C.woodDark, [0, 0.56, 0]);
    return { geo: g.build(), height: 1.85 };
  },

  windmill() {
    const g = new Geo();
    g.add(cyl(0.78, 0.82, 0.25, 8), C.stone);
    g.add(cyl(0.48, 0.72, 1.4, 8), C.white, [0, 0.25, 0]);
    g.add(cone(0.6, 0.6, 8), C.darkRoof, [0, 1.62, 0]);
    g.add(cyl(0.62, 0.62, 0.06, 8), C.woodDark, [0, 1.6, 0]);
    g.add(box(0.24, 0.42, 0.05), C.woodDark, [0, 0.25, 0.68], [-0.15, 0, 0]);
    windowAt(g, 0, 1.05, 0.56, 0.14, 0.16);
    g.add(cyl(0.08, 0.08, 0.3, 6), C.woodDark, [0, 1.52, 0.5], [PI / 2, 0, 0]);
    return { geo: g.build(), height: 2.25, spinner: { geo: bladeGeo(), kind: 'solid', pos: [0, 1.52, 0.66], axis: 'z', speed: 1.4 } };
  },

  observatory() {
    const g = new Geo();
    g.add(cyl(0.8, 0.86, 0.72, 10), C.white);
    g.add(cyl(0.86, 0.86, 0.08, 10), C.slate, [0, 0.72, 0]);
    g.add(new THREE.SphereGeometry(0.76, 10, 5, 0, PI * 2, 0, PI / 2), C.dome, [0, 0.78, 0]);
    g.add(box(0.2, 0.08, 0.7), C.slate, [0, 1.3, 0.25], [0.6, 0, 0]);
    g.add(cyl(0.09, 0.12, 0.85, 8), C.slate, [0, 1.15, 0.12], [0.8, 0, 0]);
    g.add(cyl(0.11, 0.11, 0.06, 8), C.gold, [0, 1.73, 0.68], [0.8, 0, 0]);
    g.add(box(0.24, 0.4, 0.05), C.woodDark, [0, 0, 0.82]);
    g.add(box(0.44, 0.06, 0.18), C.stone, [0, 0, 0.92]);
    for (const a of [-0.9, 0.9]) windowAt(g, Math.sin(a) * 0.82, 0.38, Math.cos(a) * 0.82, 0.12, 0.14, a);
    return { geo: g.build(), height: 1.8 };
  },
  townhall() {
    const g = new Geo();
    g.add(box(1.5, 0.1, 1.1), C.stone);
    g.add(box(0.6, 0.05, 0.16), C.stone, [0, 0, 0.62]);
    g.add(box(1.3, 0.66, 0.74), C.cream, [0, 0.1, -0.12]);
    g.add(box(1.36, 0.06, 0.8), C.white, [0, 0.76, -0.12]);
    g.add(gable(1.36, 0.34, 0.8), C.roof, [0, 0.82, -0.12]);
    // Portico.
    for (const x of [-0.3, -0.1, 0.1, 0.3]) g.add(cyl(0.045, 0.055, 0.56, 7), C.white, [x, 0.1, 0.44]);
    g.add(box(0.84, 0.06, 0.36), C.white, [0, 0.66, 0.4]);
    g.add(gable(0.36, 0.18, 0.84), C.white, [0, 0.72, 0.4], [0, PI / 2, 0]);
    g.add(box(0.24, 0.38, 0.03), C.woodDark, [0, 0.1, 0.255]);
    for (const x of [-0.5, 0.5]) {
      windowAt(g, x, 0.36, 0.255, 0.16, 0.22);
      g.add(jitter(ico(0.12), 0.04, x > 0 ? 51 : 52), C.pine2, [x * 1.22, 0.16, 0.38], [0, 0, 0], [1, 0.8, 1]);
    }
    // Clock tower.
    g.add(box(0.44, 0.92, 0.44), C.cream, [0, 0.82, -0.18]);
    g.add(box(0.5, 0.06, 0.5), C.white, [0, 1.74, -0.18]);
    g.add(cyl(0.17, 0.17, 0.02, 12), C.goldDark, [0, 1.42, 0.035], [PI / 2, 0, 0]);
    g.add(cyl(0.145, 0.145, 0.03, 12), C.white, [0, 1.42, 0.04], [PI / 2, 0, 0]);
    g.add(box(0.022, 0.11, 0.012), C.ink, [0, 1.42, 0.07]);
    g.add(box(0.022, 0.08, 0.012), C.ink, [0, 1.42, 0.07], [0, 0, -2.0]);
    for (const x of [-0.18, 0.18]) for (const z of [-0.36, 0.0]) g.add(box(0.06, 0.32, 0.06), C.white, [x, 1.8, z]);
    g.add(cone(0.08, 0.12, 6), C.gold, [0, 1.86, -0.18]);
    g.add(box(0.48, 0.05, 0.48), C.white, [0, 2.1, -0.18]);
    g.add(new THREE.ConeGeometry(0.36, 0.5, 4).translate(0, 0.25, 0), C.roof, [0, 2.15, -0.18], [0, PI / 4, 0]);
    g.add(cyl(0.012, 0.012, 0.3, 4), C.ink, [0, 2.6, -0.18]);
    g.add(box(0.18, 0.11, 0.012), C.teal, [0.09, 2.78, -0.18]);
    return { geo: g.build(), height: 2.92 };
  },

  berries() {
    const g = new Geo();
    const r = mulberry32(29);
    g.add(cyl(0.85, 0.85, 0.04, 12), C.grass);
    const rows: [number, number[]][] = [[-0.36, [-0.38, 0, 0.38]], [0.06, [-0.5, -0.17, 0.17, 0.5]]];
    let n = 0;
    for (const [z, xs] of rows) {
      g.add(box(xs.length * 0.34 + 0.06, 0.05, 0.34), C.soil, [0, 0.03, z]);
      for (const x of xs) {
        const br = 0.16 + r() * 0.03;
        const cy = 0.08 + br * 0.7;
        g.add(jitter(ico(br), 0.05, 60 + n), n % 2 ? C.pine : C.pineDark, [x, cy, z], [0, 0, 0], [1, 0.8, 1]);
        const col = n % 3 === 1 ? C.bramble : C.berry;
        for (let i = 0; i < 6; i++) {
          const a = r() * PI * 2, el = 0.1 + r() * 1.0;
          g.add(new THREE.OctahedronGeometry(0.036), col, [x + Math.cos(a) * Math.cos(el) * br, cy + Math.sin(el) * br * 0.8, z + Math.sin(a) * Math.cos(el) * br]);
        }
        n++;
      }
    }
    // Picking basket and a punnet by the path.
    g.add(cyl(0.12, 0.09, 0.11, 8), C.wood, [0.3, 0.04, 0.5]);
    g.add(cyl(0.125, 0.125, 0.025, 8), C.woodDark, [0.3, 0.13, 0.5]);
    g.add(new THREE.TorusGeometry(0.1, 0.014, 3, 8, PI), C.woodDark, [0.3, 0.15, 0.5]);
    for (const [dx, dz, c] of [[-0.04, 0, C.berry], [0.04, 0.03, C.bramble], [0.01, -0.05, C.berry], [0.03, 0.05, C.berry]] as const) g.add(ico(0.035), c, [0.3 + dx, 0.16, 0.5 + dz]);
    g.add(box(0.14, 0.06, 0.14), C.white, [0.0, 0.04, 0.58], [0, 0.3, 0]);
    for (const [dx, dz] of [[-0.03, -0.02], [0.03, 0.02], [0.02, -0.03]]) g.add(ico(0.03), C.bramble, [dx, 0.11, 0.58 + dz]);
    return { geo: g.build(), height: 0.5 };
  },

  barley() {
    const g = new Geo();
    const r = mulberry32(37);
    g.add(cyl(0.85, 0.85, 0.04, 12), C.straw);
    // Standing grain at the back, ears nodding on top.
    for (const [z, w] of [[-0.5, 1.1], [-0.25, 1.3], [0.0, 1.4]] as const) {
      g.add(box(w, 0.2, 0.16), C.barley, [0, 0.04, z]);
      const n = Math.round(w / 0.09);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.045 + (i * (w - 0.09)) / (n - 1);
        g.add(cone(0.035, 0.14, 4), i % 2 ? C.barleyDark : C.barley, [x, 0.22, z + (r() - 0.5) * 0.08], [(r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4]);
      }
    }
    // Cut stubble in front, with sheaves and a scarecrow.
    for (const [x, z] of [[-0.6, 0.3], [-0.2, 0.32], [0.2, 0.3]] as const) g.add(box(0.3, 0.012, 0.04), C.barleyDark, [x, 0.04, z]);
    sheaf(g, -0.42, 0.44);
    sheaf(g, -0.12, 0.56, 0.9);
    sheaf(g, 0.16, 0.44, 1.05);
    const sx = 0.5, sz = 0.36;
    g.add(box(0.04, 0.66, 0.04), C.woodDark, [sx, 0.04, sz]);
    g.add(box(0.34, 0.035, 0.035), C.woodDark, [sx, 0.5, sz]);
    g.add(box(0.16, 0.2, 0.08), C.roof, [sx, 0.34, sz]);
    for (const s of [-1, 1]) g.add(cone(0.03, 0.06, 4), C.straw, [sx + s * 0.18, 0.49, sz], [0, 0, -s * PI / 2]);
    g.add(ico(0.06), C.straw, [sx, 0.62, sz]);
    g.add(cyl(0.1, 0.1, 0.015, 8), C.woodDark, [sx, 0.66, sz]);
    g.add(cone(0.06, 0.1, 6), C.woodDark, [sx, 0.67, sz]);
    return { geo: g.build(), height: 0.8 };
  },

  cidery() {
    const g = new Geo();
    // Timber press house.
    const z0 = -0.27;
    g.add(box(0.9, 0.55, 0.48), C.wood, [0, 0, z0]);
    for (const x of [-0.44, 0.44]) for (const z of [z0 - 0.23, z0 + 0.23]) g.add(box(0.06, 0.55, 0.06), C.woodDark, [x, 0, z]);
    g.add(box(0.92, 0.05, 0.5), C.woodDark, [0, 0.27, z0]);
    g.add(gable(0.98, 0.32, 0.62), C.slate, [0, 0.55, z0]);
    g.add(box(0.18, 0.32, 0.03), C.woodDark, [-0.22, 0, z0 + 0.245]);
    windowAt(g, 0.2, 0.32, z0 + 0.245, 0.16, 0.14);
    g.add(box(0.22, 0.12, 0.03), C.gold, [-0.22, 0.36, z0 + 0.26]);
    g.add(ico(0.04), C.roof, [-0.22, 0.42, z0 + 0.28]);
    g.add(box(0.01, 0.03, 0.01), C.woodDark, [-0.22, 0.45, z0 + 0.28]);
    // Big screw press.
    const px = 0.26, pz = 0.28;
    g.add(cyl(0.19, 0.21, 0.14, 10), C.woodDark, [px, 0, pz]);
    for (const y of [0.02, 0.1]) g.add(cyl(0.215, 0.215, 0.025, 10), C.slate, [px, y, pz]);
    g.add(cyl(0.17, 0.17, 0.02, 10), C.goldDark, [px, 0.14, pz]);
    g.add(cyl(0.15, 0.15, 0.05, 10), C.wood, [px, 0.18, pz]);
    for (const s of [-1, 1]) g.add(box(0.07, 0.72, 0.07), C.woodDark, [px + s * 0.25, 0, pz]);
    g.add(box(0.6, 0.09, 0.1), C.woodDark, [px, 0.62, pz]);
    g.add(cyl(0.035, 0.035, 0.62, 6), C.slate, [px, 0.23, pz]);
    for (const y of [0.32, 0.42, 0.52]) g.add(cyl(0.05, 0.05, 0.02, 6), C.stoneDark, [px, y, pz]);
    g.add(box(0.5, 0.035, 0.035), C.wood, [px, 0.78, pz], [0, 0.6, 0]);
    g.add(ico(0.04), C.woodDark, [px, 0.86, pz]);
    g.add(box(0.06, 0.03, 0.1), C.woodDark, [px, 0.05, pz + 0.24]);
    g.add(cyl(0.06, 0.05, 0.08, 7), C.slate, [px, 0, pz + 0.33]);
    g.add(cyl(0.05, 0.05, 0.01, 7), C.goldDark, [px, 0.075, pz + 0.33]);
    // Barrels and a crate of apples and lemons.
    barrel(g, -0.5, 0, 0.22);
    barrel(g, -0.33, 0, 0.36, 0.075, 0.18);
    barrel(g, -0.47, 0.2, 0.25, 0.07, 0.17);
    crate(g, -0.06, 0, 0.5, 0.2, 0.2);
    const rr = mulberry32(43);
    for (let i = 0; i < 6; i++) g.add(ico(0.04), i % 2 ? C.lemon : C.roof, [-0.06 + (rr() - 0.5) * 0.12, 0.22, 0.5 + (rr() - 0.5) * 0.12]);
    return { geo: g.build(), height: 0.95 };
  },

  ferry() {
    const g = new Geo();
    g.add(box(1.6, 0.1, 1.1), C.stone);
    // Berth: a strip of water along the front with the ferry tied up in it.
    g.add(box(1.38, 0.02, 0.38), C.sky, [0, 0.1, 0.32]);
    g.add(box(1.4, 0.03, 0.05), C.stoneDark, [0, 0.1, 0.11]);
    hull(g, 0.05, 0.05, 0.32, 0.17, 0.12, 0.17, 3.6, C.wood, C.white);
    g.add(box(0.6, 0.17, 0.24), C.white, [-0.06, 0.22, 0.32]);
    g.add(box(0.56, 0.06, 0.25), C.glass, [-0.06, 0.29, 0.32]);
    g.add(box(0.66, 0.035, 0.3), C.navy, [-0.06, 0.39, 0.32]);
    g.add(cyl(0.05, 0.06, 0.16, 7), C.roof, [0.1, 0.42, 0.32]);
    g.add(cyl(0.055, 0.055, 0.03, 7), C.ink, [0.1, 0.58, 0.32]);
    g.add(new THREE.TorusGeometry(0.04, 0.014, 4, 8), C.roof, [-0.24, 0.27, 0.445]);
    g.add(cyl(0.01, 0.01, 0.24, 4), C.ink, [-0.5, 0.22, 0.32]);
    g.add(box(0.1, 0.06, 0.01), C.teal, [-0.55, 0.4, 0.32]);
    // Gangway up to the foredeck.
    g.add(box(0.12, 0.02, 0.26), C.wood, [0.44, 0.15, 0.11], [-0.5, 0, 0]);
    for (const s of [-1, 1]) g.add(box(0.012, 0.012, 0.26), C.ink, [0.44 + s * 0.06, 0.21, 0.11], [-0.5, 0, 0]);
    bollard(g, -0.62, 0.1, 0.03);
    bollard(g, 0.66, 0.1, 0.03);
    // Terminal hall with a clock tower.
    const tx = -0.22, tz = -0.3;
    g.add(box(0.95, 0.5, 0.42), C.cream, [tx, 0.1, tz]);
    g.add(gable(1.03, 0.26, 0.5), C.teal, [tx, 0.6, tz]);
    g.add(box(0.2, 0.32, 0.03), C.woodDark, [tx, 0.1, tz + 0.21]);
    g.add(box(0.36, 0.08, 0.03), C.navy, [tx, 0.46, tz + 0.215]);
    for (const x of [-0.55, 0.11]) windowAt(g, x, 0.27, tz + 0.21, 0.16, 0.18);
    g.add(box(0.28, 0.52, 0.28), C.cream, [tx, 0.6, tz]);
    g.add(box(0.32, 0.05, 0.32), C.white, [tx, 1.12, tz]);
    g.add(new THREE.ConeGeometry(0.26, 0.32, 4).translate(0, 0.16, 0), C.teal, [tx, 1.17, tz], [0, PI / 4, 0]);
    g.add(cyl(0.01, 0.01, 0.24, 4), C.ink, [tx, 1.46, tz]);
    g.add(box(0.14, 0.08, 0.01), C.roof, [tx + 0.07, 1.6, tz]);
    g.add(cyl(0.1, 0.1, 0.02, 12), C.goldDark, [tx, 0.88, tz + 0.14], [PI / 2, 0, 0]);
    g.add(cyl(0.085, 0.085, 0.03, 12), C.white, [tx, 0.88, tz + 0.14], [PI / 2, 0, 0]);
    g.add(box(0.016, 0.07, 0.012), C.ink, [tx, 0.88, tz + 0.175]);
    g.add(box(0.016, 0.05, 0.012), C.ink, [tx, 0.88, tz + 0.175], [0, 0, -2.1]);
    // Ticket booth by the gangway.
    g.add(box(0.26, 0.32, 0.24), C.white, [0.5, 0.1, -0.25]);
    g.add(box(0.32, 0.04, 0.3), C.roof, [0.5, 0.42, -0.25]);
    g.add(box(0.18, 0.1, 0.02), C.glass, [0.5, 0.26, -0.125]);
    g.add(box(0.2, 0.025, 0.06), C.wood, [0.5, 0.24, -0.11]);
    lampPost(g, 0.18, 0.1, -0.02);
    return { geo: g.build(), height: 1.7 };
  },

  carousel() {
    const g = new Geo();
    g.add(cyl(0.98, 1.0, 0.1, 14), C.stone);
    g.add(cyl(0.9, 0.9, 0.06, 14), '#e7d2ae', [0, 0.1, 0]);
    g.add(box(0.3, 0.05, 0.16), C.stone, [0, 0, 0.98 - 0.04]);
    // Centre drum.
    g.add(cyl(0.22, 0.22, 1.0, 8), C.cream, [0, 0.16, 0]);
    for (const y of [0.16, 1.06]) g.add(cyl(0.24, 0.24, 0.08, 8), C.gold, [0, y, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8;
      g.add(box(0.07, 0.07, 0.02), i % 2 ? C.sky : C.pink, [Math.sin(a) * 0.225, 0.7, Math.cos(a) * 0.225], [0, a, PI / 4]);
    }
    // Horses on poles.
    const cols = [C.white, C.sand, C.blush, C.white, C.sky, C.sand];
    const saddles = [C.roof, C.teal, C.plum, C.gold, C.roof, C.teal];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      const x = Math.cos(a) * 0.64, z = Math.sin(a) * 0.64;
      g.add(cyl(0.016, 0.016, 1.08, 5), C.gold, [x, 0.16, z]);
      horse(g, x, 0.52 + (i % 2) * 0.14, z, -a - PI / 2, 1.35, cols[i], saddles[i]);
    }
    // Striped canopy with a valance of lights.
    g.add(cyl(0.94, 0.94, 0.02, 12), C.gold, [0, 1.24, 0]);
    const m = 12;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * PI * 2 + PI / m;
      const w = 2 * 0.94 * Math.sin(PI / m);
      g.add(box(w + 0.01, 0.14, 0.03), i % 2 ? C.white : C.roof, [Math.sin(a) * 0.92, 1.12, Math.cos(a) * 0.92], [0, a, 0]);
      g.add(new THREE.OctahedronGeometry(0.03), C.lemon, [Math.sin(a) * 0.94, 1.12, Math.cos(a) * 0.94]);
    }
    for (let i = 0; i < m; i++) {
      g.add(new THREE.ConeGeometry(1.0, 0.6, 1, 1, false, (i / m) * PI * 2, (PI * 2) / m), i % 2 ? C.white : C.roof, [0, 1.56, 0]);
    }
    g.add(cyl(0.02, 0.02, 0.22, 5), C.gold, [0, 1.84, 0]);
    g.add(ico(0.06), C.gold, [0, 2.08, 0]);
    g.add(new THREE.ConeGeometry(0.06, 0.18, 3).rotateZ(-PI / 2), C.teal, [0.1, 2.0, 0], [0, 0, 0], [1, 1, 0.3]);
    return { geo: g.build(), height: 2.15 };
  },

  inn() {
    const g = new Geo();
    const z0 = -0.18;
    g.add(box(1.24, 0.06, 0.76), C.stone, [0, 0, z0]);
    g.add(box(1.1, 0.56, 0.62), C.cream, [0, 0.06, z0]);
    for (const x of [-0.53, 0.53]) for (const z of [z0 - 0.29, z0 + 0.29]) g.add(box(0.07, 0.56, 0.07), C.woodDark, [x, 0.06, z]);
    const gz = z0 + 0.31;
    g.add(box(0.22, 0.38, 0.03), C.woodDark, [-0.08, 0.06, gz]);
    windowAt(g, -0.38, 0.28, gz, 0.18, 0.16);
    windowAt(g, 0.3, 0.28, gz, 0.18, 0.16);
    // Jettied upper storey with half-timbering.
    g.add(box(1.22, 0.06, 0.74), C.woodDark, [0, 0.62, z0]);
    g.add(box(1.18, 0.46, 0.7), C.cream, [0, 0.68, z0]);
    const fz = z0 + 0.355;
    for (const x of [-0.57, -0.2, 0.2, 0.57]) g.add(box(0.05, 0.46, 0.02), C.woodDark, [x, 0.68, fz]);
    g.add(box(1.18, 0.05, 0.02), C.woodDark, [0, 1.09, fz]);
    for (const [x, t] of [[-0.385, 0.68], [0.385, -0.68]] as const) g.add(box(0.035, 0.5, 0.02).translate(0, -0.25, 0), C.woodDark, [x, 0.9, fz], [0, 0, t]);
    windowAt(g, 0, 0.8, fz + 0.005, 0.18, 0.16);
    for (const x of [-0.6, 0.6]) windowAt(g, x, 0.8, z0, 0.16, 0.14, PI / 2);
    g.add(gable(1.3, 0.44, 0.88), C.roof, [0, 1.14, z0]);
    g.add(box(0.16, 0.5, 0.16), C.brick, [0.38, 1.18, z0 - 0.16]);
    g.add(box(0.2, 0.05, 0.2), C.stoneDark, [0.38, 1.68, z0 - 0.16]);
    // Hanging sign with an anchor on it.
    const sx = 0.45;
    g.add(box(0.035, 0.035, 0.32), C.ink, [sx, 0.95, fz + 0.16]);
    g.add(box(0.02, 0.02, 0.2).translate(0, 0, -0.1), C.ink, [sx, 0.86, fz + 0.2], [-0.8, 0, 0]);
    for (const z of [0.1, 0.28]) g.add(box(0.01, 0.07, 0.01), C.ink, [sx, 0.88, fz + z]);
    g.add(box(0.03, 0.2, 0.24), C.navy, [sx, 0.68, fz + 0.19]);
    g.add(box(0.034, 0.12, 0.025), C.gold, [sx, 0.71, fz + 0.19]);
    g.add(box(0.034, 0.02, 0.1), C.gold, [sx, 0.8, fz + 0.19]);
    g.add(box(0.034, 0.025, 0.14), C.gold, [sx, 0.71, fz + 0.19]);
    // Ship's anchor, bench and a barrel out front.
    anchor(g, -0.46, 0.46, 0.25);
    g.add(box(0.36, 0.04, 0.12), C.wood, [0.36, 0.16, 0.44]);
    for (const x of [0.22, 0.5]) g.add(box(0.04, 0.16, 0.1), C.woodDark, [x, 0, 0.44]);
    barrel(g, 0.12, 0, 0.28, 0.075, 0.18);
    return { geo: g.build(), height: 1.73 };
  },

  exhibition() {
    const g = new Geo();
    g.add(box(1.72, 0.1, 1.04), C.stone);
    // Glass nave running east-west.
    g.add(box(1.56, 0.38, 0.68), C.glassPale, [0, 0.1, 0]);
    g.add(box(1.6, 0.04, 0.72), C.slate, [0, 0.48, 0]);
    g.add(vault(0.34, 1.56), C.glassPale, [0, 0.52, 0]);
    for (let i = 0; i <= 6; i++) for (const z of [-0.345, 0.345]) g.add(box(0.03, 0.38, 0.02), C.slate, [-0.75 + i * 0.25, 0.1, z]);
    for (const x of [-0.77, -0.5, 0.5, 0.77]) g.add(new THREE.TorusGeometry(0.345, 0.014, 3, 8, PI), C.slate, [x, 0.52, 0], [0, PI / 2, 0]);
    g.add(box(1.56, 0.02, 0.02), C.slate, [0, 0.85, 0]);
    // Taller transept crossing north-south.
    g.add(box(0.6, 0.6, 0.92), C.glassPale, [0, 0.1, 0]);
    g.add(box(0.64, 0.04, 0.96), C.slate, [0, 0.7, 0]);
    g.add(vault(0.3, 0.92), C.glassPale, [0, 0.74, 0], [0, PI / 2, 0]);
    for (const z of [-0.45, -0.15, 0.15, 0.45]) g.add(new THREE.TorusGeometry(0.305, 0.014, 3, 8, PI), C.slate, [0, 0.74, z]);
    for (const x of [-0.28, -0.1, 0.1, 0.28]) for (const z of [-0.465, 0.465]) g.add(box(0.025, 0.6, 0.02), C.slate, [x, 0.1, z]);
    for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) g.add(box(0.016, 0.3, 0.012), C.slate, [0, 0.74, 0.465], [0, 0, a]);
    g.add(box(0.22, 0.3, 0.03), C.slate, [0, 0.1, 0.47]);
    g.add(box(0.5, 0.04, 0.16), C.stone, [0, 0, 0.56]);
    // Flags on every gable.
    const flag = (x: number, y: number, z: number, h: number, col: string, dir: number) => {
      g.add(cyl(0.01, 0.012, h, 4), C.ink, [x, y, z]);
      g.add(box(0.18, 0.1, 0.012), col, [x + dir * 0.09, y + h - 0.11, z]);
    };
    flag(-0.72, 0.86, 0, 0.4, C.roof, 1);
    flag(0.72, 0.86, 0, 0.4, C.teal, -1);
    flag(0, 1.04, 0.38, 0.32, C.gold, 1);
    flag(0, 1.04, -0.38, 0.32, C.plum, 1);
    flag(0, 1.04, 0, 0.5, C.roof, 1);
    return { geo: g.build(), height: 1.55 };
  },

  smithy() {
    const g = new Geo();
    const z0 = -0.32;
    g.add(box(1.1, 0.62, 0.6), C.stone, [0, 0, z0]);
    g.add(gable(1.18, 0.3, 0.74), C.slate, [0, 0.62, z0]);
    // Big forge chimney with smoke.
    g.add(box(0.38, 1.75, 0.38), C.stoneDark, [-0.3, 0, z0 - 0.04]);
    g.add(box(0.44, 0.08, 0.44), C.slate, [-0.3, 1.75, z0 - 0.04]);
    g.add(box(0.24, 0.02, 0.24), C.ink, [-0.3, 1.83, z0 - 0.04]);
    g.add(ico(0.1), C.stone, [-0.3, 1.98, z0 - 0.06]);
    g.add(ico(0.07), C.stone, [-0.37, 2.12, z0 - 0.1]);
    // Glowing hearth: an opening in the wall and a stone fire bed out front.
    const fz = z0 + 0.3;
    g.add(box(0.44, 0.38, 0.03), C.ink, [-0.25, 0, fz]);
    g.add(box(0.34, 0.14, 0.035), C.ember, [-0.25, 0.04, fz + 0.002]);
    g.add(box(0.5, 0.22, 0.26), C.stoneDark, [-0.25, 0, fz + 0.13]);
    g.add(box(0.38, 0.04, 0.18), C.ember, [-0.25, 0.22, fz + 0.13]);
    g.add(ico(0.065), C.flame, [-0.28, 0.27, fz + 0.12], [0, 0, 0], [1, 1.3, 1]);
    g.add(ico(0.045), C.ember, [-0.17, 0.27, fz + 0.16], [0, 0, 0], [1, 1.3, 1]);
    g.add(ico(0.04), C.flame, [-0.36, 0.26, fz + 0.17]);
    g.add(box(0.14, 0.08, 0.24), C.woodDark, [-0.6, 0.06, fz + 0.12], [0, 0, 0.2]);
    g.add(box(0.12, 0.06, 0.2), C.soil, [-0.6, 0.0, fz + 0.12]);
    // Horseshoes and a window on the wall.
    for (const x of [0.12, 0.22]) g.add(new THREE.TorusGeometry(0.045, 0.012, 3, 8, PI * 1.4), C.slate, [x, 0.48, fz + 0.01], [0, 0, -1.2 * PI]);
    windowAt(g, 0.3, 0.24, fz, 0.16, 0.16);
    // Anvil on a stump, hammer, and a quench tub.
    const ax = 0.28, az = 0.42;
    g.add(cyl(0.12, 0.13, 0.18, 8), C.woodDark, [ax, 0, az]);
    g.add(box(0.1, 0.08, 0.08), C.ink, [ax, 0.18, az]);
    g.add(box(0.26, 0.07, 0.12), C.slate, [ax, 0.26, az]);
    g.add(new THREE.ConeGeometry(0.045, 0.14, 5).rotateZ(-PI / 2), C.slate, [ax + 0.2, 0.3, az]);
    g.add(box(0.12, 0.02, 0.025), C.ember, [ax - 0.02, 0.33, az + 0.01], [0, 0.3, 0]);
    g.add(box(0.02, 0.02, 0.16), C.wood, [ax - 0.06, 0.34, az - 0.02], [0, 0.4, 0]);
    g.add(box(0.07, 0.04, 0.04), C.slate, [ax - 0.09, 0.33, az - 0.08], [0, 0.4, 0]);
    g.add(cyl(0.12, 0.11, 0.13, 8), C.wood, [0.62, 0, 0.14]);
    g.add(cyl(0.1, 0.1, 0.01, 8), C.sky, [0.62, 0.12, 0.14]);
    return { geo: g.build(), height: 2.15 };
  },

  bistro() {
    const g = new Geo();
    const z0 = -0.42;
    g.add(box(1.2, 0.9, 0.5), C.sage, [0, 0, z0]);
    g.add(box(1.26, 0.06, 0.56), C.white, [0, 0.9, z0]);
    g.add(gable(1.22, 0.36, 0.52), C.slate, [0, 0.96, z0]);
    for (const x of [-0.3, 0.3]) {
      g.add(box(0.16, 0.14, 0.12), C.white, [x, 0.96, z0 + 0.15]);
      g.add(box(0.1, 0.09, 0.02), C.glass, [x, 0.98, z0 + 0.21]);
      g.add(gable(0.14, 0.07, 0.2), C.slate, [x, 1.1, z0 + 0.15], [0, PI / 2, 0]);
    }
    g.add(box(0.12, 0.26, 0.12), C.brick, [0.44, 1.0, z0 - 0.1]);
    const fz = z0 + 0.25;
    for (const x of [-0.34, 0.34]) windowAt(g, x, 0.14, fz, 0.32, 0.3);
    g.add(box(0.2, 0.44, 0.03), C.woodDark, [0, 0, fz]);
    g.add(box(0.9, 0.12, 0.03), C.milk, [0, 0.66, fz + 0.005]);
    for (const [x, w] of [[-0.27, 0.08], [-0.15, 0.06], [-0.04, 0.08], [0.08, 0.06], [0.19, 0.08], [0.3, 0.05]]) g.add(box(w, 0.06, 0.035), C.ink, [x, 0.69, fz + 0.005]);
    stripedCanopy(g, 1.2, fz + 0.15, 0.52, 0.42, 0.32, 9, C.roof);
    // Terrace with umbrella tables.
    g.add(box(1.3, 0.03, 0.62), C.stone, [0, 0, 0.27]);
    for (const x of [-0.56, 0.56]) {
      g.add(cyl(0.06, 0.05, 0.1, 7), C.brick, [x, 0, fz + 0.06]);
      g.add(jitter(ico(0.08), 0.03, x > 0 ? 71 : 72), C.pine2, [x, 0.16, fz + 0.06]);
    }
    for (const [x, z, col] of [[-0.38, 0.24, C.roof], [0.38, 0.24, C.teal], [0, 0.52, C.lemon]] as const) {
      g.add(cyl(0.02, 0.03, 0.24, 5), C.slate, [x, 0.03, z]);
      g.add(cyl(0.1, 0.1, 0.02, 8), C.white, [x, 0.27, z]);
      for (const s of [-1, 1]) {
        g.add(box(0.08, 0.02, 0.08), C.wood, [x + s * 0.16, 0.16, z]);
        g.add(box(0.02, 0.13, 0.02), C.woodDark, [x + s * 0.16, 0.03, z]);
        g.add(box(0.015, 0.12, 0.08), C.wood, [x + s * 0.195, 0.18, z]);
      }
      g.add(cyl(0.012, 0.012, 0.45, 4), C.white, [x, 0.29, z]);
      for (let i = 0; i < 6; i++) g.add(new THREE.ConeGeometry(0.26, 0.12, 1, 1, false, (i / 6) * PI * 2, PI / 3), i % 2 ? C.white : col, [x, 0.78, z]);
      g.add(ico(0.02), C.white, [x, 0.85, z]);
    }
    // A-frame menu board.
    for (const s of [-1, 1]) g.add(box(0.16, 0.26, 0.02), C.ink, [0.62, 0.03, 0.52 + s * 0.04], [-s * 0.2, 0, 0]);
    g.add(box(0.1, 0.02, 0.01), C.white, [0.62, 0.2, 0.575], [-0.2, 0, 0]);
    return { geo: g.build(), height: 1.32 };
  },

  rocket() {
    const g = new Geo();
    g.add(cyl(0.96, 0.98, 0.1, 12), C.stone);
    g.add(cyl(0.86, 0.86, 0.02, 12), C.lemon, [0, 0.1, 0]);
    g.add(cyl(0.76, 0.76, 0.025, 12), C.stoneDark, [0, 0.1, 0]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      g.add(box(0.05, 0.026, 0.1), C.ink, [Math.sin(a) * 0.81, 0.1, Math.cos(a) * 0.81], [0, a + 0.6, 0]);
    }
    // Rocket on its launch ring.
    const rx = 0.18, rz = 0.08;
    g.add(cyl(0.3, 0.34, 0.1, 8), C.slate, [rx, 0.12, rz]);
    g.add(cyl(0.1, 0.15, 0.12, 8), C.ink, [rx, 0.2, rz]);
    g.add(cyl(0.2, 0.2, 0.82, 10), C.white, [rx, 0.32, rz]);
    g.add(cyl(0.205, 0.205, 0.12, 10), C.roof, [rx, 0.5, rz]);
    g.add(cyl(0.205, 0.205, 0.07, 10), C.roof, [rx, 1.12, rz]);
    g.add(cyl(0.17, 0.2, 0.52, 10), C.white, [rx, 1.14, rz]);
    g.add(cone(0.17, 0.52, 10), C.roof, [rx, 1.66, rz]);
    g.add(cyl(0.075, 0.075, 0.02, 8), C.goldDark, [rx, 1.42, rz + 0.175], [PI / 2, 0, 0]);
    g.add(cyl(0.058, 0.058, 0.03, 8), C.glass, [rx, 1.42, rz + 0.175], [PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      const fx = rx + Math.cos(a) * 0.25, fz = rz + Math.sin(a) * 0.25;
      g.add(box(0.03, 0.34, 0.16), C.roof, [fx, 0.24, fz], [0, PI / 2 - a, 0]);
      g.add(box(0.03, 0.14, 0.08), C.roof, [rx + Math.cos(a) * 0.36, 0.24, rz + Math.sin(a) * 0.36], [0, PI / 2 - a, 0]);
    }
    // Service gantry with two arms reaching the rocket.
    const gx = -0.48, gz = -0.3, gw = 0.16, levels = [0.12, 0.6, 1.1, 1.6, 2.06];
    for (const sx of [-gw, gw]) for (const sz of [-gw, gw]) g.add(box(0.045, 1.98, 0.045), C.orange, [gx + sx, 0.1, gz + sz]);
    for (const y of levels) {
      for (const s of [-gw, gw]) {
        g.add(box(2 * gw + 0.04, 0.03, 0.03), C.orange, [gx, y, gz + s]);
        g.add(box(0.03, 0.03, 2 * gw + 0.04), C.orange, [gx + s, y, gz]);
      }
    }
    for (let i = 0; i < levels.length - 1; i++) {
      const h = levels[i + 1] - levels[i];
      const len = Math.hypot(2 * gw, h), t = Math.atan2(2 * gw, h) * (i % 2 ? 1 : -1);
      const yc = (levels[i] + levels[i + 1]) / 2;
      g.add(box(0.022, len, 0.022).translate(0, -len / 2, 0), C.orange, [gx, yc, gz + gw], [0, 0, t]);
      g.add(box(0.022, len, 0.022).translate(0, -len / 2, 0), C.orange, [gx - gw, yc, gz], [t, 0, 0]);
    }
    g.add(box(0.44, 0.04, 0.44), C.slate, [gx, 2.08, gz]);
    g.add(ico(0.05), C.roof, [gx, 2.17, gz]);
    for (const y of [1.0, 1.55]) {
      const dx = rx - gx, dz = rz - gz, d = Math.hypot(dx, dz);
      const ex = rx - (dx / d) * 0.2, ez = rz - (dz / d) * 0.2;
      const len = Math.hypot(ex - gx, ez - gz);
      g.add(box(len, 0.05, 0.08), C.slate, [(gx + ex) / 2, y, (gz + ez) / 2], [0, Math.atan2(-(ez - gz), ex - gx), 0]);
    }
    // Fuel tank on saddles.
    g.add(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 8).rotateX(PI / 2), C.white, [0.55, 0.24, -0.45]);
    for (const z of [-0.58, -0.32]) g.add(box(0.16, 0.1, 0.05), C.slate, [0.55, 0.1, z]);
    g.add(cyl(0.02, 0.02, 0.06, 5), C.roof, [0.55, 0.33, -0.45]);
    return { geo: g.build(), height: 2.2 };
  },

  bank() {
    const g = new Geo();
    g.add(box(1.5, 0.06, 1.16), C.stoneDark);
    g.add(box(1.4, 0.06, 1.06), C.stone, [0, 0.06, 0]);
    g.add(box(1.3, 0.06, 0.96), C.stone, [0, 0.12, 0]);
    g.add(box(1.16, 0.72, 0.56), C.cream, [0, 0.18, -0.24]);
    const fz = 0.045;
    g.add(box(0.22, 0.42, 0.03), C.woodDark, [0, 0.18, fz]);
    g.add(ico(0.02), C.gold, [0.06, 0.38, fz + 0.02]);
    for (const x of [-0.3, 0.3]) windowAt(g, x, 0.4, fz, 0.13, 0.24);
    // Portico.
    for (const x of [-0.45, -0.15, 0.15, 0.45]) {
      g.add(box(0.14, 0.04, 0.14), C.white, [x, 0.18, 0.36]);
      g.add(cyl(0.055, 0.065, 0.66, 8), C.white, [x, 0.22, 0.36]);
      g.add(box(0.14, 0.04, 0.14), C.white, [x, 0.86, 0.36]);
    }
    g.add(box(1.28, 0.1, 1.0), C.white, [0, 0.9, -0.06]);
    g.add(box(1.3, 0.025, 1.02), C.goldDark, [0, 0.95, -0.06]);
    g.add(gable(1.0, 0.3, 1.28), C.white, [0, 1.0, -0.06], [0, PI / 2, 0]);
    // Gold coin emblem in the pediment, and one standing on the ridge.
    g.add(cyl(0.1, 0.1, 0.03, 14), C.gold, [0, 1.12, 0.435], [PI / 2, 0, 0]);
    g.add(cyl(0.068, 0.068, 0.04, 14), C.goldDark, [0, 1.12, 0.435], [PI / 2, 0, 0]);
    g.add(box(0.1, 0.06, 0.08), C.white, [0, 1.27, 0.25]);
    g.add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14).rotateX(PI / 2), C.gold, [0, 1.47, 0.25]);
    g.add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).rotateX(PI / 2), C.goldDark, [0, 1.47, 0.25]);
    // Lamps and a stack of coins on the steps.
    for (const x of [-0.6, 0.6]) lampPost(g, x, 0.06, 0.48, 0.42);
    for (let i = 0; i < 3; i++) g.add(cyl(0.05, 0.05, 0.022, 10), i % 2 ? C.goldDark : C.gold, [0.42, 0.18 + i * 0.022, 0.46]);
    return { geo: g.build(), height: 1.62 };
  },

  barge() {
    const g = new Geo();
    // Stone quay at the back.
    g.add(box(1.4, 0.12, 0.6), C.stone, [0, 0, -0.4]);
    g.add(box(1.42, 0.03, 0.05), C.stoneDark, [0, 0.12, -0.12]);
    bollard(g, -0.62, 0.12, -0.18);
    // Slipway with the barge up on its cradle.
    for (const z of [0.22, 0.54]) g.add(box(1.3, 0.04, 0.06), C.woodDark, [0, 0, z]);
    for (const x of [-0.36, 0, 0.36]) g.add(box(0.1, 0.1, 0.44), C.wood, [x, 0, 0.38]);
    hull(g, 0, 0.1, 0.38, 0.3, 0.22, 0.2, 1.9, C.wood, C.navy);
    g.add(box(0.22, 0.2, 0.3), C.white, [-0.4, 0.3, 0.38]);
    g.add(box(0.26, 0.03, 0.34), C.roof, [-0.4, 0.5, 0.38]);
    windowAt(g, -0.4, 0.38, 0.535, 0.12, 0.07);
    crate(g, 0.2, 0.3, 0.32, 0.16, 0.2);
    crate(g, 0.36, 0.3, 0.46, 0.12, -0.3);
    g.add(cyl(0.012, 0.012, 0.3, 4), C.ink, [0.12, 0.3, 0.52]);
    g.add(cyl(0.035, 0.07, 0.08, 7), C.lemon, [0.12, 0.58, 0.52]);
    // Furniture waiting on the quay: a wardrobe and a sofa.
    const q = 0.12;
    g.add(box(0.32, 0.56, 0.18), C.woodDark, [-0.45, q, -0.5]);
    g.add(box(0.34, 0.04, 0.2), C.wood, [-0.45, q + 0.56, -0.5]);
    g.add(box(0.012, 0.48, 0.186), C.wood, [-0.45, q + 0.04, -0.5]);
    for (const s of [-1, 1]) g.add(ico(0.015), C.gold, [-0.45 + s * 0.03, q + 0.3, -0.405]);
    const sx = -0.03, sz = -0.42;
    g.add(box(0.46, 0.1, 0.22), C.plum, [sx, q + 0.03, sz]);
    for (const s of [-1, 1]) g.add(box(0.2, 0.04, 0.18), C.pink, [sx + s * 0.105, q + 0.13, sz + 0.01]);
    g.add(box(0.46, 0.2, 0.06), C.plum, [sx, q + 0.03, sz - 0.09]);
    for (const s of [-1, 1]) g.add(box(0.06, 0.16, 0.22), C.plum, [sx + s * 0.22, q + 0.03, sz]);
    for (const s of [-1, 1]) g.add(box(0.03, 0.03, 0.03), C.ink, [sx + s * 0.2, q, sz]);
    crate(g, 0.22, q, -0.52, 0.18, 0.15);
    crate(g, 0.22, q + 0.18, -0.52, 0.13, -0.2);
    // Cargo crane lowering a crate onto the barge.
    const mx = 0.52, mz = -0.42, top = 1.5;
    g.add(box(0.24, 0.1, 0.24), C.slate, [mx, q, mz]);
    g.add(box(0.08, top - 0.22, 0.08), C.gold, [mx, 0.22, mz]);
    g.add(box(0.2, 0.16, 0.2), C.orange, [mx, 1.1, mz]);
    windowAt(g, mx - 0.105, 1.18, mz, 0.12, 0.07, PI / 2);
    const tx = 0.02, tz = 0.36;
    const len = Math.hypot(tx - mx, tz - mz);
    const ang = Math.atan2(-(tz - mz), tx - mx);
    g.add(box(len + 0.24, 0.06, 0.06), C.gold, [(mx + tx) / 2 - 0.12 * Math.cos(ang), top - 0.06, (mz + tz) / 2 + 0.12 * Math.sin(ang)], [0, ang, 0]);
    g.add(box(0.13, 0.12, 0.12), C.slate, [mx - 0.2 * Math.cos(ang), top - 0.16, mz + 0.2 * Math.sin(ang)], [0, ang, 0]);
    g.add(cone(0.04, 0.12, 4), C.gold, [mx, top, mz]);
    g.add(box(0.008, 0.56, 0.008), C.ink, [tx, top - 0.62, tz]);
    crate(g, tx, top - 0.8, tz, 0.16, 0.3);
    return { geo: g.build(), height: 1.62 };
  },

  museum() {
    const g = new Geo();
    g.add(box(1.6, 0.08, 1.08), C.stone);
    g.add(box(1.48, 0.06, 0.62), C.stone, [0, 0.08, -0.2]);
    g.add(box(0.5, 0.04, 0.12), C.stone, [0, 0.08, 0.16]);
    g.add(box(1.36, 0.6, 0.48), C.white, [0, 0.14, -0.26]);
    const fz = -0.015;
    g.add(box(0.22, 0.36, 0.03), C.woodDark, [0, 0.14, fz]);
    for (const x of [-0.24, 0.24]) windowAt(g, x, 0.3, fz, 0.12, 0.2);
    for (const x of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6]) g.add(cyl(0.045, 0.055, 0.58, 7), C.white, [x, 0.14, 0.06]);
    for (const x of [-0.48, 0.48]) {
      g.add(box(0.1, 0.28, 0.012), C.navy, [x, 0.36, 0.08]);
      g.add(box(0.1, 0.03, 0.014), C.gold, [x, 0.42, 0.08]);
    }
    g.add(box(1.42, 0.08, 0.66), C.white, [0, 0.72, -0.18]);
    g.add(box(1.43, 0.035, 0.665), C.navy, [0, 0.74, -0.18]);
    g.add(box(1.38, 0.06, 0.62), C.white, [0, 0.8, -0.18]);
    g.add(gable(0.14, 0.14, 0.56), C.white, [0, 0.86, 0.08], [0, PI / 2, 0]);
    // Verdigris dome on a drum.
    g.add(cyl(0.28, 0.28, 0.16, 10), C.white, [0, 0.86, -0.26]);
    g.add(new THREE.SphereGeometry(0.28, 10, 5, 0, PI * 2, 0, PI / 2), C.dome, [0, 1.02, -0.26]);
    g.add(cyl(0.05, 0.05, 0.1, 6), C.white, [0, 1.28, -0.26]);
    g.add(cone(0.06, 0.12, 6), C.gold, [0, 1.38, -0.26]);
    // Ship's wheel on a post.
    const wx = -0.5, wz = 0.42, wy = 0.5;
    g.add(box(0.06, wy - 0.08, 0.06), C.woodDark, [wx, 0.08, wz - 0.04]);
    g.add(new THREE.TorusGeometry(0.17, 0.022, 4, 12), C.wood, [wx, wy, wz]);
    g.add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 8).rotateX(PI / 2), C.gold, [wx, wy, wz]);
    for (let i = 0; i < 4; i++) g.add(new THREE.BoxGeometry(0.022, 0.46, 0.022), C.wood, [wx, wy, wz], [0, 0, (i * PI) / 4]);
    // Figurehead on a plinth, leaning out as from a bow.
    const hx = 0.5, hz = 0.36;
    g.add(box(0.24, 0.14, 0.24), C.stoneDark, [hx, 0.08, hz]);
    g.add(box(0.08, 0.36, 0.1), C.woodDark, [hx, 0.22, hz - 0.06], [0.3, 0, 0]);
    g.add(cyl(0.05, 0.08, 0.24, 6), C.white, [hx, 0.22, hz], [0.35, 0, 0]);
    g.add(cyl(0.085, 0.085, 0.03, 6), C.gold, [hx, 0.22, hz], [0.35, 0, 0]);
    for (const s of [-1, 1]) g.add(box(0.03, 0.14, 0.03), C.skin, [hx + s * 0.06, 0.34, hz + 0.06], [0.9, 0, -s * 0.3]);
    g.add(ico(0.055), C.skin, [hx, 0.5, hz + 0.1]);
    g.add(ico(0.06), C.goldDark, [hx, 0.52, hz + 0.07], [0, 0, 0], [1, 1, 0.9]);
    return { geo: g.build(), height: 1.45 };
  },

  brewery() {
    const g = new Geo();
    const z0 = -0.36;
    g.add(box(1.2, 0.08, 0.6), C.stoneDark, [0, 0, z0]);
    g.add(box(1.14, 0.72, 0.54), C.brick, [0, 0.08, z0]);
    g.add(box(1.16, 0.04, 0.56), C.cream, [0, 0.46, z0]);
    g.add(gable(1.24, 0.34, 0.68), C.slate, [0, 0.8, z0]);
    g.add(box(0.3, 0.14, 0.18), C.white, [-0.15, 1.04, z0]);
    g.add(gable(0.36, 0.08, 0.24), C.slate, [-0.15, 1.18, z0]);
    g.add(box(0.2, 1.62, 0.2), C.brick, [0.42, 0.08, z0 - 0.12]);
    g.add(box(0.22, 0.05, 0.22), C.cream, [0.42, 1.5, z0 - 0.12]);
    g.add(box(0.26, 0.06, 0.26), C.slate, [0.42, 1.7, z0 - 0.12]);
    const fz = z0 + 0.275;
    g.add(box(0.26, 0.38, 0.03), C.woodDark, [-0.25, 0.08, fz]);
    for (const x of [0.12, 0.38]) windowAt(g, x, 0.24, fz, 0.13, 0.16);
    g.add(box(0.3, 0.16, 0.03), C.gold, [-0.25, 0.56, fz + 0.01]);
    g.add(box(0.08, 0.09, 0.02), C.goldDark, [-0.25, 0.58, fz + 0.03]);
    g.add(box(0.09, 0.03, 0.025), C.white, [-0.25, 0.67, fz + 0.03]);
    // Copper kettles, piped into the brewhouse.
    g.add(box(0.9, 0.08, 0.38), C.stone, [-0.12, 0, 0.22]);
    for (const [x, z] of [[-0.38, 0.22], [0.08, 0.24]] as const) {
      g.add(cyl(0.19, 0.21, 0.32, 10), C.copper, [x, 0.08, z]);
      g.add(cyl(0.215, 0.215, 0.03, 10), C.copperDark, [x, 0.14, z]);
      g.add(new THREE.SphereGeometry(0.19, 10, 4, 0, PI * 2, 0, PI / 2), C.copper, [x, 0.4, z]);
      g.add(cyl(0.03, 0.03, 0.3, 6), C.copperDark, [x, 0.56, z]);
      g.add(cyl(0.03, 0.03, z - fz, 6), C.copperDark, [x, 0.84, fz], [PI / 2, 0, 0]);
      g.add(box(0.12, 0.08, 0.02), C.ink, [x, 0.08, z + 0.205]);
    }
    // Stacked kegs.
    barrel(g, 0.44, 0, 0.4, 0.085, 0.2);
    barrel(g, 0.62, 0, 0.3, 0.085, 0.2);
    barrel(g, 0.6, 0, 0.5, 0.085, 0.2);
    barrel(g, 0.56, 0.2, 0.4, 0.08, 0.19);
    return { geo: g.build(), height: 1.78 };
  },

  lab() {
    const g = new Geo();
    const bx = -0.12, z0 = -0.3;
    g.add(box(1.06, 0.06, 0.66), C.stoneDark, [bx, 0, z0]);
    g.add(box(0.96, 0.66, 0.58), C.stone, [bx, 0.06, z0]);
    g.add(gable(1.04, 0.32, 0.68), C.teal, [bx, 0.72, z0]);
    const fz = z0 + 0.29;
    g.add(box(0.2, 0.38, 0.03), C.woodDark, [-0.45, 0.06, fz]);
    windowAt(g, bx - 0.48, 0.32, z0, 0.16, 0.16, PI / 2);
    g.add(cyl(0.035, 0.035, 0.04, 6), C.slate, [0.06, 0.4, fz], [PI / 2, 0, 0]);
    // Chimney with green smoke.
    g.add(box(0.14, 0.5, 0.14), C.brick, [0.2, 0.75, z0 - 0.15]);
    g.add(box(0.18, 0.05, 0.18), C.slate, [0.2, 1.25, z0 - 0.15]);
    g.add(ico(0.07), C.kelp2, [0.2, 1.38, z0 - 0.17]);
    g.add(ico(0.05), C.kelp2, [0.25, 1.5, z0 - 0.22]);
    // Weather vane on the ridge.
    const vx = -0.42;
    g.add(cyl(0.012, 0.012, 0.4, 4), C.ink, [vx, 1.02, z0]);
    g.add(box(0.18, 0.012, 0.012), C.ink, [vx, 1.26, z0]);
    g.add(box(0.012, 0.012, 0.18), C.ink, [vx, 1.26, z0]);
    g.add(box(0.22, 0.02, 0.012), C.ink, [vx, 1.36, z0]);
    g.add(new THREE.ConeGeometry(0.03, 0.07, 4).rotateZ(-PI / 2), C.gold, [vx + 0.14, 1.37, z0]);
    g.add(box(0.06, 0.07, 0.012), C.gold, [vx - 0.1, 1.34, z0]);
    g.add(ico(0.025), C.gold, [vx, 1.43, z0]);
    // Tesla coil crackling beside the lab.
    const tx = 0.58, tz = 0.22;
    g.add(box(0.24, 0.1, 0.24), C.slate, [tx, 0, tz]);
    g.add(cyl(0.11, 0.11, 0.04, 10), C.copper, [tx, 0.1, tz]);
    g.add(cyl(0.06, 0.06, 0.62, 8), C.white, [tx, 0.1, tz]);
    for (let i = 0; i < 6; i++) g.add(cyl(0.068, 0.068, 0.035, 8), C.copper, [tx, 0.18 + i * 0.08, tz]);
    g.add(new THREE.TorusGeometry(0.11, 0.045, 5, 10), C.stone, [tx, 0.76, tz], [PI / 2, 0, 0]);
    g.add(ico(0.05), C.spark, [tx, 0.8, tz]);
    for (const [rx, rz] of [[0, 1.1], [0, -1.2], [1.1, 0], [-1.0, 0.5]]) g.add(box(0.014, 0.18, 0.014), C.spark, [tx, 0.8, tz], [rx, 0, rz]);
    // Workbench with flasks and a light bulb.
    const wx = -0.15, wz = 0.34;
    g.add(box(0.42, 0.04, 0.2), C.wood, [wx, 0.22, wz]);
    for (const x of [-0.18, 0.18]) g.add(box(0.04, 0.22, 0.18), C.woodDark, [wx + x, 0, wz]);
    g.add(cyl(0.02, 0.05, 0.08, 6), C.kelp2, [wx - 0.1, 0.26, wz]);
    g.add(cyl(0.035, 0.035, 0.1, 6), C.pink, [wx + 0.02, 0.26, wz + 0.03]);
    g.add(ico(0.04), C.lemon, [wx + 0.13, 0.32, wz - 0.02]);
    g.add(cyl(0.02, 0.02, 0.04, 5), C.slate, [wx + 0.13, 0.26, wz - 0.02]);
    return { geo: g.build(), height: 1.52, spinner: { geo: gearGeo(), kind: 'solid', pos: [0.06, 0.4, fz + 0.035], axis: 'z', speed: 0.6 } };
  },

  chapel() {
    const g = new Geo();
    const nz = -0.28;
    g.add(box(0.7, 0.06, 1.0), C.stone, [0, 0, nz]);
    g.add(box(0.6, 0.6, 0.92), C.white, [0, 0.06, nz]);
    g.add(gable(1.04, 0.44, 0.72), C.roof, [0, 0.66, nz], [0, PI / 2, 0]);
    for (const z of [nz - 0.25, nz + 0.05]) for (const x of [-0.305, 0.305]) windowAt(g, x, 0.28, z, 0.11, 0.2, PI / 2);
    // Bell tower with an open belfry.
    const tz = 0.33;
    g.add(box(0.36, 1.0, 0.36), C.white, [0, 0.06, tz]);
    g.add(box(0.18, 0.3, 0.03), C.woodDark, [0, 0.06, tz + 0.18]);
    g.add(cyl(0.06, 0.06, 0.03, 10), C.glass, [0, 0.66, tz + 0.17], [PI / 2, 0, 0]);
    g.add(new THREE.TorusGeometry(0.065, 0.016, 4, 10), C.gold, [0, 0.66, tz + 0.2]);
    g.add(box(0.42, 0.05, 0.42), C.stoneDark, [0, 1.06, tz]);
    for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) g.add(box(0.07, 0.34, 0.07), C.white, [x, 1.11, tz + z]);
    g.add(box(0.4, 0.04, 0.04), C.woodDark, [0, 1.38, tz]);
    g.add(cyl(0.06, 0.13, 0.18, 10), C.gold, [0, 1.17, tz]);
    g.add(cyl(0.14, 0.14, 0.025, 10), C.goldDark, [0, 1.16, tz]);
    g.add(ico(0.04), C.gold, [0, 1.36, tz]);
    g.add(ico(0.035), C.goldDark, [0, 1.13, tz]);
    g.add(box(0.44, 0.05, 0.44), C.white, [0, 1.45, tz]);
    g.add(new THREE.ConeGeometry(0.3, 0.7, 4).translate(0, 0.35, 0), C.roof, [0, 1.5, tz], [0, PI / 4, 0]);
    g.add(cyl(0.015, 0.015, 0.14, 4), C.ink, [0, 2.18, tz]);
    g.add(box(0.025, 0.14, 0.025), C.gold, [0, 2.3, tz]);
    g.add(box(0.1, 0.025, 0.025), C.gold, [0, 2.38, tz]);
    // Path and planting.
    g.add(box(0.2, 0.02, 0.3), C.sand, [0, 0, tz + 0.33]);
    for (const x of [-0.36, 0.36]) g.add(jitter(ico(0.12), 0.04, x > 0 ? 81 : 82), C.pine2, [x, 0.1, 0.3], [0, 0, 0], [1, 0.8, 1]);
    pine(g, 0.55, -0.45, 0.45, C.pineDark);
    return { geo: g.build(), height: 2.42 };
  },
};

// The Harbor Gazette was drawn as a building; it is a landmark now, so grow it to sit with the others.
const gazetteOffice = BUILDERS.gazette;
BUILDERS.gazette = () => grown(gazetteOffice(), AUTHORED_R.landmark / AUTHORED_R.building);

function bladeGeo(): THREE.BufferGeometry {
  const b = new Geo();
  b.add(cyl(0.11, 0.11, 0.1, 8), C.woodDark, [0, 0, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    const dx = -Math.sin(a), dy = Math.cos(a);
    b.add(box(0.05, 0.82, 0.04), C.woodDark, [0, 0, 0.03], [0, 0, a]);
    b.add(box(0.22, 0.6, 0.02).translate(0.13, 0, 0), C.cream, [dx * 0.2, dy * 0.2, 0.05], [0, 0, a]);
  }
  return b.build();
}

/** The Inventor's Lab's wall gear, facing +z around its axle. */
function gearGeo(): THREE.BufferGeometry {
  const b = new Geo();
  b.add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14).rotateX(PI / 2), C.gold);
  b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 14).rotateX(PI / 2), C.goldDark);
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8).rotateX(PI / 2), C.slate);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    b.add(new THREE.BoxGeometry(0.07, 0.07, 0.04), C.gold, [Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0], [0, 0, a]);
  }
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.03, 0.24, 0.052), C.gold, [0, 0, 0], [0, 0, (i * PI) / 4]);
  return b.build();
}

function mergeBeams(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new Geo();
  g.add(a, '#fff3b0');
  g.add(b, '#fff3b0');
  return g.build();
}

const cache = new Map<CardId, ModelDef>();

export function model(id: CardId): ModelDef {
  let m = cache.get(id);
  if (!m) {
    m = BUILDERS[id]();
    const k = (isLandmark(id) ? LANDMARK_R : LOTS[id].r) / (isLandmark(id) ? AUTHORED_R.landmark : AUTHORED_R.building);
    m.geo.scale(k, k, k);
    m.geo.computeBoundingSphere();
    m.height *= k;
    if (m.spinner) {
      m.spinner.geo.scale(k, k, k);
      m.spinner = { ...m.spinner, pos: [m.spinner.pos[0] * k, m.spinner.pos[1] * k, m.spinner.pos[2] * k] };
    }
    cache.set(id, m);
  }
  return m;
}
