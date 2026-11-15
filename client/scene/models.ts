import * as THREE from 'three';
import { isLandmark, type CardId } from '../../shared/cards';
import { mulberry32 } from '../anim';
import { C, Geo, box, cone, cyl, dodeca, gable, ico, jitter, paintByFacing } from './geo';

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

function stripedCanopy(g: Geo, w: number, z: number, y: number, tilt: number, depth: number, n: number) {
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    g.add(box(sw, 0.035, depth), i % 2 ? C.white : C.roof, [-w / 2 + sw * (i + 0.5), y, z], [tilt, 0, 0]);
  }
}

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

  customs() {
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
  },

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

  boat() {
    const g = new Geo();
    const hull = new THREE.CylinderGeometry(0.34, 0.2, 0.24, 8, 1).toNonIndexed();
    hull.deleteAttribute('uv');
    hull.scale(2.0, 1, 1);
    hull.translate(0, 0.04, 0);
    const hg = new Geo().add(hull, C.white).build();
    paintByFacing(hg, C.woodDark, '#e9e3d8', 0.7);
    g.addGeo(hg);
    g.add(box(1.36, 0.05, 0.03), C.roof, [0, 0.1, 0.3], [0, 0, 0]);
    g.add(box(1.36, 0.05, 0.03), C.roof, [0, 0.1, -0.3], [0, 0, 0]);
    for (const x of [-0.3, 0.25]) g.add(box(0.1, 0.03, 0.58), C.wood, [x, 0.13, 0]);
    g.add(cyl(0.025, 0.025, 0.95, 5), C.wood, [0.05, 0.14, 0]);
    const sail = new THREE.Shape();
    sail.moveTo(0, 0);
    sail.lineTo(0.5, 0);
    sail.lineTo(0, 0.7);
    sail.closePath();
    g.add(new THREE.ExtrudeGeometry(sail, { depth: 0.02, bevelEnabled: false }), C.cream, [0.08, 0.28, 0]);
    g.add(box(0.16, 0.12, 0.16), C.wood, [-0.5, 0.14, 0.05]);
    return { geo: g.build(), height: 1.1, bob: true };
  },

  cannery() {
    const g = new Geo();
    g.add(box(1.0, 0.66, 0.68), C.brick);
    g.add(gable(1.08, 0.3, 0.78), C.slate, [0, 0.66, 0]);
    g.add(cyl(0.1, 0.13, 1.35, 8), '#9c4634', [0.33, 0.2, -0.18]);
    g.add(cyl(0.11, 0.11, 0.09, 8), C.white, [0.33, 1.25, -0.18]);
    g.add(box(0.32, 0.42, 0.03), C.slate, [-0.2, 0, 0.345]);
    for (const x of [0.18, 0.38]) windowAt(g, x, 0.36, 0.345, 0.13, 0.14);
    for (const [x, y] of [[0.05, 0], [0.2, 0], [0.125, 0.13]]) {
      g.add(cyl(0.065, 0.065, 0.13, 8), '#d9e3e8', [x, y, 0.5]);
      g.add(cyl(0.067, 0.067, 0.06, 8), C.teal, [x, y + 0.035, 0.5]);
    }
    return { geo: g.build(), height: 1.55 };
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
};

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

function mergeBeams(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new Geo();
  g.add(a, '#fff3b0');
  g.add(b, '#fff3b0');
  return g.build();
}

const cache = new Map<CardId, ModelDef>();

/** Models are authored to fit 0.9 / 1.1 footprints and scaled up to the lots they occupy. */
const AUTHORED_SCALE = { building: 1.0 / 0.9, landmark: 1.2 / 1.1 };

export function model(id: CardId): ModelDef {
  let m = cache.get(id);
  if (!m) {
    m = BUILDERS[id]();
    const k = isLandmark(id) ? AUTHORED_SCALE.landmark : AUTHORED_SCALE.building;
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
