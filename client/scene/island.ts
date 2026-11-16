import * as THREE from 'three';
import { BUILDING_IDS, isLandmark, type CardId, type LandmarkId } from '../../shared/cards';
import { REDUCED_MOTION, easeInOutCubic, mulberry32, pop, springOut } from '../anim';
import { C, Geo, box, cyl, dodeca, jitter, paintByFacing, seaShadowDisc, vcMaterial } from './geo';
import { COIN_PAD, COPY_LAYOUT, DECOR_PINES, DOCK, ISLAND_TOP, LANDMARK_SLOTS, LOTS, type Lot } from './layout';
import { model, pine } from './models';
import type { Fx } from './fx';
import type { Stage } from './stage';

/** Every fixed lot on the island: one per establishment, plus the landmark spots along the back. */
const ALL_LOTS: readonly Lot[] = [...BUILDING_IDS.map((id) => LOTS[id]), ...LANDMARK_SLOTS];

const TOP_R = 6.75;
const BOTTOM_R = 7.4;

function rimFactor(a: number) {
  return 1 + 0.028 * Math.sin(3 * a + 0.7) + 0.022 * Math.sin(5 * a + 2.1) + 0.012 * Math.sin(9 * a + 0.3);
}

let baseGeo: THREE.BufferGeometry | null = null;

function islandBase(): THREE.BufferGeometry {
  if (baseGeo) return baseGeo;
  const g = new Geo();
  const body = new THREE.CylinderGeometry(TOP_R, BOTTOM_R, 1.1, 22, 1);
  const pos = body.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    if (Math.hypot(x, z) < 0.01) continue;
    const f = rimFactor(Math.atan2(z, x));
    pos.setX(i, x * f);
    pos.setZ(i, z * f);
  }
  body.translate(0, ISLAND_TOP - 0.55, 0);
  const bodyGeo = new Geo().add(body, C.sand).build();
  paintByFacing(bodyGeo, C.sand, C.sandSide, 0.6);
  g.addGeo(bodyGeo);

  const patch = (pts: [number, number][], color: string, y: number) => {
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    g.add(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), color, [0, ISLAND_TOP + y, 0]);
  };
  patch([[1.4, -6.1], [4.4, -4.8], [6.1, -2.2], [6.2, 0.6], [5.3, 2.0], [3.4, 0.2], [2.6, -2.4], [0.6, -3.4]], C.grass, 0.012);
  patch([[-6.2, -1.2], [-5.7, -3.8], [-4.3, -5.3], [-2.6, -6.1], [-1.4, -5.0], [-3.0, -2.9], [-4.8, -0.3]], C.grass, 0.012);
  patch([[-6.3, 0.4], [-5.2, 0.0], [-4.9, 2.0], [-6.0, 2.4]], '#c9de96', 0.014);

  const rnd = mulberry32(42);
  const rockAngles = [2.3, 2.55, 2.95, 3.4, 3.9, 4.4, 4.75, 5.2, 5.75, 6.1, 0.3, 0.75];
  for (const a of rockAngles) {
    const r = TOP_R * rimFactor(a) + 0.15 + rnd() * 0.3;
    const sz = 0.28 + rnd() * 0.3;
    g.add(jitter(dodeca(sz), sz * 0.3, Math.floor(a * 100)), rnd() > 0.5 ? C.stone : '#d7c1a0', [Math.cos(a) * r, 0.1 + rnd() * 0.25, Math.sin(a) * r], [rnd(), rnd(), rnd()], [1, 0.75, 1]);
  }

  for (const pnt of DECOR_PINES) pine(g, pnt.x, pnt.z, pnt.h / 1.4, rnd() > 0.5 ? C.pine : C.pine2);

  const dx = DOCK.x;
  for (let z = DOCK.z0 + 0.9, i = 0; z < DOCK.z1; z += 0.3, i++) g.add(box(DOCK.w, 0.06, 0.25), i % 3 ? C.wood : '#d39c69', [dx, 0.5, z]);
  for (const z of [6.2, 7.3, DOCK.z1 - 0.1]) for (const s of [-1, 1]) g.add(cyl(0.07, 0.08, 1.1, 6), C.woodDark, [dx + s * (DOCK.w / 2 + 0.02), -0.45, z]);
  for (const z of [6.6, 7.8]) for (const s of [-1, 1]) g.add(cyl(0.05, 0.05, 0.9, 5), C.woodDark, [dx + s * 0.9, -0.4, z + 0.3]);
  g.add(box(0.36, 0.3, 0.36), C.wood, [1.4, ISLAND_TOP, 4.9], [0, 0.3, 0]);
  g.add(box(0.28, 0.22, 0.28), C.woodDark, [1.5, ISLAND_TOP + 0.3, 4.85], [0, 0.8, 0]);
  g.add(cyl(0.16, 0.16, 0.38, 8), C.woodDark, [2.1, ISLAND_TOP, 5.25]);
  baseGeo = g.build();
  return baseGeo;
}

const WAVE = new THREE.Color('#e9fbf5');
const gemGeo = new THREE.OctahedronGeometry(0.36, 0).scale(1, 1.5, 1);
let seaShadowGeo: THREE.BufferGeometry | null = null;
function seaShadow() {
  const m = seaShadowDisc(10.5);
  if (seaShadowGeo) {
    m.geometry.dispose();
    m.geometry = seaShadowGeo;
  } else seaShadowGeo = m.geometry;
  return m;
}
const shallowGeo = new THREE.CircleGeometry(9.2, 36).rotateX(-Math.PI / 2);
const waveGeo = new THREE.RingGeometry(0.965, 1, 56).rotateX(-Math.PI / 2);
const lotRingGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
const ghostMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false, emissive: '#d8f4ff', emissiveIntensity: 0.55 });
const beamMat = new THREE.MeshBasicMaterial({ color: '#fff4c2', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, fog: false });
const proxyMat = new THREE.MeshBasicMaterial();
const proxyGeos = new Map<string, THREE.BufferGeometry>();

function proxyGeo(r: number, h: number) {
  const k = `${r}:${h}`;
  let g = proxyGeos.get(k);
  if (!g) {
    g = new THREE.CylinderGeometry(r, r, h, 12).translate(0, h / 2, 0);
    proxyGeos.set(k, g);
  }
  return g;
}

const badgeMats = new Map<number, THREE.SpriteMaterial>();
function badgeMat(n: number): THREE.SpriteMaterial {
  let m = badgeMats.get(n);
  if (m) return m;
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 56;
  const x = cv.getContext('2d')!;
  x.fillStyle = '#fffaf2';
  x.strokeStyle = 'rgba(61,58,70,0.25)';
  x.lineWidth = 4;
  x.beginPath();
  x.roundRect(4, 4, 88, 48, 22);
  x.fill();
  x.stroke();
  x.fillStyle = '#3d3a46';
  x.font = '700 32px Fredoka, "Baloo 2", system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(`×${n}`, 48, 30);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  badgeMats.set(n, m);
  return m;
}

interface Copy {
  mesh: THREE.Mesh;
  tw: ReturnType<Stage['tweens']['add']> | null;
}

interface LotView {
  id: CardId;
  lot: Lot;
  y: number;
  group: THREE.Group;
  copies: Copy[];
  count: number;
  badge: THREE.Sprite;
  blueprint: THREE.Mesh | null;
  spinner: THREE.Object3D | null;
  proxy: THREE.Mesh;
  pulseTw: ReturnType<Stage['tweens']['add']> | null;
}

const burnAt = new THREE.Vector3();

/** Charred stones and beams strewn over the lots once an island has been hit. */
let rubbleGeo: THREE.BufferGeometry | null = null;
function rubbleGeometry(): THREE.BufferGeometry {
  if (rubbleGeo) return rubbleGeo;
  const g = new Geo();
  const rnd = mulberry32(7);
  for (const [k, L] of ALL_LOTS.entries()) {
    if (L.water) continue;
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * L.r * 0.7;
      g.add(jitter(dodeca(0.16 + rnd() * 0.18), 0.05, i + k), rnd() > 0.5 ? '#4b4650' : '#6d6670', [L.x + Math.cos(a) * r, ISLAND_TOP + 0.08, L.z + Math.sin(a) * r], [rnd() * 3, rnd() * 3, 0], [1, 0.6, 1]);
    }
    g.add(box(0.09, 0.09, L.r * 1.1), '#3d3a46', [L.x, ISLAND_TOP + 0.05, L.z], [0.15, rnd() * 3, 0.1]);
    g.add(new THREE.CircleGeometry(L.r * 0.8, 9).rotateX(-Math.PI / 2), '#8a7764', [L.x, ISLAND_TOP + 0.015, L.z]);
  }
  return (rubbleGeo = g.build());
}

export interface PickInfo {
  island: IslandView;
  card: CardId;
}

const tmpV = new THREE.Vector3();

export class IslandView {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private lots = new Map<CardId, LotView>();
  readonly proxies: THREE.Mesh[] = [];
  private bobbers: Copy[] = [];
  private spinners: { obj: THREE.Object3D; axis: 'y' | 'z'; speed: number }[] = [];
  private shallowMat: THREE.MeshBasicMaterial;
  private waves: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }[] = [];
  private ghost: THREE.Mesh;
  private ghostRing: THREE.Mesh;
  private seatColor: THREE.Color;
  private activeAmt = 0;
  active = false;
  private moveTw: ReturnType<Stage['tweens']['add']> | null = null;
  angle = 0;
  private flag: THREE.Mesh;
  private gem: THREE.Mesh;
  private ghostY = 0;
  private wreckTws: ReturnType<Stage['tweens']['add']>[] = [];
  private rubble: THREE.Mesh;
  private smokeIn = 0;
  private joltTw: ReturnType<Stage['tweens']['add']> | null = null;
  /** The gold ring on the sand where coins land, and how brightly it is flashing (0..1). */
  private pad: THREE.Mesh;
  private padMat: THREE.MeshBasicMaterial;
  private padFlash = 0;

  constructor(private stage: Stage, private fx: Fx, readonly playerId: string, seatColor: string) {
    this.seatColor = new THREE.Color(seatColor);
    this.root.add(this.body);
    const base = new THREE.Mesh(islandBase(), vcMaterial);
    base.receiveShadow = true;
    base.castShadow = true;
    this.body.add(base);

    this.shallowMat = new THREE.MeshBasicMaterial({ color: C.shallow });
    const shallow = new THREE.Mesh(shallowGeo, this.shallowMat);
    shallow.position.y = 0.01;
    shallow.renderOrder = -1;
    this.root.add(shallow, seaShadow());
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#e9fbf5', transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(waveGeo, mat);
      mesh.position.y = 0.02;
      this.root.add(mesh);
      this.waves.push({ mesh, mat, phase: i * 0.5 });
    }

    const flag = new Geo();
    flag.add(cyl(0.04, 0.05, 1.5, 6), C.white, [DOCK.x + 0.42, 0.5, DOCK.z1 - 0.1]);
    flag.add(box(0.55, 0.34, 0.03), seatColor, [DOCK.x + 0.72, 1.62, DOCK.z1 - 0.1]);
    this.flag = new THREE.Mesh(flag.build(), vcMaterial);
    this.flag.castShadow = true;
    this.body.add(this.flag);

    for (const id of BUILDING_IDS) this.makeLot(id, LOTS[id]);

    this.padMat = new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.55, depthWrite: false });
    const padGeo = new THREE.RingGeometry(COIN_PAD.r * 0.72, COIN_PAD.r, 40).rotateX(-Math.PI / 2);
    this.pad = new THREE.Mesh(padGeo, this.padMat);
    this.pad.position.set(COIN_PAD.x, ISLAND_TOP + 0.03, COIN_PAD.z);
    this.pad.renderOrder = 2;
    this.body.add(this.pad);

    this.gem = new THREE.Mesh(gemGeo, new THREE.MeshLambertMaterial({ color: seatColor, emissive: seatColor, emissiveIntensity: 0.35, flatShading: true }));
    this.gem.position.set(DOCK.x + 0.42, 3.1, DOCK.z1 - 0.1);
    this.gem.scale.setScalar(0);
    this.gem.castShadow = true;
    this.body.add(this.gem);

    this.rubble = new THREE.Mesh(rubbleGeometry(), vcMaterial);
    this.rubble.visible = false;
    this.rubble.castShadow = true;
    this.body.add(this.rubble);

    this.ghost = new THREE.Mesh(undefined, ghostMat);
    this.ghost.visible = false;
    this.body.add(this.ghost);
    this.ghostRing = new THREE.Mesh(lotRingGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
    this.ghostRing.visible = false;
    this.body.add(this.ghostRing);
  }

  private makeLot(id: CardId, lot: Lot) {
    const y = lot.water ? 0 : ISLAND_TOP;
    const group = new THREE.Group();
    group.position.set(lot.x, y, lot.z);
    this.body.add(group);
    const m = model(id);
    const proxy = new THREE.Mesh(proxyGeo(lot.r, lot.water ? m.height + 0.4 : m.height + 0.2), proxyMat);
    proxy.position.set(lot.x, lot.water ? y - 0.3 : y, lot.z);
    proxy.visible = false;
    proxy.userData.pick = { island: this, card: id } satisfies PickInfo;
    this.body.add(proxy);
    this.proxies.push(proxy);
    const badge = new THREE.Sprite(badgeMat(2));
    badge.visible = false;
    badge.renderOrder = 10;
    badge.scale.set(0.85, 0.5, 1);
    badge.position.set(lot.r * 0.55, m.height * 0.62 + 0.45, lot.r * 0.55);
    group.add(badge);
    this.lots.set(id, { id, lot, y, group, copies: [], count: 0, badge, blueprint: null, spinner: null, proxy, pulseTw: null });
  }

  private dropLot(id: CardId) {
    const L = this.lots.get(id);
    if (!L) return;
    this.setCount(id, 0, false);
    L.group.removeFromParent();
    L.proxy.removeFromParent();
    this.proxies.splice(this.proxies.indexOf(L.proxy), 1);
    this.lots.delete(id);
  }

  /** Landmarks built so far, in order: each takes the next spot along the back of the island. */
  private landmarkOrder: LandmarkId[] = [];

  setLandmarks(list: readonly LandmarkId[], animate: boolean) {
    const keeps = this.landmarkOrder.every((l, i) => list[i] === l);
    if (!keeps) {
      for (const l of this.landmarkOrder) this.dropLot(l);
      this.landmarkOrder = [];
    }
    for (let i = this.landmarkOrder.length; i < list.length && i < LANDMARK_SLOTS.length; i++) {
      const l = list[i];
      this.makeLot(l, LANDMARK_SLOTS[i]);
      this.landmarkOrder.push(l);
      this.setCount(l, 1, animate);
    }
  }

  count(card: CardId) {
    return this.lots.get(card)?.count ?? 0;
  }

  setCount(card: CardId, n: number, animate: boolean) {
    const L = this.lots.get(card)!;
    if (L.count === n) return;
    this.stage.invalidateShadows();
    const prev = L.count;
    L.count = n;
    const m = model(card);
    const shown = Math.min(n, 3);
    const layout = COPY_LAYOUT[shown];
    const tw = this.stage.tweens;
    const anim = animate && !REDUCED_MOTION;

    while (L.copies.length > shown) {
      const c = L.copies.pop()!;
      if (c.tw) tw.cancel(c.tw);
      this.unbob(c);
      if (anim) {
        const s0 = c.mesh.scale.x;
        tw.add(260, (t) => c.mesh.scale.setScalar(s0 * (1 - t)), () => L.group.remove(c.mesh));
      } else L.group.remove(c.mesh);
    }

    for (let i = 0; i < shown; i++) {
      const slot = layout[i];
      const tx = slot.x * L.lot.r, tz = slot.z * L.lot.r, ts = slot.s;
      let c = L.copies[i];
      const fresh = !c;
      if (!c) {
        const mesh = new THREE.Mesh(m.geo, vcMaterial);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.rotation.y = i === 0 ? 0 : (i % 2 ? 0.35 : -0.3);
        L.group.add(mesh);
        c = { mesh, tw: null };
        L.copies.push(c);
        if (m.bob) this.bobbers.push(c);
      }
      if (c.tw) tw.cancel(c.tw);
      c.tw = null;
      const mesh = c.mesh;
      const cc = c;
      const clear = () => (cc.tw = null);
      if (!anim) {
        mesh.position.set(tx, 0, tz);
        mesh.scale.setScalar(ts);
        continue;
      }
      if (fresh && i >= Math.min(prev, 3)) {
        mesh.position.set(tx, 3.2, tz);
        mesh.scale.setScalar(ts);
        let landed = false;
        c.tw = tw.add(isLandmark(card) ? 1000 : 820, (t) => {
          if (t < 0.32) {
            const u = t / 0.32;
            mesh.position.y = 3.2 * (1 - u * u);
            mesh.scale.set(ts * 0.92, ts * 1.12, ts * 0.92);
          } else {
            if (!landed) {
              landed = true;
              this.lotWorld(card, tmpV);
              this.fx.dust(tmpV, isLandmark(card) ? 18 : 12, L.lot.r * ts);
            }
            const k = 1 - springOut((t - 0.32) / 0.68, 0.55);
            mesh.position.y = 0;
            mesh.scale.set(ts * (1 + 0.16 * k), ts * (1 - 0.28 * k), ts * (1 + 0.16 * k));
          }
        }, clear);
      } else {
        const x0 = mesh.position.x, z0 = mesh.position.z, s0 = fresh ? 0 : mesh.scale.x;
        mesh.position.y = 0;
        c.tw = tw.add(420, (t) => {
          const e = easeInOutCubic(t);
          mesh.position.x = x0 + (tx - x0) * e;
          mesh.position.z = z0 + (tz - z0) * e;
          mesh.scale.setScalar(s0 + (ts - s0) * springOut(t, 0.2));
        }, clear);
      }
    }

    if (anim && n > prev && prev >= 3) {
      this.pulse(card);
      this.lotWorld(card, tmpV);
      this.fx.dust(tmpV, 10, L.lot.r * 0.6);
    }

    if (n >= 2) {
      L.badge.material = badgeMat(n);
      L.badge.visible = true;
      L.badge.position.y = m.height * (shown === 1 ? 1 : COPY_LAYOUT[shown][0].s) + 0.45;
    } else L.badge.visible = false;

    if (L.blueprint) L.blueprint.visible = n === 0;
    if (m.spinner) {
      if (n > 0 && !L.spinner) {
        const sp = m.spinner;
        const obj = new THREE.Mesh(sp.geo, sp.kind === 'beam' ? beamMat : vcMaterial);
        obj.position.set(...sp.pos);
        L.copies[0].mesh.add(obj);
        L.spinner = obj;
        this.spinners.push({ obj, axis: sp.axis, speed: sp.speed });
      } else if (n === 0 && L.spinner) {
        L.spinner.removeFromParent();
        this.spinners = this.spinners.filter((s) => s.obj !== L.spinner);
        L.spinner = null;
      }
    }
  }

  private unbob(c: Copy) {
    const i = this.bobbers.indexOf(c);
    if (i >= 0) this.bobbers.splice(i, 1);
  }

  pulse(card: CardId, color: THREE.ColorRepresentation = '#ffffff') {
    const L = this.lots.get(card);
    if (!L) return;
    if (L.pulseTw) this.stage.tweens.cancel(L.pulseTw);
    const g = L.group;
    L.pulseTw = this.stage.tweens.add(420, (t) => g.scale.setScalar(1 + 0.24 * pop(t)), () => {
      g.scale.setScalar(1);
      L.pulseTw = null;
    });
    this.lotWorld(card, tmpV);
    this.fx.ring(tmpV, color, L.lot.r * 1.6, 0.55);
  }

  /** Shows a translucent preview of `card` on its lot, or clears it. */
  preview(card: CardId | null) {
    if (!card) {
      this.ghost.visible = false;
      this.ghostRing.visible = false;
      return;
    }
    const built = this.lots.get(card);
    const lot = built?.lot ?? (isLandmark(card) ? LANDMARK_SLOTS[Math.min(this.landmarkOrder.length, LANDMARK_SLOTS.length - 1)] : LOTS[card]);
    const count = built?.count ?? 0;
    const y = lot.water ? 0 : ISLAND_TOP;
    const m = model(card);
    const shown = Math.min(count + 1, 3);
    const slot = COPY_LAYOUT[shown][shown - 1];
    this.ghost.geometry = m.geo;
    this.ghostY = y;
    this.ghost.position.set(lot.x + slot.x * lot.r, y + 0.08, lot.z + slot.z * lot.r);
    this.ghost.scale.setScalar(count >= 3 ? 0.46 : slot.s);
    this.ghost.visible = !isLandmark(card) || count === 0;
    this.ghostRing.position.set(lot.x, y + 0.04, lot.z);
    this.ghostRing.scale.setScalar(lot.r * 1.12);
    this.ghostRing.visible = true;
  }

  /** World position of a card's lot, or of the island's middle for a landmark this island hasn't built. */
  lotWorld(card: CardId, out: THREE.Vector3): THREE.Vector3 {
    const L = this.lots.get(card);
    if (!L) return this.anchor(out);
    out.set(L.lot.x, L.y, L.lot.z);
    return this.body.localToWorld(out);
  }

  /** Where coins land and leave from: the gold ring on the sand. */
  coinSpot(out: THREE.Vector3): THREE.Vector3 {
    out.set(COIN_PAD.x, ISLAND_TOP + 0.12, COIN_PAD.z);
    return this.body.localToWorld(out);
  }

  /** A coin just landed on the ring: flash it and give it a little bounce. */
  coinLanded() {
    this.padFlash = 1;
  }

  /** The middle of the island, a little above the ground: where camera framing and big effects aim. */
  anchor(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, ISLAND_TOP + 0.4, 1.8);
    return this.body.localToWorld(out);
  }

  place(x: number, z: number, angle: number, animate: boolean) {
    this.angle = angle;
    this.stage.invalidateShadows();
    if (this.moveTw) this.stage.tweens.cancel(this.moveTw);
    const r = this.root;
    if (!animate) {
      r.position.set(x, 0, z);
      r.rotation.y = angle;
      return;
    }
    const x0 = r.position.x, z0 = r.position.z, a0 = r.rotation.y;
    let da = angle - a0;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    this.moveTw = this.stage.tweens.add(900, (t) => {
      const e = easeInOutCubic(t);
      r.position.set(x0 + (x - x0) * e, 0, z0 + (z - z0) * e);
      r.rotation.y = a0 + da * e;
    });
  }

  rise(delay = 0) {
    const b = this.body;
    b.position.y = -5;
    if (REDUCED_MOTION) {
      b.position.y = 0;
      return;
    }
    this.stage.tweens.add(1100, (t) => {
      b.position.y = -5 * (1 - springOut(t, 0.3));
      b.rotation.z = 0.08 * Math.sin(t * 9) * (1 - t);
    }, null, delay);
  }

  /** A nudge: the island hops and rocks, harder as the streak grows. */
  jolt(power = 1) {
    if (REDUCED_MOTION || this.rubble.visible || this.body.position.y < -0.3) return;
    if (this.joltTw) this.stage.tweens.cancel(this.joltTw);
    const b = this.body;
    const k = Math.min(1 + power * 0.15, 2.2);
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.joltTw = this.stage.tweens.add(520, (t) => {
      const fade = (1 - t) * (1 - t);
      b.position.y = Math.sin(Math.min(t * 3, 1) * Math.PI) * 0.35 * k;
      b.rotation.z = dir * Math.sin(t * 22) * 0.045 * k * fade;
      b.rotation.x = Math.sin(t * 17 + 1) * 0.03 * k * fade;
    }, () => {
      b.position.y = 0;
      b.rotation.set(0, 0, 0);
      this.joltTw = null;
    });
  }

  /** Adds a temporary prop (the missile silo) to the island's moving body. */
  mount(obj: THREE.Object3D) {
    this.body.add(obj);
  }

  get wrecked() {
    return this.wreckTws.length > 0 || this.body.position.y < -0.3;
  }

  /** Blasts every building off the island, then sinks and tilts what is left. `instant` jumps to the end state. */
  devastate(instant = false) {
    if (this.wrecked) return;
    const tw = this.stage.tweens;
    const b = this.body;
    const end = () => {
      b.position.set(0, -0.55, 0);
      b.rotation.set(0.16, 0, -0.09);
      for (const L of this.lots.values()) L.group.visible = false;
      this.rubble.visible = true;
      this.rubble.scale.setScalar(1);
    };
    if (instant || REDUCED_MOTION) {
      end();
      this.stage.invalidateShadows();
      return;
    }
    const rnd = mulberry32(this.playerId.length * 97 + Math.round(this.angle * 1000));
    for (const L of this.lots.values()) {
      const g = L.group;
      const sx = g.position.x, sy = g.position.y, sz = g.position.z;
      const vx = sx * 0.7 + (rnd() - 0.5) * 3, vz = sz * 0.7 + (rnd() - 0.5) * 3, vy = 6 + rnd() * 6;
      const rx = (rnd() - 0.5) * 9, rz = (rnd() - 0.5) * 9;
      this.wreckTws.push(tw.add(1700, (t) => {
        const T = t * 1.7;
        g.position.set(sx + vx * T * 0.6, sy + vy * T - 7 * T * T, sz + vz * T * 0.6);
        g.rotation.set(rx * T, 0, rz * T);
      }, () => (g.visible = false), rnd() * 120));
    }
    this.rubble.visible = true;
    this.wreckTws.push(tw.add(500, (t) => this.rubble.scale.setScalar(springOut(t, 0.3)), null, 250));
    this.wreckTws.push(tw.add(450, (t) => {
      const k = (1 - t) * 0.35;
      b.position.x = Math.sin(t * 70) * k;
      b.position.z = Math.cos(t * 53) * k;
    }));
    this.wreckTws.push(tw.add(2100, (t) => {
      const e = easeInOutCubic(t);
      b.position.set(0, -0.55 * e, 0);
      b.rotation.set(0.16 * e, 0, -0.09 * e);
    }, end, 400));
    const at = this.anchor(new THREE.Vector3());
    for (let i = 0; i < 6; i++) this.wreckTws.push(tw.add(1, null, () => this.fx.smoke(at, 4), 300 + i * 420));
  }

  restore() {
    for (const t of this.wreckTws) this.stage.tweens.cancel(t);
    this.wreckTws = [];
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.rubble.visible = false;
    for (const L of this.lots.values()) {
      L.group.visible = true;
      L.group.position.set(L.lot.x, L.y, L.lot.z);
      L.group.rotation.set(0, 0, 0);
    }
    this.stage.invalidateShadows();
  }

  sink(done: () => void) {
    const b = this.body;
    this.stage.tweens.add(600, (t) => (b.position.y = -6 * t * t), done);
  }

  update(dt: number, time: number) {
    if (this.padFlash > 0 || this.padMat.opacity !== 0.55) {
      this.padFlash = Math.max(0, this.padFlash - dt * 2.6);
      const f = this.padFlash;
      this.padMat.opacity = 0.55 + 0.45 * f;
      this.padMat.color.setRGB(0.95 + 0.05 * f, 0.76 + 0.24 * f, 0.31 + 0.5 * f);
      this.pad.scale.setScalar(1 + 0.22 * Math.sin(f * Math.PI));
    }
    if (this.rubble.visible && !REDUCED_MOTION) {
      this.smokeIn -= dt;
      if (this.smokeIn <= 0) {
        this.smokeIn = 0.55 + Math.random() * 0.4;
        const L = ALL_LOTS[Math.floor(Math.random() * ALL_LOTS.length)];
        this.fx.smoke(this.body.localToWorld(burnAt.set(L.x, ISLAND_TOP, L.z)), 2);
        this.fx.embers(burnAt);
      }
    }
    const target = this.active ? 1 : 0;
    const prevAmt = this.activeAmt;
    this.activeAmt += (target - this.activeAmt) * Math.min(1, dt * 5);
    if (this.activeAmt > 0.002 || prevAmt > 0.002) {
      this.gem.scale.setScalar(springOut(this.activeAmt, 0.4));
      this.gem.rotation.y = time * 1.6;
      this.gem.position.y = 3.1 + Math.sin(time * 2.4) * 0.18;
    }
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      const t = (time * 0.28 + w.phase) % 1;
      const s = 9.0 + t * 2.6;
      w.mesh.scale.set(s, 1, s);
      w.mat.opacity = 0.55 * Math.sin(Math.PI * t);
      w.mat.color.copy(WAVE).lerp(this.seatColor, this.activeAmt * 0.6);
    }
    for (let i = 0; i < this.spinners.length; i++) {
      const s = this.spinners[i];
      s.obj.rotation[s.axis] += s.speed * dt;
    }
    for (let i = 0; i < this.bobbers.length; i++) {
      if (this.bobbers[i].tw) continue;
      const m = this.bobbers[i].mesh;
      m.rotation.z = Math.sin(time * 1.7 + i) * 0.05;
      m.rotation.x = Math.sin(time * 1.3 + i * 2) * 0.04;
      m.position.y = Math.sin(time * 1.5 + i) * 0.05 - 0.02;
    }
    if (this.ghostRing.visible) {
      (this.ghostRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(time * 6) * 0.3;
      this.ghost.position.y = this.ghostY + 0.08 + Math.sin(time * 3) * 0.06;
    }
  }

  dispose() {
    this.root.removeFromParent();
    for (const w of this.waves) w.mat.dispose();
    this.shallowMat.dispose();
    this.padMat.dispose();
    this.pad.geometry.dispose();
    (this.ghostRing.material as THREE.Material).dispose();
    (this.gem.material as THREE.Material).dispose();
    this.flag.geometry.dispose();
  }
}
