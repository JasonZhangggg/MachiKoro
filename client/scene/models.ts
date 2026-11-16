import * as THREE from 'three';
import { isLandmark, type CardId } from '../../shared/cards';
import { mulberry32 } from '../anim';
import { C, Geo, box, cone, cyl, dodeca, gable, ico, jitter } from './geo';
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

/** A thin square beam of thickness `t` running from point `a` to point `b`. */
function strut(g: Geo, a: readonly [number, number, number], b: readonly [number, number, number], t: number, col: string) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.add(box(t, len, t), col, a, [e.x, e.y, e.z]);
}

function customsHouse(): ModelDef {
  // TV Station: a studio with a big screen on the front, a roof dish, a broadcast mast and an outside-broadcast van.
  const g = new Geo();
  const z0 = -0.2;
  g.add(box(1.2, 0.08, 0.88), C.stone);
  g.add(box(0.94, 0.5, 0.5), '#e9eef5', [0, 0.08, z0]);
  g.add(box(0.98, 0.05, 0.54), C.navy, [0, 0.58, z0]);
  g.add(box(0.5, 0.3, 0.4), '#e9eef5', [-0.18, 0.63, z0]);
  g.add(box(0.54, 0.04, 0.44), C.navy, [-0.18, 0.93, z0]);
  const fz = z0 + 0.25;
  g.add(box(0.16, 0.3, 0.03), C.woodDark, [-0.34, 0.08, fz]);
  g.add(box(0.44, 0.3, 0.03), C.ink, [0.14, 0.2, fz]);
  g.add(box(0.4, 0.26, 0.012), '#2f5d7c', [0.14, 0.22, fz + 0.016]);
  // "TV" lettering on the screen.
  g.add(box(0.1, 0.03, 0.012), C.white, [0.08, 0.4, fz + 0.026]);
  g.add(box(0.03, 0.14, 0.012), C.white, [0.08, 0.27, fz + 0.026]);
  for (const s of [-1, 1]) g.add(box(0.03, 0.15, 0.012), C.white, [0.215 + s * 0.03, 0.27, fz + 0.026], [0, 0, -s * 0.3]);
  windowAt(g, -0.18, 0.74, z0 + 0.205, 0.26, 0.14);
  // Roof dish.
  g.add(cyl(0.03, 0.04, 0.14, 6), C.slate, [0.32, 0.63, z0]);
  g.add(new THREE.SphereGeometry(0.17, 10, 4, 0, PI * 2, 0, PI / 2), C.white, [0.32, 0.82, z0 + 0.02], [-2.5, 0, 0]);
  g.add(ico(0.025), C.roof, [0.32, 0.94, z0 + 0.1]);
  // Broadcast mast with red-and-white bands and a beacon.
  const mx = -0.42, mz = z0 - 0.05;
  for (let i = 0; i < 5; i++) g.add(cyl(0.022, 0.022, 0.16, 6), i % 2 ? C.white : C.roof, [mx, 0.97 + i * 0.16, mz]);
  g.add(ico(0.04), C.roof, [mx, 1.8, mz]);
  // Outside-broadcast van with its own dish.
  g.add(box(0.3, 0.16, 0.18), C.white, [0.34, 0.08, 0.34]);
  g.add(box(0.12, 0.12, 0.18), C.navy, [0.55, 0.08, 0.34]);
  g.add(box(0.3, 0.025, 0.185), C.roof, [0.34, 0.2, 0.34]);
  g.add(new THREE.SphereGeometry(0.07, 8, 3, 0, PI * 2, 0, PI / 2), C.white, [0.3, 0.28, 0.34], [-2.4, 0, 0]);
  for (const x of [0.26, 0.5]) for (const s of [-1, 1]) g.add(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 8).rotateX(PI / 2), C.ink, [x, 0.08, 0.34 + s * 0.095]);
  return { geo: g.build(), height: 1.85 };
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
    // Wheat Field: rows of tall golden stalks, sheaves and a hay bale.
    const g = new Geo();
    const r = mulberry32(11);
    g.add(cyl(0.85, 0.85, 0.04, 12), C.straw);
    for (let row = 0; row < 5; row++) {
      const z = -0.56 + row * 0.2;
      const half = Math.sqrt(0.85 * 0.85 - z * z) - 0.08;
      g.add(box(half * 2, 0.05, 0.1), C.soil, [0, 0.04, z]);
      const n = Math.max(3, Math.round((half * 2) / 0.1));
      for (let i = 0; i < n; i++) {
        const x = -half + 0.04 + (i * (half * 2 - 0.08)) / (n - 1);
        const h = 0.4 + r() * 0.1;
        const lean = (r() - 0.5) * 0.25;
        g.add(cyl(0.012, 0.018, h, 4), C.barley, [x, 0.06, z], [lean, 0, lean]);
        g.add(cone(0.03, 0.14, 5), C.barleyDark, [x + Math.sin(lean) * h, 0.06 + h * Math.cos(lean) - 0.01, z - Math.sin(lean) * h], [lean, 0, lean]);
      }
    }
    sheaf(g, -0.4, 0.55);
    sheaf(g, -0.1, 0.64, 0.9);
    g.add(cyl(0.14, 0.14, 0.26, 9), C.straw, [0.4, 0.14, 0.56], [0, 0, PI / 2]);
    g.add(cyl(0.145, 0.145, 0.02, 9), C.woodDark, [0.4, 0.14, 0.56], [0, 0, PI / 2]);
    return { geo: g.build(), height: 0.62 };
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
    // Coffee cup on the sign, with steam.
    g.add(cyl(0.05, 0.04, 0.07, 8), C.white, [-0.2, 0.53, 0.4]);
    g.add(new THREE.TorusGeometry(0.025, 0.008, 3, 8, PI), C.white, [-0.15, 0.575, 0.4], [0, 0, -PI / 2]);
    g.add(ico(0.02), C.white, [-0.2, 0.66, 0.4]);
    // Round tables with a striped parasol on the terrace.
    const px = 0.14, pz = 0.6;
    g.add(cyl(0.015, 0.015, 0.4, 5), C.slate, [px, 0, pz]);
    for (let i = 0; i < 6; i++) g.add(new THREE.ConeGeometry(0.24, 0.1, 1, 1, false, (i / 6) * PI * 2, PI / 3), i % 2 ? C.white : C.teal, [px, 0.4, pz]);
    g.add(cyl(0.1, 0.1, 0.02, 8), C.white, [px, 0.2, pz + 0.0]);
    for (const s of [-1, 1]) g.add(cyl(0.045, 0.045, 0.1, 6), C.roof, [px + s * 0.17, 0, pz]);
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
    // Stadium: an oval bowl of stepped stands round a pitch, with four floodlight pylons.
    const g = new Geo();
    g.add(cyl(0.86, 0.88, 0.05, 18), C.stone);
    g.add(cyl(0.5, 0.5, 0.03, 18), '#6fc16a', [0, 0.05, 0], [0, 0, 0], [1, 1, 0.74]);
    for (let i = -2; i <= 2; i += 2) g.add(box(0.17, 0.004, 0.72), '#62b45d', [i * 0.1, 0.08, 0]);
    g.add(box(0.012, 0.006, 0.7), C.white, [0, 0.082, 0]);
    g.add(new THREE.TorusGeometry(0.1, 0.007, 3, 14), C.white, [0, 0.086, 0], [PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      g.add(box(0.012, 0.004, 0.2), C.white, [s * 0.48, 0.082, 0]);
      for (const z of [-0.1, 0.1]) g.add(box(0.014, 0.1, 0.014), C.white, [s * 0.5, 0.05, z]);
      g.add(box(0.014, 0.014, 0.2), C.white, [s * 0.5, 0.14, -0.1]);
    }
    const n = 20;
    const tiers: [number, number, number, string, string][] = [[0.8, 0.46, 0.1, C.slate, C.stoneDark], [0.7, 0.32, 0.13, C.roof, C.white], [0.6, 0.18, 0.12, C.sky, C.white]];
    for (const [R, h, d, c1, c2] of tiers) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2;
        const w = 2 * R * Math.sin(PI / n) * 1.04 + 0.02;
        g.add(box(w, h, d), i % 2 ? c2 : c1, [Math.sin(a) * R, 0.05, Math.cos(a) * R * 0.85], [0, a - Math.atan(0.15 * Math.sin(2 * a)) * 0, 0]);
      }
    }
    // Entrance arch at the front.
    g.add(box(0.26, 0.3, 0.14), C.white, [0, 0.05, 0.68]);
    g.add(box(0.14, 0.2, 0.15), C.ink, [0, 0.05, 0.68]);
    g.add(box(0.3, 0.05, 0.16), C.roof, [0, 0.35, 0.68]);
    // Floodlight pylons at the corners.
    for (const [x, z] of [[-0.56, -0.5], [0.56, -0.5], [-0.56, 0.44], [0.56, 0.44]] as const) {
      g.add(cyl(0.018, 0.026, 0.88, 5), C.slate, [x, 0.05, z]);
      const ry = Math.atan2(-x, -z);
      g.add(box(0.2, 0.1, 0.03), C.white, [x, 0.9, z], [0.3, ry + PI, 0]);
      g.add(box(0.17, 0.07, 0.01), '#ffe9a8', [x - Math.sin(ry) * 0.02, 0.92, z - Math.cos(ry) * 0.02], [0.3, ry + PI, 0]);
    }
    return { geo: g.build(), height: 1.0 };
  },

  customs: customsHouse,
  /** The Version 2 landmark of the same name: the TV Station, grown to a landmark footprint. */
  customhouse: () => grown(customsHouse(), AUTHORED_R.landmark / AUTHORED_R.building),

  workshop() {
    // Furniture Factory: a brick sawtooth factory with a chimney and its finished furniture out front.
    const g = new Geo();
    const z0 = -0.22;
    g.add(box(1.2, 0.05, 0.9), C.stone);
    g.add(box(1.1, 0.5, 0.52), C.brick, [0, 0.05, z0]);
    g.add(box(1.14, 0.04, 0.56), C.cream, [0, 0.55, z0]);
    for (const x of [-0.36, 0, 0.36]) {
      g.add(gable(0.56, 0.22, 0.34), C.slate, [x, 0.59, z0], [0, PI / 2, 0]);
      g.add(box(0.28, 0.1, 0.02), C.glassPale, [x - 0.0, 0.62, z0 + 0.15], [0, 0, 0]);
    }
    g.add(box(0.15, 0.85, 0.15), '#9c4634', [0.46, 0.05, z0 - 0.14]);
    g.add(box(0.19, 0.05, 0.19), C.slate, [0.46, 0.9, z0 - 0.14]);
    g.add(ico(0.08), C.white, [0.46, 1.02, z0 - 0.14]);
    g.add(ico(0.06), C.white, [0.4, 1.14, z0 - 0.18]);
    const fz = z0 + 0.26;
    g.add(box(0.34, 0.34, 0.03), C.slate, [-0.15, 0.05, fz]);
    for (let i = 0; i < 4; i++) g.add(box(0.34, 0.012, 0.035), C.stoneDark, [-0.15, 0.1 + i * 0.07, fz]);
    windowAt(g, 0.3, 0.26, fz, 0.28, 0.16);
    windowAt(g, -0.46, 0.26, fz, 0.14, 0.16);
    g.add(box(0.3, 0.1, 0.03), C.gold, [-0.15, 0.4, fz + 0.01]);
    // Finished furniture: sofa, armchair, wardrobe, table.
    const sx = -0.3, sz = 0.44;
    g.add(box(0.42, 0.1, 0.2), C.plum, [sx, 0.05, sz]);
    g.add(box(0.42, 0.2, 0.06), C.plum, [sx, 0.05, sz - 0.09]);
    for (const s of [-1, 1]) g.add(box(0.06, 0.15, 0.2), C.plum, [sx + s * 0.18, 0.05, sz]);
    for (const s of [-1, 1]) g.add(box(0.17, 0.04, 0.16), C.pink, [sx + s * 0.09, 0.15, sz + 0.01]);
    g.add(box(0.16, 0.08, 0.16), C.teal, [0.04, 0.12, 0.48]);
    g.add(box(0.16, 0.16, 0.04), C.teal, [0.04, 0.12, 0.4]);
    for (const [dx, dz] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) g.add(box(0.02, 0.07, 0.02), C.woodDark, [0.04 + dx, 0.05, 0.48 + dz]);
    g.add(box(0.22, 0.42, 0.14), C.woodDark, [0.42, 0.05, 0.4]);
    g.add(box(0.012, 0.38, 0.144), C.wood, [0.42, 0.07, 0.4]);
    for (const s of [-1, 1]) g.add(ico(0.014), C.gold, [0.42 + s * 0.03, 0.26, 0.475]);
    g.add(cyl(0.1, 0.1, 0.025, 8), C.wood, [0.17, 0.26, 0.66 - 0.2]);
    g.add(cyl(0.02, 0.025, 0.21, 5), C.woodDark, [0.17, 0.05, 0.46]);
    return { geo: g.build(), height: 1.18 };
  },

  quarry() {
    // Mine: a rocky hillside with a timbered shaft entrance, a cart on rails and spilled ore.
    const g = new Geo();
    g.add(jitter(dodeca(0.55), 0.12, 21), C.stone, [-0.1, 0.25, -0.22], [0, 0, 0], [1.2, 0.95, 0.9]);
    g.add(jitter(dodeca(0.28), 0.08, 22), C.stoneDark, [-0.5, 0.12, -0.12]);
    g.add(jitter(dodeca(0.26), 0.07, 23), '#a9a49e', [0.4, 0.1, -0.3]);
    // Shaft entrance in front of the big rock.
    g.add(box(0.34, 0.34, 0.1), C.ink, [-0.1, 0.0, 0.14]);
    for (const x of [-0.29, 0.09]) g.add(box(0.06, 0.4, 0.08), C.wood, [x, 0.0, 0.16]);
    g.add(box(0.5, 0.06, 0.09), C.woodDark, [-0.1, 0.38, 0.16]);
    g.add(gable(0.52, 0.1, 0.12), C.woodDark, [-0.1, 0.43, 0.16]);
    // Rails running out of the shaft with an ore cart.
    for (const x of [-0.18, -0.02]) g.add(box(0.025, 0.02, 0.62), C.slate, [x, 0.0, 0.5]);
    for (let i = 0; i < 5; i++) g.add(box(0.26, 0.015, 0.04), C.woodDark, [-0.1, 0.0, 0.26 + i * 0.12]);
    g.add(box(0.26, 0.17, 0.2), C.slate, [-0.1, 0.06, 0.56]);
    g.add(ico(0.1), C.stoneDark, [-0.14, 0.26, 0.56], [0, 0, 0], [1, 0.6, 1]);
    g.add(ico(0.06), C.gold, [-0.06, 0.27, 0.56]);
    for (const [x, z] of [[-0.2, 0.46], [0.0, 0.46], [-0.2, 0.66], [0.0, 0.66]] as const) g.add(cyl(0.035, 0.035, 0.03, 6), C.ink, [x, 0.03, z], [0, 0, PI / 2]);
    // Ore piles and a pickaxe.
    g.add(jitter(dodeca(0.11), 0.04, 24), C.gold, [0.42, 0.04, 0.3], [0, 0, 0], [1, 0.7, 1]);
    g.add(jitter(dodeca(0.08), 0.03, 25), C.goldDark, [0.52, 0.03, 0.42]);
    g.add(box(0.04, 0.5, 0.04), C.wood, [0.62, 0.0, 0.1], [0.3, 0, 0.5]);
    g.add(box(0.26, 0.05, 0.05), C.slate, [0.5, 0.42, 0.2], [0.3, 0, 0.5]);
    return { geo: g.build(), height: 1.0 };
  },

  chowder() {
    // Family Restaurant: a cosy gabled diner with a fork-and-spoon sign and a patio table.
    const g = new Geo();
    const z0 = -0.18;
    g.add(box(0.98, 0.54, 0.6), '#f6e3b8', [0, 0, z0]);
    g.add(box(1.04, 0.05, 0.66), C.white, [0, 0.54, z0]);
    g.add(gable(1.1, 0.36, 0.76), C.teal, [0, 0.59, z0]);
    g.add(box(0.12, 0.34, 0.12), C.brick, [0.34, 0.7, z0 - 0.14]);
    const fz = z0 + 0.3;
    windowAt(g, -0.24, 0.2, fz, 0.38, 0.22);
    g.add(box(0.2, 0.38, 0.03), C.woodDark, [0.27, 0, fz]);
    stripedCanopy(g, 0.98, fz + 0.14, 0.42, 0.45, 0.3, 7, C.roof);
    // Sign board on a post.
    g.add(box(0.04, 0.5, 0.04), C.woodDark, [-0.5, 0, 0.5]);
    g.add(box(0.26, 0.28, 0.04), C.white, [-0.5, 0.4, 0.5]);
    g.add(box(0.025, 0.2, 0.012), C.ink, [-0.56, 0.45, 0.525]);
    for (const dx of [-0.02, 0, 0.02]) g.add(box(0.008, 0.06, 0.012), C.ink, [-0.56 + dx, 0.62 - 0.17, 0.525]);
    g.add(box(0.025, 0.2, 0.012), C.ink, [-0.44, 0.45, 0.525]);
    g.add(ico(0.035), C.ink, [-0.44, 0.67 - 0.0, 0.525], [0, 0, 0], [0.8, 1.2, 0.3]);
    // Patio table with four chairs.
    const tx = 0.3, tz = 0.5;
    g.add(cyl(0.025, 0.035, 0.22, 5), C.slate, [tx, 0, tz]);
    g.add(cyl(0.12, 0.12, 0.025, 8), C.white, [tx, 0.22, tz]);
    for (const [dx, dz] of [[-0.18, 0], [0.18, 0], [0, -0.18], [0, 0.18]] as const) {
      g.add(box(0.09, 0.02, 0.09), C.wood, [tx + dx, 0.12, tz + dz]);
      g.add(box(0.02, 0.12, 0.02), C.woodDark, [tx + dx, 0, tz + dz]);
    }
    g.add(cyl(0.03, 0.03, 0.02, 7), C.roof, [tx - 0.03, 0.245, tz]);
    return { geo: g.build(), height: 1.0 };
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
        g.add(ico(0.06), '#d9423a', [x + Math.cos(a) * Math.cos(el) * cr, 0.38 * k + cr * 0.8 + Math.sin(el) * cr, z + Math.sin(a) * Math.cos(el) * cr]);
      }
    }
    g.add(cyl(0.12, 0.09, 0.12, 7), C.wood, [0.42, 0, 0.38]);
    for (const [x, z] of [[0.38, 0.38], [0.46, 0.36], [0.42, 0.44]]) g.add(ico(0.055), '#d9423a', [x, 0.14, z]);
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
    // Business Center: a glass office tower with a smaller sister tower on a podium.
    const g = new Geo();
    g.add(box(1.24, 0.08, 0.92), C.stone);
    g.add(box(1.1, 0.32, 0.76), '#d9dde3', [0, 0.08, -0.04]);
    g.add(box(1.14, 0.04, 0.8), C.slate, [0, 0.4, -0.04]);
    g.add(box(1.0, 0.16, 0.02), C.glass, [0, 0.14, 0.345]);
    g.add(box(0.34, 0.03, 0.22), C.navy, [0, 0.3, 0.4]);
    g.add(cyl(0.07, 0.07, 0.2, 8), C.glassPale, [0, 0.08, 0.38]);
    g.add(cyl(0.012, 0.012, 0.22, 4), C.slate, [0, 0.08, 0.38]);
    // Main tower.
    const tx = -0.14, tz = -0.1;
    g.add(box(0.62, 1.0, 0.5), C.sky, [tx, 0.44, tz]);
    for (let i = 0; i < 6; i++) g.add(box(0.64, 0.035, 0.52), C.slate, [tx, 0.5 + i * 0.16, tz]);
    for (const x of [-0.2, 0, 0.2]) g.add(box(0.022, 1.0, 0.022), C.slate, [tx + x, 0.44, tz + 0.26]);
    g.add(box(0.5, 0.1, 0.4), C.slate, [tx, 1.44, tz]);
    g.add(box(0.2, 0.1, 0.2), C.stoneDark, [tx + 0.1, 1.54, tz]);
    g.add(cyl(0.012, 0.012, 0.4, 4), C.ink, [tx - 0.1, 1.54, tz]);
    g.add(ico(0.03), C.roof, [tx - 0.1, 1.96, tz]);
    // Sister tower.
    const sx = 0.36, sz = -0.12;
    g.add(box(0.3, 0.62, 0.3), '#a5d0ea', [sx, 0.44, sz]);
    for (let i = 0; i < 4; i++) g.add(box(0.32, 0.03, 0.32), C.slate, [sx, 0.52 + i * 0.15, sz]);
    g.add(box(0.34, 0.05, 0.34), C.slate, [sx, 1.06, sz]);
    // Planters.
    for (const x of [-0.46, 0.46]) {
      g.add(cyl(0.07, 0.06, 0.1, 7), C.brick, [x, 0.08, 0.34]);
      g.add(jitter(ico(0.1), 0.03, x > 0 ? 91 : 92), C.pine2, [x, 0.26, 0.34], [0, 0, 0], [1, 1.1, 1]);
    }
    return { geo: g.build(), height: 2.0 };
  },

  oysters() {
    // Sushi Bar: counter shop with a noren curtain, a red lantern and a rising-sun sign.
    const g = new Geo();
    g.add(box(0.94, 0.05, 0.92), C.wood);
    g.add(box(0.8, 0.55, 0.5), C.woodDark, [0, 0.05, -0.18]);
    g.add(gable(0.9, 0.3, 0.64), C.darkRoof, [0, 0.6, -0.18]);
    g.add(box(0.5, 0.2, 0.03), C.glass, [-0.1, 0.3, 0.075]);
    g.add(box(0.16, 0.38, 0.03), C.woodDark, [0.28, 0.05, 0.075]);
    // Noren curtain strips over the doorway.
    for (let i = 0; i < 3; i++) g.add(box(0.045, 0.2, 0.02), i === 1 ? C.white : C.roof, [0.235 + i * 0.045, 0.2, 0.095]);
    g.add(box(0.15, 0.02, 0.03), C.ink, [0.28, 0.4, 0.09]);
    stripedCanopy(g, 0.82, 0.2, 0.52, 0.42, 0.26, 6, C.roof);
    // Rising-sun sign on the gable end.
    g.add(cyl(0.13, 0.13, 0.03, 12), C.roof, [0, 0.62, 0.16], [PI / 2, 0, 0]);
    // Red paper lantern hanging from the eaves.
    g.add(cyl(0.012, 0.012, 0.08, 4), C.ink, [-0.38, 0.42, 0.33]);
    g.add(ico(0.07), C.roof, [-0.38, 0.35, 0.33], [0, 0, 0], [1, 1.2, 1]);
    g.add(cyl(0.035, 0.035, 0.015, 6), C.ink, [-0.38, 0.27, 0.33]);
    // Counter, stools and a sushi plate.
    g.add(box(0.78, 0.26, 0.1), C.wood, [0, 0.05, 0.16]);
    g.add(box(0.84, 0.04, 0.16), C.woodDark, [0, 0.31, 0.17]);
    for (const x of [-0.26, 0.0, 0.26]) {
      g.add(cyl(0.025, 0.035, 0.18, 5), C.slate, [x, 0.05, 0.38]);
      g.add(cyl(0.07, 0.07, 0.035, 7), C.roof, [x, 0.23, 0.38]);
    }
    g.add(box(0.26, 0.015, 0.1), C.woodDark, [-0.18, 0.35, 0.17]);
    for (const [x, c] of [[-0.26, C.orange], [-0.18, C.pink], [-0.1, C.orange]] as const) {
      g.add(box(0.06, 0.04, 0.04), C.white, [x, 0.365, 0.17]);
      g.add(box(0.07, 0.02, 0.045), c, [x, 0.405, 0.17]);
    }
    g.add(cyl(0.03, 0.03, 0.05, 7), C.ink, [-0.02, 0.365, 0.17], [0, 0, PI / 2]);
    g.add(cyl(0.032, 0.032, 0.012, 7), C.white, [0.0, 0.365, 0.17], [0, 0, PI / 2]);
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
    // Hamburger Stand: red-and-white kiosk with a giant burger on the roof.
    const g = new Geo();
    g.add(box(0.62, 0.62, 0.52), C.roof, [0, 0, -0.12]);
    g.add(box(0.66, 0.08, 0.56), C.white, [0, 0, -0.12]);
    g.add(box(0.44, 0.22, 0.03), C.ink, [0, 0.3, 0.145]);
    g.add(box(0.54, 0.04, 0.16), C.wood, [0, 0.28, 0.2]);
    g.add(box(0.76, 0.06, 0.68), C.white, [0, 0.62, -0.08]);
    g.add(box(0.78, 0.05, 0.7), C.roof, [0, 0.6, -0.08]);
    // Burgers on the counter.
    for (const x of [-0.14, 0.04]) {
      g.add(cyl(0.05, 0.05, 0.02, 8), '#e0a35c', [x, 0.325, 0.22]);
      g.add(cyl(0.05, 0.05, 0.015, 8), '#6b3f2a', [x, 0.345, 0.22]);
      g.add(new THREE.SphereGeometry(0.05, 8, 4, 0, PI * 2, 0, PI / 2), '#e0a35c', [x, 0.36, 0.22]);
    }
    // Giant burger sign on the roof.
    const bx = 0, bz = -0.08, by = 0.68;
    g.add(box(0.06, 0.16, 0.06), C.woodDark, [bx, by, bz]);
    g.add(cyl(0.26, 0.26, 0.06, 10), '#e0a35c', [bx, by + 0.14, bz]);
    g.add(cyl(0.27, 0.27, 0.05, 10), '#6b3f2a', [bx, by + 0.2, bz]);
    g.add(box(0.5, 0.025, 0.5), C.gold, [bx, by + 0.25, bz], [0, PI / 4, 0]);
    g.add(cyl(0.29, 0.26, 0.04, 10), C.pine2, [bx, by + 0.27, bz]);
    g.add(cyl(0.25, 0.25, 0.03, 10), C.roof, [bx, by + 0.31, bz]);
    g.add(new THREE.SphereGeometry(0.28, 10, 5, 0, PI * 2, 0, PI / 2), '#e0a35c', [bx, by + 0.33, bz], [0, 0, 0], [1, 0.9, 1]);
    for (const [dx, dz] of [[-0.08, 0.08], [0.08, 0.04], [0, -0.1], [-0.12, -0.06], [0.12, -0.08]] as const) g.add(ico(0.02), C.cream, [bx + dx, by + 0.33 + 0.24, bz + dz], [0, 0, 0], [1, 0.5, 1]);
    // Table and stools.
    g.add(cyl(0.025, 0.04, 0.26, 5), C.slate, [0.42, 0, 0.42]);
    g.add(cyl(0.13, 0.13, 0.03, 8), C.white, [0.42, 0.26, 0.42]);
    g.add(cyl(0.06, 0.07, 0.16, 6), C.roof, [0.2, 0, 0.55]);
    g.add(cyl(0.05, 0.05, 0.16, 6), C.roof, [0.6, 0, 0.22]);
    return { geo: g.build(), height: 1.25 };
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
    // Shopping District: a parade of three colourful shopfronts under one sign tower.
    const g = new Geo();
    g.add(box(1.5, 0.04, 0.86), C.stone, [0, 0, 0.02]);
    const shops: [number, string, string][] = [[-0.5, C.pink, C.roof], [0, C.sky, C.teal], [0.5, '#f3d77a', C.plum]];
    const z0 = -0.2;
    for (const [x, col, awn] of shops) {
      g.add(box(0.46, 0.54, 0.46), col, [x, 0.04, z0]);
      g.add(box(0.5, 0.05, 0.5), C.white, [x, 0.58, z0]);
      windowAt(g, x - 0.1, 0.18, z0 + 0.235, 0.18, 0.18);
      g.add(box(0.1, 0.3, 0.03), C.woodDark, [x + 0.12, 0.04, z0 + 0.235]);
      const sw = 0.46 / 5;
      for (let i = 0; i < 5; i++) g.add(box(sw, 0.03, 0.2), i % 2 ? C.white : awn, [x - 0.23 + sw * (i + 0.5), 0.36, z0 + 0.34], [0.45, 0, 0]);
    }
    // Sign tower on the middle shop, with a shopping bag emblem.
    g.add(box(0.26, 0.3, 0.2), C.navy, [0, 0.63, z0]);
    g.add(box(0.2, 0.15, 0.04), C.roof, [0, 0.76, z0 + 0.11]);
    g.add(new THREE.TorusGeometry(0.04, 0.008, 3, 8, PI), C.white, [0, 0.9, z0 + 0.14]);
    g.add(box(0.12, 0.08, 0.02), C.white, [0, 0.8, z0 + 0.14]);
    g.add(cyl(0.012, 0.012, 0.26, 4), C.ink, [0, 0.93, z0]);
    g.add(box(0.14, 0.08, 0.01), C.gold, [0.07, 1.12, z0]);
    // Lamps and shopping bags on the pavement.
    for (const x of [-0.7, 0.7]) lampPost(g, x, 0.04, 0.34, 0.4);
    for (const [x, c] of [[-0.25, C.roof], [-0.12, C.teal], [0.3, C.plum]] as const) {
      g.add(box(0.07, 0.09, 0.04), c, [x, 0.04, 0.38]);
      g.add(new THREE.TorusGeometry(0.02, 0.004, 3, 6, PI), C.white, [x, 0.13, 0.38]);
    }
    return { geo: g.build(), height: 1.2 };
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
    // Radio Tower: a red-and-white lattice mast with dishes, a beacon and radio waves.
    const g = new Geo();
    g.add(cyl(0.7, 0.74, 0.08, 10), C.stone);
    const H = 2.9, w0 = 0.5, w1 = 0.07, N = 7, y0 = 0.08;
    const lv = (i: number) => ({ y: y0 + (H * i) / N, w: w0 + ((w1 - w0) * i) / N });
    for (let i = 0; i < N; i++) {
      const a = lv(i), b = lv(i + 1), col = i % 2 ? C.white : C.roof;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) strut(g, [sx * a.w, a.y, sz * a.w], [sx * b.w, b.y, sz * b.w], 0.05, col);
      // Cross braces on each of the four faces.
      for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) {
        strut(g, [ax * a.w, a.y, az * a.w], [bx * b.w, b.y, bz * b.w], 0.022, C.slate);
      }
      for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) {
        strut(g, [ax * b.w, b.y, az * b.w], [bx * b.w, b.y, bz * b.w], 0.025, C.slate);
      }
    }
    const top = lv(N);
    g.add(cyl(0.015, 0.025, 0.5, 5), C.slate, [0, top.y, 0]);
    g.add(box(0.3, 0.025, 0.025), C.slate, [0, top.y + 0.2, 0]);
    g.add(box(0.025, 0.025, 0.2), C.slate, [0, top.y + 0.32, 0]);
    g.add(ico(0.045), C.roof, [0, top.y + 0.53, 0]);
    // Dishes on two faces.
    for (const [lvl, ry] of [[3, 0], [5, PI / 2]] as const) {
      const l = lv(lvl);
      g.add(new THREE.SphereGeometry(0.15, 10, 4, 0, PI * 2, 0, PI / 2), C.white, [Math.sin(ry) * (l.w + 0.1), l.y + 0.05, Math.cos(ry) * (l.w + 0.1)], [-PI / 2 - 0.2, ry, 0]);
    }
    // Radio waves around the tip.
    for (const [r, c] of [[0.22, '#bfe2ea'], [0.38, '#d8f0f5']] as const) {
      g.add(new THREE.TorusGeometry(r, 0.012, 3, 14, PI * 0.8).rotateZ(-PI * 0.4), c, [0, top.y + 0.53, 0], [0, 0, 0]);
      g.add(new THREE.TorusGeometry(r, 0.012, 3, 14, PI * 0.8).rotateZ(PI + -PI * 0.4), c, [0, top.y + 0.53, 0], [0, 0, 0]);
    }
    // Equipment hut.
    g.add(box(0.34, 0.24, 0.28), C.white, [0.38, 0.08, 0.4]);
    g.add(box(0.4, 0.04, 0.34), C.slate, [0.38, 0.32, 0.4]);
    g.add(box(0.1, 0.16, 0.03), C.woodDark, [0.38, 0.08, 0.545]);
    return { geo: g.build(), height: 3.5 };
  },

  market() {
    // Shopping Mall: a long glass-fronted block with a vaulted atrium, shop awnings and a pylon sign.
    const g = new Geo();
    g.add(box(1.8, 0.06, 1.1), C.stone);
    const z0 = -0.2;
    g.add(box(1.5, 0.55, 0.62), '#f2e6d2', [0, 0.06, z0]);
    g.add(box(1.56, 0.05, 0.68), C.slate, [0, 0.61, z0]);
    g.add(box(1.5, 0.12, 0.03), C.navy, [0, 0.5, z0 + 0.32]);
    // Atrium.
    g.add(box(0.5, 0.55, 0.46), C.glassPale, [0, 0.06, 0.1]);
    g.add(vault(0.25, 0.46), C.glassPale, [0, 0.61, 0.1], [0, PI / 2, 0]);
    for (const x of [-0.25, 0, 0.25]) g.add(box(0.025, 0.55, 0.025), C.slate, [x, 0.06, 0.335]);
    g.add(box(0.2, 0.34, 0.03), C.glass, [0, 0.06, 0.34]);
    for (let i = 0; i < 4; i++) g.add(new THREE.TorusGeometry(0.25, 0.012, 3, 8, PI), C.slate, [0, 0.61, -0.06 + i * 0.15], [0, 0, 0]);
    // Shopfronts with awnings.
    for (const [x, col] of [[-0.5, C.roof], [-0.9 + 0.2, C.teal], [0.5, C.plum], [0.9 - 0.2, C.gold]] as const) {
      if (Math.abs(x) < 0.45) continue;
      windowAt(g, x, 0.2, z0 + 0.315, 0.26, 0.2);
      const sw = 0.3 / 5;
      for (let i = 0; i < 5; i++) g.add(box(sw, 0.03, 0.18), i % 2 ? C.white : col, [x - 0.15 + sw * (i + 0.5), 0.4, z0 + 0.4], [0.45, 0, 0]);
    }
    for (const [x, w] of [[-0.62, 0.2], [-0.4, 0.14], [0.4, 0.16], [0.62, 0.2]] as const) g.add(box(w, 0.05, 0.035), C.white, [x, 0.53, z0 + 0.335]);
    // Pylon sign and lamps.
    g.add(box(0.12, 0.8, 0.1), C.navy, [-0.78, 0.06, 0.42]);
    g.add(box(0.2, 0.2, 0.06), C.white, [-0.78, 0.8, 0.42]);
    g.add(box(0.12, 0.04, 0.07), C.roof, [-0.78, 0.88, 0.42]);
    for (const x of [0.6, 0.85]) lampPost(g, x, 0.06, 0.42, 0.4);
    g.add(cyl(0.012, 0.012, 0.4, 4), C.ink, [0.62, 0.66, z0 - 0.15]);
    g.add(box(0.2, 0.12, 0.01), C.teal, [0.72, 0.94, z0 - 0.15]);
    return { geo: g.build(), height: 1.45 };
  },

  windmill() {
    // Farmers Market: three striped stalls of fresh produce round a bunting pole.
    const g = new Geo();
    g.add(cyl(1.0, 1.02, 0.06, 16), '#e7d2ae');
    const stall = (col: string, fruit: string[]) => {
      const s = new Geo();
      s.add(box(0.62, 0.22, 0.26), C.wood, [0, 0, 0]);
      s.add(box(0.66, 0.04, 0.3), C.woodDark, [0, 0.22, 0]);
      for (const x of [-0.3, 0.3]) for (const z of [-0.12, 0.12]) s.add(box(0.035, z < 0 ? 0.62 : 0.5, 0.035), C.woodDark, [x, 0, z]);
      const sw = 0.7 / 6;
      for (let i = 0; i < 6; i++) s.add(box(sw, 0.03, 0.4), i % 2 ? C.white : col, [-0.35 + sw * (i + 0.5), 0.56, 0], [-0.22, 0, 0]);
      for (let i = 0; i < 4; i++) {
        const x = -0.22 + i * 0.15;
        s.add(box(0.12, 0.05, 0.14), C.wood, [x, 0.26, 0.02]);
        for (const [dx, dz] of [[-0.025, -0.02], [0.025, -0.02], [0, 0.03]]) s.add(ico(0.034), fruit[i % fruit.length], [x + dx, 0.33, 0.02 + dz]);
      }
      s.add(box(0.2, 0.12, 0.2), C.wood, [0.42, 0, 0.12]);
      s.add(ico(0.05), fruit[0], [0.42, 0.14, 0.12]);
      return s.build();
    };
    g.addGeo(stall(C.roof, ['#d9423a', C.orange, C.pine2, C.lemon]), [-0.5, 0.06, -0.38], [0, 0.55, 0]);
    g.addGeo(stall(C.teal, [C.orange, C.pine2, C.plum, C.lemon]), [0.52, 0.06, -0.32], [0, -0.5, 0]);
    g.addGeo(stall(C.gold, [C.pine2, '#d9423a', C.pink, C.orange]), [0.0, 0.06, 0.5], [0, PI, 0]);
    // Bunting pole in the middle.
    g.add(cyl(0.025, 0.035, 1.1, 6), C.woodDark, [0, 0.06, 0.02]);
    const flags = [C.roof, C.gold, C.teal, C.pine2];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      const ex = Math.sin(a) * 0.4, ez = 0.02 + Math.cos(a) * 0.4;
      for (let j = 1; j < 4; j++) {
        const t = j / 4;
        g.add(new THREE.ConeGeometry(0.045, 0.1, 3).rotateX(PI), flags[(i + j) % flags.length], [ex * t, 1.1 - t * 0.35 - Math.sin(t * PI) * 0.03, 0.02 + (ez - 0.02) * t], [0, a, 0], [1, 1, 0.3]);
      }
    }
    g.add(ico(0.05), C.gold, [0, 1.2, 0.02]);
    // Barrel of flowers.
    g.add(cyl(0.1, 0.09, 0.14, 8), C.wood, [-0.2, 0.06, 0.22]);
    for (const [dx, c] of [[-0.04, C.roof], [0.03, C.lemon], [0, C.pink]] as const) g.add(ico(0.04), c, [-0.2 + dx, 0.24, 0.22]);
    return { geo: g.build(), height: 1.3 };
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
    // Park: a lawn with a fountain, winding paths, benches and shady trees.
    const g = new Geo();
    g.add(cyl(0.98, 1.0, 0.06, 18), '#88c870');
    g.add(box(0.2, 0.012, 1.9), C.sand, [0, 0.06, 0]);
    g.add(box(1.9, 0.012, 0.2), C.sand, [0, 0.06, 0]);
    g.add(cyl(0.34, 0.34, 0.012, 14), C.sand, [0, 0.06, 0]);
    // Fountain.
    g.add(cyl(0.26, 0.28, 0.14, 12), C.stone, [0, 0.06, 0]);
    g.add(cyl(0.22, 0.22, 0.02, 12), C.sky, [0, 0.19, 0]);
    g.add(cyl(0.04, 0.06, 0.3, 8), C.stone, [0, 0.2, 0]);
    g.add(cyl(0.14, 0.05, 0.05, 10), C.stone, [0, 0.42, 0]);
    g.add(cyl(0.1, 0.1, 0.012, 10), C.sky, [0, 0.47, 0]);
    g.add(ico(0.045), '#d8f0f5', [0, 0.56, 0]);
    g.add(ico(0.03), '#d8f0f5', [0.07, 0.4, 0.05]);
    g.add(ico(0.03), '#d8f0f5', [-0.07, 0.4, -0.05]);
    // Trees.
    for (const [x, z, k] of [[-0.55, -0.42, 1.05], [0.58, -0.4, 0.95], [-0.6, 0.32, 0.85], [0.62, 0.3, 0.95]] as const) {
      g.add(cyl(0.05 * k, 0.07 * k, 0.5 * k, 6), C.woodDark, [x, 0.06, z]);
      g.add(jitter(ico(0.3 * k), 0.08, Math.round(x * 50 + z * 70 + 200)), C.pine2, [x, 0.5 * k + 0.28 * k, z], [0, 0, 0], [1, 0.9, 1]);
      g.add(jitter(ico(0.2 * k), 0.06, Math.round(x * 30 + z * 90 + 300)), '#6fb35a', [x + 0.12 * k, 0.5 * k + 0.5 * k, z + 0.04], [0, 0, 0], [1, 0.9, 1]);
    }
    // Benches facing the fountain.
    for (const [x, z, ry] of [[0, 0.62, PI], [0, -0.62, 0], [0.62, 0.0, -PI / 2], [-0.62, 0.0, PI / 2]] as const) {
      const b = new Geo();
      b.add(box(0.3, 0.025, 0.1), C.wood, [0, 0.1, 0]);
      b.add(box(0.3, 0.1, 0.02), C.wood, [0, 0.14, -0.05], [-0.15, 0, 0]);
      for (const s of [-1, 1]) b.add(box(0.025, 0.1, 0.09), C.slate, [s * 0.13, 0, 0]);
      g.addGeo(b.build(), [x, 0.06, z], [0, ry, 0]);
    }
    // Lamps and flower beds.
    for (const [x, z] of [[-0.34, 0.36], [0.34, -0.36]] as const) lampPost(g, x, 0.06, z, 0.42);
    for (const [x, z, c] of [[0.38, 0.4, C.roof], [-0.4, -0.38, C.lemon], [0.42, 0.52, C.pink]] as const) {
      g.add(box(0.22, 0.05, 0.14), C.soil, [x, 0.06, z]);
      for (let i = 0; i < 4; i++) g.add(ico(0.03), c, [x - 0.08 + i * 0.054, 0.15, z]);
    }
    return { geo: g.build(), height: 1.35 };
  },

  berries() {
    // Vineyard: trellised rows of vines with hanging grape bunches.
    const g = new Geo();
    const r = mulberry32(29);
    g.add(cyl(0.85, 0.85, 0.04, 12), C.grass);
    let n = 0;
    for (const z of [-0.42, -0.06]) {
      g.add(box(1.3, 0.04, 0.3), C.soil, [0, 0.03, z]);
      const half = Math.sqrt(0.85 * 0.85 - z * z) - 0.12;
      for (const x of [-half, -half / 3, half / 3, half]) g.add(box(0.045, 0.55, 0.045), C.woodDark, [x, 0.04, z]);
      for (const y of [0.3, 0.52]) g.add(box(half * 2, 0.012, 0.012), C.ink, [0, y, z]);
      for (let i = 0; i < 6; i++) {
        const x = -half + 0.12 + (i * (half * 2 - 0.24)) / 5;
        g.add(jitter(ico(0.13), 0.05, 90 + n), n % 2 ? C.pine : C.pineDark, [x, 0.38, z], [0, 0, 0], [1.1, 1.1, 0.8]);
        g.add(jitter(ico(0.1), 0.04, 120 + n), C.pine2, [x + 0.1, 0.52, z + (r() - 0.5) * 0.04], [0, 0, 0], [1, 0.8, 0.8]);
        const col = n % 3 === 0 ? C.pine2 : C.bramble;
        for (const dz of [-1, 1]) {
          const bz = z + dz * 0.12;
          g.add(new THREE.ConeGeometry(0.05, 0.14, 5).rotateX(PI).translate(0, 0.07, 0), col, [x + (r() - 0.5) * 0.06, 0.12, bz]);
          g.add(ico(0.03), col, [x + 0.03, 0.15, bz + 0.02]);
        }
        n++;
      }
    }
    // Wine barrel and a basket of grapes by the path.
    barrel(g, 0.42, 0.04, 0.55, 0.1, 0.22);
    g.add(cyl(0.12, 0.09, 0.11, 8), C.wood, [-0.1, 0.04, 0.55]);
    g.add(cyl(0.125, 0.125, 0.025, 8), C.woodDark, [-0.1, 0.13, 0.55]);
    for (const [dx, dz, c] of [[-0.04, 0, C.bramble], [0.04, 0.03, C.bramble], [0.01, -0.05, C.pine2], [0.03, 0.05, C.bramble]] as const) g.add(ico(0.035), c, [-0.1 + dx, 0.16, 0.55 + dz]);
    return { geo: g.build(), height: 0.72 };
  },

  barley() {
    // Corn Field: tall green stalks carrying yellow cobs, with a scarecrow.
    const g = new Geo();
    const r = mulberry32(37);
    g.add(cyl(0.85, 0.85, 0.04, 12), C.soil);
    for (const [x, z] of [[-0.55, -0.5], [-0.2, -0.55], [0.15, -0.55], [0.5, -0.45], [-0.62, -0.18], [-0.27, -0.22], [0.08, -0.2], [0.43, -0.12], [-0.5, 0.14], [-0.15, 0.1], [0.2, 0.08]] as const) {
      const h = 0.62 + r() * 0.16;
      g.add(cyl(0.022, 0.032, h, 5), C.pine2, [x, 0.04, z]);
      for (let i = 0; i < 3; i++) {
        const a = r() * PI * 2;
        g.add(box(0.2, 0.012, 0.045), C.pine, [x + Math.cos(a) * 0.06, 0.14 + i * 0.14, z + Math.sin(a) * 0.06], [0, a, 0.5]);
      }
      g.add(new THREE.ConeGeometry(0.05, 0.16, 5).translate(0, 0.08, 0), C.lemon, [x + 0.04, 0.36 + r() * 0.1, z], [0, 0, -0.35], [1, 1, 1]);
      g.add(cone(0.055, 0.08, 5), C.pine, [x + 0.04, 0.46 + r() * 0.1, z], [0, 0, -0.35]);
      g.add(cone(0.02, 0.1, 4), C.straw, [x, 0.04 + h - 0.02, z]);
    }
    const sx = 0.52, sz = 0.36;
    g.add(box(0.04, 0.66, 0.04), C.woodDark, [sx, 0.04, sz]);
    g.add(box(0.34, 0.035, 0.035), C.woodDark, [sx, 0.5, sz]);
    g.add(box(0.16, 0.2, 0.08), C.roof, [sx, 0.34, sz]);
    for (const s of [-1, 1]) g.add(cone(0.03, 0.06, 4), C.straw, [sx + s * 0.18, 0.49, sz], [0, 0, -s * PI / 2]);
    g.add(ico(0.06), C.straw, [sx, 0.62, sz]);
    g.add(cyl(0.1, 0.1, 0.015, 8), C.woodDark, [sx, 0.66, sz]);
    g.add(cone(0.06, 0.1, 6), C.woodDark, [sx, 0.67, sz]);
    g.add(cyl(0.1, 0.1, 0.1, 6), C.lemon, [-0.4, 0.04, 0.5], [0, 0, 0]);
    return { geo: g.build(), height: 0.95 };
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
    for (const [dx, dy] of [[-0.03, 0], [0.03, 0], [0, -0.035], [-0.015, 0.03], [0.015, 0.03]] as const) g.add(ico(0.025), C.bramble, [-0.22 + dx, 0.41 + dy, z0 + 0.28]);
    g.add(box(0.01, 0.03, 0.01), C.pine2, [-0.22, 0.45, z0 + 0.28]);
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
    // Barrels and a crate of grapes.
    barrel(g, -0.5, 0, 0.22);
    barrel(g, -0.33, 0, 0.36, 0.075, 0.18);
    barrel(g, -0.47, 0.2, 0.25, 0.07, 0.17);
    crate(g, -0.06, 0, 0.5, 0.2, 0.2);
    const rr = mulberry32(43);
    for (let i = 0; i < 6; i++) g.add(ico(0.04), i % 3 ? C.bramble : C.pine2, [-0.06 + (rr() - 0.5) * 0.12, 0.22, 0.5 + (rr() - 0.5) * 0.12]);
    for (const x of [-0.3, -0.22]) {
      g.add(cyl(0.025, 0.028, 0.1, 6), C.pineDark, [x, 0.0, 0.62]);
      g.add(cyl(0.012, 0.018, 0.06, 6), C.pineDark, [x, 0.1, 0.62]);
    }
    return { geo: g.build(), height: 0.95 };
  },

  ferry() {
    // Airport: a runway with a jet, a control tower and a terminal.
    const g = new Geo();
    g.add(box(1.7, 0.06, 1.1), C.stone);
    g.add(box(1.64, 0.02, 0.34), C.slate, [0, 0.06, 0.34]);
    for (let i = 0; i < 6; i++) g.add(box(0.14, 0.005, 0.025), C.white, [-0.68 + i * 0.27, 0.08, 0.34]);
    // Jet on the runway, nose to +x.
    const jx = -0.05, jz = 0.34, jy = 0.17;
    g.add(new THREE.CylinderGeometry(0.075, 0.075, 0.6, 8).rotateZ(PI / 2), C.white, [jx, jy, jz]);
    g.add(new THREE.ConeGeometry(0.075, 0.16, 8).rotateZ(-PI / 2), C.sky, [jx + 0.38, jy, jz]);
    g.add(new THREE.ConeGeometry(0.075, 0.14, 8).rotateZ(PI / 2), C.white, [jx - 0.37, jy + 0.01, jz]);
    g.add(box(0.2, 0.012, 0.62), C.white, [jx + 0.04, jy - 0.02, jz], [0, 0, 0]);
    g.add(box(0.1, 0.012, 0.22), C.white, [jx - 0.3, jy, jz]);
    g.add(box(0.1, 0.16, 0.012), C.roof, [jx - 0.3, jy, jz], [0, 0, 0.5]);
    for (const s of [-1, 1]) g.add(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6).rotateZ(PI / 2), C.slate, [jx + 0.08, jy - 0.06, jz + s * 0.16]);
    g.add(box(0.18, 0.02, 0.03), C.sky, [jx + 0.18, jy + 0.05, jz + 0.07]);
    for (let i = 0; i < 5; i++) g.add(box(0.025, 0.02, 0.012), C.glass, [jx + 0.0 + i * 0.05, jy + 0.03, jz + 0.076]);
    // Control tower.
    const tx = 0.55, tz = -0.3;
    g.add(cyl(0.09, 0.12, 0.8, 8), C.white, [tx, 0.06, tz]);
    g.add(cyl(0.2, 0.14, 0.12, 8), C.slate, [tx, 0.86, tz]);
    g.add(cyl(0.2, 0.2, 0.18, 8), C.glass, [tx, 0.98, tz]);
    g.add(cyl(0.22, 0.22, 0.04, 8), C.slate, [tx, 1.16, tz]);
    g.add(cone(0.015, 0.2, 4), C.ink, [tx, 1.2, tz]);
    g.add(ico(0.03), C.roof, [tx, 1.4, tz]);
    // Terminal with a jet bridge.
    g.add(box(0.9, 0.24, 0.34), C.cream, [-0.2, 0.06, -0.32]);
    g.add(box(0.94, 0.05, 0.38), C.navy, [-0.2, 0.3, -0.32]);
    g.add(box(0.8, 0.1, 0.02), C.glass, [-0.2, 0.14, -0.145]);
    g.add(box(0.22, 0.16, 0.03), C.woodDark, [-0.2, 0.06, -0.145]);
    g.add(box(0.05, 0.05, 0.3), C.stoneDark, [0.0, 0.2, -0.0], [0, 0, 0]);
    g.add(cyl(0.05, 0.05, 0.06, 6), C.slate, [0.0, 0.14, 0.12]);
    for (const x of [0.28, 0.45]) lampPost(g, x, 0.06, 0.05, 0.3);
    return { geo: g.build(), height: 1.5 };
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
    // Moving Company: a depot with a loaded box truck, a ramp and furniture waiting to go.
    const g = new Geo();
    g.add(box(1.6, 0.06, 1.1), C.stone);
    // Depot.
    const z0 = -0.38;
    g.add(box(1.3, 0.55, 0.42), C.navy, [0, 0.06, z0]);
    g.add(box(1.36, 0.05, 0.48), C.white, [0, 0.61, z0]);
    g.add(box(1.0, 0.16, 0.03), C.gold, [0, 0.4, z0 + 0.22]);
    for (const [x, w] of [[-0.36, 0.14], [-0.17, 0.1], [0, 0.12], [0.16, 0.1], [0.34, 0.16]] as const) g.add(box(w, 0.07, 0.035), C.ink, [x, 0.445, z0 + 0.22]);
    for (const x of [-0.3, 0.3]) {
      g.add(box(0.3, 0.3, 0.03), C.slate, [x, 0.06, z0 + 0.22]);
      for (let i = 0; i < 4; i++) g.add(box(0.3, 0.012, 0.035), C.stoneDark, [x, 0.1 + i * 0.07, z0 + 0.22]);
    }
    g.add(box(0.12, 0.3, 0.03), C.woodDark, [0.0, 0.06, z0 + 0.22]);
    // Box truck facing +x.
    const tz = 0.32;
    g.add(box(0.62, 0.3, 0.3), C.white, [-0.1, 0.1, tz]);
    g.add(box(0.64, 0.04, 0.32), C.roof, [-0.1, 0.4, tz]);
    g.add(box(0.5, 0.05, 0.02), C.roof, [-0.1, 0.24, tz + 0.152]);
    g.add(box(0.22, 0.2, 0.28), C.roof, [0.32, 0.1, tz]);
    g.add(box(0.03, 0.12, 0.2), C.glass, [0.435, 0.2, tz]);
    g.add(box(0.2, 0.06, 0.3), C.slate, [0.34, 0.07, tz]);
    for (const x of [-0.3, 0.05, 0.34]) for (const s of [-1, 1]) g.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8).rotateX(PI / 2), C.ink, [x, 0.11, tz + s * 0.15]);
    // Ramp at the back, with a crate and sofa waiting.
    g.add(box(0.2, 0.01, 0.26), C.wood, [-0.5, 0.1, tz], [0, 0, 0.35]);
    g.add(box(0.36, 0.09, 0.18), C.plum, [-0.62, 0.06, 0.62]);
    g.add(box(0.36, 0.16, 0.05), C.plum, [-0.62, 0.06, 0.55]);
    for (const s of [-1, 1]) g.add(box(0.15, 0.04, 0.14), C.pink, [-0.62 + s * 0.085, 0.15, 0.63]);
    g.add(box(0.2, 0.4, 0.14), C.woodDark, [0.42, 0.06, 0.62]);
    g.add(box(0.012, 0.36, 0.144), C.wood, [0.42, 0.08, 0.62]);
    crate(g, 0.62, 0.06, 0.12, 0.18, 0.3);
    crate(g, 0.62, 0.24, 0.12, 0.14, -0.2);
    crate(g, 0.45, 0.06, 0.05, 0.15, 0.1);
    return { geo: g.build(), height: 1.0 };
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
    // Soda Bottling Plant: bottle tanks piped into a plant with a giant soda bottle on the roof.
    const g = new Geo();
    const z0 = -0.36;
    g.add(box(1.2, 0.08, 0.6), C.stoneDark, [0, 0, z0]);
    g.add(box(1.14, 0.62, 0.54), C.sky, [0, 0.08, z0]);
    g.add(box(1.16, 0.04, 0.56), C.white, [0, 0.4, z0]);
    g.add(box(1.2, 0.05, 0.6), C.navy, [0, 0.7, z0]);
    const fz = z0 + 0.275;
    g.add(box(0.26, 0.38, 0.03), C.woodDark, [-0.3, 0.08, fz]);
    for (const x of [0.04, 0.34]) windowAt(g, x, 0.24, fz, 0.2, 0.16);
    g.add(box(0.6, 0.1, 0.03), C.roof, [0.19, 0.5, fz + 0.01]);
    g.add(box(0.5, 0.025, 0.035), C.white, [0.19, 0.54, fz + 0.012]);
    // Giant soda bottle on the roof.
    const bx = 0.32, bz = z0;
    g.add(cyl(0.13, 0.13, 0.42, 10), C.roof, [bx, 0.75, bz]);
    g.add(cyl(0.133, 0.133, 0.1, 10), C.white, [bx, 0.88, bz]);
    g.add(new THREE.SphereGeometry(0.13, 10, 4, 0, PI * 2, 0, PI / 2), C.roof, [bx, 1.17, bz]);
    g.add(cyl(0.045, 0.05, 0.2, 8), C.roof, [bx, 1.26, bz]);
    g.add(cyl(0.06, 0.06, 0.05, 8), C.gold, [bx, 1.46, bz]);
    // Tanks at the side, piped into the plant.
    g.add(box(0.9, 0.06, 0.38), C.stone, [-0.12, 0, 0.22]);
    for (const [x, z, c] of [[-0.38, 0.22, C.roof], [0.08, 0.24, C.teal]] as const) {
      g.add(cyl(0.18, 0.18, 0.46, 10), C.white, [x, 0.06, z]);
      g.add(cyl(0.185, 0.185, 0.14, 10), c, [x, 0.2, z]);
      g.add(new THREE.SphereGeometry(0.18, 10, 4, 0, PI * 2, 0, PI / 2), C.stoneDark, [x, 0.52, z]);
      g.add(cyl(0.025, 0.025, z - fz, 6), C.slate, [x, 0.36, fz], [PI / 2, 0, 0]);
    }
    // Crates of bottles.
    for (const [x, z, c] of [[0.42, 0.4, C.roof], [0.6, 0.3, C.teal], [0.58, 0.5, C.gold]] as const) {
      g.add(box(0.15, 0.1, 0.15), C.white, [x, 0.0, z]);
      for (const [dx, dz] of [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]]) g.add(cyl(0.025, 0.025, 0.11, 6), c, [x + dx, 0.1, z + dz]);
    }
    return { geo: g.build(), height: 1.6 };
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

// The Publisher was drawn as a building; it is a landmark now, so grow it to sit with the others.
const gazetteOffice = BUILDERS.gazette;
BUILDERS.gazette = () => grown(gazetteOffice(), AUTHORED_R.landmark / AUTHORED_R.building);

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
