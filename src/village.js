import * as THREE from 'three';
import { Vox, C, rnd, hash } from './vox.js';

/*
  Scale: zoom 2, 1 voxel = 2 px. The camera is at 45 degrees, so a one-voxel wall face
  is only ~1.4 px wide: facade details (posts, windows, door, wreath) are at least
  2 voxels wide.

  Axes as seen on screen: +x runs to the right and down, +z to the left and down.
  Far corner of the tile (-x,-z) is at the top.

  Layout (x/z in voxels). The whole tile sits inside the 80% safe area at zoom 2.
    TILE    -44..43
    PLAZA   -14..13 both axes. Christmas market, big tree at 0,0. Nothing tall in front of it.
    STREETS -19..-15 along the two back sides of the plaza, out to 35
    HOUSES  two back rows facing the plaza, 4 slots each (HOUSE_SLOTS): 8 houses max
    CHURCH  -35..-21 both axes, the far corner (top centre). Spire up to ~35 high stays in safe area.
    TRACK   ring where max(|x|,|z|) is 37..41: behind the houses at the back, along the
            front edge in front. Never inside the plaza.
    FRONT   x or z 15..35 in front of the plaza: low things only (station, pond, snowman, small trees)

  Draw calls are kept flat as the village grows: all static scenery is one mesh, each
  house is one mesh (it needs its own night glow), and windows, glow pools, fairy
  bulbs, lamp bulbs and smoke are one instanced mesh each.
*/
export const R = 44; // tile is 2R x 2R voxels
export const PLAZA = { x0: -14, x1: 13, z0: -14, z1: 13 };
const STREET = { a: -19, b: -15, end: 35 };

const DARK = new THREE.Color(0x27344d), GLASS = new THREE.Color(0x8792ab), WARM = new THREE.Color(0xffb44a), LAMP = new THREE.Color(0xffd27a);
const FAIRY = [0xff4b3e, 0xffc23d, 0x5ee07a, 0x5aa8ff].map(c => new THREE.Color(c));

// rot 0: back-right row, faces +z.  rot 1: back-left row, faces +x.  `built` ones are in step 1.
const HOUSE_SLOTS = [
  { slot: 'R1', c: -12, rot: 0, hx: 7 },
  { slot: 'R2', c: 3, rot: 0, hx: 7, built: true, wall: C.plaster, roof: C.roofRed, wallH: 10,
    door: [-1, 1], windows: [[-5, -3], [2, 4]], chimney: -4, fairy: true },
  { slot: 'R3', c: 17, rot: 0, hx: 6, built: true, wall: C.plaster2, roof: C.roofBrown, wallH: 9,
    door: [-3, -1], windows: [[1, 3]], chimney: -3 },
  { slot: 'R4', c: 30, rot: 0, hx: 6 },
  { slot: 'L1', c: -12, rot: 1, hx: 7 },
  { slot: 'L2', c: 3, rot: 1, hx: 7, built: true, wall: C.plaster3, roof: C.roofGreen, wallH: 10,
    door: [-1, 1], windows: [[-5, -3], [2, 4]], chimney: 2 },
  { slot: 'L3', c: 17, rot: 1, hx: 6 },
  { slot: 'L4', c: 30, rot: 1, hx: 6 },
];
// stand-ins used by ?plan=1 for slots not built yet
const PLAN_STYLE = [
  { wall: C.plaster2, roof: C.roofRed, wallH: 9 }, { wall: C.plaster, roof: C.roofGreen, wallH: 10 },
  { wall: C.plaster3, roof: C.roofBrown, wallH: 9 },
];

// stepped glow on the snow in front of lit windows (hard edged, no real light needed)
function poolTexture() {
  const n = 16, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5) / 8;
    const a = d < 0.45 ? 1 : d < 0.75 ? 0.55 : d < 1 ? 0.25 : 0;
    data.set([255, 168, 70, Math.round(a * 255)], (y * n + x) * 4);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// one draw call for many copies; per-copy colour; matrices fixed after build
function instanced(geo, mat, mats) {
  const m = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((mx, i) => { m.setMatrixAt(i, mx); m.setColorAt(i, DARK); });
  m.instanceMatrix.needsUpdate = true;
  m.frustumCulled = false;
  return m;
}

export function buildVillage(world, { plan = false } = {}) {
  const stat = new Vox(); // all static scenery: ground, pines, lamp posts, snowman
  const winM = [], winD = [], poolM = [], fairyM = [], fairyD = [], bulbM = [], chimneys = [], houses = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const local = (parent, x, y, z, ry, sx, sy, rx = 0) =>
    new THREE.Matrix4().multiplyMatrices(parent, M.compose(V.set(x, y, z),
      Q.setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), S.set(sx, sy, 1)));

  /* ---------- the floating tile ---------- */
  for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
    // 2x2 patches rather than single speckles, so nothing is thinner than 2 voxels
    stat.set(x, -1, z, hash(x >> 1, z >> 1) < 0.14 ? C.snow2 : C.snow);
    const edge = x === -R || x === R - 1 || z === -R || z === R - 1;
    if (edge) {
      stat.set(x, -2, z, C.snow2);
      for (let y = -6; y <= -3; y++) stat.set(x, y, z, y < -4 ? (rnd() < 0.3 ? C.rock : C.earth2) : C.earth);
      if (rnd() < 0.5) stat.set(x, -7, z, C.rock);
    }
  }
  const paveStreet = (x0, x1, z0, z1) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
      stat.set(x, -1, z, hash(x >> 1, z >> 1, 3) < 0.2 ? C.snow2 : C.path);
  };
  paveStreet(STREET.a, STREET.end, STREET.a, STREET.b);  // along the back-right row
  paveStreet(STREET.a, STREET.b, STREET.a, STREET.end);  // along the back-left row
  // cleared square: stone rim two voxels wide, cobbles inside
  for (let x = PLAZA.x0; x <= PLAZA.x1; x++) for (let z = PLAZA.z0; z <= PLAZA.z1; z++) {
    const rim = x < PLAZA.x0 + 2 || x > PLAZA.x1 - 2 || z < PLAZA.z0 + 2 || z > PLAZA.z1 - 2;
    const h = hash(x >> 1, z >> 1, 7);
    stat.set(x, -1, z, rim ? C.rim : h < 0.18 ? C.snow2 : h < 0.5 ? C.cobble2 : C.cobble);
  }

  /* ---------- houses ---------- */
  function house(s) {
    const { hx, wallH } = s, hz = 5;
    const x0 = -hx, x1 = hx - 1, z0 = -hz, z1 = hz - 1;
    const v = new Vox();
    // stone base 2 high, plaster, dark timber top plate 2 high, timber corner posts 2x2
    v.box(x0, 0, z0, x1, 1, z1, () => (rnd() < 0.35 ? C.stone2 : C.stone));
    v.box(x0, 2, z0, x1, wallH - 3, z1, s.wall);
    v.box(x0, wallH - 2, z0, x1, wallH - 1, z1, C.timber);
    for (const [px, pz] of [[x0, z0], [x1 - 1, z0], [x0, z1 - 1], [x1 - 1, z1 - 1]])
      v.box(px, 2, pz, px + 1, wallH - 3, pz + 1, C.timber);

    // roof, ridge along x: steps 2 high x 2 deep (45 degrees), colour under snow.
    // The eave row is left bare (roof colour on top) so the roof edge reads against the ground snow.
    const dist = z => Math.min(z + hz + 1, hz - z);
    const base = z => wallH + 2 * Math.floor(dist(z) / 2);
    for (let z = -hz - 1; z <= hz; z++) for (let x = -hx - 1; x <= hx; x++) {
      const eave = dist(z) === 0 || x === -hx - 1 || x === hx;
      v.set(x, base(z), z, s.roof);
      v.set(x, base(z) + 1, z, eave ? s.roof : hash(x >> 1, z >> 1, 5) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [x0, x1]) for (let z = z0; z <= z1; z++)
      for (let y = wallH; y < base(z); y++) v.set(x, y, z, s.wall);

    // chimney, 3x3, on the back slope
    const ch = s.chimney ?? -2;
    v.box(ch, wallH, -4, ch + 2, wallH + 8, -2, () => (rnd() < 0.3 ? C.stone2 : C.stone));
    v.box(ch, wallH + 9, -4, ch + 2, wallH + 9, -2, C.snow);

    // door (3 wide), step (2 deep), wreath (2x2, protruding)
    const small = hx < 7; // 12-wide cottages: door left of centre, one front window
    const [d0, d1] = s.door ?? (small ? [-3, -1] : [-1, 1]), dh = 5;
    v.box(d0, 0, z1, d1, dh - 1, z1, C.door);
    v.box(d0 - 1, 0, z1 + 1, d1 + 1, 0, z1 + 2, C.stone2);
    v.box(d0, dh - 3, z1 + 1, d0 + 1, dh - 2, z1 + 1, C.red);

    // snow banked against the walls in 2x2 clumps
    for (let x = x0 - 1; x <= x1; x += 2)
      if ((x + 1 < d0 - 1 || x > d1 + 1) && hash(x >> 1, hx, 11) < 0.5) v.box(x, 0, z1 + 1, x + 1, 0, z1 + 2, C.snow);
    for (let z = z0; z <= z1; z += 2) for (const x of [x0 - 2, x1 + 1])
      if (hash(z >> 1, x, 13) < 0.45) v.box(x, 0, z, x + 1, 0, z + 1, C.snow);

    // place it: rot 0 sits behind the back-right street, rot 1 behind the back-left street
    const g = new THREE.Matrix4().compose(
      s.rot === 0 ? V.set(s.c, 0, STREET.a - hz) : V.set(STREET.a - hz, 0, s.c),
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot * Math.PI / 2), S.set(1, 1, 1));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    const mesh = v.mesh(mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(g);
    world.add(mesh);

    // windows: bare 3x3 panes (frames or mullions would be under 2 px), glow pool on the snow
    const wy = wallH - 6, first = winM.length;
    for (const [u0, u1] of s.windows ?? (small ? [[1, 3]] : [[-5, -3], [2, 4]])) {
      const w = u1 - u0 + 1;
      winM.push(local(g, u0 + w / 2, wy + 1.5, hz + 0.05, 0, w, 3));
      poolM.push(local(g, u0 + w / 2, 0.06, hz + 4.5, 0, w + 5, 9, -Math.PI / 2));
    }
    // gable window on the side the camera sees
    if (s.rot === 0) winM.push(local(g, hx + 0.05, wy + 1.5, 0.5, Math.PI / 2, 3, 3));
    else winM.push(local(g, -hx - 0.05, wy + 1.5, 0.5, -Math.PI / 2, 3, 3));
    houses.push({ mat, first, count: winM.length - first });

    if (s.fairy) { // 1-voxel bulbs (2.8 px across at zoom 2) hung from the front eave
      for (let x = x0 + 1, i = 0; x <= x1 - 1; x += 3, i++) {
        fairyM.push(local(g, x + 0.5, wallH - 1.5 - (i % 2) * 0.5, hz + 1, 0, 1, 1));
        fairyD.push(i);
      }
    }
    chimneys.push(new THREE.Vector3(ch + 1.5, wallH + 10.5, -3).applyMatrix4(g));
  }
  HOUSE_SLOTS.forEach((s, i) => {
    if (s.built) house(s);
    else if (plan) house({ ...s, ...PLAN_STYLE[i % 3] });
  });
  if (plan) { // planning stand-ins: church block with tower, track ring, train cars at the extremes
    stat.box(-35, 0, -35, -22, 11, -22, C.stone2);
    stat.box(-28, 12, -28, -23, 33, -23, C.stone);
    for (let x = -41; x <= 40; x++) for (let z = -41; z <= 40; z++) {
      const m = Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
      if (m > 37.5 && m < 40.5) stat.set(x, -1, z, C.rim);
    }
    for (const [x, z] of [[37, -41], [-41, 37], [37, 37]]) stat.box(x, 0, z, x + 3, 6, z + 3, C.red);
  }

  /* ---------- pines (placeholders until the forest) ---------- */
  function pine(px, pz, tiers) {
    stat.box(px - 1, 0, pz - 1, px, 2, pz, C.trunk);
    let y = 3;
    for (let k = tiers; k >= 1; k--) {
      for (let step = 0; step < 3; step++) {
        const r = k + 1.6 - step;
        if (r < 0.7) continue;
        for (let x = -8; x <= 7; x++) for (let z = -8; z <= 7; z++) {
          const d = Math.abs(x + 0.5) + Math.abs(z + 0.5) + Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
          if (d > r * 2) continue;
          const outer = d > r * 2 - 2.4;
          stat.set(px + x, y, pz + z, outer && step === 0 ? (rnd() < 0.7 ? C.snow : C.pine2) : (rnd() < 0.3 ? C.pine2 : C.pine));
        }
        y++;
      }
    }
    stat.set(px - 1, y, pz - 1, C.snow);
  }
  // front sides only: behind the rows there is no room before the track. Small, so they never hide the plaza.
  pine(5, 32, 3); pine(31, -4, 3); pine(30, 12, 2); pine(17, 31, 2);

  /* ---------- snowman: three balls, red scarf, black hat, carrot nose ---------- */
  function ball(cx, cz, y0, h, r, col) {
    for (let y = 0; y < h; y++) {
      const t = ((y + 0.5) / h) * 2 - 1, rl = r * Math.sqrt(1 - 0.55 * t * t);
      for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let z = Math.floor(cz - r); z <= cz + r; z++)
        if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= rl * rl) stat.set(x, y0 + y, z, col);
    }
  }
  {
    const cx = -11.5, cz = 26.5, x0 = cx - 1.5, z0 = cz - 1.5; // front-left, clear of the plaza and the house rows
    ball(cx, cz, 0, 4, 3.6, C.snow);                       // 7 wide
    ball(cx, cz, 4, 3, 2.6, C.snow);                       // 5 wide
    stat.box(x0, 7, z0, x0 + 2, 7, z0 + 2, C.red);          // scarf
    stat.box(x0, 8, z0, x0 + 2, 9, z0 + 2, C.snow);         // head 3x3
    stat.box(x0, 10, z0, x0 + 2, 12, z0 + 2, C.iron);       // hat, 3 wide so it reads
    stat.set(x0 + 1, 9, z0 + 3, C.carrot);                  // nose, 2 long, on the face the camera sees
    stat.set(x0 + 1, 9, z0 + 4, C.carrot);
    stat.set(x0, 7, z0 + 3, C.red); stat.set(x0, 6, z0 + 3, C.red); // scarf end
  }

  /* ---------- lamp posts: slim 2x2 column, glowing head, small cap ---------- */
  const lampLights = [];
  function lamp(x, z, real) {
    stat.box(x, 0, z, x + 1, 5, z + 1, C.post);
    stat.box(x, 8, z, x + 1, 8, z + 1, C.post);
    stat.box(x, 9, z, x + 1, 9, z + 1, C.snow);
    bulbM.push(new THREE.Matrix4().makeTranslation(x + 1, 7, z + 1));
    if (real) { // real lights are few on purpose: every Lambert pixel pays for each one
      const l = new THREE.PointLight(0xff9d3c, 0, 30, 1.4);
      l.position.set(x + 1, 7, z + 1);
      l.userData.power = 120;
      world.add(l);
      lampLights.push(l);
    }
  }
  lamp(-11, -11, true);
  lamp(10, 10, true);

  world.add(stat.mesh());

  /* ---------- instanced lights: windows, pools, fairy bulbs, lamp bulbs ---------- */
  const windows = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), winM);
  const pools = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: poolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }), poolM);
  const fairy = fairyM.length ? instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), fairyM) : null;
  const bulbMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const bulbs = instanced(new THREE.BoxGeometry(2, 2, 2), bulbMat, bulbM);
  bulbs.instanceColor = null; // one colour for all lamp bulbs
  for (const m of [windows, pools, fairy, bulbs]) if (m) world.add(m);
  const winLevel = new Float32Array(winM.length), winDelay = winLevel.map((_, i) => (i * 0.618) % 1);

  /* ---------- chimney smoke: one instanced mesh, per-puff opacity ---------- */
  const PUFFS = 8, nPuffs = chimneys.length * PUFFS;
  const smokeGeo = new THREE.BoxGeometry(1, 1, 1);
  const puffAlpha = new THREE.InstancedBufferAttribute(new Float32Array(nPuffs), 1);
  smokeGeo.setAttribute('aAlpha', puffAlpha);
  const smokeMat = new THREE.MeshLambertMaterial({ color: 0xaab3c8, transparent: true, depthWrite: false });
  smokeMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlpha;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= vAlpha;\n#include <opaque_fragment>');
  };
  const smoke = new THREE.InstancedMesh(smokeGeo, smokeMat, nPuffs);
  smoke.frustumCulled = false;
  world.add(smoke);
  const puffAge = Float32Array.from({ length: nPuffs }, (_, i) => ((i % PUFFS) / PUFFS) * 6);

  let lampOn = 0, elapsed = 0;
  const col = new THREE.Color();
  return {
    update(t, dt) {
      elapsed += dt;
      // windows switch on one by one at dusk, off one by one after dawn
      for (let i = 0; i < winLevel.length; i++) {
        const on = t > 0.715 + winDelay[i] * 0.06 || t < 0.265 + winDelay[i] * 0.04;
        winLevel[i] += ((on ? 1 : 0) - winLevel[i]) * Math.min(1, dt * 5);
        windows.setColorAt(i, col.copy(DARK).lerp(WARM, winLevel[i]));
      }
      windows.instanceColor.needsUpdate = true;
      // pools follow the front windows (additive, so colour scale = opacity)
      for (let h = 0, p = 0; h < houses.length; h++) {
        const { mat, first, count } = houses[h];
        let sum = 0;
        for (let i = first; i < first + count; i++) sum += winLevel[i];
        for (let i = first; i < first + count - 1; i++, p++) pools.setColorAt(p, col.setScalar(winLevel[i] * 0.5));
        // walls pick up a little of their own windows' warmth (there is no real light per house)
        const avg = sum / count;
        mat.emissive.setRGB(0.035 * avg, 0.02 * avg, 0.008 * avg);
      }
      pools.instanceColor.needsUpdate = true;

      const lampWanted = t > 0.73 || t < 0.29;
      lampOn += ((lampWanted ? 1 : 0) - lampOn) * Math.min(1, dt * 4);
      if (fairy) {
        for (let i = 0; i < fairyD.length; i++) {
          const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.7 + fairyD[i] * 2.1);
          fairy.setColorAt(i, col.copy(DARK).lerp(FAIRY[fairyD[i] % 4], Math.max(0.25, lampOn * twinkle)));
        }
        fairy.instanceColor.needsUpdate = true;
      }
      bulbMat.color.copy(GLASS).lerp(LAMP, lampOn); // pale glass by day, so the head reads apart from the post
      for (const l of lampLights) l.intensity = lampOn * l.userData.power;

      for (let i = 0; i < nPuffs; i++) {
        const a = puffAge[i] = (puffAge[i] + dt) % 6;
        const o = chimneys[(i / PUFFS) | 0];
        M.compose(V.set(o.x + a * 0.9 + Math.sin(a * 2) * 0.4, o.y + a * 2.1, o.z - a * 0.4), Q.identity(), S.setScalar(2 + a * 0.5));
        smoke.setMatrixAt(i, M);
        puffAlpha.array[i] = Math.min(1, a * 2) * (1 - a / 6) * 0.8;
      }
      smoke.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
  };
}
