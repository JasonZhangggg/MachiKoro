export const REDUCED_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);

/** Underdamped spring step response normalised to t∈[0,1]: overshoots once, then settles at 1. */
export function springOut(t: number, bounce = 0.35): number {
  if (t >= 1) return 1;
  const zeta = 1 - bounce * 0.9;
  const w = 9;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const e = Math.exp(-zeta * w * t);
  return 1 - e * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
}

/** Scale "pop" that starts and ends at 0: used for pulses. */
export const pop = (t: number) => Math.sin(Math.PI * t) * (1 - t * 0.5);

/** Critically damped spring with the exact closed-form step, so it behaves identically at any frame rate. */
export class Damped {
  value: number;
  target: number;
  velocity = 0;
  constructor(v: number, public omega = 6) {
    this.value = v;
    this.target = v;
  }
  update(dt: number) {
    const x0 = this.value - this.target;
    const v0 = this.velocity;
    const w = this.omega;
    const e = Math.exp(-w * dt);
    const c = v0 + w * x0;
    this.value = this.target + (x0 + c * dt) * e;
    this.velocity = (v0 - w * c * dt) * e;
  }
  snap(v: number) {
    this.value = this.target = v;
    this.velocity = 0;
  }
}

interface Tween {
  start: number;
  dur: number;
  fn: ((t: number) => void) | null;
  done: (() => void) | null;
}

/**
 * Time-driven tweens and waits sharing one clock that only advances while frames render,
 * so hidden tabs pause playback instead of racing ahead of the visuals.
 */
export class Tweens {
  now = 0;
  private list: Tween[] = [];

  add(dur: number, fn: ((t: number) => void) | null, done: (() => void) | null = null, delay = 0) {
    const tw: Tween = { start: this.now + delay, dur: Math.max(1, dur), fn, done };
    this.list.push(tw);
    return tw;
  }

  get active() {
    return this.list.length > 0;
  }

  wait(ms: number): Promise<void> {
    return new Promise((r) => this.add(ms, null, r));
  }

  cancel(tw: Tween) {
    tw.fn = null;
    tw.done = null;
    tw.dur = 0;
    tw.start = -Infinity;
  }

  /** Runs every pending tween to completion immediately. */
  flush() {
    const l = this.list;
    this.list = [];
    for (const tw of l) {
      tw.fn?.(1);
      tw.done?.();
    }
  }

  update(dtMs: number) {
    this.now += dtMs;
    const l = this.list;
    let i = 0;
    while (i < l.length) {
      const tw = l[i];
      const t = (this.now - tw.start) / tw.dur;
      if (t < 0) {
        i++;
        continue;
      }
      if (t >= 1) {
        l[i] = l[l.length - 1];
        l.pop();
        tw.fn?.(1);
        tw.done?.();
        continue;
      }
      tw.fn?.(t);
      i++;
    }
  }
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
