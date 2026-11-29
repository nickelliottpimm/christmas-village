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
    STREETS -19..-15 along the two back sides of the plaza, out to 34
    HOUSES  6, three per back row, facing the plaza, with 4-voxel gaps (HOUSES below)
    CHURCH  -34..-21, the far corner (top centre). Nave in front, tower behind it, spire top y 33.
            First houses start at -12, so the church stands clear.
    TRACK   rounded square, centreline 39 out from the middle, bed 5 wide: behind the houses
            at the back, along the front edge in front. Never near the plaza.
    FRONT   x or z 15..35 in front of the plaza: low things only. Front left: deer and pines.
            Front right: nativity stable. Front corner: snowman (off the tree's line).
    MARKET  big tree at 0,0 (top y 20: below the church door on screen), 4 stalls on the back edges
            of the square, lamps on the square's left and right corners (on screen)
    HILLS   backdrop ridge outside the tile (x or z -62..-55), low behind the church

  Draw calls are kept flat: all static scenery is one mesh, each house is one mesh (it needs
  its own night glow), and windows, glow pools, bulbs and smoke are one instanced mesh each.
  The train is 4 draw calls and casts no shadow (shadows are only redrawn every 0.5 s).
*/
export const R = 44; // tile is 2R x 2R voxels
export const PLAZA = { x0: -14, x1: 13, z0: -14, z1: 13 };
const STREET = { a: -19, b: -15, end: 34 };

const DARK = new THREE.Color(0x27344d), GLASS = new THREE.Color(0x8792ab), WARM = new THREE.Color(0xffb44a), LAMP = new THREE.Color(0xffd27a);
const FAIRY = [0xff4b3e, 0xffc23d, 0x5ee07a, 0x5aa8ff, 0xfff0c8].map(c => new THREE.Color(c));
const CLOCK_DAY = new THREE.Color(0xd9c27a), CLOCK_NIGHT = new THREE.Color(0xfff2c8), HILL = new THREE.Color(0xeef3fa);

// rot 0: back-right row, faces +z.  rot 1: back-left row, faces +x.  c: centre along the row.
// hx 6 = 12-wide cottage (door left, one window), hx 7 = 14-wide house (door centre, two windows).
const HOUSES = [
  { c: -6, rot: 0, hx: 6, wall: C.plaster2, roof: C.roofBrown, wallH: 9, chimney: -3 },
  { c: 11, rot: 0, hx: 7, wall: C.plaster, roof: C.roofRed, wallH: 10, chimney: -4, fairy: true },
  { c: 28, rot: 0, hx: 6, wall: C.timber2, roof: C.roofSlate, wallH: 9, chimney: 0 },
  { c: -6, rot: 1, hx: 6, wall: C.plaster4, roof: C.roofGreen, wallH: 9, chimney: 1 },
  { c: 11, rot: 1, hx: 7, wall: C.plaster3, roof: C.roofSlate, wallH: 10, chimney: 2, fairy: true },
  { c: 28, rot: 1, hx: 6, wall: C.cream, roof: C.roofRed, wallH: 9, chimney: -2 },
];

// track: rounded square, half-size TR, corner radius TC (centreline)
const TR = 39, TC = 8, STRAIGHT = 2 * (TR - TC), SIDE = STRAIGHT + TC * Math.PI / 2, LOOP = 4 * SIDE;
// point on the centreline at distance s; out = [x, z, dx, dz]
function trackAt(s, out) {
  s = ((s % LOOP) + LOOP) % LOOP;
  const k = Math.floor(s / SIDE), d = s - k * SIDE;
  let x, z, dx, dz;
  if (d < STRAIGHT) { x = -(TR - TC) + d; z = TR; dx = 1; dz = 0; }
  else {
    const a = (d - STRAIGHT) / TC;
    x = TR - TC + TC * Math.sin(a); z = TR - TC + TC * Math.cos(a); dx = Math.cos(a); dz = -Math.sin(a);
  }
  for (let i = 0; i < k; i++) { const tx = x, tdx = dx; x = z; z = -tx; dx = dz; dz = -tdx; } // next side: rotate 90 degrees
  out[0] = x; out[1] = z; out[2] = dx; out[3] = dz;
  return out;
}
// distance from a point to the centreline, and distance along it (for sleepers)
function trackDist(px, pz) {
  const ax = Math.abs(px), az = Math.abs(pz), qx = ax - (TR - TC), qz = az - (TR - TC);
  if (qx > 0 && qz > 0) return [Math.abs(Math.hypot(qx, qz) - TC), Math.atan2(qz, qx) * TC];
  return ax > az ? [Math.abs(ax - TR), pz] : [Math.abs(az - TR), px];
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
  const m = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((mx, i) => { m.setMatrixAt(i, mx); m.setColorAt(i, DARK); });
  m.instanceMatrix.needsUpdate = true;
  m.frustumCulled = false;
  return m;
}

export function buildVillage(world) {
  const stat = new Vox(); // all static scenery: ground, track, church, pines, lamp posts, snowman
  const winM = [], clockM = [], poolM = [], fairyM = [], fairyD = [], bulbM = [], lampPoolM = [], chimneys = [], houses = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const local = (parent, x, y, z, ry, sx, sy, rx = 0) =>
    new THREE.Matrix4().multiplyMatrices(parent, M.compose(V.set(x, y, z),
      Q.setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), S.set(sx, sy, 1)));
  const speckle = (a, b) => () => (rnd() < 0.3 ? b : a);

  /* ---------- the floating tile, streets, square, track bed ---------- */
  for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
    // 2x2 patches rather than single speckles, so nothing is thinner than 2 voxels
    stat.set(x, -1, z, hash(x >> 1, z >> 1) < 0.14 ? C.snow2 : C.snow);
    const edge = x === -R || x === R - 1 || z === -R || z === R - 1;
    if (edge) {
      stat.set(x, -2, z, C.snow2);
      for (let y = -6; y <= -3; y++) stat.set(x, y, z, y < -4 ? (rnd() < 0.3 ? C.rock : C.earth2) : C.earth);
      if (rnd() < 0.5) stat.set(x, -7, z, C.rock);
    }
    // track: gravel bed 5 wide, timber sleepers 2 wide with 2-wide gaps. No rails: they would be 1 voxel.
    const [d, along] = trackDist(x + 0.5, z + 0.5);
    if (d < 2.5) {
      const sleeper = d < 2 && ((Math.floor(along) % 4) + 4) % 4 < 2;
      stat.set(x, -1, z, sleeper ? C.timber : hash(x >> 1, z >> 1, 17) < 0.2 ? C.snow2 : C.ballast);
    }
  }
  const paveStreet = (x0, x1, z0, z1) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
      stat.set(x, -1, z, hash(x >> 1, z >> 1, 3) < 0.2 ? C.snow2 : C.path);
  };
  paveStreet(STREET.a, STREET.end, STREET.a, STREET.b);  // along the back-right row
  paveStreet(STREET.a, STREET.b, STREET.a, STREET.end);  // along the back-left row
  paveStreet(-21, STREET.a - 1, -29, -26);               // church door to the street corner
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
    // stone base 2 high, wall, dark timber top plate 2 high, timber corner posts 2x2
    v.box(x0, 0, z0, x1, 1, z1, speckle(C.stone, C.stone2));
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
    const ch = s.chimney;
    v.box(ch, wallH, -4, ch + 2, wallH + 8, -2, speckle(C.stone, C.stone2));
    v.box(ch, wallH + 9, -4, ch + 2, wallH + 9, -2, C.snow);

    // door (3 wide), step (2 deep), wreath (2x2, protruding)
    const small = hx < 7;
    const [d0, d1] = small ? [-3, -1] : [-1, 1], dh = 5;
    v.box(d0, 0, z1, d1, dh - 1, z1, C.door);
    v.box(d0 - 1, 0, z1 + 1, d1 + 1, 0, z1 + 2, C.stone2);
    v.box(d0, dh - 3, z1 + 1, d0 + 1, dh - 2, z1 + 1, C.red);

    // snow banked against the walls in 2x2 clumps
    for (let x = x0 - 1; x <= x1; x += 2)
      if ((x + 1 < d0 - 1 || x > d1 + 1) && hash(x >> 1, s.c, 11) < 0.5) v.box(x, 0, z1 + 1, x + 1, 0, z1 + 2, C.snow);
    for (let z = z0; z <= z1; z += 2) for (const x of [x0 - 2, x1 + 1])
      if (hash(z >> 1, x + s.c, 13) < 0.45) v.box(x, 0, z, x + 1, 0, z + 1, C.snow);

    // place it: rot 0 sits behind the back-right street, rot 1 behind the back-left street
    const g = new THREE.Matrix4().compose(
      s.rot === 0 ? V.set(s.c, 0, STREET.a - hz) : V.set(STREET.a - hz, 0, s.c),
      Q.setFromAxisAngle(UP, s.rot * Math.PI / 2), S.set(1, 1, 1));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    const mesh = v.mesh(mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(g);
    world.add(mesh);

    // windows: bare 3x3 panes (frames or mullions would be under 2 px), glow pool on the snow
    const wy = wallH - 6, first = winM.length;
    for (const [u0, u1] of small ? [[1, 3]] : [[-5, -3], [2, 4]]) {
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
  HOUSES.forEach(house);
  const houseWindows = winM.length;

  /* ---------- church: nave in front, tower and spire behind it ---------- */
  {
    const nx0 = -34, nx1 = -21, nz0 = -32, nz1 = -23, wh = 10, zc = -27; // nave, ridge along x
    stat.box(nx0, 0, nz0, nx1, 1, nz1, speckle(C.stone2, C.rock));
    stat.box(nx0, 2, nz0, nx1, wh - 1, nz1, speckle(C.stone, C.stone2));
    for (const [px, pz] of [[nx0, nz0], [nx1 - 1, nz0], [nx0, nz1 - 1], [nx1 - 1, nz1 - 1]])
      stat.box(px, 2, pz, px + 1, wh - 1, pz + 1, C.stone2); // corner quoins
    const hz = 5, dist = lz => Math.min(lz + hz + 1, hz - lz), base = lz => wh + 2 * Math.floor(dist(lz) / 2);
    for (let lz = -hz - 1; lz <= hz; lz++) for (let x = nx0 - 1; x <= nx1 + 1; x++) {
      const eave = dist(lz) === 0 || x === nx0 - 1 || x === nx1 + 1;
      stat.set(x, base(lz), zc + lz, C.roofSlate);
      stat.set(x, base(lz) + 1, zc + lz, eave ? C.roofSlate : hash(x >> 1, lz >> 1, 19) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [nx0, nx1]) for (let lz = -hz; lz < hz; lz++)
      for (let y = wh; y < base(lz); y++) stat.set(x, y, zc + lz, C.stone);
    // door on the gable facing the square, with a step; round window above (3x3)
    stat.box(nx1, 0, -29, nx1, 5, -27, C.door);
    stat.box(nx1 + 1, 0, -30, nx1 + 2, 0, -26, C.stone2);
    winM.push(new THREE.Matrix4().compose(V.set(nx1 + 1.05, 9, -27.5), Q.setFromAxisAngle(UP, Math.PI / 2), S.set(3, 3, 1)));
    // tall windows (2x5) along the side the camera sees
    for (const x of [-32, -28, -24]) winM.push(new THREE.Matrix4().makeTranslation(x + 1, 5.5, nz1 + 1.05).scale(S.set(2, 5, 1)));

    // tower 6x6 behind the nave, clock and belfry on the two faces the camera sees.
    // Kept 4 voxels in from the track's back corner so the train clears it.
    const tx0 = -34, tx1 = -29, tz0 = -34, tz1 = -29, th = 23;
    stat.box(tx0, 0, tz0, tx1, th, tz1, speckle(C.stone, C.stone2));
    for (const [px, pz] of [[tx0, tz0], [tx1 - 1, tz0], [tx0, tz1 - 1], [tx1 - 1, tz1 - 1]])
      stat.box(px, 0, pz, px + 1, th, pz + 1, C.stone2);
    // clock face 4x4 (gold by day, lit at night so the tower is easy to find) and belfry openings 2x2,
    // on the two faces the camera sees, above the nave ridge
    stat.box(-33, 17, tz1, -30, 20, tz1, C.gold); stat.box(tx1, 17, -33, tx1, 20, -30, C.gold);
    stat.box(-32, 22, tz1, -31, 23, tz1, C.iron); stat.box(tx1, 22, -32, tx1, 23, -31, C.iron);
    const face = (x, y, z, ry, w) => new THREE.Matrix4().compose(V.set(x, y, z), Q.setFromAxisAngle(UP, ry), S.set(w, w, 1));
    clockM.push(face(-31, 19, tz1 + 1.05, 0, 4), face(tx1 + 1.05, 19, -31, Math.PI / 2, 4));
    clockM.push(face(-31, 23, tz1 + 1.05, 0, 2), face(tx1 + 1.05, 23, -31, Math.PI / 2, 2));
    // stepped spire: 8x8 eave, 6x6, 4x4, 2x2, gold ball. Top at y 33 (safe area limit ~35 here).
    stat.box(tx0 - 1, th + 1, tz0 - 1, tx1 + 1, th + 1, tz1 + 1, C.copper);
    stat.box(tx0, th + 2, tz0, tx1, th + 3, tz1, C.copper);
    stat.box(tx0 + 1, th + 4, tz0 + 1, tx1 - 1, th + 6, tz1 - 1, C.copper);
    stat.box(tx0 + 2, th + 7, tz0 + 2, tx1 - 2, th + 9, tz1 - 2, C.copper);
    stat.box(tx0 + 2, th + 10, tz0 + 2, tx1 - 2, th + 10, tz1 - 2, C.gold);
    for (const [y, w] of [[th + 2, 0], [th + 4, 1], [th + 7, 2]]) // snow on the ledges
      for (let x = tx0 - 1 + w; x <= tx1 + 1 - w; x++) for (const z of [tz0 - 1 + w, tz1 + 1 - w]) {
        if (y === th + 2 || hash(x, z, y) < 0.6) { stat.set(x, y, z, C.snow); stat.set(z, y, x, C.snow); }
      }
  }

  /* ---------- pines (placeholders until the forest) ---------- */
  // snow: share of rim voxels that are snowy. bulbs: collect rim voxels the camera sees, for tree lights.
  function pine(px, pz, tiers, { snow = 0.7, top = true, bulbs = null } = {}) {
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
    if (top) stat.set(px - 1, y, pz - 1, C.snow);
    return y;
  }
  // front sides only, inside the track. Small, so they never hide the plaza.
  pine(-9, 31, 2); pine(23, 32, 2);                   // front left: pines at the ends, deer between (none in front of them)
  pine(32, 6, 2);                                     // front right, beside the stable

  /* ---------- snowman: mostly white. Two balls, head, red scarf, small hat, carrot nose ---------- */
  function ball(cx, cz, y0, h, r, col) {
    for (let y = 0; y < h; y++) {
      const t = ((y + 0.5) / h) * 2 - 1, rl = r * Math.sqrt(1 - 0.55 * t * t);
      for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let z = Math.floor(cz - r); z <= cz + r; z++)
        if ((x + 0.5 - cx) ** 2 + (z + 0.5 - cz) ** 2 <= rl * rl) stat.set(x, y0 + y, z, col);
    }
  }
  {
    const cx = 30.5, cz = 24.5, x0 = cx - 1.5, z0 = cz - 1.5; // front corner, off the tree's line, open snow behind it
    ball(cx, cz, 0, 4, 3.6, C.snow);                       // 7 wide
    ball(cx, cz, 4, 3, 2.6, C.snow);                       // 5 wide
    stat.box(x0, 7, z0, x0 + 2, 7, z0 + 2, C.red);          // scarf
    stat.box(x0, 8, z0, x0 + 2, 10, z0 + 2, C.snow);        // head 3x3x3
    stat.box(x0, 11, z0, x0 + 1, 12, z0 + 1, C.iron);       // hat 2x2x2, set back so the face stays white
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
    } else { // street lamps: a glow pool on the snow instead of a real light
      lampPoolM.push(new THREE.Matrix4().compose(V.set(x + 1, 0.07, z + 1),
        Q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), S.set(12, 12, 1)));
    }
  }
  lamp(-13, 11, true);                      // square, left and right corners on screen: 2 real lights
  lamp(11, -13, true);                      // (clear of the lines to the church door and the tree)
  lamp(1, -19, false); lamp(19, -19, false); // back-right street, in the gaps between houses
  lamp(-19, 1, false); lamp(-19, 19, false); // back-left street
  lamp(-20, -24, false);                      // by the church door

  // local -> world for small static models. rot 0: front (+z local) faces world +z; each step turns 90 degrees:
  // rot 1 faces +x, rot 3 turns a model built along +x to run along +z
  const turn = (x, z, rot) => { for (let i = 0; i < rot; i++) { const t = x; x = z; z = -t; } return [x, z]; };
  const model = (cx, cz, rot) => {
    const put = (x, y, z, c) => { const [wx, wz] = turn(x + 0.5, z + 0.5, rot); stat.set(cx + Math.floor(wx), y, cz + Math.floor(wz), c); };
    const box = (x0, y0, z0, x1, y1, z1, c) => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, typeof c === 'function' ? c(x, y, z) : c);
    };
    const at = (x, y, z) => { const [wx, wz] = turn(x, z, rot); return V.set(cx + wx, y, cz + wz); };
    return { put, box, at };
  };
  const groundGlow = (p, w, d) => lampPoolM.push(new THREE.Matrix4().compose(V.set(p.x, 0.07, p.z), Q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), S.set(w, d, 1)));
  const realLight = (p, power, dist) => {
    const l = new THREE.PointLight(0xffa04a, 0, dist, 1.4);
    l.position.copy(p); l.userData.power = power; world.add(l); lampLights.push(l);
  };

  /* ---------- Christmas market: big lit tree in the middle, 4 stalls on the back edges of the square ---------- */
  {
    // the tree: 5 tiers, light snow, lights on the rim the camera sees, a star on top.
    // Top at y 20: on screen it stays below the church door and far below the spire.
    const rim = [];
    const top = pine(0, 0, 5, { snow: 0.25, top: false, bulbs: rim });
    rim.forEach(([x, y, z], i) => {
      if (hash(x, z, y) > 0.45) return;
      fairyM.push(new THREE.Matrix4().makeTranslation(x + 0.5, y + 1.5, z + 0.5));
      fairyD.push(i);
    });
    bulbM.push(new THREE.Matrix4().makeTranslation(0, top + 1, 0)); // star, 2x2x2, lamp-bright
    groundGlow(V.set(0, 0, 0), 26, 26);
    realLight(new THREE.Vector3(0, 9, 3), 160, 34);                 // real light 3 of 4

    // stalls: 6 wide, 4 deep, front at local z 3; striped awning (2-wide stripes), goods on the counter
    const AWN = [[C.red, C.cream], [C.roofGreen, C.cream], [C.roofSlate, C.cream], [C.red, C.gold]];
    const GOODS = [C.gold, C.red, C.pine2, C.carriage];
    function stall(cx, cz, rot, n) {
      const { box, put, at } = model(cx, cz, rot);
      box(0, 0, 0, 5, 4, 0, C.timber2);                      // back wall
      box(0, 0, 1, 0, 1, 1, C.timber2); box(5, 0, 1, 5, 1, 1, C.timber2);
      box(0, 0, 2, 1, 4, 3, C.timber); box(4, 0, 2, 5, 4, 3, C.timber); // 2x2 posts
      box(2, 0, 2, 3, 1, 3, C.timber2);                      // counter
      box(2, 2, 2, 2, 2, 3, GOODS[n % 4]); box(3, 2, 2, 3, 2, 3, GOODS[(n + 1) % 4]);
      box(-1, 5, -1, 6, 5, 3, C.timber);                     // roof
      box(-1, 6, -1, 6, 6, 3, (x, y, z) => (hash(x, z, n) < 0.2 ? C.snow2 : C.snow));
      for (let x = -1; x <= 6; x++) { const c = AWN[n][((x + 1) >> 1) % 2]; put(x, 5, 4, c); put(x, 4, 4, c); } // awning, 2 high
      for (const x of [0.5, 3, 5.5]) { // string of lights under the awning
        const p = at(x, 3.5, 5); fairyM.push(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)); fairyD.push(n * 3 + x * 2);
      }
      groundGlow(at(3, 0, 7), 10, 10);
    }
    stall(-8, -12, 0, 0); stall(4, -12, 0, 1);   // back-right edge, facing +z
    stall(-12, -2, 1, 2); stall(-12, 10, 1, 3);  // back-left edge, facing +x
  }

  /* ---------- nativity stable, front right: open front facing +z, lantern, star on the ridge ---------- */
  {
    const { box, put, at } = model(19, -8, 0);
    // lean-to, tall at the open front and low at the back, so the camera sees in under the eave
    const roofY = z => 5 + Math.floor((z + 1) / 2);
    box(0, 0, 0, 9, 4, 0, C.timber2);                        // back wall
    for (const x of [0, 9]) for (let z = 1; z <= 4; z++) box(x, 0, z, x, roofY(z) - 1, z, C.timber2); // side walls
    box(0, 0, 5, 1, roofY(5) - 1, 6, C.timber); box(8, 0, 5, 9, roofY(5) - 1, 6, C.timber); // 2x2 front posts
    for (let z = -1; z <= 7; z++) for (let x = -1; x <= 10; x++) {
      put(x, roofY(z), z, C.roofBrown);
      put(x, roofY(z) + 1, z, z === 7 || x < 0 || x > 9 ? C.roofBrown : hash(x, z, 23) < 0.2 ? C.snow2 : C.snow);
    }
    for (let x = 1; x <= 8; x++) for (let z = 1; z <= 6; z++) put(x, -1, z, C.straw); // straw floor
    box(4, 0, 2, 5, 1, 3, C.timber); box(4, 2, 2, 5, 2, 3, C.straw); // manger
    box(2, 0, 2, 3, 3, 3, C.robe); box(2, 4, 2, 3, 4, 3, C.skin);    // Mary
    box(6, 0, 2, 7, 4, 3, C.roofBrown); box(6, 5, 2, 7, 5, 3, C.skin); // Joseph
    const lantern = at(5, 6, 6.5);
    bulbM.push(new THREE.Matrix4().makeTranslation(lantern.x, lantern.y, lantern.z));
    const star = at(5, roofY(7) + 4, 7);
    bulbM.push(new THREE.Matrix4().makeTranslation(star.x, star.y, star.z));
    groundGlow(at(5, 0, 10), 16, 12);
    realLight(at(5, 4, 5).clone(), 90, 22);                   // real light 4 of 4: warm lantern glow
  }

  /* ---------- deer, front left among the pines: dark against the snow ---------- */
  function deer(cx, cz, rot, { graze = false, stag = false } = {}) {
    const { box } = model(cx, cz, rot); // built along +x, 2 wide (z 0..1)
    box(0, 0, 0, 1, 2, 1, C.deer); box(4, 0, 0, 5, 2, 1, C.deer);    // legs, front and back pairs
    box(0, 3, 0, 5, 5, 1, C.deer);                                   // body
    box(-1, 4, 0, -1, 5, 1, C.cream); box(0, 4, 0, 0, 5, 1, C.cream); // pale rump patch, 2x2: breaks up the dark shape
    if (graze) { box(6, 1, 0, 7, 4, 1, C.deer); box(7, 0, 0, 8, 1, 1, C.deer2); } // neck down, head to the snow
    else {
      box(5, 6, 0, 6, 7, 1, C.deer); box(6, 8, 0, 8, 9, 1, C.deer2); // neck up, head
      if (stag) { box(6, 10, -1, 7, 10, 2, C.deer2); box(6, 11, -1, 7, 11, -1, C.deer2); box(6, 11, 2, 7, 11, 2, C.deer2); }
    }
  }
  // a staggered line, each a step further forward, so they overlap little on screen
  deer(-12, 23, 0, { graze: true });
  deer(-1, 26, 0, { stag: true });
  deer(9, 29, 0);

  world.add(stat.mesh());

  /* ---------- instanced lights: windows, pools, fairy bulbs, lamp bulbs ---------- */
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
  bulbs.instanceColor = null; // one colour for all lamp bulbs
  const clock = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), clockM);
  for (const m of [windows, pools, lampPools, fairy, bulbs, clock]) world.add(m);

  /* ---------- hills: a low-contrast backdrop behind the island, outside the tile ---------- */
  // A ridge 8 units thick along the two back sides, just beyond the track (x or z = -62..-55).
  // Its height is worked out from a target outline on screen: low behind the church (straight up from
  // the middle) so the spire stands clear against the sky, rising toward the sides of the frame.
  // Coarse 2x2x2 voxels; unlit, coloured from the sky each frame so they never compete with the village.
  {
    const hv = new Vox(), CS = 2, LOW = 28; // LOW: outline height on screen behind the church (spire starts ~37)
    const outline = sx => {
      let f = LOW;
      for (const [c, w, top] of [[-16, 12, 34], [16, 12, 34], [-36, 20, 45], [36, 20, 45], [-64, 22, 53], [64, 22, 53], [-92, 22, 50], [92, 22, 50]]) {
        const d = Math.abs(sx - c) / w;
        if (d < 1) f = Math.max(f, LOW + (top - LOW) * (0.5 + 0.5 * Math.cos(d * Math.PI)));
      }
      return f;
    };
    // world height whose top appears at screen height f (camera: 30 degrees up, 45 degrees round)
    const heightFor = (x, z, f) => 7 + (f + (x + z) * 0.3536) / 0.866;
    for (let a = -31; a <= -28; a++) for (let b = -27; b <= 60; b++) {
      for (const [i, j] of [[a, b], [b, a]]) { // back-left ridge (along z), back-right ridge (along x)
        if (i > -28 && j > -28) continue;
        const x = i * CS + 1, z = j * CS + 1, sx = (x - z) * 0.7071;
        if (Math.abs(sx) > 100) continue;
        const top = Math.round(heightFor(x, z, outline(sx)) / CS);
        for (let y = -6; y <= top; y++) hv.set(i, y, j, y === top ? 0xf0f0f0 : 0xdcdfe6);
      }
    }
    var hillMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const hm = hv.mesh(hillMat);
    hm.scale.setScalar(CS);
    hm.castShadow = hm.receiveShadow = false;
    world.add(hm);
  }
  const winLevel = new Float32Array(winM.length), winDelay = winLevel.map((_, i) => (i * 0.618) % 1);

  /* ---------- steam train: locomotive and 3 carriages, one instanced mesh for the carriages ---------- */
  // models run along +x, 4 wide (z -2..1), wheels on the ground (y 0)
  const loco = new Vox(), locoGlass = new Vox();
  loco.box(-6, 1, -2, 5, 1, 1, C.iron);                                   // footplate
  for (const x of [-5, -1, 3]) loco.box(x, 0, -2, x + 1, 0, 1, C.red);     // wheels, 2 long
  loco.box(-2, 2, -2, 5, 4, 1, C.loco);                                   // boiler
  loco.box(4, 2, -2, 5, 4, 1, C.iron);                                    // smokebox
  loco.box(-1, 2, -2, -1, 4, 1, C.gold);                                  // brass band
  loco.box(3, 5, -1, 4, 7, 0, C.iron);                                    // chimney 2x2
  loco.box(0, 5, -1, 1, 5, 0, C.gold);                                    // dome
  loco.box(-6, 2, -2, -3, 6, 1, C.loco);                                  // cab
  loco.box(-7, 7, -2, -2, 7, 1, C.iron);                                  // cab roof
  loco.box(-7, 8, -2, -2, 8, 1, C.snow2);
  for (const z of [-2, 1]) { loco.del(-5, 5, z); loco.del(-4, 5, z); locoGlass.box(-5, 5, z, -4, 5, z, C.gold); }
  locoGlass.box(6, 3, -1, 6, 4, 0, C.gold);                               // headlamp 2x2
  const car = new Vox(), carGlass = new Vox();
  car.box(-5, 1, -2, 4, 1, 1, C.iron);
  for (const x of [-4, 2]) car.box(x, 0, -2, x + 1, 0, 1, C.iron);
  car.box(-5, 2, -2, 4, 5, 1, C.carriage);
  car.box(-5, 3, -2, 4, 3, 1, C.cream);                                   // cream band under the windows
  car.box(-5, 6, -2, 4, 6, 1, C.iron);
  car.box(-5, 7, -2, 4, 7, 1, C.snow2);
  for (const x of [-4, -1, 2]) for (const z of [-2, 1]) {
    car.del(x, 4, z); car.del(x + 1, 4, z); car.del(x, 5, z); car.del(x + 1, 5, z);
    carGlass.box(x, 4, z, x + 1, 5, z, C.gold);                           // windows 2x2
  }
  const trainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glassMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const locoMesh = loco.mesh(trainMat), locoGlassMesh = locoGlass.mesh(glassMat);
  const CARS = 3;
  const carMesh = new THREE.InstancedMesh(car.mesh().geometry, trainMat, CARS);
  const carGlassMesh = new THREE.InstancedMesh(carGlass.mesh().geometry, glassMat, CARS);
  for (const m of [locoMesh, locoGlassMesh, carMesh, carGlassMesh]) {
    m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false;
    world.add(m);
  }
  const SPEED = 6; // world units a second: one loop in ~50 s
  let trainS = 0;
  const tr = [0, 0, 0, 0];
  const locoChimney = new THREE.Vector3();
  function placeTrain() {
    // the loco's middle sits at trainS; carriages follow at their own track positions so they bend on corners
    const offs = [0, -12, -23, -34];
    for (let i = 0; i < offs.length; i++) {
      trackAt(trainS + offs[i], tr);
      M.compose(V.set(tr[0], 0, tr[1]), Q.setFromAxisAngle(UP, Math.atan2(-tr[3], tr[2])), S.set(1, 1, 1));
      if (i === 0) {
        locoMesh.matrix.copy(M); locoGlassMesh.matrix.copy(M);
        locoChimney.set(4, 8.5, 0).applyMatrix4(M);
      } else { carMesh.setMatrixAt(i - 1, M); carGlassMesh.setMatrixAt(i - 1, M); }
    }
    carMesh.instanceMatrix.needsUpdate = carGlassMesh.instanceMatrix.needsUpdate = true;
  }
  placeTrain();

  /* ---------- smoke and steam: one instanced mesh, per-puff opacity ---------- */
  const PUFFS = 8, STEAM = 10, nHouse = chimneys.length * PUFFS, nPuffs = nHouse + STEAM;
  const puffO = new Float32Array(nPuffs * 3); // where each puff started
  for (let i = 0; i < nHouse; i++) chimneys[(i / PUFFS) | 0].toArray(puffO, i * 3);
  for (let i = nHouse; i < nPuffs; i++) locoChimney.toArray(puffO, i * 3);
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
  // house smoke lives 6 s; steam lives 2.5 s and is re-emitted from wherever the chimney is
  const puffLife = i => (i < nHouse ? 6 : 2.5);
  const puffAge = Float32Array.from({ length: nPuffs }, (_, i) => (i < nHouse ? (i % PUFFS) / PUFFS : (i - nHouse) / STEAM) * puffLife(i));

  let lampOn = 0, elapsed = 0;
  const col = new THREE.Color();
  return {
    // test hooks: put the train at a fraction of the loop; hide smoke so screenshots are repeatable
    setTrain(f) { trainS = f * LOOP; placeTrain(); },
    calm(on) { smoke.visible = !on; },
    update(t, dt, sky, night) {
      hillMat.color.copy(sky).lerp(HILL, 0.2 - 0.188 * night); // a little lighter than the sky; barely, at night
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
      for (let i = 0; i < fairyD.length; i++) {
        const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.7 + fairyD[i] * 2.1);
        fairy.setColorAt(i, col.copy(DARK).lerp(FAIRY[fairyD[i] % FAIRY.length], Math.max(0.25, lampOn * twinkle)));
      }
      fairy.instanceColor.needsUpdate = true;
      bulbMat.color.copy(GLASS).lerp(LAMP, lampOn); // pale glass by day, so the head reads apart from the post
      lampPoolMat.color.setScalar(lampOn * 0.45);
      for (const l of lampLights) l.intensity = lampOn * l.userData.power;
      for (let i = 0; i < clockM.length; i++) // clock faces lit pale; belfry openings a dim warm glow
        clock.setColorAt(i, i < 2 ? col.copy(CLOCK_DAY).lerp(CLOCK_NIGHT, lampOn) : col.copy(DARK).lerp(WARM, lampOn * 0.6));
      clock.instanceColor.needsUpdate = true;
      glassMat.color.copy(DARK).lerp(WARM, lampOn);

      trainS = (trainS + SPEED * dt) % LOOP;
      placeTrain();

      for (let i = 0; i < nPuffs; i++) {
        const life = puffLife(i);
        let a = puffAge[i] + dt;
        if (a >= life) { a -= life; if (i >= nHouse) locoChimney.toArray(puffO, i * 3); }
        puffAge[i] = a;
        const k = a / life, rise = i < nHouse ? a * 2.1 : a * 3;
        M.compose(V.set(puffO[i * 3] + a * 0.9 + Math.sin(a * 2) * 0.4, puffO[i * 3 + 1] + rise, puffO[i * 3 + 2] - a * 0.4),
          Q.identity(), S.setScalar(2 + a * (i < nHouse ? 0.5 : 1)));
        smoke.setMatrixAt(i, M);
        puffAlpha.array[i] = Math.min(1, k * 12) * (1 - k) * 0.8;
      }
      smoke.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
  };
}
