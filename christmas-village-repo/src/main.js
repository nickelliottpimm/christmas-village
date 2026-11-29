import * as THREE from 'three';

/* ---------- renderer: low-res, integer-scaled ---------- */
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
const TARGET = new THREE.Vector3(0, 7, 0);
camera.position.set(1, 0.8165, 1).normalize().multiplyScalar(200).add(TARGET); // 30° elevation
camera.lookAt(TARGET);

// world units visible in the 4:3 safe frame
const FRAME_W = 80, FRAME_H = FRAME_W * 0.75;
let W = 320, H = 240;
function resize() {
  const vw = Math.max(1, innerWidth), vh = Math.max(1, innerHeight);
  const scale = Math.max(1, Math.floor(Math.min(vw / 320, vh / 240)));
  W = Math.ceil(vw / scale); H = Math.ceil(vh / scale);
  renderer.setSize(W, H, false);
  canvas.style.width = W * scale + 'px';
  canvas.style.height = H * scale + 'px';
  const upp = Math.max(FRAME_W / W, FRAME_H / H); // world units per pixel
  camera.left = -W * upp / 2; camera.right = W * upp / 2;
  camera.top = H * upp / 2; camera.bottom = -H * upp / 2;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ---------- seeded random so the village is the same every visit ---------- */
let seed = 1224;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- voxel mesher: hidden faces removed, baked corner shading ---------- */
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, c) { this.m.set(x + ',' + y + ',' + z, c); }
  del(x, y, z) { this.m.delete(x + ',' + y + ',' + z); }
  has(x, y, z) { return this.m.has(x + ',' + y + ',' + z); }
  box(x0, y0, z0, x1, y1, z1, c) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++)
      this.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c);
  }
  mesh(material) {
    const pos = [], nor = [], col = [], idx = [], color = new THREE.Color();
    for (const [key, hex] of this.m) {
      const [x, y, z] = key.split(',').map(Number);
      for (const f of FACES) {
        const [nx, ny, nz] = f.n;
        if (this.has(x + nx, y + ny, z + nz)) continue;
        color.set(hex);
        const base = pos.length / 3;
        for (const c of f.c) {
          // corner occlusion: look at neighbours in the layer above this face
          const d = [0, 1, 2].filter(i => f.n[i] === 0).map(i => {
            const o = [0, 0, 0]; o[i] = c[i] ? 1 : -1; return o;
          });
          const p = [x + nx, y + ny, z + nz];
          const s1 = this.has(p[0] + d[0][0], p[1] + d[0][1], p[2] + d[0][2]) ? 1 : 0;
          const s2 = this.has(p[0] + d[1][0], p[1] + d[1][1], p[2] + d[1][2]) ? 1 : 0;
          const s3 = this.has(p[0] + d[0][0] + d[1][0], p[1] + d[0][1] + d[1][1], p[2] + d[0][2] + d[1][2]) ? 1 : 0;
          const ao = 1 - 0.13 * Math.min(3, s1 + s2 + s3);
          pos.push(x + c[0], y + c[1], z + c[2]);
          nor.push(nx, ny, nz);
          col.push(color.r * ao, color.g * ao, color.b * ao);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, material || new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/* ---------- palette ---------- */
const C = {
  snow: 0xc9d6ea, snow2: 0xbccbe3, path: 0x8f9bb5, earth: 0x5a4136, earth2: 0x4a352e, rock: 0x55586a,
  stone: 0x8b8a93, stone2: 0x74737f, plaster: 0xe3cfa6, timber: 0x5b3523, timber2: 0x7a4a2c,
  roof: 0x8f2f2c, door: 0x2f5a46, pine: 0x1f4a3c, pine2: 0x2b5c46, trunk: 0x4a2f22,
  iron: 0x23232c, red: 0xb5302f, gold: 0xe0a93a,
};

const world = new THREE.Group();
scene.add(world);

/* ---------- the floating tile ---------- */
const R = 24;
const ground = new Vox();
for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
  ground.set(x, -1, z, rnd() < 0.12 ? C.snow2 : C.snow);
  const edge = x === -R || x === R - 1 || z === -R || z === R - 1;
  if (edge) {
    ground.set(x, -2, z, C.snow2);
    for (let y = -6; y <= -3; y++) ground.set(x, y, z, y < -4 ? (rnd() < 0.3 ? C.rock : C.earth2) : C.earth);
    if (rnd() < 0.5) ground.set(x, -7, z, C.rock);
  }
}
// path from the door to the front edge
for (let z = 6; z < R; z++) for (let x = -2; x <= 1; x++)
  ground.set(x + (z > 15 ? 1 : 0), -1, z, rnd() < 0.2 ? C.snow2 : C.path);
world.add(ground.mesh());

/* ---------- the house ---------- */
const house = new Vox();
const HX = 13, HZ = 7; // half width, half depth
house.box(-HX, 0, -HZ, HX - 1, 3, HZ - 1, () => (rnd() < 0.35 ? C.stone2 : C.stone));
house.box(-HX, 4, -HZ, HX - 1, 11, HZ - 1, C.plaster);
for (const y of [4, 11]) house.box(-HX, y, -HZ, HX - 1, y, HZ - 1, C.timber);
for (const x of [-HX, HX - 1]) for (const z of [-HZ, HZ - 1]) house.box(x, 4, z, x, 11, z, C.timber);
// gables and roof, ridge along x
for (let i = 0; i <= HZ + 1; i++) {
  const y = 12 + i, z0 = -HZ - 2 + i, z1 = HZ + 1 - i;
  if (z0 > z1) break;
  for (const x of [-HX, HX - 1]) for (let z = z0 + 1; z <= z1 - 1; z++)
    house.set(x, y, z, (z === -1 || z === 0) ? C.timber : C.timber2);
  for (let x = -HX - 2; x <= HX + 1; x++) {
    const rim = x === -HX - 2 || x === HX + 1;
    for (const z of [z0, z1]) {
      house.set(x, y, z, rim ? C.timber : C.roof);
      house.set(x, y + 1, z, i === 0 && rnd() < 0.4 ? C.snow2 : C.snow);
    }
  }
}
// chimney
house.box(4, 15, -4, 6, 23, -2, () => (rnd() < 0.3 ? C.stone2 : C.stone));
house.box(4, 24, -4, 6, 24, -2, C.snow);
// door, step, wreath
house.box(-2, 0, HZ - 1, 1, 6, HZ - 1, C.door);
house.box(-3, 0, HZ - 1, -3, 7, HZ - 1, C.timber);
house.box(2, 0, HZ - 1, 2, 7, HZ - 1, C.timber);
house.box(-3, 7, HZ - 1, 2, 7, HZ - 1, C.timber);
house.box(-3, 0, HZ, 2, 0, HZ + 1, C.stone2);
for (const [x, y] of [[-1, 3], [0, 3], [-1, 5], [0, 5], [-2, 4], [1, 4]]) house.set(x, y, HZ, C.pine2);
house.set(0, 3, HZ, C.red);
// snow drifts against the walls
for (let x = -HX - 1; x <= HX; x++) if (x < -3 || x > 2) {
  house.set(x, 0, HZ, C.snow);
  if (rnd() < 0.35) house.set(x, 0, HZ + 1, C.snow);
}
for (let z = -HZ; z <= HZ; z++) house.set(HX, 0, z, C.snow);
world.add(house.mesh());

/* ---------- windows: each has its own switch-on time ---------- */
const windows = [];
const DARK = new THREE.Color(0x27344d), WARM = new THREE.Color(0xffb44a);
function addWindow(x, y, z, w, h, face, delay) {
  const glass = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const frame = new Vox();
  const put = (u, v, out, c) => face === 'front'
    ? frame.set(x + u, y + v, z + out, c)
    : frame.set(x + out, y + v, z - u, c);
  for (let u = -1; u <= w; u++) { put(u, -1, 0, C.timber); put(u, h, 0, C.timber); put(u, -1, 1, C.snow); }
  for (let v = 0; v < h; v++) { put(-1, v, 0, C.timber); put(w, v, 0, C.timber); }
  world.add(frame.mesh());
  // two panes with a one-voxel mullion between them
  const pw = (w - 1) / 2;
  for (const u0 of [0, pw + 1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(pw, h), glass);
    if (face === 'front') pane.position.set(x + u0 + pw / 2, y + h / 2, z + 0.7);
    else { pane.rotation.y = Math.PI / 2; pane.position.set(x + 0.7, y + h / 2, z + 1 - u0 - pw / 2); }
    world.add(pane);
  }
  const mull = new Vox();
  for (let v = 0; v < h; v++) {
    if (face === 'front') mull.set(x + pw, y + v, z, C.timber);
    else mull.set(x, y + v, z - pw, C.timber);
  }
  world.add(mull.mesh());
  windows.push({ glass, delay, level: 0 });
}
addWindow(-10, 5, HZ, 5, 4, 'front', 0.00);
addWindow(5, 5, HZ, 5, 4, 'front', 0.40);
addWindow(HX, 5, 2, 5, 4, 'side', 0.70);
addWindow(HX, 13, 1, 3, 3, 'side', 1.00);

/* ---------- fairy lights under the front eave ---------- */
const FAIRY = [0xff4b3e, 0xffc23d, 0x5ee07a, 0x5aa8ff];
const fairy = [];
for (let x = -HX - 1, i = 0; x <= HX; x += 3, i++) {
  const mat = new THREE.MeshBasicMaterial();
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  m.position.set(x + 0.5, 11.4 - (i % 2) * 0.6, HZ + 2.3);
  world.add(m);
  fairy.push({ mat, color: new THREE.Color(FAIRY[i % 4]), i });
}

/* ---------- pines ---------- */
function pine(px, pz, tiers) {
  const t = new Vox();
  t.box(-1, 0, -1, 0, 2, 0, C.trunk);
  let y = 3;
  for (let k = tiers; k >= 1; k--) {
    for (let step = 0; step < 3; step++) {
      const r = k + 1.6 - step;
      if (r < 0.7) continue;
      for (let x = -8; x <= 7; x++) for (let z = -8; z <= 7; z++) {
        const d = Math.abs(x + 0.5) + Math.abs(z + 0.5) * 1 + Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
        if (d > r * 2) continue;
        const outer = d > r * 2 - 2.4;
        t.set(x, y, z, outer && step === 0 ? (rnd() < 0.7 ? C.snow : C.pine2) : (rnd() < 0.3 ? C.pine2 : C.pine));
      }
      y++;
    }
  }
  t.set(-1, y, -1, C.snow);
  const m = t.mesh();
  m.position.set(px, 0, pz);
  world.add(m);
}
pine(-18, -12, 5); pine(-9, -18, 4); pine(18, -16, 4); pine(-18, 6, 3); pine(7, -18, 3); pine(20, -2, 2);

/* ---------- small things: fence, lamp, snowman ---------- */
const props = new Vox();
for (let x = -22; x <= -5; x += 4) { props.box(x, 0, 20, x, 3, 20, C.timber2); props.set(x, 4, 20, C.snow); }
for (let x = -22; x <= -6; x++) props.set(x, 2, 20, C.timber2);
// snowman
props.box(16, 0, 10, 19, 2, 13, C.snow);
props.box(17, 3, 11, 18, 4, 12, C.snow);
props.box(17, 5, 11, 18, 6, 12, C.snow);
props.box(17, 7, 11, 18, 8, 12, C.iron);
props.box(17, 4, 11, 18, 4, 12, C.red);
props.set(17, 6, 13, C.gold); props.set(17, 5, 13, C.snow);
// lamp post
props.box(-9, 0, 17, -9, 9, 17, C.iron);
props.box(-10, 12, 16, -8, 12, 18, C.iron);
world.add(props.mesh());

const bulbMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
const bulb = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), bulbMat);
bulb.position.set(-8.5, 11, 17.5);
world.add(bulb);

/* ---------- lights ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x334466, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 250 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.6;
scene.add(sun);

const glow = (x, y, z, power, dist) => {
  const l = new THREE.PointLight(0xff9d3c, 0, dist, 1.4);
  l.position.set(x, y, z); l.userData.power = power; scene.add(l); return l;
};
const lampLight = glow(-8.5, 10, 20, 90, 24);
const frontLight = glow(-1, 6, 13, 70, 22);
const sideLight = glow(18, 8, 0, 70, 22);

/* ---------- sky keyframes (t: 0 midnight, 0.5 noon) ---------- */
const KEYS = [
  // t, sky, sun colour, sun power, hemi sky, hemi ground, hemi power
  [0.00, 0x0b1230, 0x8fa8ff, 0.55, 0x6377c0, 0x1c2242, 0.80],
  [0.22, 0x131b40, 0x8fa8ff, 0.45, 0x6377c0, 0x1c2242, 0.80],
  [0.28, 0xd98a8a, 0xffb07a, 1.10, 0xe8c0c8, 0x4a4a70, 1.00],
  [0.36, 0x8fbbe6, 0xfff0dc, 1.80, 0xcfe4ff, 0x6a6f8c, 1.15],
  [0.64, 0x86b0e0, 0xfff0dc, 1.80, 0xcfe4ff, 0x6a6f8c, 1.15],
  [0.72, 0xd9785f, 0xff8f4f, 1.35, 0xd9a0b0, 0x45406a, 0.95],
  [0.78, 0x332a5e, 0x9a90e0, 0.55, 0x7a74b8, 0x262648, 0.85],
  [0.84, 0x0b1230, 0x8fa8ff, 0.55, 0x6377c0, 0x1c2242, 0.80],
  [1.00, 0x0b1230, 0x8fa8ff, 0.55, 0x6377c0, 0x1c2242, 0.80],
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
  sun.position.set(Math.cos(ang) * -60 + 25, Math.sin(ang) * 70 + 8, 55);
}

/* ---------- stars ---------- */
const starGeo = new THREE.BufferGeometry();
{
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld.identity().lookAt(camera.position, TARGET, camera.up), 0);
  const up = new THREE.Vector3().crossVectors(camera.position.clone().sub(TARGET).normalize(), right);
  const back = TARGET.clone().sub(camera.position).normalize().multiplyScalar(120);
  const p = [];
  for (let i = 0; i < 90; i++) {
    const v = TARGET.clone().add(back)
      .addScaledVector(right, (rnd() - 0.5) * 150)
      .addScaledVector(up, rnd() * 55 - 8);
    p.push(v.x, v.y, v.z);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
}
camera.updateMatrixWorld(true);
const starMat = new THREE.PointsMaterial({ color: 0xdfe6ff, size: 2, sizeAttenuation: false, transparent: true });
scene.add(new THREE.Points(starGeo, starMat));

/* ---------- falling snow ---------- */
const FLAKES = 700, TOP = 55;
const flakePos = new Float32Array(FLAKES * 3);
const flakes = Array.from({ length: FLAKES }, () => ({
  x: (Math.random() - 0.5) * 70, y: Math.random() * TOP, z: (Math.random() - 0.5) * 70,
  v: 3 + Math.random() * 3, ph: Math.random() * 6.28,
}));
const flakeGeo = new THREE.BufferGeometry();
flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
const flakeMat = new THREE.PointsMaterial({ color: 0xe6eeff, size: 2, sizeAttenuation: false });
const snow = new THREE.Points(flakeGeo, flakeMat);
snow.frustumCulled = false;
scene.add(snow);

let snowing = true, snowAmount = 0.8, snowTimer = 60;

/* ---------- chimney smoke ---------- */
const smokeGeo = new THREE.BoxGeometry(1, 1, 1);
const puffs = Array.from({ length: 12 }, (_, i) => {
  const m = new THREE.Mesh(smokeGeo, new THREE.MeshLambertMaterial({ color: 0xaab3c8, transparent: true }));
  scene.add(m);
  return { m, age: (i / 12) * 6 };
});

/* ---------- clock ---------- */
const DAY = 360; // seconds per loop
const q = new URLSearchParams(location.search);
let t = q.has('time') ? Number(q.get('time')) % 1 : 0.69; // open just before dusk
let fast = false;
let lampOn = 0, elapsed = 0;

function step(dt) {
  elapsed += dt;
  t = (t + (dt * (fast ? 12 : 1)) / DAY) % 1;
  applySky(t);

  // windows switch on one by one at dusk, off one by one after dawn
  for (const w of windows) {
    const on = t > 0.715 + w.delay * 0.06 || t < 0.265 + w.delay * 0.04;
    w.level += ((on ? 1 : 0) - w.level) * Math.min(1, dt * 5);
    w.glass.color.copy(DARK).lerp(WARM, w.level);
  }
  for (const f of fairy) {
    const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.7 + f.i * 2.1);
    f.mat.color.copy(DARK).lerp(f.color, Math.max(0.25, lampOn * twinkle));
  }
  const lampWanted = t > 0.73 || t < 0.29;
  lampOn += ((lampWanted ? 1 : 0) - lampOn) * Math.min(1, dt * 4);
  bulbMat.color.copy(DARK).lerp(ca.set(0xffd27a), lampOn);
  lampLight.intensity = lampOn * lampLight.userData.power;
  frontLight.intensity = (windows[0].level + windows[1].level) / 2 * frontLight.userData.power;
  sideLight.intensity = windows[2].level * sideLight.userData.power;

  const night = t > 0.78 ? Math.min(1, (t - 0.78) / 0.05) : t < 0.24 ? 1 : Math.max(0, 1 - (t - 0.24) / 0.04);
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

  for (const p of puffs) {
    p.age = (p.age + dt) % 6;
    const a = p.age;
    p.m.position.set(5.5 + a * 0.9 + Math.sin(a * 2) * 0.4, 25.5 + a * 2.1, -2.5 - a * 0.4);
    p.m.scale.setScalar(1 + a * 0.35);
    p.m.material.opacity = Math.min(1, a * 2) * (1 - a / 6) * 0.8;
  }
}

/* ---------- loop, capped at 30fps ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000;
  if (dt < 1 / 31) return;
  last = now;
  step(Math.min(dt, 0.1));
  renderer.render(scene, camera);
}
for (let i = 0; i < 90; i++) step(1 / 30); // settle lights before first frame
requestAnimationFrame(frame);

/* ---------- controls ---------- */
const guide = document.getElementById('guide');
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

window.__village = { set: v => { t = v; for (let i = 0; i < 90; i++) step(1 / 30); t = v; renderer.render(scene, camera); } };
