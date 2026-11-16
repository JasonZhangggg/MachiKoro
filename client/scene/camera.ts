import * as THREE from 'three';
import { Damped, clamp } from '../anim';

const MANUAL_HOLD_MS = 8000;
const EL_MIN = 0.32, EL_MAX = 1.25;
const ZOOM_MIN = 0.55, ZOOM_MAX = 1.6;
/** Spring stiffness for automatic glides vs. direct manipulation; the stiff one keeps drags from coasting after release. */
const GLIDE = 3.2, GRAB = 24;
/** Spring stiffness for the look-at point while the user drags it: stiff, so panning stops when the hand does. */
const PAN_GRAB = 40;
/** How far the view may wander from the middle of the table when panning. */
const PAN_LIMIT = 30;

export interface PointerHooks {
  hover(x: number, y: number): void;
  tap(x: number, y: number, touch: boolean): void;
  leave(): void;
}

/** Spring-driven orbit camera: glides to an auto focus, yields to the user's drag/zoom for a few seconds. */
export class CameraRig {
  private tx = new Damped(0, 3.2);
  private ty = new Damped(0, 3.2);
  private tz = new Damped(0, 3.2);
  private az = new Damped(0.6, GLIDE);
  private el = new Damped(0.62, GLIDE);
  private zoom = new Damped(1, 12);
  private auto = { x: 0, y: 0, z: 0, az: 0.6, el: 0.62 };
  private manualUntil = 0;
  private baseDist = 40;
  /** Active pointers; `pan` marks a right-button, middle-button or Shift drag, which pans instead of orbiting. */
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; pan: boolean }>();
  private mid: { x: number; y: number } | null = null;
  private pinch0 = 0;
  private zoom0 = 1;
  private offX = new Damped(0, 7);
  private offY = new Damped(0, 7);
  private vw = 1;
  private vh = 1;
  spin = 0;
  hooks: PointerHooks | null = null;
  /** Fires when the user takes or gives back control of the camera. */
  onManual: ((on: boolean) => void) | null = null;
  private wasManual = false;

  constructor(private cam: THREE.PerspectiveCamera, el: HTMLElement) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('pointerleave', () => this.hooks?.leave());
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Slides the view across the table by a screen-space amount in pixels (drag right = world moves right). */
  panBy(dx: number, dy: number) {
    this.holdManual();
    this.setTargetOmega(PAN_GRAB);
    const k = this.baseDist * this.zoom.value * 0.0016;
    const a = this.az.value;
    // Right and "away from the camera" along the ground.
    const rx = Math.cos(a), rz = -Math.sin(a);
    const fx = -Math.sin(a), fz = -Math.cos(a);
    let x = this.tx.target - rx * dx * k + fx * dy * k;
    let z = this.tz.target - rz * dx * k + fz * dy * k;
    const r = Math.hypot(x, z);
    if (r > PAN_LIMIT) {
      x *= PAN_LIMIT / r;
      z *= PAN_LIMIT / r;
    }
    // Move the view itself, not just its target, so the table tracks the hand exactly with no catch-up glide.
    this.tx.value += x - this.tx.target;
    this.tz.value += z - this.tz.target;
    this.tx.target = x;
    this.tz.target = z;
    this.tx.velocity = this.tz.velocity = 0;
  }

  /** Glides to look at (x,z) from azimuth `az` and holds there, as if the user had moved the camera. */
  viewAt(x: number, y: number, z: number, az: number) {
    this.holdManual();
    this.setTargetOmega(GLIDE);
    this.manualUntil = now() + MANUAL_HOLD_MS * 2;
    this.az.omega = this.el.omega = GLIDE;
    const turns = Math.round((this.az.target - az) / (Math.PI * 2));
    this.tx.target = x;
    this.ty.target = y;
    this.tz.target = z;
    this.az.target = az + turns * Math.PI * 2;
    this.el.target = this.auto.el;
  }

  setViewport(w: number, h: number) {
    this.vw = w;
    this.vh = h;
    this.baseDist = Math.max(43, 32 / (w / h));
  }

  /** Shifts the projection centre (in px) so the focus stays centred in the area not covered by UI panels. */
  setInsets(x: number, y: number) {
    this.offX.target = x;
    this.offY.target = y;
  }

  /** Points the camera at (x,z) looking from azimuth `az`. Picks the equivalent angle closest to the current one. */
  focus(x: number, y: number, z: number, az: number, instant = false) {
    const cur = this.az.target;
    const turns = Math.round((cur - az) / (Math.PI * 2));
    this.auto.x = x;
    this.auto.y = y;
    this.auto.z = z;
    this.auto.az = az + turns * Math.PI * 2;
    if (instant) {
      this.tx.snap(x);
      this.ty.snap(y);
      this.tz.snap(z);
      this.az.snap(this.auto.az);
      this.el.snap(this.auto.el);
    }
  }

  get zoomTarget() {
    return this.zoom.target;
  }

  setZoom(z: number) {
    this.zoom.target = clamp(z, ZOOM_MIN, ZOOM_MAX);
  }

  setElevation(el: number) {
    this.auto.el = el;
  }

  releaseManual() {
    this.manualUntil = 0;
  }

  update(dt: number) {
    const now = performance.now();
    const manual = now <= this.manualUntil;
    if (manual !== this.wasManual) {
      this.wasManual = manual;
      if (!manual) {
        this.az.omega = this.el.omega = GLIDE;
        this.setTargetOmega(GLIDE);
      }
      this.onManual?.(manual);
    }
    if (!manual) {
      if (this.spin) this.auto.az += this.spin * dt;
      this.tx.target = this.auto.x;
      this.ty.target = this.auto.y;
      this.tz.target = this.auto.z;
      this.az.target = this.auto.az;
      this.el.target = this.auto.el;
    }
    this.tx.update(dt);
    this.ty.update(dt);
    this.tz.update(dt);
    this.az.update(dt);
    this.el.update(dt);
    this.zoom.update(dt);
    this.offX.update(dt);
    this.offY.update(dt);
    if (Math.abs(this.offX.value) > 0.5 || Math.abs(this.offY.value) > 0.5) {
      this.cam.setViewOffset(this.vw, this.vh, this.offX.value, this.offY.value, this.vw, this.vh);
    } else if (this.cam.view?.enabled) this.cam.clearViewOffset();
    const d = this.baseDist * this.zoom.value;
    const ce = Math.cos(this.el.value);
    this.cam.position.set(
      this.tx.value + Math.sin(this.az.value) * ce * d,
      this.ty.value + Math.sin(this.el.value) * d,
      this.tz.value + Math.cos(this.az.value) * ce * d,
    );
    this.cam.lookAt(this.tx.value, this.ty.value, this.tz.value);
  }

  private setTargetOmega(w: number) {
    this.tx.omega = this.ty.omega = this.tz.omega = w;
  }

  /** Drops any leftover drift so the view stays exactly where the drag left it. */
  private settle() {
    for (const d of [this.tx, this.ty, this.tz, this.az, this.el]) d.velocity = 0;
  }

  private holdManual() {
    if (now() > this.manualUntil) {
      this.az.target = this.az.value;
      this.el.target = this.el.value;
      this.tx.target = this.tx.value;
      this.ty.target = this.ty.value;
      this.tz.target = this.tz.value;
    }
    this.az.omega = this.el.omega = GRAB;
    this.manualUntil = now() + MANUAL_HOLD_MS;
  }

  private down = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const pan = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
    if (pan) e.preventDefault();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now(), pan });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoom0 = this.zoom.target;
      this.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  };

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse') this.hooks?.hover(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) < 6) return;
      if (p.pan) return this.panBy(dx, dy);
      this.holdManual();
      this.az.target -= dx * 0.006;
      this.el.target = clamp(this.el.target + dy * 0.004, EL_MIN, EL_MAX);
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch0 > 0) {
        this.holdManual();
        this.zoom.target = clamp(this.zoom0 * (this.pinch0 / d), ZOOM_MIN, ZOOM_MAX);
      }
      // Two fingers moving together pan the view.
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.mid) this.panBy(m.x - this.mid.x, m.y - this.mid.y);
      this.mid = m;
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.mid = null;
    if (p && this.pointers.size === 0 && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) >= 6) this.settle();
    if (!p || this.pointers.size > 0 || p.pan) return;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6 && now() - p.t < 450) this.hooks?.tap(e.clientX, e.clientY, e.pointerType !== 'mouse');
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.holdManual();
    this.zoom.target = clamp(this.zoom.target * Math.exp(e.deltaY * 0.0012), ZOOM_MIN, ZOOM_MAX);
  };
}

const now = () => performance.now();
