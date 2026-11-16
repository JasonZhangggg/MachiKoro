import * as THREE from 'three';
import { BUILDING_IDS, LANDMARK_IDS, type BuildingId, type CardId } from '../../shared/cards';
import type { Player, PlayerId } from '../../shared/game';
import { C, Geo, box, cyl, jitter, dodeca, paintByFacing, seaShadowDisc, vcMaterial } from './geo';
import { ISLAND_RADIUS, ISLAND_TOP, RING_RADIUS } from './layout';
import { Finale, type FinaleHooks } from './finale';
import { addAmbient } from './ambient';
import { Coins } from './coins';
import { Dice } from './dice';
import { Fx } from './fx';
import { IslandView, type PickInfo } from './island';
import { Stage } from './stage';

export const SEAT_COLORS = ['#ef7f6a', '#5aa7d6', '#f0b941', '#9b82d4', '#5fbf8a'];

const CAM_EL = 0.6;
const CAM_AZ_OFFSET = 0.62;

function raftGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  const body = new Geo().add(new THREE.CylinderGeometry(3.4, 3.9, 0.9, 16), C.sand, [0, 0.05, 0]).build();
  paintByFacing(body, C.sand, C.sandSide);
  g.addGeo(body);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    g.add(jitter(dodeca(0.32 + (i % 3) * 0.08), 0.1, i + 50), i % 2 ? C.stone : '#d7c1a0', [Math.cos(a) * 3.75, 0.25, Math.sin(a) * 3.75], [i, i * 2, 0], [1, 0.7, 1]);
  }
  g.add(cyl(1.0, 1.1, 0.12, 10), C.wood, [0, 0.5, 0]);
  g.add(box(1.1, 0.55, 0.7), C.woodDark, [0, 0.62, 0]);
  g.add(box(1.16, 0.08, 0.76), C.gold, [0, 0.9, 0]);
  g.add(new THREE.CylinderGeometry(0.35, 0.35, 1.16, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 1.17, 0), C.woodDark, [0, 0, 0], [0, Math.PI / 2, 0]);
  g.add(box(0.2, 0.22, 0.06), C.gold, [0, 0.85, 0.36]);
  for (const [x, z, h] of [[0.75, 0.55, 0.32], [-0.8, 0.45, 0.24], [0.7, -0.6, 0.18]] as const) {
    for (let k = 0; k < Math.round(h / 0.06); k++) g.add(cyl(0.22, 0.22, 0.06, 10), k % 2 ? C.goldDark : C.gold, [x, 0.56 + k * 0.06, z]);
  }
  return g.build();
}

/** The whole 3D board: islands in a ring around the bank raft, dice, coins and effects. */
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ISLAND_TOP);
const tapAt = new THREE.Vector3();

export class World {
  readonly fx: Fx;
  private finale: Finale;
  readonly dice: Dice;
  readonly coins: Coins;
  private ring = RING_RADIUS;
  private islands = new Map<PlayerId, IslandView>();
  private list: IslandView[] = [];
  private proxies: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hoverAt: { x: number; y: number } | null = null;
  private hoverInfo: PickInfo | null = null;
  private hoverRing: THREE.Mesh;
  private previewIsland: IslandView | null = null;
  onHover: (info: PickInfo | null, x: number, y: number) => void = () => {};
  onTap: (info: PickInfo | null, x: number, y: number) => void = () => {};
  private showcase: IslandView | null = null;

  constructor(readonly stage: Stage) {
    addAmbient(stage);
    this.fx = new Fx(stage);
    this.finale = new Finale(stage, this.fx);
    this.dice = new Dice(stage);
    this.coins = new Coins(stage);
    const raft = new THREE.Mesh(raftGeometry(), vcMaterial);
    raft.castShadow = true;
    raft.receiveShadow = true;
    stage.scene.add(raft, seaShadowDisc(6.5));
    this.hoverRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }));
    this.hoverRing.visible = false;
    stage.scene.add(this.hoverRing);

    stage.rig.hooks = {
      hover: (x, y) => (this.hoverAt = { x, y }),
      leave: () => {
        this.hoverAt = null;
        this.setHover(null, 0, 0);
      },
      tap: (x, y, touch) => {
        const info = this.pick(x, y);
        if (touch) this.setHover(info, x, y);
        // Clicking anywhere on someone's island (a building or bare sand) flies the camera over to it.
        const isl = info?.island ?? this.islandAt(x, y);
        if (isl && this.islands.get(isl.playerId) === isl) this.viewIsland(isl.playerId);
        this.onTap(info, x, y);
      },
    };
    stage.onFrame((dt, t) => this.update(dt, t));
  }


  island(id: PlayerId) {
    return this.islands.get(id);
  }

  /** Home screen: one island full of buildings, slowly orbiting. */
  showShowcase() {
    if (this.showcase) return;
    for (const i of this.list) i.dispose();
    this.islands.clear();
    this.list = [];
    this.proxies = [];
    const isl = new IslandView(this.stage, this.fx, '__showcase', SEAT_COLORS[0]);
    isl.place(0, RING_RADIUS, 0, false);
    const counts: Partial<Record<BuildingId, number>> = { kelp: 2, bakery: 1, tavern: 1, store: 1, pines: 1, orchard: 1, flowers: 1, chowder: 1, florist: 1, workshop: 1, berries: 1, oysters: 1 };
    for (const [id, n] of Object.entries(counts)) isl.setCount(id as BuildingId, n, false);
    isl.setLandmarks(['windmill', 'lighthouse', 'market'], false);
    this.stage.scene.add(isl.root);
    this.showcase = isl;
    this.stage.rig.focus(0, 1.2, RING_RADIUS, 0.4, true);
    this.stage.rig.setElevation(0.5);
    this.stage.rig.spin = 0.07;
  }

  hideShowcase() {
    if (!this.showcase) return;
    this.showcase.dispose();
    this.showcase = null;
    this.stage.rig.spin = 0;
    this.stage.rig.setElevation(CAM_EL);
  }

  /** Creates/places/removes islands so there is one per player, with the local player nearest the default view. */
  syncPlayers(players: Player[], me: PlayerId | null, animate: boolean) {
    const seen = new Set<PlayerId>();
    const n = players.length;
    // Five islands need a wider ring so their offshore lots don't meet.
    this.ring = n > 4 ? RING_RADIUS + 2 : RING_RADIUS;
    const meIdx = Math.max(0, players.findIndex((p) => p.id === me));
    players.forEach((p, i) => {
      seen.add(p.id);
      const slot = (i - meIdx + n) % n;
      const a = (slot / Math.max(n, 1)) * Math.PI * 2;
      let isl = this.islands.get(p.id);
      const x = Math.sin(a) * this.ring, z = Math.cos(a) * this.ring;
      if (!isl) {
        isl = new IslandView(this.stage, this.fx, p.id, SEAT_COLORS[p.seat % SEAT_COLORS.length]);
        isl.place(x, z, a, false);
        this.stage.scene.add(isl.root);
        this.islands.set(p.id, isl);
        if (animate) isl.rise(i * 120);
      } else isl.place(x, z, a, animate);
      this.syncBuildings(p, false);
    });
    for (const [id, isl] of this.islands) {
      if (seen.has(id)) continue;
      this.islands.delete(id);
      if (animate) isl.sink(() => isl.dispose());
      else isl.dispose();
    }
    this.list = [...this.islands.values()];
    this.proxies = this.list.flatMap((i) => i.proxies);
  }

  syncBuildings(p: Player, animate: boolean) {
    const isl = this.islands.get(p.id);
    if (!isl) return;
    for (const id of BUILDING_IDS) isl.setCount(id, p.buildings[id], animate);
    isl.setLandmarks(p.landmarks, animate);
  }

  setActive(id: PlayerId | null) {
    for (const [pid, isl] of this.islands) isl.active = pid === id;
  }

  focus(id: PlayerId, instant = false) {
    const isl = this.islands.get(id);
    if (!isl) return;
    const a = isl.angle;
    const k = 0.8;
    this.stage.rig.focus(Math.sin(a) * this.ring * k, 1.2, Math.cos(a) * this.ring * k, a + CAM_AZ_OFFSET, instant);
  }

  /** Flies the camera to a player's island and holds it there until the user recenters or the hold times out. */
  viewIsland(id: PlayerId) {
    const isl = this.islands.get(id);
    if (!isl) return;
    const a = isl.angle;
    const k = 0.8;
    this.stage.rig.viewAt(Math.sin(a) * this.ring * k, 1.2, Math.cos(a) * this.ring * k, a + CAM_AZ_OFFSET);
  }

  preview(me: PlayerId | null, card: CardId | null) {
    this.previewIsland?.preview(null);
    this.previewIsland = null;
    if (!me || !card) return;
    const isl = this.islands.get(me);
    if (!isl) return;
    isl.preview(card);
    this.previewIsland = isl;
  }

  /** Frames two islands at once so coins can be seen crossing the water between them. Returns a function that goes back. */
  frameBetween(a: PlayerId, b: PlayerId): () => void {
    const ia = this.islands.get(a), ib = this.islands.get(b);
    if (!ia || !ib) return () => {};
    const pa = ia.anchor(new THREE.Vector3()), pb = ib.anchor(new THREE.Vector3());
    const mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2;
    const dx = pb.x - pa.x, dz = pb.z - pa.z;
    // Look across the line between them from the outside of the ring, so neither island hides the other.
    let px = dz, pz = -dx;
    if (px * mx + pz * mz < 0) {
      px = -px;
      pz = -pz;
    }
    const rig = this.stage.rig;
    const zoom = rig.zoomTarget;
    rig.focus(mx, 2.5, mz, Math.atan2(px, pz));
    rig.setZoom(Math.max(zoom, 1.2 + Math.hypot(dx, dz) / 60));
    return () => rig.setZoom(zoom);
  }

  /** Pulls back to show every island, looking past the winner, then plays the missile finale. */
  playFinale(winnerId: PlayerId, hooks: FinaleHooks): Promise<void> {
    const w = this.islands.get(winnerId);
    if (!w) return Promise.resolve();
    this.stage.rig.focus(0, 1, 0, w.angle + CAM_AZ_OFFSET);
    this.stage.rig.setZoom(1.5);
    return this.finale.play(w, this.list.filter((i) => i !== w), hooks);
  }

  finaleAftermath(winnerId: PlayerId) {
    const w = this.islands.get(winnerId);
    if (!w) return;
    this.stage.rig.focus(0, 1, 0, w.angle + CAM_AZ_OFFSET, true);
    this.stage.rig.setZoom(1.5);
    this.finale.aftermath(w, this.list.filter((i) => i !== w));
  }

  resetFinale() {
    this.finale.reset();
    for (const isl of this.islands.values()) isl.restore();
    this.stage.rig.setZoom(1);
  }

  /** Screen position in CSS pixels of a world point, or null when it is behind the camera. */
  screenOf(v: THREE.Vector3): { x: number; y: number } | null {
    const p = v.clone().project(this.stage.camera);
    if (p.z > 1) return null;
    const c = this.stage.canvas.getBoundingClientRect();
    return { x: c.left + ((p.x + 1) / 2) * c.width, y: c.top + ((1 - p.y) / 2) * c.height };
  }

  bankPos(out: THREE.Vector3) {
    return out.set(0, 1.3, 0);
  }

  /** Where the roller's dice come to rest on the raft: on the roller's side so their camera sees them. */
  diceSpots(roller: PlayerId, count: number): THREE.Vector3[] {
    const isl = this.islands.get(roller);
    const a = isl ? isl.angle : 0;
    const dx = Math.sin(a), dz = Math.cos(a);
    const cx = dx * 1.9, cz = dz * 1.9;
    const px = Math.cos(a), pz = -Math.sin(a);
    if (count === 1) return [new THREE.Vector3(cx, 0, cz)];
    return [new THREE.Vector3(cx - px * 0.8, 0, cz - pz * 0.8), new THREE.Vector3(cx + px * 0.8, 0, cz + pz * 0.8)];
  }

  diceFrom(roller: PlayerId): THREE.Vector3 {
    const isl = this.islands.get(roller);
    const a = isl ? isl.angle : 0;
    return new THREE.Vector3(Math.sin(a) * (this.ring - 6), 3.2, Math.cos(a) * (this.ring - 6));
  }

  /** The island under a screen point, found by where the pointer ray meets the island tops. */
  private islandAt(x: number, y: number): IslandView | null {
    const c = this.stage.canvas.getBoundingClientRect();
    this.ndc.set(((x - c.left) / c.width) * 2 - 1, -((y - c.top) / c.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    const hit = this.raycaster.ray.intersectPlane(groundPlane, tapAt);
    if (!hit) return null;
    let best: IslandView | null = null, bestD = ISLAND_RADIUS + 0.8;
    for (const isl of this.list) {
      const d = Math.hypot(hit.x - isl.root.position.x, hit.z - isl.root.position.z);
      if (d < bestD) [best, bestD] = [isl, d];
    }
    return best;
  }

  pick(x: number, y: number): PickInfo | null {
    // Landmark lots come and go as they're built, so gather the pick targets fresh.
    this.proxies = this.list.flatMap((i) => i.proxies);
    if (!this.proxies.length) return null;
    const c = this.stage.canvas.getBoundingClientRect();
    this.ndc.set(((x - c.left) / c.width) * 2 - 1, -((y - c.top) / c.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    const hits = this.raycaster.intersectObjects(this.proxies, false);
    for (const h of hits) {
      const info = h.object.userData.pick as PickInfo;
      if (info.island.count(info.card) > 0 || LANDMARK_IDS.includes(info.card as never)) return info;
    }
    return null;
  }

  private setHover(info: PickInfo | null, x: number, y: number) {
    const same = info?.island === this.hoverInfo?.island && info?.card === this.hoverInfo?.card;
    this.hoverInfo = info;
    if (info) {
      info.island.lotWorld(info.card, this.hoverRing.position);
      this.hoverRing.position.y += 0.05;
      const r = 1.05 * (LANDMARK_IDS.includes(info.card as never) ? 1.1 : 0.9);
      this.hoverRing.scale.setScalar(r);
      this.hoverRing.visible = true;
    } else this.hoverRing.visible = false;
    if (!same || info) this.onHover(info, x, y);
  }

  private update(dt: number, t: number) {
    if (this.hoverAt) {
      const { x, y } = this.hoverAt;
      this.hoverAt = null;
      this.setHover(this.pick(x, y), x, y);
    }
    if (this.hoverRing.visible) (this.hoverRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 7) * 0.3;
    for (let i = 0; i < this.list.length; i++) this.list[i].update(dt, t);
    this.showcase?.update(dt, t);
  }
}
