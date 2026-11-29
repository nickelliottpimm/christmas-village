import * as THREE from 'three';
import { rnd } from './vox.js';
import { buildVillage } from './village.js';

const q = new URLSearchParams(location.search);
// Zoom 2 (2 px per world unit, FRAME_W 160) was chosen on the CRT. ?zoom=3 is kept only for
// looking at detail close up: the layout is planned for zoom 2 and is cropped at zoom 3.
const ZOOM = q.get('zoom') === '3' ? 3 : 2;
// ?crt=1: the same 320x240 4:3 picture, stretched to fill a 16:9 output with no side bars
// (the RF modulator squeezes it back to 4:3). Whole-pixel scales per axis: exact at 1280x720 (4x across, 3x down).
const CRT = q.get('crt') === '1';

/* ---------- renderer: low-res, integer-scaled ---------- */
const canvas = document.getElementById('view');
const guide = document.getElementById('guide');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.shadowMap.autoUpdate = false; // redrawn every SHADOW_EVERY frames: the sun moves slowly
const SHADOW_EVERY = 15;
// a TV browser can drop the GL context after hours; everything is generated in code, so just reload
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 1000); });

const scene = new THREE.Scene();
scene.background = new THREE.Color();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
const TARGET = new THREE.Vector3(0, 7, 0);
camera.position.set(1, 0.8165, 1).normalize().multiplyScalar(200).add(TARGET); // 30° elevation
camera.lookAt(TARGET);

// world units visible in the 4:3 safe frame
const FRAME_W = 320 / ZOOM, FRAME_H = FRAME_W * 0.75;
let W = 320, H = 240;
function resize() {
  const vw = Math.max(1, innerWidth), vh = Math.max(1, innerHeight);
  if (CRT) {
    W = 320; H = 240;
    renderer.setSize(W, H, false);
    const sx = Math.max(1, Math.floor(vw / 320)), sy = Math.max(1, Math.floor(vh / 240));
    canvas.style.width = 320 * sx + 'px';
    canvas.style.height = 240 * sy + 'px';
    // the safe-area guide is 80% of the picture, stretched with it
    Object.assign(guide.style, { width: 256 * sx + 'px', height: 192 * sy + 'px', aspectRatio: 'auto' });
  } else {
    const scale = Math.max(1, Math.floor(Math.min(vw / 320, vh / 240)));
    W = Math.ceil(vw / scale); H = Math.ceil(vh / scale);
    renderer.setSize(W, H, false);
    canvas.style.width = W * scale + 'px';
    canvas.style.height = H * scale + 'px';
  }
  const upp = Math.max(FRAME_W / W, FRAME_H / H); // world units per pixel
  camera.left = -W * upp / 2; camera.right = W * upp / 2;
  camera.top = H * upp / 2; camera.bottom = -H * upp / 2;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ---------- the village ---------- */
const world = new THREE.Group();
scene.add(world);
const village = buildVillage(world);

/* ---------- lights ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x334466, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
// 1024 over 140 units is ~7 texels per unit, against 2 screen px per unit: enough for hard voxel shadows
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 420 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.6;
scene.add(sun);

/* ---------- sky keyframes (t: 0 midnight, 0.5 noon) ---------- */
const KEYS = [
  // t, sky, sun colour, sun power, hemi sky, hemi ground, hemi power
  // Night hemi ground is very dark: it lights walls but not the flat snow, so houses stay darker than snow in B&W.
  [0.00, 0x0b1230, 0x8fa8ff, 0.95, 0x6377c0, 0x0b0d20, 0.80],
  [0.22, 0x131b40, 0x8fa8ff, 0.85, 0x6377c0, 0x0b0d20, 0.80],
  [0.28, 0xd98a8a, 0xffb07a, 1.10, 0xe8c0c8, 0x4a4a70, 1.00],
  [0.36, 0x8fbbe6, 0xfff0dc, 1.80, 0xcfe4ff, 0x6a6f8c, 1.15],
  [0.64, 0x86b0e0, 0xfff0dc, 1.80, 0xcfe4ff, 0x6a6f8c, 1.15],
  [0.72, 0xd9785f, 0xff8f4f, 1.35, 0xd9a0b0, 0x45406a, 0.95],
  [0.78, 0x332a5e, 0x9a90e0, 0.55, 0x7a74b8, 0x16163a, 0.85],
  [0.84, 0x0b1230, 0x8fa8ff, 0.95, 0x6377c0, 0x0b0d20, 0.80],
  [1.00, 0x0b1230, 0x8fa8ff, 0.95, 0x6377c0, 0x0b0d20, 0.80],
];
const ca = new THREE.Color(), cb = new THREE.Color();
const mix = (out, a, b, k) => out.copy(ca.set(a)).lerp(cb.set(b), k);
function applySky(t) {
  let i = 0;
  while (i < KEYS.length - 2 && t >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = (t - a[0]) / (b[0] - a[0]);
  mix(scene.background, a[1], b[1], k);
  mix(sun.color, a[2], b[2], k);
  sun.intensity = a[3] + (b[3] - a[3]) * k;
  mix(hemi.color, a[4], b[4], k);
  mix(hemi.groundColor, a[5], b[5], k);
  hemi.intensity = a[6] + (b[6] - a[6]) * k;
  // sun crosses by day; a fixed moon at night
  const day = t > 0.25 && t < 0.76;
  const p = day ? (t - 0.25) / 0.51 : 0.4;
  const ang = Math.PI * (0.08 + 0.84 * p);
  const S = 1.7; // far away, so the bigger tile stays inside the shadow frustum
  // the moon stands nearly overhead: full light on the snow, glancing light on walls,
  // so houses stay darker than the snow in black and white
  if (day) sun.position.set((Math.cos(ang) * -60 + 25) * S, (Math.sin(ang) * 70 + 8) * S, 55 * S);
  else sun.position.set(12 * S, 95 * S, 22 * S);
}

/* ---------- stars ---------- */
const starGeo = new THREE.BufferGeometry();
{
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld.identity().lookAt(camera.position, TARGET, camera.up), 0);
  const up = new THREE.Vector3().crossVectors(camera.position.clone().sub(TARGET).normalize(), right);
  const back = TARGET.clone().sub(camera.position).normalize().multiplyScalar(120);
  const p = [];
  for (let i = 0; i < 200; i++) {
    const v = TARGET.clone().add(back)
      .addScaledVector(right, (rnd() - 0.5) * 200)
      .addScaledVector(up, rnd() * 100 - 25);
    p.push(v.x, v.y, v.z);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
}
camera.updateMatrixWorld(true);
const starMat = new THREE.PointsMaterial({ color: 0xdfe6ff, size: 2, sizeAttenuation: false, transparent: true });
scene.add(new THREE.Points(starGeo, starMat));

/* ---------- falling snow ---------- */
const FLAKES = 500, TOP = 100, SPAN = 150;
const flakePos = new Float32Array(FLAKES * 3);
const flakes = Array.from({ length: FLAKES }, () => ({
  x: (Math.random() - 0.5) * SPAN, y: Math.random() * TOP, z: (Math.random() - 0.5) * SPAN,
  v: 3 + Math.random() * 3, ph: Math.random() * 6.28,
}));
const flakeGeo = new THREE.BufferGeometry();
flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
const flakeMat = new THREE.PointsMaterial({ color: 0xe6eeff, size: 2, sizeAttenuation: false });
const snow = new THREE.Points(flakeGeo, flakeMat);
snow.frustumCulled = false;
scene.add(snow);

let snowing = true, snowAmount = 0.8, snowTimer = 60;

/* ---------- clock ---------- */
const DAY = 360; // seconds per loop
let t = q.has('time') ? Number(q.get('time')) % 1 : 0.69; // open just before dusk
let fast = false;
let elapsed = 0;

function step(dt) {
  elapsed += dt;
  t = (t + (dt * (fast ? 12 : 1)) / DAY) % 1;
  applySky(t);
  const night = t > 0.78 ? Math.min(1, (t - 0.78) / 0.05) : t < 0.24 ? 1 : Math.max(0, 1 - (t - 0.24) / 0.04);
  village.update(t, dt, scene.background, night);
  starMat.opacity = night * (1 - snowAmount * 0.5);
  flakeMat.color.set(0x8f9ccc).lerp(cb.set(0xf0f5ff), 1 - night * 0.5);

  // weather: snow comes and goes
  snowTimer -= dt;
  if (snowTimer <= 0) { snowing = !snowing; snowTimer = snowing ? 50 + Math.random() * 90 : 25 + Math.random() * 50; }
  snowAmount += ((snowing ? 1 : 0) - snowAmount) * Math.min(1, dt * 0.25);
  const live = Math.floor(FLAKES * snowAmount);
  for (let i = 0; i < FLAKES; i++) {
    const f = flakes[i];
    f.y -= f.v * dt;
    if (f.y < 0) f.y += TOP;
    flakePos[i * 3] = f.x + Math.sin(elapsed * 0.8 + f.ph) * 1.2;
    flakePos[i * 3 + 1] = f.y;
    flakePos[i * 3 + 2] = f.z + Math.cos(elapsed * 0.6 + f.ph) * 1.2;
  }
  flakeGeo.setDrawRange(0, live);
  flakeGeo.attributes.position.needsUpdate = true;
}

/* ---------- loop, capped at 30fps ---------- */
let last = performance.now(), frames = 0, paused = false;
function render() {
  if (frames++ % SHADOW_EVERY === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000;
  if (dt < 1 / 31 || paused) return;
  last = now;
  step(Math.min(dt, 0.1));
  render();
}
for (let i = 0; i < 90; i++) step(1 / 30); // settle lights before first frame
requestAnimationFrame(frame);

/* ---------- controls ---------- */
const actions = {
  fast: () => { fast = !fast; },
  jump: () => { t = t > 0.3 && t < 0.7 ? 0.9 : 0.5; },
  snow: () => { snowing = !snowing; snowTimer = 90; },
  bw: () => { canvas.classList.toggle('bw'); },
  safe: () => { guide.hidden = !guide.hidden; },
  full: () => {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.().catch(() => {});
  },
};
const keymap = { t: 'fast', n: 'jump', s: 'snow', b: 'bw', o: 'safe', f: 'full' };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const a = keymap[e.key.toLowerCase()];
  if (a) { actions[a](); wake(); }
});
document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => actions[b.dataset.act]()));

let idle;
function wake() {
  document.body.classList.add('active');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.remove('active'), 3000);
}
addEventListener('pointermove', wake);
addEventListener('pointerdown', wake);
wake();

// keep the screen on while it's running, where the browser allows it
const keepAwake = () => navigator.wakeLock?.request('screen').catch(() => {});
keepAwake();
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

/* ---------- test hooks (used by the screenshot and soak scripts) ---------- */
window.__village = {
  // hide falling snow and smoke (they are random), so two screenshots can be compared pixel for pixel
  calm: on => { snow.visible = !on; village.calm(on); },
  pause: on => { paused = on; }, // stop the clock, so a screenshot shows exactly what set() left
  train: f => village.setTrain(f), // put the train at a fraction of its loop
  set: v => { t = v; for (let i = 0; i < 90; i++) step(1 / 30); t = v; renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); },
  // draw calls etc. for one frame, shadow pass included
  info: () => {
    renderer.render(scene, camera);
    const plain = renderer.info.render.calls; // a frame without the shadow pass
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    const r = renderer.info;
    let lights = 0; scene.traverse(o => { if (o.isPointLight) lights++; });
    return { calls: r.render.calls, callsNoShadow: plain, triangles: r.render.triangles, points: r.render.points,
      geometries: r.memory.geometries, textures: r.memory.textures, programs: r.programs.length, pointLights: lights };
  },
  // run `seconds` of simulated time at 30 steps a second, rendering every `every` steps; returns ms per step and render
  soak: (seconds, every = 30) => {
    let sMs = 0, rMs = 0, renders = 0;
    const n = Math.round(seconds * 30);
    for (let i = 0; i < n; i++) {
      let a = performance.now(); step(1 / 30); sMs += performance.now() - a;
      if (i % every === 0) { a = performance.now(); render(); rMs += performance.now() - a; renders++; }
    }
    return { stepMs: sMs / n, renderMs: rMs / renders, t };
  },
};
