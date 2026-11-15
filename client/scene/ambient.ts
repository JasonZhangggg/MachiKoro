import * as THREE from 'three';
import { mulberry32 } from '../anim';
import { C, Geo, box, ico, jitter, vcMaterial } from './geo';
import type { Stage } from './stage';

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Sea, cloud and bird life. Everything here is cheap: a few meshes plus one instanced sparkle field. */
export function addAmbient(stage: Stage) {
  const scene = stage.scene;
  const rnd = mulberry32(5);

  const water = new THREE.Mesh(new THREE.CircleGeometry(220, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.bg }));
  water.position.y = -0.02;
  water.renderOrder = -2;
  scene.add(water);
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(70, 70).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#2f7d70', opacity: 0.28, depthWrite: false }));
  shadowCatcher.position.y = 0.03;
  shadowCatcher.receiveShadow = true;
  shadowCatcher.renderOrder = 1;
  scene.add(shadowCatcher);

  const N = 70;
  const sparkle = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e8fbf5', transparent: true, opacity: 0.85, depthWrite: false }), N);
  sparkle.frustumCulled = false;
  sparkle.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const sx = new Float32Array(N), sz = new Float32Array(N), sph = new Float32Array(N), ssp = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = rnd() * Math.PI * 2, r = 4 + rnd() * 38;
    sx[i] = Math.cos(a) * r;
    sz[i] = Math.sin(a) * r;
    sph[i] = rnd() * 10;
    ssp[i] = 0.6 + rnd() * 0.9;
  }
  scene.add(sparkle);

  const clouds: { mesh: THREE.Mesh; a: number; r: number }[] = [];
  const cloudGeo = (() => {
    const g = new Geo();
    g.add(jitter(ico(1.3, 0), 0.25, 1), '#ffffff', [0, 0, 0], [0, 0, 0], [1.3, 0.75, 1]);
    g.add(jitter(ico(1.0, 0), 0.2, 2), '#ffffff', [1.4, -0.2, 0.2], [0, 0, 0], [1.2, 0.7, 1]);
    g.add(jitter(ico(0.9, 0), 0.2, 3), '#f6fbfa', [-1.4, -0.25, -0.1], [0, 0, 0], [1.2, 0.7, 1]);
    return g.build();
  })();
  const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#ffffff', emissiveIntensity: 0.35 });
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Mesh(cloudGeo, cloudMat);
    const a = (i / 7) * Math.PI * 2 + rnd();
    const r = 36 + rnd() * 20;
    c.position.y = 7 + rnd() * 4;
    c.scale.setScalar(0.7 + rnd() * 0.6);
    c.rotation.y = rnd() * 3;
    scene.add(c);
    clouds.push({ mesh: c, a, r });
  }

  const birdGeo = (() => {
    const g = new Geo();
    g.add(box(0.5, 0.04, 0.12), '#ffffff', [-0.22, 0, 0], [0, 0, 0.35]);
    g.add(box(0.5, 0.04, 0.12), '#ffffff', [0.22, 0, 0], [0, 0, -0.35]);
    return g.build();
  })();
  const birds: { mesh: THREE.Mesh; r: number; h: number; sp: number; ph: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(birdGeo, vcMaterial);
    scene.add(mesh);
    birds.push({ mesh, r: 10 + rnd() * 18, h: 8 + rnd() * 4, sp: (0.12 + rnd() * 0.1) * (i % 2 ? 1 : -1), ph: rnd() * 6 });
  }

  stage.onFrame((dt, t) => {
    for (let i = 0; i < N; i++) {
      const k = Math.sin(t * ssp[i] + sph[i]);
      const sc = k > 0.6 ? (k - 0.6) * 2.5 : 0;
      m4.compose(p.set(sx[i], 0.05, sz[i]), q.setFromAxisAngle(UP, sph[i]), s.set(sc, 1, sc));
      sparkle.setMatrixAt(i, m4);
    }
    sparkle.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.a += dt * 0.012;
      c.mesh.position.x = Math.cos(c.a) * c.r;
      c.mesh.position.z = Math.sin(c.a) * c.r;
    }
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const a = t * b.sp + b.ph;
      b.mesh.position.set(Math.cos(a) * b.r, b.h + Math.sin(t * 0.8 + b.ph) * 0.6, Math.sin(a) * b.r);
      b.mesh.rotation.y = -a + (b.sp > 0 ? 0 : Math.PI);
      b.mesh.scale.y = 1 + Math.sin(t * 9 + b.ph) * 1.8;
    }
  });
}
