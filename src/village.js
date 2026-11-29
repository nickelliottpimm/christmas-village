import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Vox, C, rnd, hash } from './vox.js';

/*
  Open-landscape layout (blockout). Scale: zoom 2, 1 voxel = 2 px. The camera is fixed at 30 degrees up and
  45 degrees round, so a one-voxel wall face is only ~1.4 px wide: facade details are at least 2 voxels wide.

  Everything is placed by where it should appear on screen. Screen units: the 4:3 frame is 160 x 120,
  centre 0,0, +sx right, +sy up; the safe area is |sx| <= 64, |sy| <= 48. G(sx, sy) gives the ground point
  that appears there. A screen-horizontal line on the ground is a world diagonal (x - z changes, x + z fixed),
  so the railway runs along one and the train is seen side-on.

    SKY      top ~20%: ground ends at sy 35, edged by a distant treeline (lower behind the church spire)
    LEFT     pine forest, sx < ~-50, running on past the frame edge; deer at its edge; one cabin in a clearing
    MIDDLE   town: church (spire clear against the sky), 4 houses, market square with room round it
    RIGHT    open rural ground: frozen stream, the stable on its own low rise, a lone farmhouse, fences, a few trees
    LOWER    railway edge to edge at sy -37, flat; small halt left of centre; bridge over the stream;
             the road crosses it on the level. Market square stays well above the train.

  Draw calls are kept flat: the ground is one mesh, all other static voxels one mesh, each house one mesh
  (its own night glow), track parts one mesh, and windows, pools, bulbs, smoke, sleepers and each of the
  3 forest tree shapes one instanced mesh each.
*/

// screen <-> world (ground at height y). sy = (y - 7) * 0.866 - (x + z) * 0.3536 ; sx = (x - z) * 0.7071
const K = 0.35355, CY = 0.86603, SXK = 0.70711;
export function G(sx, sy, y = 0) {
  const v = sx / SXK, u = ((y - 7) * CY - sy) / K;
  return [Math.round((u + v) / 2), Math.round((u - v) / 2)];
}
const screenOf = (x, z, y = 0) => [(x - z) * SXK, (y - 7) * CY - (x + z) * K];

const HORIZON = 35, TRACK_SY = -37;
const UT = ((0 - 7) * CY - TRACK_SY) / K; // x + z along the track centre line
const DIR = new THREE.Vector3(1, 0, -1).normalize(), ACROSS = new THREE.Vector3(1, 0, 1).normalize();
// point on the track: `a` along it (equal to screen sx), `c` across it (+ toward the camera), height y
const trackPt = (a, c = 0, y = 0) => new THREE.Vector3(UT / 2, y, UT / 2).addScaledVector(DIR, a).addScaledVector(ACROSS, c);
const HALT_A = -34, CROSSING_A = -12, BRIDGE_A = 26;

const DARK = new THREE.Color(0x27344d), GLASS = new THREE.Color(0x8792ab), WARM = new THREE.Color(0xffb44a), LAMP = new THREE.Color(0xffd27a);
const FAIRY = [0xff4b3e, 0xffc23d, 0x5ee07a, 0x5aa8ff, 0xfff0c8].map(c => new THREE.Color(c));
const CLOCK_DAY = new THREE.Color(0xd9c27a), CLOCK_NIGHT = new THREE.Color(0xfff2c8);
const FAR_TREES = new THREE.Color(0x3c5466), BLACK = new THREE.Color(0x000000);

// polylines in screen units, turned into world points
const toWorld = pts => pts.map(([sx, sy]) => G(sx, sy));
const STREAM = toWorld([[30, 38], [36, 24], [28, 10], [36, -6], [30, -24], [BRIDGE_A, TRACK_SY], [32, -50], [26, -70]]);
const ROAD = toWorld([[-4, 14], [-2, 4], [-10, -16], [-12, -28], [CROSSING_A, TRACK_SY], [-18, -48], [-24, -70]]);
function segDist(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, pz - az - t * dz));
  }
  return best;
}

// stepped glow on the snow (hard edged, no real light needed)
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
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
  mats.forEach((mx, i) => { m.setMatrixAt(i, mx); m.setColorAt(i, DARK); });
  m.count = mats.length;
  m.instanceMatrix.needsUpdate = true;
  m.frustumCulled = false;
  return m;
}

// a box with a flat vertex colour, for merged meshes
function colorBox(w, h, d, color, matrix) {
  const g = new THREE.BoxGeometry(w, h, d);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g.applyMatrix4(matrix);
}

// forest tree shapes: trunk and stepped tiers with snow caps, built from a handful of boxes (few triangles)
function treeGeometry(tiers) {
  const parts = [], M = new THREE.Matrix4();
  parts.push(colorBox(2, 3, 2, C.trunk, M.makeTranslation(0, 1.5, 0)));
  let y = 3;
  for (let k = tiers; k >= 1; k--) {
    const w = 2 * k + 1;
    parts.push(colorBox(w, 3, w, k % 2 ? C.pine : C.pine2, M.makeTranslation(0, y + 1.5, 0)));
    parts.push(colorBox(Math.max(1, w - 2), 1, Math.max(1, w - 2), k === 1 ? C.snow : C.snow2, M.makeTranslation(0, y + 3.5, 0)));
    y += 3;
  }
  return mergeGeometries(parts);
}

export function buildVillage(world) {
  const stat = new Vox(); // all static voxel scenery except the ground
  const winM = [], clockM = [], poolM = [], fairyM = [], fairyD = [], bulbM = [], lampPoolM = [], chimneys = [], houses = [];
  const treeM = [[], [], []]; // instanced forest trees, by shape
  const lampLights = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const local = (parent, x, y, z, ry, sx, sy, rx = 0) =>
    new THREE.Matrix4().multiplyMatrices(parent, M.compose(V.set(x, y, z),
      Q.setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), S.set(sx, sy, 1)));
  const speckle = (a, b) => () => (rnd() < 0.3 ? b : a);
  const groundGlow = (p, w, d, y = 0) => lampPoolM.push(new THREE.Matrix4().compose(V.set(p.x, y + 0.07, p.z), Q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), S.set(w, d, 1)));
  const realLight = (p, power, dist) => {
    const l = new THREE.PointLight(0xffa04a, 0, dist, 1.4);
    l.position.copy(p); l.userData.power = power; world.add(l); lampLights.push(l);
  };

  /* ---------- places, from screen positions ---------- */
  const [PX, PZ] = G(0, -6).map(v => v & ~1);   // market square centre (even, to sit on ground cells)
  const [CHX, CHZ] = G(-6, 18);                 // church (nave centre)
  const [STX, STZ] = G(42, -12);                // stable rise
  const RISES = [[STX, STZ, 15], [...G(66, 4), 12], [...G(-30, 26), 10], [...G(56, -30), 9]];

  /* ---------- ground: one coarse heightfield (2x2x2 voxels), past every screen edge ---------- */
  const CS = 2, top = new Map(), key = (i, j) => i * 4096 + j;
  const colorAt = new Map();
  for (let i = -160; i <= 160; i++) for (let j = -160; j <= 160; j++) {
    const x = i * CS + 1, z = j * CS + 1, u = x + z, v = x - z;
    if (u < -124 || u > 250 || Math.abs(v) > 230) continue; // past the horizon / bottom / sides (21:9 safe)
    let t = -1, col = hash(i, j) < 0.14 ? C.snow2 : C.snow;
    for (const [rx, rz, r] of RISES) {
      const d = Math.hypot(x - rx, z - rz) / r;
      if (d < 1) t = Math.max(t, d < 0.55 ? 1 : 0);
    }
    if (segDist(x, z, ROAD) < 3.6) col = hash(i, j, 3) < 0.2 ? C.snow2 : C.path;
    if (Math.abs(x - PX) < 14 && Math.abs(z - PZ) < 14) {
      const rim = Math.abs(x - PX) > 11 || Math.abs(z - PZ) > 11;
      col = rim ? C.rim : hash(i, j, 7) < 0.18 ? C.snow2 : hash(i, j, 8) < 0.45 ? C.cobble2 : C.cobble;
    }
    if (segDist(x, z, STREAM) < 3.4) { t = -2; col = hash(i, j, 9) < 0.25 ? C.ice2 : C.ice; }
    top.set(key(i, j), t);
    colorAt.set(key(i, j), col);
  }
  const ground = new Vox();
  for (const [k, t] of top) {
    const i = Math.round(k / 4096), j = k - i * 4096;
    let low = t;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) low = Math.min(low, top.get(key(i + a, j + b)) ?? -2);
    for (let y = Math.min(low, t); y <= t; y++) ground.set(i, y, j, y === t ? colorAt.get(k) : C.snow2);
  }
  const groundMesh = ground.mesh();
  groundMesh.scale.setScalar(CS);
  groundMesh.castShadow = false;
  world.add(groundMesh);
  const groundY = (x, z) => ((top.get(key(Math.floor(x / CS), Math.floor(z / CS))) ?? -1) + 1) * CS;

  /* ---------- distant treeline along the horizon: unlit, tinted from the sky ---------- */
  let farMat;
  {
    const tv = new Vox();
    for (let i = -160; i <= 160; i++) for (let j = -160; j <= 160; j++) {
      const x = i * CS + 1, z = j * CS + 1, u = x + z, v = x - z;
      if (u < -132 || u > -122 || Math.abs(v) > 240) continue;
      const sx = v * SXK;
      // irregular tips, lower behind the church so the spire stays clear
      const behindChurch = Math.abs(sx + 6) < 16;
      const tip = behindChurch ? 1 + 2 * hash(i, j, 31) : 2 + 5 * hash(i >> 1, j >> 1, 31) + 2 * Math.sin(sx * 0.07);
      const f = HORIZON + tip;
      const y = 7 + (f + u * K) / CY; // world height whose top appears at screen height f
      const t = Math.round(y / CS);
      for (let k = -2; k <= t; k++) tv.set(i, k, j, 0xe8e8e8);
    }
    farMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const m = tv.mesh(farMat);
    m.scale.setScalar(CS);
    m.castShadow = m.receiveShadow = false;
    world.add(m);
  }

  /* ---------- forest (left) and scattered trees: 3 reused shapes, instanced ---------- */
  const tree = (x, z, shape) => treeM[shape].push(new THREE.Matrix4().makeTranslation(x, groundY(x, z), z));
  // deer stand just outside the forest edge, each in its own patch of open snow so they read as separate shapes
  const DEER = [[-46, -6, 0, { stag: true }], [-38, -16, 3, { graze: true }], [-44, -28, 0, {}]];
  const clear = [[...G(-56, 14), 13], ...DEER.map(([sx, sy]) => [...G(sx, sy), 13])]; // cabin clearing, deer
  for (let i = -60; i <= 40; i++) for (let j = -60; j <= 60; j++) {
    const x = i * 7 + (hash(i, j, 41) - 0.5) * 5, z = j * 7 + (hash(i, j, 42) - 0.5) * 5;
    const [sx, sy] = screenOf(x, z);
    if (sy > HORIZON + 2 || sy < -80 || sx < -170) continue;
    const edge = -52 + 7 * Math.sin(sy * 0.13) + 4 * hash(i, j, 43);
    if (sx > edge) continue;
    if (Math.abs(x + z - UT) < 9) continue;                          // keep the railway clear
    if (clear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) continue;
    if (segDist(x, z, ROAD) < 6) continue;
    tree(x, z, hash(i, j, 44) < 0.35 ? 2 : hash(i, j, 45) < 0.5 ? 1 : 0);
  }
  // a few on the open right and round the town
  for (const [sx, sy, s] of [[58, 26, 1], [72, 18, 0], [50, 8, 0], [76, -14, 2], [60, -22, 0], [20, 28, 1], [-22, 8, 0], [14, -26, 0]]) {
    const [x, z] = G(sx, sy);
    tree(x, z, s);
  }

  /* ---------- houses ---------- */
  function house(s) {
    const { hx, wallH } = s, hz = 5;
    const x0 = -hx, x1 = hx - 1, z0 = -hz, z1 = hz - 1;
    const v = new Vox();
    v.box(x0, 0, z0, x1, 1, z1, speckle(C.stone, C.stone2));
    v.box(x0, 2, z0, x1, wallH - 3, z1, s.wall);
    v.box(x0, wallH - 2, z0, x1, wallH - 1, z1, C.timber);
    for (const [px, pz] of [[x0, z0], [x1 - 1, z0], [x0, z1 - 1], [x1 - 1, z1 - 1]])
      v.box(px, 2, pz, px + 1, wallH - 3, pz + 1, C.timber);
    const dist = z => Math.min(z + hz + 1, hz - z);
    const base = z => wallH + 2 * Math.floor(dist(z) / 2);
    for (let z = -hz - 1; z <= hz; z++) for (let x = -hx - 1; x <= hx; x++) {
      const eave = dist(z) === 0 || x === -hx - 1 || x === hx;
      v.set(x, base(z), z, s.roof);
      v.set(x, base(z) + 1, z, eave ? s.roof : hash(x >> 1, z >> 1, 5) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [x0, x1]) for (let z = z0; z <= z1; z++)
      for (let y = wallH; y < base(z); y++) v.set(x, y, z, s.wall);
    const ch = s.chimney;
    v.box(ch, wallH, -4, ch + 2, wallH + 8, -2, speckle(C.stone, C.stone2));
    v.box(ch, wallH + 9, -4, ch + 2, wallH + 9, -2, C.snow);
    const small = hx < 7;
    const [d0, d1] = small ? [-3, -1] : [-1, 1], dh = 5;
    v.box(d0, 0, z1, d1, dh - 1, z1, C.door);
    v.box(d0 - 1, 0, z1 + 1, d1 + 1, 0, z1 + 2, C.stone2);
    v.box(d0, dh - 3, z1 + 1, d0 + 1, dh - 2, z1 + 1, C.red);
    for (let x = x0 - 1; x <= x1; x += 2)
      if ((x + 1 < d0 - 1 || x > d1 + 1) && hash(x >> 1, s.x, 11) < 0.5) v.box(x, 0, z1 + 1, x + 1, 0, z1 + 2, C.snow);

    const g = new THREE.Matrix4().compose(V.set(s.x, 0, s.z), Q.setFromAxisAngle(UP, s.rot * Math.PI / 2), S.set(1, 1, 1));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    const mesh = v.mesh(mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(g);
    world.add(mesh);

    const wy = wallH - 6, first = winM.length;
    for (const [u0, u1] of small ? [[1, 3]] : [[-5, -3], [2, 4]]) {
      const w = u1 - u0 + 1;
      winM.push(local(g, u0 + w / 2, wy + 1.5, hz + 0.05, 0, w, 3));
      poolM.push(local(g, u0 + w / 2, 0.06, hz + 4.5, 0, w + 5, 9, -Math.PI / 2));
    }
    if (s.rot === 0) winM.push(local(g, hx + 0.05, wy + 1.5, 0.5, Math.PI / 2, 3, 3));
    else winM.push(local(g, -hx - 0.05, wy + 1.5, 0.5, -Math.PI / 2, 3, 3));
    houses.push({ mat, first, count: winM.length - first });
    if (s.fairy) {
      for (let x = x0 + 1, i = 0; x <= x1 - 1; x += 3, i++) {
        fairyM.push(local(g, x + 0.5, wallH - 1.5 - (i % 2) * 0.5, hz + 1, 0, 1, 1));
        fairyD.push(i);
      }
    }
    chimneys.push(new THREE.Vector3(ch + 1.5, wallH + 10.5, -3).applyMatrix4(g));
  }
  // rot 0 faces +z (screen left-down), rot 1 faces +x (screen right-down): each faces into the town
  const at2 = (sx, sy) => { const [x, z] = G(sx, sy); return { x, z }; };
  [
    { ...at2(-30, 4), rot: 1, hx: 7, wall: C.plaster3, roof: C.roofSlate, wallH: 10, chimney: 2, fairy: true },
    { ...at2(-26, 22), rot: 1, hx: 6, wall: C.plaster4, roof: C.roofGreen, wallH: 9, chimney: 1 },
    { ...at2(20, 18), rot: 0, hx: 7, wall: C.plaster, roof: C.roofRed, wallH: 10, chimney: -4, fairy: true },
    { ...at2(12, 30), rot: 0, hx: 6, wall: C.plaster2, roof: C.roofBrown, wallH: 9, chimney: -3 },
    { ...at2(62, 18), rot: 0, hx: 6, wall: C.cream, roof: C.roofRed, wallH: 9, chimney: -2 },      // lone farmhouse, right
    { ...at2(-56, 14), rot: 1, hx: 6, wall: C.timber2, roof: C.roofSlate, wallH: 9, chimney: 0 }, // forest cabin, left
  ].forEach(house);

  /* ---------- church: nave in front, tower and spire behind it ---------- */
  {
    // built in the coordinates of the old layout (nave centre -27,-27), shifted into place
    const dx = CHX + 27, dz = CHZ + 27;
    const sb = (x0, y0, z0, x1, y1, z1, c) => stat.box(x0 + dx, y0, z0 + dz, x1 + dx, y1, z1 + dz, c);
    const ss = (x, y, z, c) => stat.set(x + dx, y, z + dz, c);
    const nx0 = -34, nx1 = -21, nz0 = -32, nz1 = -23, wh = 10, zc = -27;
    sb(nx0, 0, nz0, nx1, 1, nz1, speckle(C.stone2, C.rock));
    sb(nx0, 2, nz0, nx1, wh - 1, nz1, speckle(C.stone, C.stone2));
    for (const [px, pz] of [[nx0, nz0], [nx1 - 1, nz0], [nx0, nz1 - 1], [nx1 - 1, nz1 - 1]]) sb(px, 2, pz, px + 1, wh - 1, pz + 1, C.stone2);
    const hz = 5, dist = lz => Math.min(lz + hz + 1, hz - lz), base = lz => wh + 2 * Math.floor(dist(lz) / 2);
    for (let lz = -hz - 1; lz <= hz; lz++) for (let x = nx0 - 1; x <= nx1 + 1; x++) {
      const eave = dist(lz) === 0 || x === nx0 - 1 || x === nx1 + 1;
      ss(x, base(lz), zc + lz, C.roofSlate);
      ss(x, base(lz) + 1, zc + lz, eave ? C.roofSlate : hash(x >> 1, lz >> 1, 19) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [nx0, nx1]) for (let lz = -hz; lz < hz; lz++) for (let y = wh; y < base(lz); y++) ss(x, y, zc + lz, C.stone);
    sb(nx1, 0, -29, nx1, 5, -27, C.door);
    sb(nx1 + 1, 0, -30, nx1 + 2, 0, -26, C.stone2);
    winM.push(new THREE.Matrix4().compose(V.set(nx1 + 1.05 + dx, 9, -27.5 + dz), Q.setFromAxisAngle(UP, Math.PI / 2), S.set(3, 3, 1)));
    for (const x of [-32, -28, -24]) winM.push(new THREE.Matrix4().makeTranslation(x + 1 + dx, 5.5, nz1 + 1.05 + dz).scale(S.set(2, 5, 1)));
    const tx0 = -34, tx1 = -29, tz0 = -34, tz1 = -29, th = 23;
    sb(tx0, 0, tz0, tx1, th, tz1, speckle(C.stone, C.stone2));
    for (const [px, pz] of [[tx0, tz0], [tx1 - 1, tz0], [tx0, tz1 - 1], [tx1 - 1, tz1 - 1]]) sb(px, 0, pz, px + 1, th, pz + 1, C.stone2);
    sb(-33, 17, tz1, -30, 20, tz1, C.gold); sb(tx1, 17, -33, tx1, 20, -30, C.gold);
    sb(-32, 22, tz1, -31, 23, tz1, C.iron); sb(tx1, 22, -32, tx1, 23, -31, C.iron);
    const face = (x, y, z, ry, w) => new THREE.Matrix4().compose(V.set(x + dx, y, z + dz), Q.setFromAxisAngle(UP, ry), S.set(w, w, 1));
    clockM.push(face(-31, 19, tz1 + 1.05, 0, 4), face(tx1 + 1.05, 19, -31, Math.PI / 2, 4));
    clockM.push(face(-31, 23, tz1 + 1.05, 0, 2), face(tx1 + 1.05, 23, -31, Math.PI / 2, 2));
    sb(tx0 - 1, th + 1, tz0 - 1, tx1 + 1, th + 1, tz1 + 1, C.copper);
    sb(tx0, th + 2, tz0, tx1, th + 3, tz1, C.copper);
    sb(tx0 + 1, th + 4, tz0 + 1, tx1 - 1, th + 6, tz1 - 1, C.copper);
    sb(tx0 + 2, th + 7, tz0 + 2, tx1 - 2, th + 9, tz1 - 2, C.copper);
    sb(tx0 + 2, th + 10, tz0 + 2, tx1 - 2, th + 10, tz1 - 2, C.gold);
    for (const [y, w] of [[th + 2, 0], [th + 4, 1], [th + 7, 2]])
      for (let x = tx0 - 1 + w; x <= tx1 + 1 - w; x++) for (const z of [tz0 - 1 + w, tz1 + 1 - w])
        if (y === th + 2 || hash(x, z, y) < 0.6) { ss(x, y, z, C.snow); ss(z, y, x, C.snow); }
  }

  /* ---------- voxel pine, for the market tree (lights collected from its rim) ---------- */
  function pine(px, pz, tiers, { snow = 0.7, topSnow = true, bulbs = null } = {}) {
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
          stat.set(px + x, y, pz + z, outer && step === 0 ? (rnd() < snow ? C.snow : C.pine2) : (rnd() < 0.3 ? C.pine2 : C.pine));
          if (bulbs && outer && step === 0 && x + z >= -1) bulbs.push([px + x, y, pz + z]);
        }
        y++;
      }
    }
    if (topSnow) stat.set(px - 1, y, pz - 1, C.snow);
    return y;
  }

  // local -> world for small static models. rot 0: front (+z local) faces world +z; each step turns 90 degrees
  const turn = (x, z, rot) => { for (let i = 0; i < rot; i++) { const t = x; x = z; z = -t; } return [x, z]; };
  const model = (cx, cz, rot, y0 = 0) => {
    const put = (x, y, z, c) => { const [wx, wz] = turn(x + 0.5, z + 0.5, rot); stat.set(cx + Math.floor(wx), y + y0, cz + Math.floor(wz), c); };
    const box = (x0, y0_, z0, x1, y1, z1, c) => {
      for (let x = x0; x <= x1; x++) for (let y = y0_; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, typeof c === 'function' ? c(x, y, z) : c);
    };
    const at = (x, y, z) => { const [wx, wz] = turn(x, z, rot); return V.set(cx + wx, y + y0, cz + wz); };
    return { put, box, at };
  };

  /* ---------- lamp posts ---------- */
  function lamp(x, z, real) {
    stat.box(x, 0, z, x + 1, 5, z + 1, C.post);
    stat.box(x, 8, z, x + 1, 8, z + 1, C.post);
    stat.box(x, 9, z, x + 1, 9, z + 1, C.snow);
    bulbM.push(new THREE.Matrix4().makeTranslation(x + 1, 7, z + 1));
    if (real) realLight(new THREE.Vector3(x + 1, 7, z + 1), 120, 30);
    else groundGlow(V.set(x + 1, 0, z + 1), 12, 12);
  }

  /* ---------- Christmas market: big lit tree, 4 stalls, lamps on the left and right corners ---------- */
  {
    const rim = [];
    const ty = pine(PX, PZ, 5, { snow: 0.25, topSnow: false, bulbs: rim });
    rim.forEach(([x, y, z], i) => {
      if (hash(x, z, y) > 0.45) return;
      fairyM.push(new THREE.Matrix4().makeTranslation(x + 0.5, y + 1.5, z + 0.5));
      fairyD.push(i);
    });
    bulbM.push(new THREE.Matrix4().makeTranslation(PX, ty + 1, PZ));
    groundGlow(V.set(PX, 0, PZ), 26, 26);
    realLight(new THREE.Vector3(PX, 9, PZ + 3), 160, 34);

    const AWN = [[C.red, C.cream], [C.roofGreen, C.cream], [C.roofSlate, C.cream], [C.red, C.gold]];
    const GOODS = [C.gold, C.red, C.pine2, C.carriage];
    function stall(cx, cz, rot, n) {
      const { box, put, at } = model(cx, cz, rot);
      box(0, 0, 0, 5, 4, 0, C.timber2);
      box(0, 0, 1, 0, 1, 1, C.timber2); box(5, 0, 1, 5, 1, 1, C.timber2);
      box(0, 0, 2, 1, 4, 3, C.timber); box(4, 0, 2, 5, 4, 3, C.timber);
      box(2, 0, 2, 3, 1, 3, C.timber2);
      box(2, 2, 2, 2, 2, 3, GOODS[n % 4]); box(3, 2, 2, 3, 2, 3, GOODS[(n + 1) % 4]);
      box(-1, 5, -1, 6, 5, 3, C.timber);
      box(-1, 6, -1, 6, 6, 3, (x, y, z) => (hash(x, z, n) < 0.2 ? C.snow2 : C.snow));
      for (let x = -1; x <= 6; x++) { const c = AWN[n][((x + 1) >> 1) % 2]; put(x, 5, 4, c); put(x, 4, 4, c); }
      for (const x of [0.5, 3, 5.5]) {
        const p = at(x, 3.5, 5); fairyM.push(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)); fairyD.push(n * 3 + x * 2);
      }
      groundGlow(at(3, 0, 7), 10, 10);
    }
    stall(PX - 8, PZ - 12, 0, 0); stall(PX + 4, PZ - 12, 0, 1);
    stall(PX - 12, PZ - 2, 1, 2); stall(PX - 12, PZ + 10, 1, 3);
    lamp(PX - 13, PZ + 11, true);  // square's left and right corners on screen: 2 real lights
    lamp(PX + 11, PZ - 13, true);
  }
  // street lamps along the road and at the halt (glow pools, no real light)
  for (const [sx, sy] of [[-7, -16], [-4, 8]]) { const [x, z] = G(sx, sy); lamp(x + 4, z, false); }
  { const p = trackPt(HALT_A + 14, -9); lamp(Math.round(p.x), Math.round(p.z), false); }

  /* ---------- nativity stable on its own low rise ---------- */
  {
    const y0 = groundY(STX, STZ);
    const { box, put, at } = model(STX - 5, STZ - 4, 0, y0);
    const roofY = z => 5 + Math.floor((z + 1) / 2);
    box(0, 0, 0, 9, 4, 0, C.timber2);
    for (const x of [0, 9]) for (let z = 1; z <= 4; z++) box(x, 0, z, x, roofY(z) - 1, z, C.timber2);
    box(0, 0, 5, 1, roofY(5) - 1, 6, C.timber); box(8, 0, 5, 9, roofY(5) - 1, 6, C.timber);
    for (let z = -1; z <= 7; z++) for (let x = -1; x <= 10; x++) {
      put(x, roofY(z), z, C.roofBrown);
      put(x, roofY(z) + 1, z, z === 7 || x < 0 || x > 9 ? C.roofBrown : hash(x, z, 23) < 0.2 ? C.snow2 : C.snow);
    }
    box(1, 0, 1, 8, 0, 6, C.straw);
    box(4, 1, 2, 5, 1, 3, C.timber); box(4, 2, 2, 5, 2, 3, C.straw);
    box(2, 1, 2, 3, 3, 3, C.robe); box(2, 4, 2, 3, 4, 3, C.skin);
    box(6, 1, 2, 7, 4, 3, C.roofBrown); box(6, 5, 2, 7, 5, 3, C.skin);
    const lantern = at(5, 6, 6.5);
    bulbM.push(new THREE.Matrix4().makeTranslation(lantern.x, lantern.y, lantern.z));
    const star = at(5, roofY(7) + 4, 7);
    bulbM.push(new THREE.Matrix4().makeTranslation(star.x, star.y, star.z));
    groundGlow(at(5, 0, 10), 16, 12, y0);
    realLight(at(5, 4, 5).clone(), 90, 22);
  }

  /* ---------- deer at the forest edge: clearly separate ---------- */
  function deer(cx, cz, rot, { graze = false, stag = false } = {}) {
    const { box } = model(cx, cz, rot, groundY(cx, cz));
    box(0, 0, 0, 1, 2, 1, C.deer); box(4, 0, 0, 5, 2, 1, C.deer);
    box(0, 3, 0, 5, 5, 1, C.deer);
    box(-1, 4, 0, -1, 5, 1, C.cream); box(0, 4, 0, 0, 5, 1, C.cream);
    if (graze) { box(6, 1, 0, 7, 4, 1, C.deer); box(7, 0, 0, 8, 1, 1, C.deer2); }
    else {
      box(5, 6, 0, 6, 7, 1, C.deer); box(6, 8, 0, 8, 9, 1, C.deer2);
      if (stag) { box(6, 10, -1, 7, 10, 2, C.deer2); box(6, 11, -1, 7, 11, -1, C.deer2); box(6, 11, 2, 7, 11, 2, C.deer2); }
    }
  }
  for (const [sx, sy, rot, opt] of DEER) { const [x, z] = G(sx, sy); deer(x, z, rot, opt); }

  /* ---------- snowman, in town ---------- */
  function ball(cx, cz, y0, h, r, col) {
    for (let y = 0; y < h; y++) {
      const t = ((y + 0.5) / h) * 2 - 1, rl = r * Math.sqrt(1 - 0.55 * t * t);
      for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let z = Math.floor(cz - r); z <= cz + r; z++)
        if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= rl * rl) stat.set(x, y0 + y, z, col);
    }
  }
  {
    const [gx, gz] = G(-24, -14), cx = gx + 0.5, cz = gz + 0.5, x0 = cx - 1.5, z0 = cz - 1.5;
    ball(cx, cz, 0, 4, 3.6, C.snow); ball(cx, cz, 4, 3, 2.6, C.snow);
    stat.box(x0, 7, z0, x0 + 2, 7, z0 + 2, C.red);
    stat.box(x0, 8, z0, x0 + 2, 10, z0 + 2, C.snow);
    stat.box(x0, 11, z0, x0 + 1, 12, z0 + 1, C.iron);
    stat.set(x0 + 1, 9, z0 + 3, C.carrot); stat.set(x0 + 1, 9, z0 + 4, C.carrot);
    stat.set(x0, 7, z0 + 3, C.red); stat.set(x0, 6, z0 + 3, C.red);
  }

  /* ---------- fences on the open right: 2x2 posts, a rail 2 high ---------- */
  function fence(x0, z0, len, alongX) {
    for (let i = 0; i <= len; i++) {
      const x = alongX ? x0 + i : x0, z = alongX ? z0 : z0 + i, y = groundY(x, z);
      if (i % 5 === 0) stat.box(x, y, z, x + 1, y + 3, z + 1, C.timber);
      else stat.box(x, y + 1, z, x, y + 2, z, C.timber2);
      if (i % 5 === 0) stat.box(x, y + 4, z, x + 1, y + 4, z + 1, C.snow);
    }
  }
  { const [x, z] = G(50, -28); fence(x, z, 30, true); }
  { const [x, z] = G(74, 2); fence(x, z, 25, false); }
  { const [x, z] = G(52, 28); fence(x, z, 20, true); }

  world.add(stat.mesh());

  /* ---------- railway: bed, bridge, halt, crossing (one merged mesh) + sleepers (instanced) ---------- */
  const trackRot = Q.clone().setFromAxisAngle(UP, Math.PI / 4); // local +x along the track
  const along = (a, c, y, w, h, d, color) => colorBox(w, h, d, color, new THREE.Matrix4().compose(trackPt(a, c, y), trackRot, S.set(1, 1, 1)));
  const trackParts = [
    along(0, 0, 0.2, 640, 0.4, 7, C.ballast),                                  // bed, edge to edge and beyond
    along(BRIDGE_A, -4.2, -0.6, 12, 2.6, 1, C.iron), along(BRIDGE_A, 4.2, -0.6, 12, 2.6, 1, C.iron), // bridge girders
    along(BRIDGE_A - 6.5, 0, -0.9, 3, 2.2, 10, C.stone2), along(BRIDGE_A + 6.5, 0, -0.9, 3, 2.2, 10, C.stone2), // abutments
    along(HALT_A, -6.5, 0.6, 30, 1.2, 4, C.stone),                             // platform, behind the track
    along(HALT_A + 4, -8.2, 3.2, 10, 5, 0.8, C.timber2),                       // shelter back wall
    along(HALT_A + 0, -6.8, 2.8, 1.2, 5.6, 1.2, C.timber), along(HALT_A + 8, -6.8, 2.8, 1.2, 5.6, 1.2, C.timber),
    along(HALT_A + 4, -7.4, 6, 12, 0.8, 4.2, C.roofBrown), along(HALT_A + 4, -7.6, 6.7, 11, 0.6, 3.6, C.snow),
    along(CROSSING_A, 0, 0.45, 7, 0.3, 7.4, C.timber2),                        // level crossing planks
  ];
  const trackMesh = new THREE.Mesh(mergeGeometries(trackParts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  trackMesh.receiveShadow = true; trackMesh.castShadow = true;
  world.add(trackMesh);
  const sleeperM = [];
  for (let a = -318; a <= 318; a += 4) if (Math.abs(a - CROSSING_A) > 4) sleeperM.push(new THREE.Matrix4().compose(trackPt(a, 0, 0.5), trackRot, S.set(1, 1, 1)));
  const sleepers = instanced(colorBox(2, 0.4, 6, 0xffffff, new THREE.Matrix4()), new THREE.MeshLambertMaterial({ color: C.timber }), sleeperM);
  sleepers.instanceColor = null; sleepers.receiveShadow = true;
  world.add(sleepers);

  /* ---------- forest meshes ---------- */
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  [3, 4, 5].forEach((tiers, s) => {
    const m = instanced(treeGeometry(tiers), treeMat, treeM[s]);
    m.instanceColor = null; m.castShadow = m.receiveShadow = true;
    world.add(m);
  });

  /* ---------- instanced lights ---------- */
  const poolTex = poolTexture();
  const poolMat = () => new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const windows = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), winM);
  const pools = instanced(new THREE.PlaneGeometry(1, 1), poolMat(), poolM);
  const lampPoolMat = poolMat();
  const lampPools = instanced(new THREE.PlaneGeometry(1, 1), lampPoolMat, lampPoolM);
  lampPools.instanceColor = null;
  const fairy = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), fairyM);
  const bulbMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const bulbs = instanced(new THREE.BoxGeometry(2, 2, 2), bulbMat, bulbM);
  bulbs.instanceColor = null;
  const clock = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), clockM);
  for (const m of [windows, pools, lampPools, fairy, bulbs, clock]) world.add(m);
  const winLevel = new Float32Array(winM.length), winDelay = winLevel.map((_, i) => (i * 0.618) % 1);

  /* ---------- steam train ---------- */
  const loco = new Vox(), locoGlass = new Vox();
  loco.box(-6, 1, -2, 5, 1, 1, C.iron);
  for (const x of [-5, -1, 3]) loco.box(x, 0, -2, x + 1, 0, 1, C.red);
  loco.box(-2, 2, -2, 5, 4, 1, C.loco);
  loco.box(4, 2, -2, 5, 4, 1, C.iron);
  loco.box(-1, 2, -2, -1, 4, 1, C.gold);
  loco.box(3, 5, -1, 4, 7, 0, C.iron);
  loco.box(0, 5, -1, 1, 5, 0, C.gold);
  loco.box(-6, 2, -2, -3, 6, 1, C.loco);
  loco.box(-7, 7, -2, -2, 7, 1, C.iron);
  loco.box(-7, 8, -2, -2, 8, 1, C.snow2);
  for (const z of [-2, 1]) { loco.del(-5, 5, z); loco.del(-4, 5, z); locoGlass.box(-5, 5, z, -4, 5, z, C.gold); }
  locoGlass.box(6, 3, -1, 6, 4, 0, C.gold);
  const car = new Vox(), carGlass = new Vox();
  car.box(-5, 1, -2, 4, 1, 1, C.iron);
  for (const x of [-4, 2]) car.box(x, 0, -2, x + 1, 0, 1, C.iron);
  car.box(-5, 2, -2, 4, 5, 1, C.carriage);
  car.box(-5, 3, -2, 4, 3, 1, C.cream);
  car.box(-5, 6, -2, 4, 6, 1, C.iron);
  car.box(-5, 7, -2, 4, 7, 1, C.snow2);
  for (const x of [-4, -1, 2]) for (const z of [-2, 1]) {
    car.del(x, 4, z); car.del(x + 1, 4, z); car.del(x, 5, z); car.del(x + 1, 5, z);
    carGlass.box(x, 4, z, x + 1, 5, z, C.gold);
  }
  const trainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glassMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const locoMesh = loco.mesh(trainMat), locoGlassMesh = locoGlass.mesh(glassMat);
  const CARS = 3;
  const carMesh = new THREE.InstancedMesh(car.mesh().geometry, trainMat, CARS);
  const carGlassMesh = new THREE.InstancedMesh(carGlass.mesh().geometry, glassMat, CARS);
  const trainParts = [locoMesh, locoGlassMesh, carMesh, carGlassMesh];
  for (const m of trainParts) {
    m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false;
    world.add(m);
  }
  // timetable: arrive from off screen, stop at the halt, leave, quiet gap; sometimes the other way
  const MAXV = 12, ACC = 2.5, DWELL = 9, OFF = 260, OFFS = [0, -12, -23, -34];
  const train = { state: 'gap', timer: 4, dir: 1, a: -OFF, v: 0 };
  const locoChimney = new THREE.Vector3();
  function placeTrain() {
    const vis = train.state !== 'gap';
    for (const m of trainParts) m.visible = vis;
    if (!vis) return;
    Q.setFromAxisAngle(UP, train.dir > 0 ? Math.PI / 4 : Math.PI * 1.25);
    for (let i = 0; i < OFFS.length; i++) {
      M.compose(trackPt(train.a + train.dir * OFFS[i], 0, 0.4), Q, S.set(1, 1, 1));
      if (i === 0) { locoMesh.matrix.copy(M); locoGlassMesh.matrix.copy(M); locoChimney.set(4, 8.5, 0).applyMatrix4(M); }
      else { carMesh.setMatrixAt(i - 1, M); carGlassMesh.setMatrixAt(i - 1, M); }
    }
    carMesh.instanceMatrix.needsUpdate = carGlassMesh.instanceMatrix.needsUpdate = true;
  }
  function runTrain(dt) {
    const T = train;
    if (T.state === 'gap') {
      T.timer -= dt;
      if (T.timer <= 0) { T.dir = Math.random() < 0.7 ? 1 : -1; T.a = -T.dir * OFF; T.v = MAXV; T.state = 'in'; }
    } else if (T.state === 'in') {
      const stopA = HALT_A + T.dir * 17, dist = (stopA - T.a) * T.dir; // loco just past the platform's middle
      T.v = Math.max(0.6, Math.min(MAXV, Math.sqrt(2 * ACC * Math.max(0, dist))));
      T.a += T.dir * Math.min(T.v * dt, Math.max(0, dist));
      if (dist <= 0.01) { T.state = 'dwell'; T.timer = DWELL; T.v = 0; }
    } else if (T.state === 'dwell') {
      T.timer -= dt;
      if (T.timer <= 0) T.state = 'out';
    } else {
      T.v = Math.min(MAXV, T.v + ACC * dt);
      T.a += T.dir * T.v * dt;
      if (T.a * T.dir > OFF + 40) { T.state = 'gap'; T.timer = 20 + Math.random() * 25; }
    }
    placeTrain();
  }
  placeTrain();

  /* ---------- smoke and steam ---------- */
  const PUFFS = 8, STEAM = 10, nHouse = chimneys.length * PUFFS, nPuffs = nHouse + STEAM;
  const puffO = new Float32Array(nPuffs * 3);
  for (let i = 0; i < nHouse; i++) chimneys[(i / PUFFS) | 0].toArray(puffO, i * 3);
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
  const puffLife = i => (i < nHouse ? 6 : 2.5);
  const puffAge = Float32Array.from({ length: nPuffs }, (_, i) => (i < nHouse ? (i % PUFFS) / PUFFS : (i - nHouse) / STEAM) * puffLife(i));

  let lampOn = 0, elapsed = 0;
  const col = new THREE.Color();
  return {
    // test hooks: 'halt' parks the train at the halt; 'none' hides it; a number puts it that far along (0..1) heading right
    setTrain(f) {
      if (f === 'halt') Object.assign(train, { state: 'dwell', timer: 1e9, dir: 1, a: HALT_A + 17 });
      else if (f === 'none') Object.assign(train, { state: 'gap', timer: 1e9 });
      else Object.assign(train, { state: 'out', dir: 1, v: MAXV, a: -OFF + f * 2 * OFF });
      placeTrain();
    },
    trainState: () => ({ ...train }),
    calm(on) { smoke.visible = !on; },
    update(t, dt, sky, night) {
      elapsed += dt;
      farMat.color.copy(sky).lerp(FAR_TREES, 0.5 * (1 - night)).lerp(BLACK, 0.35 * night);
      for (let i = 0; i < winLevel.length; i++) {
        const on = t > 0.715 + winDelay[i] * 0.06 || t < 0.265 + winDelay[i] * 0.04;
        winLevel[i] += ((on ? 1 : 0) - winLevel[i]) * Math.min(1, dt * 5);
        windows.setColorAt(i, col.copy(DARK).lerp(WARM, winLevel[i]));
      }
      windows.instanceColor.needsUpdate = true;
      for (let h = 0, p = 0; h < houses.length; h++) {
        const { mat, first, count } = houses[h];
        let sum = 0;
        for (let i = first; i < first + count; i++) sum += winLevel[i];
        for (let i = first; i < first + count - 1; i++, p++) pools.setColorAt(p, col.setScalar(winLevel[i] * 0.5));
        const avg = sum / count;
        mat.emissive.setRGB(0.035 * avg, 0.02 * avg, 0.008 * avg);
      }
      pools.instanceColor.needsUpdate = true;

      const lampWanted = t > 0.73 || t < 0.29;
      lampOn += ((lampWanted ? 1 : 0) - lampOn) * Math.min(1, dt * 4);
      for (let i = 0; i < fairyD.length; i++) {
        const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.7 + fairyD[i] * 2.1);
        fairy.setColorAt(i, col.copy(DARK).lerp(FAIRY[fairyD[i] % FAIRY.length], Math.max(0.25, lampOn * twinkle)));
      }
      fairy.instanceColor.needsUpdate = true;
      bulbMat.color.copy(GLASS).lerp(LAMP, lampOn);
      lampPoolMat.color.setScalar(lampOn * 0.45);
      for (const l of lampLights) l.intensity = lampOn * l.userData.power;
      for (let i = 0; i < clockM.length; i++)
        clock.setColorAt(i, i < 2 ? col.copy(CLOCK_DAY).lerp(CLOCK_NIGHT, lampOn) : col.copy(DARK).lerp(WARM, lampOn * 0.6));
      clock.instanceColor.needsUpdate = true;
      glassMat.color.copy(DARK).lerp(WARM, lampOn);

      runTrain(dt);

      const trainVisible = train.state !== 'gap';
      for (let i = 0; i < nPuffs; i++) {
        const life = puffLife(i);
        let a = puffAge[i] + dt;
        if (a >= life) { a -= life; if (i >= nHouse) locoChimney.toArray(puffO, i * 3); }
        puffAge[i] = a;
        const k = a / life, rise = i < nHouse ? a * 2.1 : a * 3;
        M.compose(V.set(puffO[i * 3] + a * 0.9 + Math.sin(a * 2) * 0.4, puffO[i * 3 + 1] + rise, puffO[i * 3 + 2] - a * 0.4),
          Q.identity(), S.setScalar(2 + a * (i < nHouse ? 0.5 : 1)));
        smoke.setMatrixAt(i, M);
        puffAlpha.array[i] = i >= nHouse && !trainVisible ? 0 : Math.min(1, k * 12) * (1 - k) * 0.8;
      }
      smoke.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
  };
}
