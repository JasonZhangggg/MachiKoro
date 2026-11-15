import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { easeOutCubic, springOut } from '../anim';
import { C, Geo, vcMaterial } from './geo';
import type { Stage } from './stage';

const SIZE = 1.15;
const HALF = SIZE / 2;

const FACE_NORMAL: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  2: new THREE.Vector3(1, 0, 0),
  5: new THREE.Vector3(-1, 0, 0),
  3: new THREE.Vector3(0, 0, 1),
  4: new THREE.Vector3(0, 0, -1),
};

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  5: [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

function dieGeometry(): THREE.BufferGeometry {
  const h = 0.74;
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push(new THREE.Vector3(sx * h, sy * h, sz), new THREE.Vector3(sx * h, sy, sz * h), new THREE.Vector3(sx, sy * h, sz * h));
  }
  const g = new Geo();
  g.add(new ConvexGeometry(pts), '#fbf6ee', [0, 0, 0], [0, 0, 0], HALF);
  const off = 0.27 * SIZE;
  for (let v = 1; v <= 6; v++) {
    const n = FACE_NORMAL[v];
    for (const [a, b] of PIPS[v]) {
      let pos: [number, number, number];
      let rot: [number, number, number];
      if (n.y !== 0) {
        pos = [a * off, n.y * HALF, b * off];
        rot = [0, 0, 0];
      } else if (n.x !== 0) {
        pos = [n.x * HALF, a * off, b * off];
        rot = [0, 0, Math.PI / 2];
      } else {
        pos = [a * off, b * off, n.z * HALF];
        rot = [Math.PI / 2, 0, 0];
      }
      g.add(new THREE.CylinderGeometry(0.085 * SIZE, 0.085 * SIZE, 0.02, 8), v === 1 ? C.roof : C.ink, pos, rot);
    }
  }
  return g.build();
}

const enum S {
  Hidden,
  Flying,
  Tumbling,
  Settling,
  Rest,
}

interface Die {
  mesh: THREE.Mesh;
  state: S;
  t: number;
  dur: number;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  spin: THREE.Vector3;
  q0: THREE.Quaternion;
  q1: THREE.Quaternion;
  bounces: number;
}

const Y_UP = new THREE.Vector3(0, 1, 0);
const tq = new THREE.Quaternion();
const te = new THREE.Euler();
/** Top of the bank raft's sand. */
const SURFACE = 0.5;
const BEVEL = 0.08;
const GROUND = SURFACE + HALF;
const tm = new THREE.Matrix4();

/** Height of the die's centre when its lowest corner or face touches the sand, for its current orientation. */
function restY(q: THREE.Quaternion): number {
  const e = tm.makeRotationFromQuaternion(q).elements;
  const reach = Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]);
  return SURFACE + HALF * reach - BEVEL * (reach - 1);
}

/** Two dice that can be thrown before the result is known and then settle onto whatever the server rolled. */
export class Dice {
  private dice: Die[] = [];
  private pending: number[] | null = null;
  private settled: (() => void) | null = null;
  private onLand: (() => void) | null = null;
  /** Fires each time a die strikes the sand, with a 0..1 strength, so sound follows the animation. */
  onImpact: ((strength: number) => void) | null = null;

  constructor(private stage: Stage) {
    const geo = dieGeometry();
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(geo, vcMaterial);
      mesh.castShadow = true;
      mesh.visible = false;
      stage.scene.add(mesh);
      this.dice.push({ mesh, state: S.Hidden, t: 0, dur: 1, p0: new THREE.Vector3(), p1: new THREE.Vector3(), spin: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), bounces: 0 });
    }
    stage.onFrame((dt) => this.update(dt));
  }

  get busy() {
    return this.dice.some((d) => d.state === S.Flying || d.state === S.Tumbling || d.state === S.Settling);
  }

  /** Starts a throw from `from` towards `spots`; the dice tumble until `settle` gives them values. */
  throw(from: THREE.Vector3, spots: THREE.Vector3[], onLand?: () => void) {
    this.pending = null;
    this.onLand = onLand ?? null;
    this.dice.forEach((d, i) => {
      if (i >= spots.length) {
        d.state = S.Hidden;
        d.mesh.visible = false;
        return;
      }
      d.state = S.Flying;
      d.t = 0;
      d.dur = 0.62 + i * 0.05;
      d.p0.copy(from);
      d.p0.x += (i - 0.5) * 0.9;
      d.p1.copy(spots[i]);
      d.p1.y = GROUND;
      d.spin.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 22);
      d.mesh.quaternion.setFromEuler(te.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      d.mesh.position.copy(d.p0);
      d.mesh.scale.setScalar(0.01);
      d.mesh.visible = true;
    });
  }

  /** Lands the dice on `values`; resolves once they are at rest. */
  settle(values: number[], spots: THREE.Vector3[], from: THREE.Vector3): Promise<void> {
    const active = this.dice.slice(0, values.length);
    if (active.some((d) => d.state === S.Hidden || d.state === S.Rest) || this.dice.slice(values.length).some((d) => d.state === S.Flying)) {
      this.throw(from, spots);
    }
    this.pending = values;
    return new Promise((r) => {
      this.settled = r;
      if (this.dice[0].state === S.Tumbling) this.beginSettle();
    });
  }

  /** Server refused the roll: tip the dice away. */
  fizzle() {
    this.pending = null;
    this.settled?.();
    this.settled = null;
    for (const d of this.dice) {
      if (d.state === S.Hidden) continue;
      const mesh = d.mesh;
      const s0 = mesh.scale.x;
      d.state = S.Rest;
      this.stage.tweens.add(300, (t) => mesh.scale.setScalar(s0 * (1 - t)), () => (mesh.visible = false));
    }
  }

  /** Puts dice straight onto values with no animation (fast-forward / rejoin). */
  place(values: number[] | null, spots: THREE.Vector3[]) {
    this.stage.invalidateShadows();
    this.pending = null;
    this.settled?.();
    this.settled = null;
    this.dice.forEach((d, i) => {
      if (!values || i >= values.length) {
        d.state = S.Hidden;
        d.mesh.visible = false;
        return;
      }
      d.state = S.Rest;
      d.mesh.visible = true;
      d.mesh.scale.setScalar(1);
      d.mesh.position.copy(spots[i]);
      d.mesh.position.y = GROUND;
      faceUp(values[i], i * 1.3, d.mesh.quaternion);
    });
  }

  private beginSettle() {
    const vals = this.pending;
    if (!vals) return;
    this.pending = null;
    this.dice.forEach((d, i) => {
      if (i >= vals.length) return;
      d.state = S.Settling;
      d.t = 0;
      d.dur = 0.42;
      d.q0.copy(d.mesh.quaternion);
      faceUp(vals[i], Math.random() * Math.PI * 2, d.q1);
      d.p0.copy(d.mesh.position);
    });
  }

  private update(dt: number) {
    let tumbling = 0, settling = 0, flying = 0;
    for (const d of this.dice) {
      const m = d.mesh;
      switch (d.state) {
        case S.Flying: {
          d.t += dt;
          const u = Math.min(1, d.t / d.dur);
          m.position.lerpVectors(d.p0, d.p1, easeOutCubic(u * 0.9 + 0.1 * u * u));
          m.position.y = d.p0.y + (d.p1.y - d.p0.y) * u + 5.5 * u * (1 - u);
          m.scale.setScalar(Math.min(1, 0.2 + d.t * 6));
          spinBy(m, d.spin, dt);
          m.position.y = Math.max(m.position.y, restY(m.quaternion));
          if (u >= 1) {
            d.state = S.Tumbling;
            d.t = 0;
            d.bounces = 0;
            d.spin.multiplyScalar(0.45);
            this.onImpact?.(1);
          }
          flying++;
          break;
        }
        case S.Tumbling: {
          d.t += dt;
          spinBy(m, d.spin, dt);
          m.position.y = restY(m.quaternion) + Math.abs(Math.sin(d.t * 8)) * 0.4 * Math.exp(-d.t * 0.4);
          const bounce = Math.floor((d.t * 8) / Math.PI);
          if (bounce > d.bounces) {
            d.bounces = bounce;
            this.onImpact?.(0.6 * Math.exp(-d.t * 0.4));
          }
          tumbling++;
          break;
        }
        case S.Settling: {
          d.t += dt;
          const u = Math.min(1, d.t / d.dur);
          m.quaternion.slerpQuaternions(d.q0, d.q1, Math.min(1.06, springOut(u, 0.25)));
          const floor = restY(m.quaternion);
          m.position.y = Math.max(floor, floor + (d.p0.y - floor) * (1 - u) + Math.sin(Math.PI * u) * 0.35 * (1 - u));
          if (u >= 1) {
            d.state = S.Rest;
            m.quaternion.copy(d.q1);
            m.position.y = GROUND;
            this.onImpact?.(0.5);
          }
          settling++;
          break;
        }
      }
    }
    if (flying + tumbling + settling > 0) this.stage.invalidateShadows();
    if (flying === 0 && tumbling > 0) {
      if (this.onLand) {
        this.onLand();
        this.onLand = null;
      }
      if (this.pending) this.beginSettle();
    }
    if (flying === 0 && tumbling === 0 && settling === 0 && this.settled) {
      const r = this.settled;
      this.settled = null;
      r();
    }
  }
}

function spinBy(m: THREE.Object3D, w: THREE.Vector3, dt: number) {
  tq.setFromEuler(te.set(w.x * dt, w.y * dt, w.z * dt));
  m.quaternion.premultiply(tq);
}

/** Orientation with face `v` pointing up, then yawed by `yaw`. */
function faceUp(v: number, yaw: number, out: THREE.Quaternion) {
  out.setFromUnitVectors(FACE_NORMAL[v], Y_UP);
  tq.setFromAxisAngle(Y_UP, yaw);
  return out.premultiply(tq);
}
