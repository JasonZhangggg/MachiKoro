import * as THREE from 'three';
import type { CardId } from '../../shared/cards';
import { vcMaterial } from './geo';
import { model } from './models';

/** Renders each card's model once into a small transparent PNG for the market and tooltips. */
export function renderThumbs(renderer: THREE.WebGLRenderer, ids: readonly CardId[]): Map<CardId, string> {
  const out = new Map<CardId, string>();
  const size = 160;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fffaf0', '#9fc9bd', 1.9));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2);
  sun.position.set(-3, 6, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const rt = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const mesh = new THREE.Mesh(undefined, vcMaterial);
  scene.add(mesh);
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearAlpha();
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevShadow = renderer.shadowMap.enabled;
  renderer.setClearColor(0x000000, 0);

  for (const id of ids) {
    const m = model(id);
    mesh.geometry = m.geo;
    mesh.clear();
    if (m.spinner?.kind === 'solid') {
      const sp = new THREE.Mesh(m.spinner.geo, vcMaterial);
      sp.position.set(...m.spinner.pos);
      sp.rotation.z = 0.4;
      mesh.add(sp);
    }
    const r = Math.max(m.geo.boundingSphere!.radius, 0.9);
    const cy = m.height * 0.45;
    const d = r / Math.sin(THREE.MathUtils.degToRad(13)) * 0.98;
    cam.position.set(Math.sin(0.6) * d * 0.82, cy + d * 0.5, Math.cos(0.6) * d * 0.82);
    cam.lookAt(0, cy, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4;
      img.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.putImageData(img, 0, 0);
    out.set(id, canvas.toDataURL('image/png'));
  }

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevClear);
  renderer.shadowMap.enabled = prevShadow;
  rt.dispose();
  return out;
}
