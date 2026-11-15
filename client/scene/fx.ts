import * as THREE from 'three';
import { REDUCED_MOTION, easeOutCubic } from '../anim';
import type { Stage } from './stage';

const CONFETTI_COLORS = ['#e05a43', '#f2c14e', '#5fb8a8', '#7fb7d9', '#9a6fb8', '#8fc46c', '#f3eee6'].map((c) => new THREE.Color(c));

const FIRE = ['#fff1a8', '#ffc145', '#ff7a2f', '#e2452f', '#6d6670'].map((c) => new THREE.Color(c));
const GOLD = ['#f2c14e', '#ffe08a', '#e2a93b'].map((c) => new THREE.Color(c));
const SMOKE = ['#d9d4cf', '#a9a3a0', '#7c7779'].map((c) => new THREE.Color(c));
const DEBRIS = ['#8a6a4f', '#b9b4ab', '#d9a877', '#5b4b47'].map((c) => new THREE.Color(c));
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Fixed-capacity particle pool on one InstancedMesh; slots are reused round-robin so nothing allocates per frame. */
class Particles {
  readonly mesh: THREE.InstancedMesh;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private size: Float32Array;
  private next = 0;
  private alive = 0;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private cap: number, private gravity: number, private drag: number, private grow: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.setColorAt(0, CONFETTI_COLORS[0]);
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.rot = new Float32Array(cap * 3);
    this.spin = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.max = new Float32Array(cap);
    this.size = new Float32Array(cap);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    if (this.life[i] <= 0) this.alive++;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.rot[k] = Math.random() * 6; this.rot[k + 1] = Math.random() * 6; this.rot[k + 2] = Math.random() * 6;
    this.spin[k] = (Math.random() - 0.5) * 14; this.spin[k + 1] = (Math.random() - 0.5) * 14; this.spin[k + 2] = (Math.random() - 0.5) * 14;
    this.life[i] = life;
    this.max[i] = life;
    this.size[i] = size;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    if (this.alive === 0) return;
    const damp = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alive--;
        this.mesh.setMatrixAt(i, ZERO);
        continue;
      }
      const k = i * 3;
      this.vel[k] *= damp; this.vel[k + 2] *= damp;
      this.vel[k + 1] = this.vel[k + 1] * damp - this.gravity * dt;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.rot[k] += this.spin[k] * dt; this.rot[k + 1] += this.spin[k + 1] * dt; this.rot[k + 2] += this.spin[k + 2] * dt;
      const t = 1 - this.life[i] / this.max[i];
      const sc = this.grow ? this.size[i] * (0.4 + easeOutCubic(Math.min(1, t * 2.5))) * (1 - t * t) : this.size[i] * Math.min(1, (1 - t) * 4);
      q.setFromEuler(e.set(this.rot[k], this.rot[k + 1], this.rot[k + 2]));
      this.mesh.setMatrixAt(i, m4.compose(p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]), q, s.set(sc, sc, sc)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  dur: number;
  size: number;
}

export class Fx {
  private confettiP: Particles;
  private puffP: Particles;
  private rings: Ring[] = [];
  private puffColor = new THREE.Color('#fbf3e4');

  constructor(private stage: Stage) {
    const conf = new THREE.BoxGeometry(0.16, 0.025, 0.1);
    this.confettiP = new Particles(conf, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 420, 7, 1.6, false);
    const puff = new THREE.IcosahedronGeometry(0.3, 0);
    this.puffP = new Particles(puff, new THREE.MeshLambertMaterial({ flatShading: true }), 280, -0.6, 3.2, true);
    stage.scene.add(this.confettiP.mesh, this.puffP.mesh);
    const ringGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      stage.scene.add(mesh);
      this.rings.push({ mesh, mat, t: 1, dur: 1, size: 1 });
    }
    stage.onFrame((dt) => this.update(dt));
  }

  ring(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 1.5, dur = 0.6) {
    const r = this.rings.reduce((a, b) => (b.t / b.dur > a.t / a.dur ? b : a));
    r.t = 0;
    r.dur = dur;
    r.size = size;
    r.mat.color.set(color);
    r.mesh.position.copy(at);
    r.mesh.position.y += 0.06;
    r.mesh.visible = true;
  }

  dust(at: THREE.Vector3, n = 12, radius = 0.8) {
    if (REDUCED_MOTION) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 1.6 + Math.random() * 1.4;
      this.puffP.emit(at.x + Math.cos(a) * radius * 0.6, at.y + 0.1, at.z + Math.sin(a) * radius * 0.6, Math.cos(a) * sp, 0.6 + Math.random() * 0.8, Math.sin(a) * sp, 0.65 + Math.random() * 0.3, 0.5 + Math.random() * 0.4, this.puffColor);
    }
  }

  /** Fireball, smoke, flying debris and a shockwave ring. */
  explosion(at: THREE.Vector3, scale = 1) {
    const n = REDUCED_MOTION ? 8 : 28;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (1.5 + Math.random() * 4) * scale;
      this.puffP.emit(at.x, at.y + 0.3, at.z, Math.cos(a) * out, (1 + Math.random() * 4) * scale, Math.sin(a) * out, 0.6 + Math.random() * 0.7, (0.7 + Math.random() * 1.1) * scale, FIRE[i % FIRE.length]);
    }
    const d = REDUCED_MOTION ? 10 : 40;
    for (let i = 0; i < d; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (2 + Math.random() * 5) * scale;
      this.confettiP.emit(at.x, at.y + 0.4, at.z, Math.cos(a) * out, (5 + Math.random() * 6) * scale, Math.sin(a) * out, 1.4 + Math.random() * 0.6, 1.6 + Math.random() * 1.4, DEBRIS[i % DEBRIS.length]);
    }
    this.ring(at, '#ffb35a', 7 * scale, 0.7);
  }

  sparkle(at: THREE.Vector3, n = 14) {
    if (REDUCED_MOTION) n = 4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 1 + Math.random() * 1.6;
      this.confettiP.emit(at.x, at.y + 0.2, at.z, Math.cos(a) * out, 3 + Math.random() * 3, Math.sin(a) * out, 0.7 + Math.random() * 0.4, 0.7, GOLD[i % GOLD.length]);
    }
  }

  smoke(at: THREE.Vector3, n = 5) {
    for (let i = 0; i < n; i++) {
      this.puffP.emit(at.x + (Math.random() - 0.5) * 2.5, at.y + Math.random(), at.z + (Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 0.6, 1.2 + Math.random(), (Math.random() - 0.5) * 0.6, 1.4 + Math.random() * 0.8, 1 + Math.random() * 0.7, SMOKE[i % SMOKE.length]);
    }
  }

  embers(at: THREE.Vector3) {
    for (let i = 0; i < 3; i++) this.puffP.emit(at.x + (Math.random() - 0.5) * 0.6, at.y + 0.2, at.z + (Math.random() - 0.5) * 0.6, 0, 0.8 + Math.random(), 0, 0.5 + Math.random() * 0.3, 0.25 + Math.random() * 0.2, FIRE[1 + (i % 3)]);
  }

  trail(at: THREE.Vector3) {
    this.puffP.emit(at.x, at.y, at.z, (Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4, 0.55, 0.32 + Math.random() * 0.15, SMOKE[0]);
  }

  confetti(at: THREE.Vector3, n = 70, power = 1) {
    if (REDUCED_MOTION) n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 5 + Math.random() * 4;
      const out = (1 + Math.random() * 2.5) * power;
      this.confettiP.emit(at.x, at.y, at.z, Math.cos(a) * out, up * power, Math.sin(a) * out, 1.6 + Math.random() * 0.8, 0.8 + Math.random() * 0.6, CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
    }
  }

  burst(at: THREE.Vector3, n = 60) {
    if (REDUCED_MOTION) n = Math.ceil(n / 4);
    const c0 = CONFETTI_COLORS[Math.floor(Math.random() * 5)];
    const c1 = CONFETTI_COLORS[Math.floor(Math.random() * 7)];
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = 6 + Math.random() * 2;
      this.confettiP.emit(at.x, at.y, at.z, r * Math.cos(a) * sp, u * sp + 1, r * Math.sin(a) * sp, 1.4 + Math.random() * 0.8, 1.1, i % 3 ? c0 : c1);
    }
  }

  fireworks(at: THREE.Vector3, bursts = 6) {
    const tw = this.stage.tweens;
    for (let i = 0; i < bursts; i++) {
      tw.add(1, null, () => {
        p.set(at.x + (Math.random() - 0.5) * 8, at.y + 7 + Math.random() * 4, at.z + (Math.random() - 0.5) * 8);
        this.burst(p);
      }, i * 380);
    }
  }

  private update(dt: number) {
    this.confettiP.update(dt);
    this.puffP.update(dt);
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const t = Math.min(1, r.t / r.dur);
      const sc = r.size * (0.3 + 0.7 * easeOutCubic(t));
      r.mesh.scale.set(sc, 1, sc);
      r.mat.opacity = 0.85 * (1 - t);
      if (t >= 1) r.mesh.visible = false;
    }
  }
}
