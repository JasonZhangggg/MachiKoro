import * as THREE from 'three';
import { easeInOutCubic, springOut } from '../anim';
import { C, Geo, box, cone, cyl, vcMaterial } from './geo';
import { ISLAND_TOP, SILO } from './layout';
import type { Fx } from './fx';
import type { IslandView } from './island';
import type { Stage } from './stage';

const MISSILES = 3;
const RISE_MS = 900;
const LAUNCH_GAP_MS = 650;
const FLIGHT_MS = 1500;
const APEX = 8;
const SILO_DEPTH = 2.3;

export interface FinaleHooks {
  launch(): void;
  impact(): void;
}

function siloGeometry() {
  const g = new Geo();
  g.add(cyl(0.62, 0.7, 1.15, 12), '#b9b4ab');
  g.add(cyl(0.64, 0.64, 0.14, 12), C.gold, [0, 0.82, 0]);
  g.add(cyl(0.645, 0.645, 0.07, 12), C.ink, [0, 0.96, 0]);
  g.add(cyl(0.5, 0.5, 0.06, 12), '#4b4650', [0, 1.13, 0]);
  return g.build();
}

function hatchGeometry() {
  return new Geo().add(box(1.08, 0.08, 1.08).translate(0.54, 0, 0), '#8e8a84').add(box(0.6, 0.02, 0.12).translate(0.54, 0.08, 0), C.gold).build();
}

function missileGeometry() {
  const g = new Geo();
  g.add(cyl(0.17, 0.17, 1.3, 10), C.white, [0, 0.2, 0]);
  g.add(cone(0.17, 0.5, 10), C.roof, [0, 1.5, 0]);
  g.add(cyl(0.175, 0.175, 0.12, 10), C.roof, [0, 0.95, 0]);
  for (let i = 0; i < 4; i++) g.add(box(0.05, 0.42, 0.34), C.roof, [0, 0.2, 0], [0, (i * Math.PI) / 2, 0]);
  g.add(cone(0.13, 0.5, 8).rotateX(Math.PI).translate(0, 0.2, 0), '#ffb347');
  return g.build();
}

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
const pos = new THREE.Vector3(), tan = new THREE.Vector3();
const ab = new THREE.Vector3(), bc = new THREE.Vector3(), cd = new THREE.Vector3();

function bezier(t: number, out: THREE.Vector3, deriv: THREE.Vector3) {
  const u = 1 - t;
  out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
  ab.subVectors(b, a);
  bc.subVectors(c, b);
  cd.subVectors(d, c);
  deriv.set(0, 0, 0).addScaledVector(ab, 3 * u * u).addScaledVector(bc, 6 * u * t).addScaledVector(cd, 3 * t * t);
}

/** The winner's victory: a silo rises from their island and three missiles flatten every rival island. */
export class Finale {
  private silo = new THREE.Group();
  private hatch: THREE.Mesh;
  private missiles: THREE.Mesh[] = [];
  private run = 0;

  constructor(private stage: Stage, private fx: Fx) {
    const body = new THREE.Mesh(siloGeometry(), vcMaterial);
    body.castShadow = true;
    this.hatch = new THREE.Mesh(hatchGeometry(), vcMaterial);
    this.hatch.position.set(-0.54, 1.16, 0);
    this.hatch.castShadow = true;
    this.silo.add(body, this.hatch);
    this.silo.visible = false;
    const geo = missileGeometry();
    for (let i = 0; i < MISSILES; i++) {
      const m = new THREE.Mesh(geo, vcMaterial);
      m.scale.setScalar(1.5);
      m.castShadow = true;
      m.visible = false;
      stage.scene.add(m);
      this.missiles.push(m);
    }
  }

  reset() {
    this.run++;
    this.silo.visible = false;
    this.silo.removeFromParent();
    for (const m of this.missiles) m.visible = false;
  }

  /** Jumps to the aftermath: silo up and open, rivals already sunk. */
  aftermath(winner: IslandView, rivals: IslandView[]) {
    this.reset();
    this.mountSilo(winner, 0);
    this.hatch.rotation.z = 1.9;
    for (const r of rivals) r.devastate(true);
  }

  play(winner: IslandView, rivals: IslandView[], hooks: FinaleHooks): Promise<void> {
    this.reset();
    const run = this.run;
    const tw = this.stage.tweens;
    this.mountSilo(winner, -SILO_DEPTH);
    const siloTop = new THREE.Vector3(SILO.x, ISLAND_TOP + 1.2, SILO.z);
    this.silo.updateWorldMatrix(true, false);
    this.fx.dust(this.silo.localToWorld(new THREE.Vector3(0, SILO_DEPTH, 0)), 18, 1);
    tw.add(RISE_MS, (t) => (this.silo.position.y = ISLAND_TOP - SILO_DEPTH * (1 - springOut(t, 0.2))));
    tw.add(350, (t) => (this.hatch.rotation.z = 1.9 * easeInOutCubic(t)), null, RISE_MS - 150);

    if (!rivals.length) return tw.wait(RISE_MS + 400);
    const hit = new Set<IslandView>();
    const flights: Promise<void>[] = [];
    for (let i = 0; i < MISSILES; i++) {
      const target = rivals[i % rivals.length];
      const m = this.missiles[i];
      flights.push(new Promise<void>((done) => {
        tw.add(1, null, () => {
          if (run !== this.run) return done();
          hooks.launch();
          this.silo.parent!.updateWorldMatrix(true, false);
          this.silo.parent!.localToWorld(a.copy(siloTop));
          const dest = target.anchor(new THREE.Vector3());
          const offset = (i - 1) * 1.6;
          dest.x += offset * Math.cos(target.angle);
          dest.z -= offset * Math.sin(target.angle);
          const from = a.clone();
          let trailT = 0;
          m.visible = true;
          this.fx.dust(from, 10, 0.7);
          tw.add(FLIGHT_MS, (t) => {
            a.copy(from);
            b.copy(from).y += APEX;
            c.copy(dest).y += APEX;
            d.copy(dest);
            const u = t * t * (1.6 - 0.6 * t);
            bezier(u, pos, tan);
            m.position.copy(pos);
            if (tan.lengthSq() > 1e-6) m.quaternion.setFromUnitVectors(UP, tan.normalize());
            if (t - trailT > 0.035) {
              trailT = t;
              this.fx.trail(pos);
            }
          }, () => {
            m.visible = false;
            if (run !== this.run) return done();
            hooks.impact();
            this.fx.explosion(dest, hit.has(target) ? 0.8 : 1.15);
            if (!hit.has(target)) {
              hit.add(target);
              target.devastate();
            }
            done();
          });
        }, RISE_MS + 200 + i * LAUNCH_GAP_MS);
      }));
    }
    return Promise.all(flights).then(() => tw.wait(1400));
  }

  private mountSilo(winner: IslandView, depth: number) {
    this.silo.position.set(SILO.x, ISLAND_TOP + depth, SILO.z);
    this.silo.rotation.set(0, 0, 0);
    this.hatch.rotation.z = 0;
    this.silo.visible = true;
    winner.mount(this.silo);
  }
}
