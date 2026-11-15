import * as THREE from 'three';
import { Damped, clamp } from '../anim';

const MANUAL_HOLD_MS = 8000;
const EL_MIN = 0.32, EL_MAX = 1.25;
const ZOOM_MIN = 0.55, ZOOM_MAX = 1.6;
/** Spring stiffness for automatic glides vs. direct manipulation; the stiff one keeps drags from coasting after release. */
const GLIDE = 3.2, GRAB = 16;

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
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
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
      this.az.omega = this.el.omega = manual ? GRAB : GLIDE;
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

  private holdManual() {
    if (now() > this.manualUntil) {
      this.az.target = this.az.value;
      this.el.target = this.el.value;
    }
    this.az.omega = this.el.omega = GRAB;
    this.manualUntil = now() + MANUAL_HOLD_MS;
  }

  private down = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now() });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      this.zoom0 = this.zoom.target;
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
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!p || this.pointers.size > 0) return;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 6 && now() - p.t < 450) this.hooks?.tap(e.clientX, e.clientY, e.pointerType !== 'mouse');
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.holdManual();
    this.zoom.target = clamp(this.zoom.target * Math.exp(e.deltaY * 0.0012), ZOOM_MIN, ZOOM_MAX);
  };
}

const now = () => performance.now();
