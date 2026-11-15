import * as THREE from 'three';
import { Tweens } from '../anim';
import { C } from './geo';
import { CameraRig } from './camera';

export type Updater = (dt: number, t: number) => void;

const MOBILE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Owns the renderer, lights and the single animation loop everything else hooks into. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
  readonly rig: CameraRig;
  readonly tweens = new Tweens();
  readonly sun: THREE.DirectionalLight;
  readonly mobile = MOBILE;
  private updaters: Updater[] = [];
  private raf = 0;
  private last = 0;
  private time = 0;
  private maxRatio = Math.min(window.devicePixelRatio || 1, 2);
  private ratio = this.maxRatio;
  private slowFrames = 0;
  private windowFrames = 0;
  private calm = 0;
  frames = 0;
  private shadowFrames = 2;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    const bg = new THREE.Color(C.bg);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, 95, 210);

    const hemi = new THREE.HemisphereLight('#fffaf0', '#9fc9bd', 1.75);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight('#fff1dc', 2.3);
    this.sun.position.set(-18, 30, 14);
    this.sun.castShadow = true;
    const size = MOBILE ? 1024 : 2048;
    this.sun.shadow.mapSize.set(size, size);
    const sc = this.sun.shadow.camera;
    sc.left = -27;
    sc.right = 27;
    sc.top = 27;
    sc.bottom = -27;
    sc.near = 5;
    sc.far = 90;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.sun.target);

    this.rig = new CameraRig(this.camera, canvas);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()));
  }

  /** Shadows are only re-rendered while something that casts them moves. */
  invalidateShadows() {
    this.shadowFrames = 2;
  }

  onFrame(fn: Updater) {
    this.updaters.push(fn);
    return () => {
      const i = this.updaters.indexOf(fn);
      if (i >= 0) this.updaters.splice(i, 1);
    };
  }

  start() {
    if (this.raf || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig.setViewport(w, h);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const ms = Math.min(now - this.last, 100);
    this.last = now;
    const dt = ms / 1000;
    this.time += dt;
    this.frames++;
    this.adapt(ms);
    this.tweens.update(ms);
    const u = this.updaters;
    for (let i = 0; i < u.length; i++) u[i](dt, this.time);
    this.rig.update(dt);
    if (this.tweens.active) this.shadowFrames = 2;
    if (this.shadowFrames > 0) {
      this.shadowFrames--;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
  };

  /** Lowers the pixel ratio when frames run long and restores it once things are smooth again. */
  private adapt(ms: number) {
    if (ms > 24) this.slowFrames++;
    if (++this.windowFrames < 90) return;
    if (this.slowFrames > 30 && this.ratio > 1) this.setRatio(Math.max(1, this.ratio - 0.25));
    else if (this.slowFrames === 0 && this.ratio < this.maxRatio && ++this.calm > 4) this.setRatio(Math.min(this.maxRatio, this.ratio + 0.25));
    if (this.slowFrames) this.calm = 0;
    this.slowFrames = this.windowFrames = 0;
  }

  private setRatio(r: number) {
    this.ratio = r;
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  get pixelRatio() {
    return this.ratio;
  }
}
