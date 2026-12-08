import * as THREE from 'three';
import { buildVillage } from './village.js';

const q = new URLSearchParams(location.search);
// Zoom 2 (2 px per world unit, FRAME_W 160) was chosen on the CRT. ?zoom=3 is kept only for
// looking at detail close up: the layout is planned for zoom 2 and is cropped at zoom 3.
const ZOOM = q.get('zoom') === '3' ? 3 : 2;
// CRT stretch (?crt=1, or the C key): the same 320x240 4:3 picture, stretched to fill the largest 16:9 area of
// the window, centred; the RF modulator squeezes it back to 4:3. Shape comes before even pixels: 1280x720 is
// exact (4x across, 3x down), 1920x1080 is 6x by 4.5x (rows alternate 4 and 5 px).
let crt = q.get('crt') === '1';
const DEBUG = q.get('debug') === '1'; // ?debug=1: frame rate, draw calls, memory, time running

/* ---------- renderer: low-res, integer-scaled ---------- */
const canvas = document.getElementById('view');
const guide = document.getElementById('guide');
const scan = document.getElementById('scan');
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
  if (crt) {
    W = 320; H = 240;
    renderer.setSize(W, H, false);
    const w = Math.round(Math.min(vw, vh * 16 / 9)), h = Math.round(w * 9 / 16); // largest 16:9 area
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    // the safe-area guide is 80% of the picture, stretched with it
    Object.assign(guide.style, { width: Math.round(w * 0.8) + 'px', height: Math.round(h * 0.8) + 'px', aspectRatio: 'auto' });
  } else {
    Object.assign(guide.style, { width: '', height: '', aspectRatio: '' });
    const scale = Math.max(1, Math.floor(Math.min(vw / 320, vh / 240)));
    W = Math.ceil(vw / scale); H = Math.ceil(vh / scale);
    renderer.setSize(W, H, false);
    canvas.style.width = W * scale + 'px';
    canvas.style.height = H * scale + 'px';
  }
  upp = Math.max(FRAME_W / W, FRAME_H / H); // world units per pixel
  setFrustum();
}
/* ---------- burn-in drift: the whole view wanders a few base pixels, slowly, in whole pixels ---------- */
// The frustum shifts by an exact number of render pixels, so the picture moves by whole pixels and nothing shimmers.
// +-3 px across and +-2 px up and down, on two slow incommensurate cycles (7 and 9 minutes): one 1-px move every
// ~20-40 s on average. ?drift=0 (or the test hook) holds it still.
const DRIFT_X = 3, DRIFT_Y = 2, DRIFT_TX = 420, DRIFT_TY = 540;
let villageReady = false, upp = 0.5, driftX = 0, driftY = 0, driftOn = q.get('drift') !== '0';
function setFrustum() {
  camera.left = (-W / 2 + driftX) * upp; camera.right = (W / 2 + driftX) * upp;
  camera.top = (H / 2 + driftY) * upp; camera.bottom = (-H / 2 + driftY) * upp;
  camera.updateProjectionMatrix();
  if (villageReady) village.setViewHalf((camera.right - camera.left) / 2);
}
function drift(seconds) {
  const x = driftOn ? Math.round(DRIFT_X * Math.sin(2 * Math.PI * seconds / DRIFT_TX)) : 0;
  const y = driftOn ? Math.round(DRIFT_Y * Math.sin(2 * Math.PI * seconds / DRIFT_TY + 1)) : 0;
  if (x !== driftX || y !== driftY) { driftX = x; driftY = y; setFrustum(); }
}
addEventListener('resize', resize);
resize();

/* ---------- the village ---------- */
const world = new THREE.Group();
scene.add(world);
const village = buildVillage(world);
villageReady = true; village.setViewHalf(((camera.right - camera.left) / 2));

/* ---------- lights ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x334466, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1), sunOff = new THREE.Vector3();
sun.castShadow = true;
// covers the whole visible ground (no sky: it runs past the top too), widescreen included; ~2.8 texels per unit
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 180, bottom: -180, near: 1, far: 1000 });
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
  const S = 3.5; // far away, so the whole landscape stays inside the shadow frustum
  // the moon stands nearly overhead: full light on the snow, glancing light on walls,
  // so houses stay darker than the snow in black and white
  if (day) sunOff.set((Math.cos(ang) * -60 + 25) * S, (Math.sin(ang) * 70 + 8) * S, 55 * S);
  else sunOff.set(12 * S, 95 * S, 22 * S);
}

/* ---------- the sun's shadow frustum follows the scenery during a trip ---------- */
// The world slides under the fixed camera during a trip. The shadow map is only redrawn every 15 frames, so its
// frustum slides with the world (same shift each frame: the map stays valid, shadows stay glued to what casts
// them, no crawling). Its centre is snapped to a coarse grid of shadow texels in the world, and the map is
// redrawn when the snap changes (the view has moved on) or the sun has moved on. Not on a trip: no shift, the
// frustum sits on the origin as it always did.
const SHADOW_TEXEL = 360 / 1024, SHADOW_STEP = 32 * SHADOW_TEXEL;
const sunDir = new THREE.Vector3(), sunR = new THREE.Vector3(), sunU = new THREE.Vector3(), sunP = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
let anchorA = 0, anchorB = 0, lastWX = 0, lastWZ = 0;
const vOff = village.villageOffset;
scene.add(sun.target);

/* ---------- travel shadows: faded out while the view travels, back once it stands still ---------- */
// While the view glides on a trip, redrawn shadows land on a slightly different texel grid each time and the
// ground's shadows jitter and jump (most of all by day). So as the view sets off they fade out over SHADOW_FADE s,
// and the map is held: no redraws, the frustum (and the sun's direction) frozen, so what is left of them stays glued
// to the scenery while it fades. Once the view stands still the map is redrawn where it now is, and only then do
// they fade back in. Shadow strength is a uniform (sun.shadow.intensity): nothing is switched off, no shader recompiles.
const SHADOW_FADE = 1;
const heldOff = new THREE.Vector3();
let shadowK = 1, shadowHold = false, shadowRedraw = false, shadowDraws = 0;
function fadeShadows(dt) {
  if (village.travelling() || (shadowHold && shadowK > 0)) {   // a short glide: the shadows still go right out before the redraw
    if (!shadowHold) { shadowHold = true; heldOff.copy(sunOff); }
    shadowRedraw = false;
    shadowK = Math.max(0, shadowK - dt / SHADOW_FADE);
  } else if (shadowHold) {   // just stopped: redraw in the right place (placeSun, then the next render), fade in after
    shadowHold = false; shadowRedraw = true; renderer.shadowMap.needsUpdate = true;
  } else if (!shadowRedraw) shadowK = Math.min(1, shadowK + dt / SHADOW_FADE);
  sun.shadow.intensity = shadowK * shadowK * (3 - 2 * shadowK);   // eased at both ends
}

function placeSun() {
  if (shadowHold) sunOff.copy(heldOff);   // held: the sun's direction as the map was drawn (applySky sets it again next step)
  sunDir.copy(sunOff).normalize();
  sunR.crossVectors(WORLD_UP, sunDir).normalize();
  sunU.crossVectors(sunDir, sunR);
  // the view's centre, relative to the village (the only thing casting shadows), so the shadow grid stays aligned to it
  // wherever it stands: the village arriving one loop on gets the same shadow texels as at home
  sunP.set(-world.position.x - vOff.x, 0, -world.position.z - vOff.z);
  let moved = false;
  if (!shadowHold) {   // held: the frustum keeps its old snap and slides with the world
    const a = Math.round(sunP.dot(sunR) / SHADOW_STEP), b = Math.round(sunP.dot(sunU) / SHADOW_STEP);
    if (a !== anchorA || b !== anchorB) { anchorA = a; anchorB = b; moved = true; renderer.shadowMap.needsUpdate = true; }
  }
  sunP.copy(sunR).multiplyScalar(anchorA * SHADOW_STEP).addScaledVector(sunU, anchorB * SHADOW_STEP).add(vOff).add(world.position);
  sun.target.position.copy(sunP);
  sun.position.copy(sunP).add(sunOff);
  if (moved || world.position.x !== lastWX || world.position.z !== lastWZ) { // the world moved: carry the old map's frustum with it
    lastWX = world.position.x; lastWZ = world.position.z;
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); sun.shadow.updateMatrices(sun);
  }
}

/* ---------- falling snow ---------- */
// Flakes live in world space, as (u, v, height): u runs along the screen's x axis (x - z), v across it (x + z).
// During a trip the scenery slides under the camera, and the flakes slide with it at the same rate, wrapping in u
// so the screen stays evenly covered (a flake leaving one side comes back on the other, outside the picture).
// Uniform over a block wider than a 21:9 screen, so the cover is even whatever the shift. The view's position
// is not reset at the end of a trip, so nothing jumps when everything shifts home.
const FLAKES = 1500, TOP = 110, U_SPAN = 480, V_LO = -160, V_SPAN = 600, SQ2 = Math.SQRT2;
const flakePos = new Float32Array(FLAKES * 3);
const flakes = Array.from({ length: FLAKES }, () => ({
  u: (Math.random() - 0.5) * U_SPAN, v: V_LO + Math.random() * V_SPAN, y: Math.random() * TOP,
  vy: 3 + Math.random() * 3, ph: Math.random() * 6.28,
}));
const flakeGeo = new THREE.BufferGeometry();
flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
const flakeMat = new THREE.PointsMaterial({ color: 0xe6eeff, size: 2, sizeAttenuation: false });
const snow = new THREE.Points(flakeGeo, flakeMat);
snow.frustumCulled = false;
scene.add(snow);
let lastViewX = village.viewX();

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
  flakeMat.color.set(0x8f9ccc).lerp(cb.set(0xf0f5ff), 1 - night * 0.5);

  // weather: snow comes and goes
  snowTimer -= dt;
  if (snowTimer <= 0) { snowing = !snowing; snowTimer = snowing ? 50 + Math.random() * 90 : 25 + Math.random() * 50; }
  snowAmount += ((snowing ? 1 : 0) - snowAmount) * Math.min(1, dt * 0.25);
  const live = Math.floor(FLAKES * snowAmount);
  const viewX = village.viewX(), du = -(viewX - lastViewX) * SQ2; // the world's slide, along u
  lastViewX = viewX;
  for (let i = 0; i < FLAKES; i++) {
    const f = flakes[i];
    f.y -= f.vy * dt;
    if (f.y < 0) f.y += TOP;
    if (du !== 0) f.u = ((f.u + du + U_SPAN / 2) % U_SPAN + U_SPAN) % U_SPAN - U_SPAN / 2;
    const x = (f.v + f.u) / 2 + Math.sin(elapsed * 0.8 + f.ph) * 1.2, z = (f.v - f.u) / 2 + Math.cos(elapsed * 0.6 + f.ph) * 1.2;
    flakePos[i * 3] = x;
    flakePos[i * 3 + 1] = f.y;
    flakePos[i * 3 + 2] = z;
  }
  fadeShadows(dt);
  placeSun();
  flakeGeo.setDrawRange(0, live);
  flakeGeo.attributes.position.needsUpdate = true;
}

/* ---------- loop, capped at 30fps ---------- */
let last = performance.now(), frames = 0, paused = false;
function render() {
  // shadows are redrawn every 15 frames, and when placeSun finds the view has moved on (a trip)
  // (none while the view travels: the shadows are faded out and the map is held)
  if (frames++ % SHADOW_EVERY === 0 && !shadowHold) renderer.shadowMap.needsUpdate = true;
  const redraw = renderer.shadowMap.needsUpdate;
  renderer.render(scene, camera);
  if (redraw) { shadowRedraw = false; shadowDraws++; }   // the map is where the view stands: the shadows may fade back in
  if (DEBUG) debugTick();
}

/* ---------- ?debug=1 overlay ---------- */
let debugTick = () => {};
if (DEBUG) {
  const el = document.createElement('pre');
  Object.assign(el.style, { position: 'fixed', left: '8px', top: '8px', margin: 0, padding: '4px 6px', zIndex: 10,
    font: '12px/1.35 ui-monospace,monospace', color: '#e6eeff', background: 'rgba(10,14,30,0.78)', pointerEvents: 'none' });
  document.body.appendChild(el);
  const start = performance.now();
  let n = 0, since = start, calls = 0, peak = 0, tris = 0;
  const hms = ms => { const s = Math.floor(ms / 1000); return [s / 3600, (s / 60) % 60, s % 60].map(v => String(Math.floor(v)).padStart(2, '0')).join(':'); };
  debugTick = () => {
    n++;
    const r = renderer.info.render;
    calls = r.calls; tris = r.triangles; peak = Math.max(peak, r.calls);
    const now = performance.now();
    if (now - since < 1000) return;
    const mem = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB' : 'n/a';
    const m = renderer.info.memory;
    el.textContent = `fps ${(n * 1000 / (now - since)).toFixed(1)}\n` +
      `draw calls ${calls} (with shadow pass ${peak})\ntriangles ${tris}\n` +
      `JS heap ${mem}, geometries ${m.geometries}, textures ${m.textures}\n` +
      `running ${hms(now - start)}, day ${t.toFixed(3)}, train ${village.trainState().state}\n` +
      `drift ${driftX},${driftY} px, deer ${village.deerState().join(' ')}\n` +
      `trip ${(ts => ts.active ? 'on, view at ' + ts.camX + ', chunks ' + ts.chunks.join(' ') : ts.want ? 'requested' : 'off')(village.tripState())}`;
    n = 0; since = now;
  };
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000;
  if (dt < 1 / 31 || paused) return;
  last = now;
  step(Math.min(dt, 0.1));
  drift(now / 1000);
  render();
}
for (let i = 0; i < 90; i++) step(1 / 30); // settle lights before first frame
renderer.compile(scene, camera); // compile every shader now, so none compiles mid-trip
requestAnimationFrame(frame);

/* ---------- controls ---------- */
const actions = {
  fast: () => { fast = !fast; },
  jump: () => { t = t > 0.3 && t < 0.7 ? 0.9 : 0.5; },
  snow: () => { snowing = !snowing; snowTimer = 90; },
  bw: () => { canvas.classList.toggle('bw'); },
  safe: () => { guide.hidden = !guide.hidden; },
  scan: () => { // the CRT overlay (scanlines, vignette, a faint warm tint): a page layer, off by default, the choice kept for the visit where storage allows
    scan.hidden = !scan.hidden;
    try { sessionStorage.setItem('scan', scan.hidden ? '0' : '1'); } catch (e) { /* storage blocked (a sandboxed frame): the choice just isn't kept */ }
  },
  trip: () => { village.requestTrip(); }, // the next train out to the right takes a journey (workshop, seaside and fair in turn)
  sea: () => { village.requestTrip('seaside'); }, // the next train out to the right goes to the seaside
  fair: () => { village.requestTrip('fair'); }, // the next train out to the right goes to the Christmas fair
  crt: () => { // live: no reload, the time of day carries on; the address keeps it for the next reload
    crt = !crt;
    const u = new URL(location.href);
    if (crt) u.searchParams.set('crt', '1'); else u.searchParams.delete('crt');
    history.replaceState(null, '', u.href);
    resize();
  },
  full: () => {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.fullscreenEnabled) el.requestFullscreen?.().catch(() => {}); // an embedding page may not allow it: then F does nothing
  },
};
const keymap = { t: 'fast', n: 'jump', s: 'snow', b: 'bw', o: 'safe', v: 'scan', f: 'full', c: 'crt', j: 'trip', w: 'sea', g: 'fair' };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const a = keymap[e.key.toLowerCase()];
  if (a) { actions[a](); wake(); }
});
document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => actions[b.dataset.act]()));

// the overlay's scanlines are 3 device pixels apart whatever the page zoom or screen density
const scanDp = () => scan.style.setProperty('--dp', (1 / (devicePixelRatio || 1)) + 'px');
scanDp(); addEventListener('resize', scanDp);
try { if (sessionStorage.getItem('scan') === '1') scan.hidden = false; } catch (e) { /* no storage: stays off */ }

// buttons and cursor show on any input and hide after 3 s without it, in every mode (CRT, fullscreen, debug).
// Going idle also drops focus from a clicked button, which would otherwise keep the bar showing.
let idle;
function wake() {
  document.body.classList.add('active');
  clearTimeout(idle);
  idle = setTimeout(() => { document.body.classList.remove('active'); document.activeElement?.blur?.(); }, 3000);
}
for (const ev of ['pointermove', 'pointerdown', 'wheel', 'touchstart']) addEventListener(ev, wake, { passive: true });
wake();

// keep the screen on while it's running, where the browser allows it
// (a frame embedded without permission for it just doesn't ask: no console noise)
const canWake = () => { try { const pp = document.permissionsPolicy || document.featurePolicy; return pp ? pp.allowsFeature('screen-wake-lock') : true; } catch (e) { return false; } };
const keepAwake = () => { try { if (canWake()) navigator.wakeLock?.request('screen').catch(() => {}); } catch (e) { /* refused: carry on */ } };
keepAwake();
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

/* ---------- test hooks (used by the screenshot and soak scripts) ---------- */
window.__village = {
  // hide falling snow and smoke (they are random), so two screenshots can be compared pixel for pixel
  calm: on => { snow.visible = !on; village.calm(on); },
  drift: (on, x = 0, y = 0) => { driftOn = on; if (!on) { driftX = x; driftY = y; setFrustum(); } }, // hold still, or at an offset
  deer: (pose, dir) => village.setDeer(pose, dir),
  trip: kind => village.requestTrip(kind), // 'workshop', 'seaside', 'fair', or none: the next in turn
  beam: a => village.setBeam(a),           // test: hold the lighthouse beam at an angle (radians), or null to let it turn
  hideTrain: on => village.hideTrain(on),  // test: hide the train and its steam, to compare frames with and without it
  // test: put the view at X along the trip's line (hold still first), or count the woods' trees
  view: (X, kind) => { village.setView(X, kind); placeSun(); },
  fairClock: t => village.fairClock(t),
  shadowState: () => ({ k: shadowK, intensity: sun.shadow.intensity, hold: shadowHold, redraw: shadowRedraw, draws: shadowDraws, travelling: village.travelling() }),   // the travel shadow fade
  woodsStats: () => village.woodsStats(),
  flakeU: n => flakes.slice(0, n).map(f => f.u), // the first n flakes' positions along the screen's x axis (world space)
  // render now and return the picture as pixels, for comparing frames
  grab: () => {
    renderer.render(scene, camera);
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
    const x = c.getContext('2d'); x.drawImage(canvas, 0, 0);
    return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data };
  },
  depthNear: n => { camera.near = n; camera.updateProjectionMatrix(); }, // test: shift the depth buffer's quantisation (near plane), to expose surfaces that fight over the same depth
  tripState: () => village.tripState(),
  schedule: () => village.schedule(),
  holdTrain: on => village.holdTrain(on),   // test: freeze the train where it stands
  waterStats: () => village.waterStats(),
  boatState: () => village.boatState(),
  trackProbe: () => village.trackProbe(), trackAudit: () => village.trackAudit(), lineSy: (k, X) => village.lineSy(k, X), villageSy: X => village.villageSy(X), treeCheck: k => village.treeCheck(k),   // test: the track under the loco, the lines, trees near the line
  deerState: () => village.deerState(),
  workshopClock: c => village.workshopClock(c),
  pause: on => { paused = on; }, // stop the clock, so a screenshot shows exactly what set() left
  trainState: () => village.trainState(),
  train: f => village.setTrain(f), // 'halt' parks it at the halt, 'none' hides it, a number 0..1 runs it along the line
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
      // every = 0: step only, no rendering
      if (every && i % every === 0) { a = performance.now(); render(); rMs += performance.now() - a; renders++; }
    }
    return { stepMs: sMs / n, renderMs: renders ? rMs / renders : 0, t };
  },
};
