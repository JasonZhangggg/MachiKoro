import * as THREE from 'three';
import { C, Geo, paintByFacing, vcMaterial } from './geo';
import type { Stage } from './stage';

const CAP = 96;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3(1, 1, 1);

export interface CoinFlight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  count: number;
  /** ms between coins */
  stagger: number;
  /** ms per coin flight */
  dur: number;
  onLaunch?: (i: number) => void;
  onLand?: (i: number) => void;
}

/** Instanced gold coins flying in arcs. */
export class Coins {
  private mesh: THREE.InstancedMesh;
  private from = new Float32Array(CAP * 3);
  private to = new Float32Array(CAP * 3);
  private t = new Float32Array(CAP);
  private dur = new Float32Array(CAP);
  private delay = new Float32Array(CAP);
  private arc = new Float32Array(CAP);
  private active = new Uint8Array(CAP);
  private launched = new Uint8Array(CAP);
  private launchCb: ((() => void) | null)[] = new Array(CAP).fill(null);
  private landCb: ((() => void) | null)[] = new Array(CAP).fill(null);
  private next = 0;
  private live = 0;

  constructor(private stage: Stage) {
    const g = new Geo();
    g.add(new THREE.CylinderGeometry(0.36, 0.36, 0.11, 12), C.gold);
    g.add(new THREE.CylinderGeometry(0.21, 0.21, 0.13, 6), C.goldDark);
    const geo = g.build();
    paintByFacing(geo, C.gold, C.goldDark, 0.5);
    this.mesh = new THREE.InstancedMesh(geo, vcMaterial, CAP);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < CAP; i++) this.mesh.setMatrixAt(i, ZERO);
    stage.scene.add(this.mesh);
    stage.onFrame((dt) => this.update(dt));
  }

  fly(f: CoinFlight) {
    const dist = f.from.distanceTo(f.to);
    for (let k = 0; k < f.count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % CAP;
      if (this.active[i]) this.finish(i);
      const j = i * 3;
      const jx = (Math.random() - 0.5) * 0.9, jz = (Math.random() - 0.5) * 0.9;
      this.from[j] = f.from.x; this.from[j + 1] = f.from.y; this.from[j + 2] = f.from.z;
      this.to[j] = f.to.x + jx; this.to[j + 1] = f.to.y; this.to[j + 2] = f.to.z + jz;
      this.t[i] = 0;
      this.dur[i] = f.dur / 1000;
      this.delay[i] = (k * f.stagger) / 1000;
      this.arc[i] = 3 + dist * 0.28;
      this.active[i] = 1;
      this.launched[i] = 0;
      const kk = k;
      this.launchCb[i] = f.onLaunch ? () => f.onLaunch!(kk) : null;
      this.landCb[i] = f.onLand ? () => f.onLand!(kk) : null;
      this.live++;
    }
  }

  /** Lands every coin in flight now (used when playback fast-forwards). */
  flush() {
    for (let i = 0; i < CAP; i++) if (this.active[i]) this.finish(i);
  }

  private finish(i: number) {
    if (!this.launched[i]) this.launchCb[i]?.();
    this.landCb[i]?.();
    this.launchCb[i] = this.landCb[i] = null;
    this.active[i] = 0;
    this.live--;
    this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private update(dt: number) {
    if (this.live === 0) return;
    this.stage.invalidateShadows();
    for (let i = 0; i < CAP; i++) {
      if (!this.active[i]) continue;
      if (this.delay[i] > 0) {
        this.delay[i] -= dt;
        if (this.delay[i] > 0) continue;
      }
      if (!this.launched[i]) {
        this.launched[i] = 1;
        this.launchCb[i]?.();
      }
      this.t[i] += dt;
      const u = Math.min(1, this.t[i] / this.dur[i]);
      if (u >= 1) {
        this.finish(i);
        continue;
      }
      const j = i * 3;
      const k = u * u * (3 - 2 * u);
      p.set(
        this.from[j] + (this.to[j] - this.from[j]) * k,
        this.from[j + 1] + (this.to[j + 1] - this.from[j + 1]) * u + this.arc[i] * 4 * u * (1 - u),
        this.from[j + 2] + (this.to[j + 2] - this.from[j + 2]) * k,
      );
      q.setFromEuler(e.set(u * 9 + i, u * 4, 0.6));
      const sc = Math.min(1, u * 8) * (1 - Math.max(0, u - 0.85) * 3);
      s.set(sc, sc, sc);
      this.mesh.setMatrixAt(i, m4.compose(p, q, s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
