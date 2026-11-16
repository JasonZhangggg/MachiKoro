import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../anim';

export const C = {
  bg: '#a6dccf',
  shallow: '#bde9dd',
  white: '#f3eee6',
  cream: '#f4e4c6',
  roof: '#e05a43',
  cabin: '#c9473d',
  darkRoof: '#5b4b47',
  pine: '#6fae5b',
  pine2: '#8fc46c',
  pineDark: '#4f8f4a',
  grass: '#b9d77f',
  sand: '#f1d2a3',
  sandSide: '#d9a877',
  sandDeep: '#c48e62',
  wood: '#c98f5c',
  woodDark: '#9b6845',
  stone: '#c2bdb6',
  stoneDark: '#8f8a86',
  slate: '#4a4650',
  glass: '#3f4a5e',
  gold: '#f2c14e',
  goldDark: '#d69a2d',
  lemon: '#f4d35e',
  kelp: '#3f9a73',
  kelp2: '#62b585',
  brick: '#b5553f',
  teal: '#5fb8a8',
  sky: '#7fb7d9',
  dome: '#8fd0c4',
  orange: '#ef9a4a',
  plum: '#9a6fb8',
  ink: '#3d3a46',
  milk: '#fbf7ee',
  pink: '#ef8fa8',
  blush: '#f6d3d6',
  soil: '#8a5a3c',
  navy: '#3f6e8c',
  berry: '#d0435a',
  bramble: '#6e3f86',
  straw: '#e6cf86',
  barley: '#e2b84f',
  barleyDark: '#c99a3a',
  copper: '#c97a45',
  copperDark: '#a35d34',
  ember: '#ff7b2e',
  flame: '#ffd25a',
  glassPale: '#bfe2ea',
  sage: '#5f8f6e',
  spark: '#cdeeff',
  skin: '#f0c9a0',
} as const;

const tmpColor = new THREE.Color();
const tmpMat = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();

type V3 = readonly [number, number, number];

/** Collects primitive parts with per-part colour and merges them into one flat-shaded, vertex-coloured geometry. */
export class Geo {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g === geo) g = geo.clone();
    geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tmpMat.compose(tmpPos.set(pos[0], pos[1], pos[2]), tmpQuat.setFromEuler(tmpEuler.set(rot[0], rot[1], rot[2])), tmpScale.set(s[0], s[1], s[2]));
    g.applyMatrix4(tmpMat);
    paint(g, color);
    this.parts.push(g);
    return this;
  }

  /** Adds another Geo's merged result (already coloured). */
  addGeo(other: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1): this {
    const g = other.clone();
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tmpMat.compose(tmpPos.set(pos[0], pos[1], pos[2]), tmpQuat.setFromEuler(tmpEuler.set(rot[0], rot[1], rot[2])), tmpScale.set(s[0], s[1], s[2]));
    g.applyMatrix4(tmpMat);
    this.parts.push(g);
    return this;
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    if (!merged) throw new Error('empty geometry');
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    return merged;
  }
}

export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  tmpColor.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** Colours each triangle by whether it faces up, so one primitive can have a top and a side colour. */
export function paintByFacing(g: THREE.BufferGeometry, top: THREE.ColorRepresentation, side: THREE.ColorRepresentation, threshold = 0.55) {
  const pos = g.attributes.position;
  const col = g.attributes.color as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ct = new THREE.Color(top), cs = new THREE.Color(side);
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const n = b.sub(a).cross(c.sub(a)).normalize();
    const cc = n.y > threshold ? ct : cs;
    for (let k = 0; k < 3; k++) col.setXYZ(i + k, cc.r, cc.g, cc.b);
  }
  col.needsUpdate = true;
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
export const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0);
export const cone = (r: number, h: number, seg = 7) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0);
export const ico = (r: number, detail = 0) => new THREE.IcosahedronGeometry(r, detail);
export const dodeca = (r: number) => new THREE.DodecahedronGeometry(r, 0);

/** Triangular prism roof spanning `w` (x) by `d` (z) with ridge height `h`, base at y=0. */
export function gable(w: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0);
  s.lineTo(d / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Deterministically jitters vertices so primitives read as rocks and foliage. Shared vertices move together. */
export function jitter(g: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const pos = g.attributes.position;
  const offsets = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) {
      o = [(rnd() - 0.5) * amount, (rnd() - 0.5) * amount, (rnd() - 0.5) * amount];
      offsets.set(key, o);
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  pos.needsUpdate = true;
  return g;
}

/** Receives shadows on the sea; only placed as discs around land, where shadows can actually fall. */
export const seaShadowMaterial = new THREE.ShadowMaterial({ color: '#2f7d70', opacity: 0.28, depthWrite: false });

export function seaShadowDisc(radius: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 32).rotateX(-Math.PI / 2), seaShadowMaterial);
  m.position.y = 0.03;
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}

export const vcMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
