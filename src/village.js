import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Vox, C, rnd, hash } from './vox.js';

/*
  Open-landscape layout, stage 2. Scale: zoom 2, 1 voxel = 2 px. The camera is fixed at 30 degrees up and
  45 degrees round, so a one-voxel wall face is only ~1.4 px wide: facade details are at least 2 voxels wide.

  Everything is placed by where it should appear on screen. Screen units: the 4:3 frame is 160 x 120,
  centre 0,0, +sx right, +sy up; the safe area is |sx| <= 64, |sy| <= 48. G(sx, sy) gives the ground point
  that appears there. A screen-horizontal line on the ground is a world diagonal (x - z changes, x + z fixed),
  so the railway runs along one and the train is seen side-on.

    NO SKY   snow ground fills the whole screen, past every edge; a few trees across the top
    LEFT     pine forest, thinner with a ragged edge, past the frame edge; deer at its edge; a cabin in an opening
    MIDDLE   town: church (spire against the snow), 4 houses, market square with room round it
    RIGHT    the stable on its own broad rise, a farmhouse, fenced field, a few trees;
             the frozen stream at the right edge of the safe area (sx ~57)
    LOWER    railway edge to edge at sy -37, flat; halt right of centre with a low platform on the near side;
             girder bridge over the stream; level crossing where the road meets it

  Draw calls are kept flat: the ground is one mesh, other static voxels one mesh, the market tree one mesh,
  each house one mesh (its own night glow), track parts one mesh, and windows, glows, bulbs, smoke, sleepers
  and each of the 4 forest tree shapes one instanced mesh each.
*/

// screen <-> world (ground at height y). sy = (y - 7) * 0.866 - (x + z) * 0.3536 ; sx = (x - z) * 0.7071
const K = 0.35355, CY = 0.86603, SXK = 0.70711;
export function G(sx, sy, y = 0) {
  const v = sx / SXK, u = ((y - 7) * CY - sy) / K;
  return [Math.round((u + v) / 2), Math.round((u - v) / 2)];
}
const screenOf = (x, z, y = 0) => [(x - z) * SXK, (y - 7) * CY - (x + z) * K];

// The railway: a shallow S-curve on level ground, given as screen height against screen x. Level and horizontal
// beyond |sx| 100 (it runs on off both screen edges), out of the forest on the left at sy -24, dipping to sy -42
// just right of centre (in front of the market, where the halt is), climbing gently to sy -22 on the right
// and over the stream on the bridge.
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const TRACK_LEFT = -24, TRACK_LOW = -42, TRACK_RIGHT = -22, TRACK_LOW_SX = 4;
const trackSy = sx => sx < TRACK_LOW_SX ? TRACK_LEFT + (TRACK_LOW - TRACK_LEFT) * smooth(-100, TRACK_LOW_SX, sx)
  : TRACK_LOW + (TRACK_RIGHT - TRACK_LOW) * smooth(TRACK_LOW_SX, 100, sx);
const HALT_A = TRACK_LOW_SX, CROSSING_A = -32, BRIDGE_A = 55; // screen x of the halt, the road crossing, the bridge
// TRAVEL TEST: the line runs on to the right for a loop of TRIP_L screen units: woods, a placeholder scene with
// a halt at TRIP_B, more woods, then the village again (at +TRIP_L), arriving from the left. Level in the woods;
// it eases from the right-hand level (-22) to the left-hand level (-24) out of sight in the second woods.
const TRIP_L = 1340, TRIP_B = 670;
const tripSy = X => X <= 120 ? trackSy(X) : X >= TRIP_L - 120 ? trackSy(X - TRIP_L)
  : TRACK_RIGHT + (TRACK_LEFT - TRACK_RIGHT) * smooth(900, 1100, X);
// the centre line in the world, sampled every 1 unit of screen x, with arc length along it
const Gf = (sx, sy) => { const v = sx / SXK, u = (-7 * CY - sy) / K; return [(u + v) / 2, (u - v) / 2]; };
const TRACK_PTS = [], TRACK_S = [];
for (let a = -340, len = 0; a <= TRIP_L + 340; a++) {
  const p = Gf(a, tripSy(a)), q = TRACK_PTS[TRACK_PTS.length - 1];
  if (q) len += Math.hypot(p[0] - q[0], p[1] - q[1]);
  TRACK_PTS.push(p); TRACK_S.push(len);
}
const TRACK_LEN = TRACK_S[TRACK_S.length - 1];
const sAt = a => TRACK_S[Math.round(a) + 340]; // arc length at screen x a
// position and heading at arc length s, offset c across the track (+ toward the camera)
function trackFrame(s, c = 0) {
  s = Math.min(TRACK_LEN, Math.max(0, s));
  let lo = 0, hi = TRACK_S.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TRACK_S[m] <= s) lo = m; else hi = m; }
  const [ax, az] = TRACK_PTS[lo], [bx, bz] = TRACK_PTS[hi], f = (s - TRACK_S[lo]) / (TRACK_S[hi] - TRACK_S[lo] || 1);
  const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l; // tangent; across is (-tz, tx)
  return { x: ax + (bx - ax) * f - tz * c, z: az + (bz - az) * f + tx * c, angle: Math.atan2(-tz, tx), X: lo - 340 + f };
}
const TRACK_LINE = TRACK_PTS.slice(0, 681).filter((_, i) => i % 6 === 0); // the village's part, coarse, for distance tests
const nearTrack = (x, z, m) => segDist(x, z, TRACK_LINE) < m;

const DARK = new THREE.Color(0x27344d), GLASS = new THREE.Color(0x8792ab), WARM = new THREE.Color(0xffb44a), LAMP = new THREE.Color(0xffd27a);
// bulb colours: light tints, so each bulb is bright in black and white too, not just in colour
const FAIRY = [0xff6a5c, 0xffd658, 0x8cf59c, 0x8cc6ff, 0xfff3d4].map(c => new THREE.Color(c));
const CLOCK_DAY = new THREE.Color(0xd9c27a), CLOCK_NIGHT = new THREE.Color(0xfff2c8);
const STABLE_DAY = new THREE.Color(C.timber2), STABLE_NIGHT = new THREE.Color(0xc8702e); // a deep warm glow: enough to silhouette the figures, well below the tree

// polylines in screen units, turned into world points
const toWorld = pts => pts.map(([sx, sy]) => G(sx, sy));
// the stream keeps to the right edge of the safe area (it is ~7 screen units wide): a smooth curve swinging
// sx 51..59, about two gentle bends over the screen height. Phased so it bows away from the farmhouse,
// passes to the right of the stable (never in front of it) and crosses the track at the bridge.
const streamSx = sy => BRIDGE_A + 4 * Math.sin(-(sy - trackSy(BRIDGE_A)) * 0.075); // +-4: far bank stays inside the safe area even at full burn-in drift
const STREAM = toWorld(Array.from({ length: 41 }, (_, i) => { const sy = 80 - i * 4; return [streamSx(sy), sy]; }));
// the road: from the church down past the market, over the level crossing (left of the halt), off the bottom
const ROAD = toWorld([[-4, 14], [-2, 4], [-10, -16], [-22, -24], [CROSSING_A, trackSy(CROSSING_A)], [-38, -55], [-44, -80]]);
function segDist(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, pz - az - t * dz));
  }
  return best;
}

// stepped glow textures (hard edged, no real light needed). shape: 'disc' round pool;
// 'spill' half-disc whose bright edge sits against a wall (last row); 'wall' bright at the top, fading down
function glowTexture(shape) {
  const n = 16, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = shape === 'disc' ? Math.hypot(x - 7.5, y - 7.5) / 8
      : shape === 'spill' ? Math.hypot((x - 7.5) / 8, (n - 0.5 - y) / n)
      : (n - 0.5 - y) / n * 0.95 + Math.abs(x - 7.5) / 40;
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

// Pine snow is patches, not a ring. Each tier's snow sits on its top ring (cells 1 wide, 1 high), broken into runs of
// 2-5 cells (never thinner than 2 units). Every patch carries (r, cover, tier) in the attribute aSnow; the tree
// material hides a patch (collapses it to the instance origin) unless fract(r + seed) < cover * factor, where the seed
// comes from the instance's position, so the same trees get the same snow on every load. Cover is higher near the
// top; the factor is drawn per tree and tier, so some tiers come out nearly bare; r is drawn per patch, so the two
// visible sides never mirror. No two patches overlap or share a plane; each patch's faces are top and three sides
// (no bottom, no face turned to the tree), which keeps the triangle count down.
const tagSnow = (g, r = -1, cover = 0, tier = 0) => {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([r, cover, tier], i * 3);
  g.setAttribute('aSnow', new THREE.BufferAttribute(a, 3));
  return g;
};
const dropFaces = (g, faces) => { // BoxGeometry faces in order: +x, -x, +y, -y, +z, -z (6 indices each)
  const idx = g.index.array, keep = [];
  for (let f = 0; f < 6; f++) if (!faces.includes(f)) for (let i = 0; i < 6; i++) keep.push(idx[f * 6 + i]);
  g.setIndex(keep);
  return g;
};
function treeGeometry(tiers) {
  const parts = [], M = new THREE.Matrix4();
  parts.push(tagSnow(colorBox(2, 3, 2, C.trunk, M.makeTranslation(0, 1.5, 0))));
  let y = 3;
  for (let k = tiers; k >= 1; k--) {
    const w = 2 * k + 1;
    parts.push(tagSnow(colorBox(w, 3, w, k % 2 ? C.pine : C.pine2, M.makeTranslation(0, y + 1.5, 0))));
    if (k === 1) parts.push(tagSnow(colorBox(1, 1, 1, C.snow, M.makeTranslation(0, y + 3.5, 0)))); // the top: always snow
    else {
      const cover = 0.35 + 0.5 * (1 - (k - 1) / (tiers - 1));
      // ring cells: x sides run over z in [-k, k) (corners included); z sides over x in [-k+1, k-1)
      for (let side = 0; side < 4; side++) {
        const onX = side < 2, sign = side % 2 ? -1 : 1, n = onX ? 2 * k : 2 * k - 2, start = onX ? -k : -k + 1;
        let at = 0, run = 0;
        while (at < n) {
          let len = 2 + Math.floor(hash(tiers * 16 + k, side * 8 + run, 91) * 3); // 2..4
          if (n - at - len === 1) len++;
          if (at + len > n) len = n - at;
          const r = hash(tiers * 16 + k, side * 8 + run, 92), a = start + at, o = sign > 0 ? k - 1 : -k;
          const g = onX ? colorBox(1, 1, len, C.snow2, M.makeTranslation(o + 0.5, y + 3.5, a + len / 2))
                        : colorBox(len, 1, 1, C.snow2, M.makeTranslation(a + len / 2, y + 3.5, o + 0.5));
          dropFaces(g, [3, onX ? (sign > 0 ? 1 : 0) : (sign > 0 ? 5 : 4)]);
          parts.push(tagSnow(g, r, cover, k));
          at += len; run++;
        }
      }
    }
    y += 3;
  }
  return mergeGeometries(parts);
}
// the tree material: hides snow patches as described above (instanced meshes only)
function pineSnowMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSnow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
if (aSnow.x >= 0.0) {
  float seed = fract(instanceMatrix[3].x * 0.7548776662 + instanceMatrix[3].z * 0.5698402910);
  float tj = fract(seed * 91.7 * (aSnow.z + 1.3) + aSnow.z * 0.371);
  float fac = tj < 0.22 ? 0.2 : 0.65 + 0.7 * tj;
  if (fract(aSnow.x + seed * 7.31) >= aSnow.y * fac) transformed = vec3(0.0);
}
#endif`);
  };
  m.customProgramCacheKey = () => 'pine-snow-patches';
  return m;
}
// dead trees: dark trunk (2x2) with long, forked, uneven limbs that climb up and out in steps. Every part is at least
// 1 voxel thick (a cube is ~2.8 px across); no snow. A limb is a staircase of boxes: `run` across and `rise` up per step,
// each box 0.5 longer than its stride so neighbours overlap and the limb is solid. A fork leaves a limb part-way up,
// steeper or shallower than it and half a unit to one side, so no two faces share a plane.
function deadGeometry(kind) {
  const parts = [], M = new THREE.Matrix4(), D = C.deadwood, D2 = C.deadwood2;
  const box = (w, h, d, x, y, z = 0, c = D) => parts.push(tagSnow(colorBox(w, h, d, c, M.makeTranslation(x, y + h / 2, z))));
  // axis 'x' or 'z', dir +1/-1, from distance d0 along the axis, height y0; off = sideways offset
  const limb = (axis, dir, d0, y0, n, rise = 1, off = 0, fork = null) => {
    const run = rise === 1 ? 1.5 : 1;
    for (let i = 0; i < n; i++) {
      const c = dir * (d0 + run * i + (run + 0.5) / 2), y = y0 + rise * i;
      if (axis === 'x') box(run + 0.5, 1, 1, c, y, off); else box(1, 1, run + 0.5, off, y, c);
      if (fork && fork[0] === i) limb(axis, dir, d0 + run * i + 0.5, y + 1, fork[1], rise === 1 ? 2 : 1, off + (dir > 0 ? 0.5 : -0.5), null);
    }
  };
  const stem = (h, c = D2, x = 0) => box(2, h, 2, x, 0, 0, c);
  if (kind === 0) {            // tall, bare spruce: limbs alternate down the trunk, the upper ones short
    stem(16); box(1, 6, 1, 0, 16);
    limb('x', 1, 1, 6, 4, 1, 0, [1, 2]); limb('x', -1, 1, 10, 3, 2); limb('z', 1, 1, 8, 3, 1, 0, [1, 2]);
    limb('x', -1, 1, 14, 2); limb('x', 1, 1, 16, 2); limb('z', -1, 1, 12, 2);
  } else if (kind === 1) {     // medium, a jog in the trunk, a broken top
    stem(8); box(2, 5, 2, 0.5, 8, 0, D2); box(1, 2, 1, 1, 13);
    limb('x', -1, 1, 5, 5, 1, 0, [3, 2]); limb('x', 1, 1, 8, 3, 2); limb('z', -1, 1, 10, 2);
  } else if (kind === 2) {     // short, the trunk forks in two at once, one fork longer
    stem(5);
    limb('x', -1, 0, 5, 4, 2, 0, [2, 2]); limb('x', 1, 0, 5, 3, 1, 0, [1, 2]); limb('z', 1, 1, 7, 2);
  } else {                     // tallest and slimmest: a few limbs, a Y at the crown
    stem(20); box(1, 6, 1, 0, 20);
    limb('x', 1, 1, 9, 3, 1, 0, [1, 2]); limb('x', -1, 1, 14, 2); limb('z', 1, 1, 12, 2);
    limb('x', 1, 0, 20, 2, 2); limb('x', -1, 0, 21, 2, 2);
  }
  return mergeGeometries(parts);
}
const TREE_TIERS = [3, 4, 5, 6], TREE_H = TREE_TIERS.map(t => 4 + 3 * t); // shapes and their heights

export function buildVillage(world) {
  // world: the root, slid sideways to follow a trip. village: everything of the village (moved ahead by TRIP_L
  // while out of sight, for the arrival). travel: the train, smoke, and the trip's chunks and ground.
  const village = new THREE.Group(), travel = new THREE.Group();
  world.add(village, travel);
  const stat = new Vox(); // static voxel scenery except the ground and the market tree
  const winM = [], spillM = [], poolM = [], fairyM = [], fairyD = [], bulbM = [], lampPoolM = [], chimneys = [], houses = [];
  const glowM = [], glowKind = []; // flat lit faces: 0 clock face, 1 belfry, 2 stable back wall
  const treeM = TREE_TIERS.map(() => []);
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
    l.position.copy(p); l.userData.power = power; village.add(l); lampLights.push(l);
  };

  /* ---------- places, from screen positions ---------- */
  const [PX, PZ] = G(0, -6).map(v => v & ~1);   // market square centre (even, to sit on ground cells)
  const [CHX, CHZ] = G(-6, 18);                 // church (nave centre)
  const [STX, STZ] = G(34, -10);                // stable, on its rise
  const CABIN = [-52, 14];                      // forest cabin (screen)
  const [PDX, PDZ] = G(12, -55);                // small frozen pond, in the quiet foreground below the halt
  // deer at the forest edge, above the track (bases at sy >= -20), well apart from each other and the houses
  const DEER = [[-48, -1, 0, { stag: true }], [-37, -14, 0, { graze: true }], [-54, -13, 2, {}]]; // all well above the track, inside the safe area even at full drift
  // broad, gentle rises: [x, z, radius, height]; flat on top over the inner 45%
  const RISES = [[STX, STZ, 24, 4], [...G(24, 46), 26, 3], [...G(-34, 44), 22, 3], [...G(26, -58), 24, 3]];

  /* ---------- ground: one heightfield of 2x1x2 voxels, past every screen edge (no sky) ---------- */
  const CS = 2, top = new Map(), colorAt = new Map(), key = (i, j) => i * 4096 + j;
  for (let i = -120; i <= 130; i++) for (let j = -120; j <= 130; j++) {
    const x = i * CS + 1, z = j * CS + 1, u = x + z, v = x - z;
    if (u < -210 || u > 260 || Math.abs(v) > 240) continue; // past the top, bottom and sides (21:9 safe)
    let t = -1, col = hash(i, j) < 0.14 ? C.snow2 : C.snow;
    if (!nearTrack(x, z, 9)) for (const [rx, rz, r, h] of RISES) {
      const d = Math.hypot(x - rx, z - rz) / r;
      if (d < 1) t = Math.max(t, -1 + Math.round(h * (d < 0.45 ? 1 : 0.5 + 0.5 * Math.cos((d - 0.45) / 0.55 * Math.PI))));
    }
    if (segDist(x, z, ROAD) < 3.6) col = hash(i, j, 3) < 0.2 ? C.snow2 : C.path;
    if (Math.abs(x - PX) < 14 && Math.abs(z - PZ) < 14) {
      const rim = Math.abs(x - PX) > 11 || Math.abs(z - PZ) > 11;
      col = rim ? C.rim : hash(i, j, 7) < 0.18 ? C.snow2 : hash(i, j, 8) < 0.45 ? C.cobble2 : C.cobble;
    }
    if (segDist(x, z, STREAM) < 5) { t = -4; col = hash(i, j, 9) < 0.25 ? C.ice2 : C.ice; } // 10 wide, 3 deep
    { // pond: a clear oval of light ice with a darker rim, so its edge reads; 1 deep
      const d = Math.hypot((x - PDX) * 0.8, (z - PDZ) * 0.8);
      if (d < 7) { t = -2; col = d > 5.2 ? C.ice : C.pond; }
    }
    top.set(key(i, j), t);
    colorAt.set(key(i, j), col);
  }
  const ground = new Vox();
  for (const [k, t] of top) {
    const i = Math.round(k / 4096), j = k - i * 4096, col = colorAt.get(k);
    let low = t;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) low = Math.min(low, top.get(key(i + a, j + b)) ?? -4);
    // sides take the top's colour, so rises have no outline; only the stream banks show
    for (let y = Math.min(low, t); y <= t; y++) ground.set(i, y, j, y === t || t >= -1 ? col : C.snow2);
  }
  const groundMesh = ground.mesh(undefined, { ao: 0.04, lift: 3 }); // steps shade almost like flat snow
  groundMesh.scale.set(CS, 1, CS);
  groundMesh.castShadow = false;
  village.add(groundMesh);
  const groundY = (x, z) => (top.get(key(Math.floor(x / CS), Math.floor(z / CS))) ?? -1) + 1;
  const blocked = (x, z, m = 0) => segDist(x, z, ROAD) < 4 + m || segDist(x, z, STREAM) < 6 + m || nearTrack(x, z, 5 + m);

  /* ---------- trees: thinner forest with a ragged edge, a few across the top; 4 reused shapes ---------- */
  const tree = (x, z, shape) => treeM[shape].push(new THREE.Matrix4().makeRotationY(Math.floor(hash(Math.floor(x * 8), Math.floor(z * 8), 48) * 4) * Math.PI / 2).setPosition(x, groundY(x, z), z)); // turned in 90 degree steps by position
  // keep-clear windows in screen units: [sx, sy, half width, below, above]. Trees in front (below) would hide
  // the feature, so the window reaches further down than up.
  const openings = [[...CABIN, 15, 24, 8], ...DEER.map(([sx, sy]) => [sx, sy, 7, 22, 4])];
  const inOpening = (sx, sy) => openings.some(([ox, oy, w, b, a]) => Math.abs(sx - ox) < w && sy > oy - b && sy < oy + a);
  for (let i = -50; i <= 40; i++) for (let j = -60; j <= 50; j++) {
    const x = i * 9 + (hash(i, j, 41) - 0.5) * 7, z = j * 9 + (hash(i, j, 42) - 0.5) * 7;
    const [sx, sy] = screenOf(x, z);
    if (sy > 80 || sy < -90 || sx < -175) continue;
    const edge = -50 + 9 * Math.sin(sy * 0.11) + 6 * Math.sin(sy * 0.37 + 1);
    const straggler = sx < edge + 14 && hash(i, j, 46) < 0.16; // a few trees step out past the edge
    if (sx > edge && !straggler) continue;
    if (hash(i, j, 47) > 0.78) continue;                        // thinner: some gaps inside
    if (blocked(x, z, 2) || inOpening(sx, sy)) continue;
    tree(x, z, Math.floor(hash(i, j, 44) * 4));
  }
  // scattered across the top so the snow isn't blank, round the town and on the right. None behind the spire.
  for (const [sx, sy, s] of [[-36, 52, 2], [-22, 58, 1], [22, 54, 3], [34, 44, 0], [46, 58, 2], [10, 62, 1], [-44, 36, 3],
    [40, 36, 1], [26, 30, 0], [-20, 4, 0], [48, 0, 2], [30, -26, 0], [-30, 64, 0], [52, 46, 0],
    [74, 10, 1], [88, -22, 0], [96, 30, 2], [80, 52, 0], [92, -52, 1], [104, 0, 3], // beyond the stream, seen on 16:9
    [-24, -60, 0], [38, -62, 0], [48, -56, 1]]) { // the quiet foreground below the track: small pines, clear of the platform
    const [x, z] = G(sx, sy);
    if (!blocked(x, z)) tree(x, z, s);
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
    const wins = small ? [[1, 3]] : [[-5, -3], [2, 4]];
    // snow banked along the front, but never under a window or at the door: the window's glow must reach the wall
    const clearAt = x => (x + 1 >= d0 - 1 && x <= d1 + 1) || wins.some(([a, b]) => x + 1 >= a - 1 && x <= b + 1);
    for (let x = x0 - 1; x <= x1; x += 2)
      if (!clearAt(x) && hash(x >> 1, s.x, 11) < 0.5) v.box(x, 0, z1 + 1, x + 1, 0, z1 + 2, C.snow);

    const g = new THREE.Matrix4().compose(V.set(s.x, 0, s.z), Q.setFromAxisAngle(UP, s.rot * Math.PI / 2), S.set(1, 1, 1));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    const mesh = v.mesh(mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(g);
    village.add(mesh);

    // windows; at night each front window lights the wall below it and the snow in front, joined up
    const wy = wallH - 6, first = winM.length;
    for (const [u0, u1] of wins) {
      const w = u1 - u0 + 1;
      winM.push(local(g, u0 + w / 2, wy + 1.5, hz + 0.05, 0, w, 3));
      spillM.push(local(g, u0 + w / 2, wy / 2, hz + 0.04, 0, w + 1, wy));
      poolM.push(local(g, u0 + w / 2, 0.06, hz + 3.6, 0, w + 5, 8, -Math.PI / 2)); // bright edge just under the wall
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
    { ...at2(42, 26), rot: 0, hx: 6, wall: C.cream, roof: C.roofRed, wallH: 9, chimney: -2 },        // farmhouse, right
    { ...at2(...CABIN), rot: 1, hx: 6, wall: C.timber2, roof: C.roofSlate, wallH: 9, chimney: 0 },  // forest cabin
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
    glowM.push(face(-31, 19, tz1 + 1.05, 0, 4), face(tx1 + 1.05, 19, -31, Math.PI / 2, 4)); glowKind.push(0, 0);
    glowM.push(face(-31, 23, tz1 + 1.05, 0, 2), face(tx1 + 1.05, 23, -31, Math.PI / 2, 2)); glowKind.push(1, 1);
    sb(tx0 - 1, th + 1, tz0 - 1, tx1 + 1, th + 1, tz1 + 1, C.copper);
    sb(tx0, th + 2, tz0, tx1, th + 3, tz1, C.copper);
    sb(tx0 + 1, th + 4, tz0 + 1, tx1 - 1, th + 6, tz1 - 1, C.copper);
    sb(tx0 + 2, th + 7, tz0 + 2, tx1 - 2, th + 9, tz1 - 2, C.copper);
    sb(tx0 + 2, th + 10, tz0 + 2, tx1 - 2, th + 10, tz1 - 2, C.gold);
    for (const [y, w] of [[th + 2, 0], [th + 4, 1], [th + 7, 2]])
      for (let x = tx0 - 1 + w; x <= tx1 + 1 - w; x++) for (const z of [tz0 - 1 + w, tz1 + 1 - w])
        if (y === th + 2 || hash(x, z, y) < 0.6) { ss(x, y, z, C.snow); ss(z, y, x, C.snow); }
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
  function lamp(x, z, real, power = 120) {
    const y = groundY(x, z);
    stat.box(x, y, z, x + 1, y + 5, z + 1, C.post);
    stat.box(x, y + 8, z, x + 1, y + 8, z + 1, C.post);
    stat.box(x, y + 9, z, x + 1, y + 9, z + 1, C.snow);
    bulbM.push(new THREE.Matrix4().makeTranslation(x + 1, y + 7, z + 1));
    if (real) realLight(new THREE.Vector3(x + 1, y + 7, z + 1), power, 24);
    else groundGlow(V.set(x + 1, 0, z + 1), 12, 12, y);
  }

  /* ---------- Christmas market: big lit tree (its own mesh, so it can glow), 4 stalls, corner lamps ---------- */
  let treeMat;
  {
    const tv = new Vox(), rim = new Map(); // tier -> exposed rim cells the camera sees
    tv.box(PX - 1, 0, PZ - 1, PX, 2, PZ, C.trunk);
    let y = 3;
    for (let k = 5; k >= 1; k--) {
      for (let step = 0; step < 3; step++) {
        const r = k + 1.6 - step;
        if (r < 0.7) continue;
        for (let x = -8; x <= 7; x++) for (let z = -8; z <= 7; z++) {
          const d = Math.abs(x + 0.5) + Math.abs(z + 0.5) + Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
          if (d > r * 2) continue;
          const outer = d > r * 2 - 2.4;
          tv.set(PX + x, y, PZ + z, outer && step === 0 ? (rnd() < 0.08 ? C.snow : C.pine2) : (rnd() < 0.3 ? C.pine2 : C.pine));
          if (step === 0 && d > r * 2 - 2 && x + z >= -1) { // top not covered by the layer above
            if (!rim.has(k)) rim.set(k, []);
            rim.get(k).push([PX + x, y, PZ + z, Math.atan2(z + 0.5, x + 0.5)]);
          }
        }
        y++;
      }
    }
    // bulbs spread evenly round each tier's rim (in angle order), every 2nd cell on the wide lower tiers,
    // sparser higher up; each sits clear of its neighbours so it reads on its own against the dark green
    let n = 0;
    for (const [k, cells] of rim) {
      const every = k >= 3 ? 2 : 3;
      cells.sort((a, b) => a[3] - b[3]).forEach(([x, yy, z], i) => {
        if ((i + k) % every) return;
        fairyM.push(new THREE.Matrix4().makeTranslation(x + 0.5, yy + 1.5, z + 0.5));
        fairyD.push(n++);
      });
    }
    bulbM.push(new THREE.Matrix4().makeTranslation(PX, y + 1, PZ)); // star
    treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    const m = tv.mesh(treeMat);
    village.add(m);
    // no glow pool at its foot; its real light stands out in the square, so it lights the cobbles, not the needles
    realLight(new THREE.Vector3(PX + 9, 10, PZ + 9), 55, 22);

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
      groundGlow(at(3, 0, 6), 6, 6);
    }
    stall(PX - 8, PZ - 12, 0, 0); stall(PX + 4, PZ - 12, 0, 1);
    stall(PX - 12, PZ - 2, 1, 2); stall(PX - 12, PZ + 10, 1, 3);
    lamp(PX - 13, PZ + 11, true, 60);  // square's left and right corners on screen: 2 real lights, kept soft
    lamp(PX + 11, PZ - 13, true, 60);
  }
  // street lamp on the road below the square (the one behind the market was removed: church door clear)
  { const [x, z] = G(-7, -16); lamp(x + 4, z, false); }

  /* ---------- nativity stable on its own rise: gabled shed, open front, lit back wall, dark figures ---------- */
  {
    const y0 = groundY(STX, STZ);
    const { box, put, at } = model(STX - 6, STZ - 4, 0, y0); // local x 0..11, z 0..7, open at z = 7
    const W = C.timber2, eaveY = 7;
    box(0, 0, 0, 11, eaveY - 1, 0, W);                                  // back wall, full height
    for (const x of [0, 11]) box(x, 0, 1, x, eaveY - 1, 5, W);          // side walls
    box(0, 0, 6, 1, eaveY - 1, 7, C.timber); box(10, 0, 6, 11, eaveY - 1, 7, C.timber); // 2x2 front posts
    box(2, eaveY - 1, 7, 9, eaveY - 1, 7, C.timber);                    // lintel over the opening
    const dist = z => Math.min(z + 1, 8 - z), roof = z => eaveY + 2 * Math.floor(dist(z) / 2);
    for (let z = -1; z <= 8; z++) for (let x = -1; x <= 12; x++) {
      const eave = dist(z) === 0 || x === -1 || x === 12;
      put(x, roof(z), z, C.roofBrown);
      put(x, roof(z) + 1, z, eave ? C.roofBrown : hash(x, z, 23) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [0, 11]) for (let z = 0; z <= 7; z++) for (let y = eaveY; y < roof(z); y++) put(x, y, z, W); // gables
    box(1, 0, 1, 10, 0, 6, C.straw);
    // figures and manger, all near-black so they stand out as silhouettes against the lit back wall
    box(5, 1, 3, 6, 1, 4, C.shadow); box(5, 2, 3, 6, 2, 4, C.straw);   // manger with straw
    box(2, 1, 3, 3, 5, 4, C.shadow);                                    // Mary
    box(8, 1, 3, 9, 6, 4, C.shadow);                                    // Joseph, taller
    // lit back wall (inside face): timber by day, warm at night
    const wall = at(6, 3.5, 1.04);
    glowM.push(new THREE.Matrix4().compose(V.set(wall.x, wall.y, wall.z), Q.identity(), S.set(10, 5.6, 1))); glowKind.push(2);
    const lantern = at(6, eaveY - 0.5, 8);
    bulbM.push(new THREE.Matrix4().makeTranslation(lantern.x, lantern.y, lantern.z));
    const star = at(6, roof(3) + 4, 3.5);
    bulbM.push(new THREE.Matrix4().makeTranslation(star.x, star.y, star.z));
    groundGlow(at(6, 0, 9.5), 7, 5, y0);        // soft: the tree stays the brightest thing; the lit back wall does the work
    realLight(at(6, 4, 5).clone(), 45, 16);
  }

  /* ---------- deer at the forest edge: animated, each on its own timing (see runDeer) ---------- */
  // Pose parts are shared geometries, drawn as instanced meshes with one instance per deer; a part not in use is
  // hidden with a zero-scale matrix. Models are built along +x, 2 wide, centred on the body (origin under it).
  const deerPart = fill => { const v = new Vox(); fill(v); const g = v.mesh().geometry; g.translate(-3, 0, -1); return g; };
  const DEER_GEO = {
    body: deerPart(v => { v.box(0, 3, 0, 5, 5, 1, C.deer); v.box(-1, 4, 0, 0, 5, 1, C.cream); }),   // pale rump patch
    legs: deerPart(v => { v.box(0, 0, 0, 1, 2, 1, C.deer); v.box(4, 0, 0, 5, 2, 1, C.deer); }),
    stride: deerPart(v => { v.box(-1, 0, 0, 0, 0, 1, C.deer); v.box(0, 1, 0, 1, 2, 1, C.deer); v.box(5, 0, 0, 6, 0, 1, C.deer); v.box(4, 1, 0, 5, 2, 1, C.deer); }),
    up: deerPart(v => { v.box(5, 6, 0, 6, 7, 1, C.deer); v.box(6, 8, 0, 8, 9, 1, C.deer2); }),     // neck up, head
    down: deerPart(v => { v.box(6, 1, 0, 7, 4, 1, C.deer); v.box(7, 0, 0, 8, 1, 1, C.deer2); }),   // neck down, nose in the snow
    antUp: deerPart(v => { v.box(6, 10, -1, 7, 10, 2, C.deer2); v.box(6, 11, -1, 7, 11, -1, C.deer2); v.box(6, 11, 2, 7, 11, 2, C.deer2); }),
    antDown: deerPart(v => { v.box(7, 2, -1, 8, 2, 2, C.deer2); v.box(7, 3, -1, 8, 3, -1, C.deer2); v.box(7, 3, 2, 8, 3, 2, C.deer2); }),
  };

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

  /* ---------- fences: 2x2 posts, a rail 2 high, on the ground; never across the railway, road or stream ---------- */
  function fence(x0, z0, len, alongX) {
    for (let i = 0; i <= len; i++) {
      const x = alongX ? x0 + i : x0, z = alongX ? z0 : z0 + i;
      if (blocked(x, z, 1)) continue;
      const y = groundY(x, z);
      if (i % 5 === 0) { stat.box(x, y, z, x + 1, y + 3, z + 1, C.timber); stat.box(x, y + 4, z, x + 1, y + 4, z + 1, C.snow); }
      else stat.box(x, y + 1, z, x, y + 2, z, C.timber2);
    }
  }
  { const [x, z] = G(30, 14); fence(x, z, 22, true); }   // field below the farmhouse, behind the stable
  { const [x, z] = G(30, 14); fence(x, z, 16, false); }

  village.add(stat.mesh());

  /* ---------- railway: bed, bridge, halt, crossing (one merged mesh) + sleepers (instanced), all along the curve ---------- */
  const HALT_S = sAt(HALT_A), BRIDGE_S = sAt(BRIDGE_A), CROSS_S = sAt(CROSSING_A);
  // a box at arc length s, turned to the track there; w runs along the track, d across it
  const part = (s, c, y, w, h, d, color) => {
    const f = trackFrame(s, c);
    return colorBox(w, h, d, color, new THREE.Matrix4().compose(V.set(f.x, y, f.z), Q.setFromAxisAngle(UP, f.angle), S.set(1, 1, 1)));
  };
  // a run of short boxes from s0 to s1 that follows the curve
  const strip = (s0, s1, c, y, h, d, color, step = 3) => {
    const out = [];
    for (let s = s0; s < s1; s += step) out.push(part(s + step / 2, c, y, step + 0.4, h, d, color));
    return out;
  };
  const trackParts = [
    ...strip(0, sAt(340), 0, 0.2, 0.4, 7, C.ballast),                            // bed, edge to edge and beyond (the trip's part is built in chunks)
    // bridge over the stream: stone abutments down to the ice, two deep iron girders, uprights on the near one
    part(BRIDGE_S - 7.5, 0, -1.4, 4, 3.2, 11, C.stone2), part(BRIDGE_S + 7.5, 0, -1.4, 4, 3.2, 11, C.stone2),
    part(BRIDGE_S - 7.5, 0, 0.3, 4.6, 0.6, 11.6, C.stone), part(BRIDGE_S + 7.5, 0, 0.3, 4.6, 0.6, 11.6, C.stone),
    part(BRIDGE_S, -4.3, -0.4, 15, 3, 1.2, C.iron), part(BRIDGE_S, 4.3, -0.4, 15, 3, 1.2, C.iron),
    ...[-6, -3, 0, 3, 6].map(o => part(BRIDGE_S + o, 4.9, 0.4, 1, 2.4, 0.4, C.post)),
    part(BRIDGE_S, 4.3, 1.4, 15, 0.6, 1.4, C.post),                              // top rail of the near girder
    // halt at the low point: low platform on the near side following the curve, a shelter just past where the
    // train's front stops (so it shows with a train in), a nameboard at the left end
    ...strip(HALT_S - 20, HALT_S + 24, 6, 0.4, 0.8, 4.4, C.stone),
    ...strip(HALT_S - 20, HALT_S + 24, 4.1, 0.85, 0.15, 0.7, C.cream),          // platform edge line
    part(HALT_S + 27, 7.8, 3, 6, 4.8, 0.8, C.timber2),                           // shelter back wall
    part(HALT_S + 24.6, 5, 2.8, 1.2, 4.4, 1.2, C.timber), part(HALT_S + 29.4, 5, 2.8, 1.2, 4.4, 1.2, C.timber),
    part(HALT_S + 27, 6.4, 5.4, 8, 0.8, 4.4, C.roofBrown), part(HALT_S + 27, 6.4, 6.1, 7, 0.6, 3.8, C.snow),
    part(HALT_S - 19, 7.4, 2.2, 1, 3.6, 0.8, C.post), part(HALT_S - 13, 7.4, 2.2, 1, 3.6, 0.8, C.post),
    part(HALT_S - 16, 7.4, 4.4, 8, 2, 0.6, C.cream),                             // nameboard
    part(HALT_S - 16, 7.5, 4.4, 6, 0.8, 0.6, C.roofSlate),                       // its lettering band
    part(CROSS_S, 0, 0.45, 7, 0.3, 7.4, C.timber2),                              // level crossing planks
  ];
  const trackMesh = new THREE.Mesh(mergeGeometries(trackParts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  trackMesh.receiveShadow = true; trackMesh.castShadow = true;
  village.add(trackMesh);
  { const f = trackFrame(HALT_S + 20, 7.2); lamp(Math.round(f.x), Math.round(f.z), false); } // platform lamp, by the shelter
  const sleeperM = [];
  for (let s = 2; s < sAt(340); s += 4) if (Math.abs(s - CROSS_S) > 4) {
    const f = trackFrame(s);
    sleeperM.push(new THREE.Matrix4().compose(V.set(f.x, 0.5, f.z), Q.setFromAxisAngle(UP, f.angle), S.set(1, 1, 1)));
  }
  const sleepers = instanced(colorBox(2, 0.4, 6, 0xffffff, new THREE.Matrix4()), new THREE.MeshLambertMaterial({ color: C.timber }), sleeperM);
  sleepers.instanceColor = null; sleepers.receiveShadow = true;
  village.add(sleepers);

  /* ---------- forest meshes ---------- */
  const treeShapeMat = pineSnowMaterial();
  const TREE_GEO = TREE_TIERS.map(t => treeGeometry(t));
  const DEAD_GEO = [0, 1, 2, 3].map(k => deadGeometry(k));
  TREE_TIERS.forEach((tiers, s) => {
    const m = instanced(TREE_GEO[s], treeShapeMat, treeM[s]);
    m.instanceColor = null; m.castShadow = m.receiveShadow = true;
    village.add(m);
  });

  /* ---------- deer: instanced pose parts and their behaviour ---------- */
  const deerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const DEER_N = DEER.length, PATCH = 2.5; // each deer stays within PATCH units of home (its patch of open snow)
  const deerMesh = {};
  for (const k in DEER_GEO) {
    const m = new THREE.InstancedMesh(DEER_GEO[k], deerMat, DEER_N);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; // moving: no cast shadow (shadows redraw at 2 Hz)
    village.add(m); deerMesh[k] = m;
  }
  const herd = DEER.map(([sx, sy, rot, opt], i) => {
    const [x, z] = G(sx, sy);
    return { hx: x, hz: z, hdir: rot, x, z, dir: rot, stag: !!opt.stag, state: ['graze', 'up', 'look'][i % 3], t: 1.5 + i * 1.3,
      look: 0, walkLeft: 0, legT: 0, forced: false };
  });
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), dM = new THREE.Matrix4(), hM = new THREE.Matrix4(), pM = new THREE.Matrix4();
  const dQ = new THREE.Quaternion(), dV = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), PIVOT = new THREE.Vector3(2.5, 6, 0);
  const STEP = [[1, 0], [0, -1], [-1, 0], [0, 1]]; // world step for facing 0..3 (+x, -z, -x, +z)
  const LOOK = [0.75, 0, -0.75, 0];                  // head turn while looking round: left, ahead, right, ahead
  const rand = (a, b) => a + Math.random() * (b - a);
  const inPatch = (d, x, z) => Math.abs(x - d.hx) <= PATCH && Math.abs(z - d.hz) <= PATCH;
  function nextState(d) {
    if (d.state === 'graze') { d.state = 'up'; d.t = rand(1, 2.5); }
    else if (d.state === 'up') {
      const r = Math.random();
      if (r < 0.45) { d.state = 'look'; d.t = rand(2.4, 4); }
      else if (r < 0.75) {
        // a few steps along the way it faces, if there's room in the patch; otherwise turn round (or aside) first
        const [ax, az] = STEP[d.dir];
        if (!inPatch(d, d.x + ax * 3, d.z + az * 3)) d.dir = inPatch(d, d.x - ax * 3, d.z - az * 3) ? (d.dir + 2) % 4 : (d.dir + 1) % 4;
        d.state = 'walk'; d.walkLeft = rand(2, 4.5); d.t = 99;
      } else { d.state = 'graze'; d.t = rand(3, 7); }
    } else if (d.state === 'look') { d.state = Math.random() < 0.5 ? 'graze' : 'up'; d.t = d.state === 'graze' ? rand(3, 7) : rand(1, 2); }
    else { d.state = 'up'; d.t = rand(1, 2); } // stopped walking: stand a moment
  }
  function runDeer(dt) {
    for (let i = 0; i < DEER_N; i++) {
      const d = herd[i];
      if (!d.forced) {
        d.t -= dt;
        if (d.state === 'walk') {
          const [ax, az] = STEP[d.dir], v = Math.min(1.6 * dt, d.walkLeft);
          if (inPatch(d, d.x + ax * v, d.z + az * v)) { d.x += ax * v; d.z += az * v; d.walkLeft -= v; } else d.walkLeft = 0;
          d.legT += dt;
          if (d.walkLeft <= 0) nextState(d);
        } else if (d.t <= 0) nextState(d);
      }
      // looking: the head turns in fixed steps (left, ahead, right, ahead), so it reads and doesn't shimmer
      d.look = d.state === 'look' || d.state === 'lookL' || d.state === 'lookR'
        ? (d.state === 'lookL' ? 0.75 : d.state === 'lookR' ? -0.75 : LOOK[Math.floor(d.t / 0.7) % 4]) : 0;
      const head = d.state === 'graze' ? 'down' : 'up', walking = d.state === 'walk';
      const stride = walking && Math.floor(d.legT / 0.28) % 2 === 1;
      dM.compose(dV.set(d.x, groundY(d.x, d.z), d.z), dQ.setFromAxisAngle(UP, d.dir * Math.PI / 2), ONE);
      deerMesh.body.setMatrixAt(i, dM);
      deerMesh.legs.setMatrixAt(i, stride ? ZERO : dM);
      deerMesh.stride.setMatrixAt(i, stride ? dM : ZERO);
      // head-up matrix: turned about the neck base by d.look
      hM.copy(dM).multiply(pM.makeTranslation(PIVOT.x, PIVOT.y, PIVOT.z)).multiply(pM.makeRotationY(d.look))
        .multiply(pM.makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z));
      deerMesh.up.setMatrixAt(i, head === 'up' ? hM : ZERO);
      deerMesh.down.setMatrixAt(i, head === 'down' ? dM : ZERO);
      deerMesh.antUp.setMatrixAt(i, d.stag && head === 'up' ? hM : ZERO);
      deerMesh.antDown.setMatrixAt(i, d.stag && head === 'down' ? dM : ZERO);
    }
    for (const k in deerMesh) deerMesh[k].instanceMatrix.needsUpdate = true;
  }
  runDeer(0);

  /* ---------- instanced lights ---------- */
  const additive = map => new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const windows = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), winM);
  const spills = instanced(new THREE.PlaneGeometry(1, 1), additive(glowTexture('wall')), spillM);
  const pools = instanced(new THREE.PlaneGeometry(1, 1), additive(glowTexture('spill')), poolM);
  const lampPoolMat = additive(glowTexture('disc'));
  const lampPools = instanced(new THREE.PlaneGeometry(1, 1), lampPoolMat, lampPoolM);
  lampPools.instanceColor = null;
  const fairy = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), fairyM);
  const bulbMat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
  const bulbs = instanced(new THREE.BoxGeometry(2, 2, 2), bulbMat, bulbM);
  bulbs.instanceColor = null;
  const glows = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), glowM);
  for (const m of [windows, spills, pools, lampPools, fairy, bulbs, glows]) village.add(m);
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
    travel.add(m);
  }
  // timetable: arrive from off screen, stop at the halt, leave, quiet gap; sometimes the other way
  // train.a is the loco's arc length along the line; the carriages sit at their own arc lengths, so each one
  // follows the curve. Off screen means past screen x +-170 (beyond even a 21:9 picture).
  const MAXV = 12, ACC = 2.5, DWELL = 9, OFFS = [0, -12, -23, -34];
  const S_LEFT = sAt(-170), S_RIGHT = sAt(170), entry = dir => (dir > 0 ? S_LEFT - 10 : S_RIGHT + 10);
  const train = { state: 'gap', timer: 4, dir: 1, a: S_LEFT, v: 0, stops: [], dwell: [] };
  // a trip: from the village halt, stop at the placeholder halt, then at the village halt again one loop on
  const TRIP_STOPS = [sAt(TRIP_B) + 17, sAt(TRIP_L + HALT_A) + 17], TRIP_DWELL = [20, DWELL], TRIP_DS = sAt(TRIP_L + HALT_A) - sAt(HALT_A);
  const trip = { active: false, want: false, camX: 0, shownX: 0, villageX: 0, villageShown: true, loops: 0 };
  const locoChimney = new THREE.Vector3();
  function placeTrain() {
    const vis = train.state !== 'gap';
    for (const m of trainParts) m.visible = vis;
    if (!vis) return;
    for (let i = 0; i < OFFS.length; i++) {
      const f = trackFrame(train.a + train.dir * OFFS[i]);
      Q.setFromAxisAngle(UP, f.angle + (train.dir > 0 ? 0 : Math.PI));
      M.compose(V.set(f.x, 0.4, f.z), Q, S.set(1, 1, 1));
      if (i === 0) { locoMesh.matrix.copy(M); locoGlassMesh.matrix.copy(M); locoChimney.set(4, 8.5, 0).applyMatrix4(M); }
      else { carMesh.setMatrixAt(i - 1, M); carGlassMesh.setMatrixAt(i - 1, M); }
    }
    carMesh.instanceMatrix.needsUpdate = carGlassMesh.instanceMatrix.needsUpdate = true;
  }
  function runTrain(dt) {
    const T = train;
    if (T.state === 'gap') {
      T.timer -= dt;
      if (T.timer <= 0) { T.dir = trip.want || Math.random() < 0.7 ? 1 : -1; T.a = entry(T.dir); T.v = MAXV; T.state = 'in'; }
    } else if (T.state === 'in') {
      const stopA = T.stops.length ? T.stops[0] : HALT_S + T.dir * 17, dist = (stopA - T.a) * T.dir; // centred on the platform
      T.v = Math.max(0.6, Math.min(MAXV, T.v + ACC * dt, Math.sqrt(2 * ACC * Math.max(0, dist)))); // speeds up, then brakes
      T.a += T.dir * Math.min(T.v * dt, Math.max(0, dist));
      if (dist <= 0.01) { T.state = 'dwell'; T.timer = T.stops.length && T.dwell.length ? T.dwell[0] : DWELL; T.v = 0; }
    } else if (T.state === 'dwell') {
      T.timer -= dt;
      if (T.timer <= 0) {
        if (T.stops.length) { T.stops.shift(); T.dwell.shift(); }
        if (T.stops.length) T.state = 'in';                       // on to the next stop of the trip
        else if (trip.active) { endTrip(); T.state = 'out'; }    // back at the village: shift everything home
        else if (T.dir > 0 && (trip.want || Math.random() < 0.25)) { startTrip(); T.state = 'in'; } // now and then, a trip
        else T.state = 'out';
      }
    } else {
      T.v = Math.min(MAXV, T.v + ACC * dt);
      T.a += T.dir * T.v * dt;
      if (T.dir > 0 ? T.a > S_RIGHT + 50 : T.a < S_LEFT - 50) { T.state = 'gap'; T.timer = 20 + Math.random() * 25; }
    }
    placeTrain();
  }
  placeTrain();

  /* ---------- the trip: camera glide, scene chunks loaded near the screen, the village swapped out of sight ---------- */
  const OFFX = X => SXK * X; // world shift for X screen units along the line: (+OFFX, 0, -OFFX)
  function startTrip() { trip.active = true; trip.want = false; train.stops = TRIP_STOPS.slice(); train.dwell = TRIP_DWELL.slice(); }
  function endTrip() { // the train stands at the village halt one loop on: shift everything back by the loop length
    train.a -= TRIP_DS; trip.camX -= TRIP_L; trip.loops++; trip.active = false;
    setVillage(0); pan(true); placeTrain();
    for (const i of [...chunks.keys()]) dropChunk(i);
  }
  function setVillage(X) { if (trip.villageX !== X) { trip.villageX = X; village.position.set(OFFX(X), 0, -OFFX(X)); } }
  // slide the root so the view follows; in whole render pixels (0.5 screen units at zoom 2), so nothing shimmers
  function pan(force) {
    const X = Math.round(trip.camX * 2) / 2;
    if (X === trip.shownX && !force) return false;
    trip.shownX = X; world.position.set(-OFFX(X), 0, OFFX(X));
    return true;
  }
  // flat snow under the trip, in world-aligned 2x2 cells like the village ground (one quad, a repeating texture)
  {
    const n = 64, data = new Uint8Array(n * n * 4), a = new THREE.Color(C.snow), b = new THREE.Color(C.snow2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = hash(i, j) < 0.14 ? b : a;
      data.set([c.r, c.g, c.b].map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)).concat(255), (j * n + i) * 4);
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    const corners = [[168, 80], [TRIP_L - 168, 80], [TRIP_L - 168, -95], [168, -95]].map(([X, sy]) => Gf(X, sy));
    const pos = [], uv = [];
    for (const k of [0, 3, 1, 1, 3, 2]) { const [x, z] = corners[k]; pos.push(x, -0.03, z); uv.push(x / (n * 2), z / (n * 2)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    travel.add(m);
  }
  // chunks of 100 screen units between the village and its copy: dense woods, or the placeholder scene round TRIP_B
  const CHUNK = 100, NCH = (TRIP_L - 340) / CHUNK, chunks = new Map(), chunkMat = trainMat; // already compiled: no shader hitch
  const X0 = i => 170 + i * CHUNK, isScene = i => X0(i) + CHUNK > TRIP_B - 100 && X0(i) < TRIP_B + 100;
  // Where the trip's trees go, per chunk. Grid points as before (9 x 8 units, jittered), kept by a slow value noise so
  // the woods come in uneven clumps; two open clearings in each stretch; and a dead stand (mostly dead trees, open
  // snow, the odd pine) that lies mostly above the line. In the scene round the halt: sparse, as before.
  const vnoise = (X, Y, sc, sd) => {
    const gx = X / sc, gy = Y / sc, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, sd), b = hash(ix + 1, iy, sd), c = hash(ix, iy + 1, sd), d = hash(ix + 1, iy + 1, sd);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
  const CLEARINGS = [[225, -2, 24], [505, -60, 27], [835, 30, 25], [1110, -58, 28]]; // X, sy, radius (screen units)
  const STANDS = [[320, 24], [920, 24]];                                            // X, height above the line; 90 x 56 ellipse
  const STAND_RX = 45, STAND_RY = 28, STAND_N = 12, SEP_X = 15, SEP_Y = 18; // ~12 dead trees; silhouettes kept apart by an ellipse of 15 x 18 units
  const standCache = [];
  function standTrees(si) { // dart throwing, in order of a hash: a candidate stays if clear of every tree already kept
    if (standCache[si]) return standCache[si];
    const [sx, up] = STANDS[si], cy = tripSy(sx) + up, out = [];
    for (let n = 0; n < 160 && out.length < STAND_N; n++) {
      const a = hash(n, si, 81) * Math.PI * 2, rad = Math.sqrt(hash(n, si, 82)), jx = sx + Math.cos(a) * rad * STAND_RX, jy = cy + Math.sin(a) * rad * STAND_RY;
      const ty = tripSy(jx);
      if (jy > ty - 18 && jy < ty + 6) continue;
      if (out.some(([, ox, oy]) => ((jx - ox) / SEP_X) ** 2 + ((jy - oy) / SEP_Y) ** 2 < 1)) continue;
      out.push([Math.floor(hash(n, si, 83) * 4), jx, jy]);
    }
    return (standCache[si] = out);
  }
  const CLUMP_LO = 0.31, CLUMP_HI = 0.50;                                           // noise range between gap and clump
  function plantChunk(i, legacy = false) {
    const x0 = X0(i), x1 = x0 + CHUNK, scene = isScene(i), out = { pines: [], dead: [] };
    const stepX = 9, stepY = 8;
    for (let X = x0; X < x1; X += stepX) for (let sy = -88; sy < 80; sy += stepY) {
      const jx = X + (hash(X, sy, 51) - 0.5) * stepX * 0.8, jy = sy + (hash(X, sy, 52) - 0.5) * stepY * 0.8, ty = tripSy(jx);
      if (jy > ty - 18 && jy < ty + 6) continue;
      if (hash(X, sy, 54) > 0.88) continue;
      if (scene && !legacy) { // the workshop's clearing: open snow in an ellipse, a quiet foreground, dense pines round and behind
        const dx = jx - WS_X, ex = dx / 66, ey = (jy - (WS_Y + 30)) / 44;
        if (ex * ex + ey * ey < 1) continue;
        if (jy < ty - 18 && Math.abs(dx) < 80) continue;
        if (hash(X, sy, 56) >= (Math.abs(dx) < 120 ? 0.9 : 0.1 + 0.92 * smooth(CLUMP_LO, CLUMP_HI, vnoise(jx, jy, 38, 61)))) continue;
      } else if (!scene && !legacy) {
        let keep = 0.05 + 0.92 * smooth(CLUMP_LO, CLUMP_HI, vnoise(jx, jy, 38, 61));
        for (const [cx, cy, r] of CLEARINGS) if (Math.hypot(jx - cx, (jy - cy) * 1.25) < r + (hash(X, sy, 55) - 0.5) * 5) keep = 0;
        for (const [sx, up] of STANDS) if (Math.hypot((jx - sx) / STAND_RX, (jy - tripSy(sx) - up) / STAND_RY) < 1) keep = 0.1; // the odd pine
        if (hash(X, sy, 56) >= keep) continue;
      }
      const [x, z] = Gf(jx, jy);
      out.pines.push([Math.floor(hash(X, sy, 53) * 4), x, z]);
    }
    if (!legacy && !scene) for (let si = 0; si < STANDS.length; si++) for (const [kind, jx, jy] of standTrees(si)) { // the dead stands
      if (jx < x0 || jx >= x1) continue;
      const [x, z] = Gf(jx, jy);
      out.dead.push([kind, x, z]);
    }
    if (!legacy && !scene) out.pines = out.pines.filter(([, x, z]) => { // no odd pine on top of a dead tree
      for (let si = 0; si < STANDS.length; si++) for (const [, jx, jy] of standTrees(si)) {
        const [dx, dz] = Gf(jx, jy);
        if (Math.hypot(x - dx, z - dz) < 9) return false;
      }
      return true;
    });
    return out;
  }
  /* ---------- Santa's workshop: the trip's one scene, at the stop (screen x WS_X) ----------
     Built in the chunk that holds TRIP_B, in the village's own isometric frame: everything is aligned to the world
     axes like the village houses (+x faces screen right-down, +z faces screen left-down), so two walls and the roof
     show. One voxel mesh (the track chunks' compiled material, casting shadows), ground cells for the trodden snow
     and pond in the chunk's flat mesh, and instanced glow reusing the village's materials; no real lights.
     Local coordinates are world units from the ground point under screen (WS_X, 0). */
  const WS_X = TRIP_B + 17, WS_Y = tripSy(TRIP_B), WS_PUFFS = 10;
  const wsBox = new THREE.BoxGeometry(1, 1, 1);
  let ws = null; // the live workshop: its lights and animated parts, to be driven by update()
  /* the workshop's moving parts, all on the deer's compiled material (so nothing compiles on arrival): the elves in two
     leg poses, a parcel, and the reindeers' heads. Shapes built once and kept. Built facing +x about their centres
     (the elf 2 deep and 4 wide, as before), so a quarter turn about an integer point stays on the voxel grid. */
  const DEER_ZC = [-48, -63, -78]; // the team, nearest the sleigh first; the lead is the last, farthest
  const wsPart = fill => { const vv = new Vox(); fill(vv); const g = vv.mesh().geometry; g.translate(-1, 0, -2); return g; };
  const ELF_GEO = [0, 1].map(pose => wsPart(vv => {
    const [lf, lb] = pose ? [3, 0] : [0, 3];                                                       // which leg is forward
    for (const [z, x] of [[lf, 1], [lb, -1]]) { vv.box(x, 0, z, x + 1, 0, z, C.timber); vv.box(x, 1, z, x + 1, 1, z, C.elfGreen); } // boots and legs
    vv.box(0, 2, 0, 1, 3, 3, C.elfGreen); vv.box(1, 2, 0, 1, 2, 3, C.gold);                      // body, belt
    vv.box(0, 4, 1, 1, 5, 2, C.skin); vv.set(0, 5, 0, C.skin); vv.set(0, 5, 3, C.skin);           // head, pointed ears
    vv.box(0, 6, 0, 1, 6, 3, C.red); vv.box(0, 7, 1, 1, 7, 2, C.red);                            // hat
    vv.box(0, 8, 1, 1, 8, 2, C.red); vv.box(0, 9, 1, 1, 9, 2, C.cream);                          // tip and bobble
  }));
  const PARCEL_GEO = wsPart(vv => {                                                                 // held in front of the chest
    vv.box(2, 2, 0, 3, 4, 3, C.elfBlue); vv.box(2, 2, 1, 3, 4, 2, C.cream); vv.box(2, 4, 0, 3, 4, 3, C.cream);
  });
  const HEAD_GEO = mergeGeometries([DEER_GEO.up, DEER_GEO.antUp]);                                  // neck, head, antlers
  const ELF = { V: 8, C: 16, X: 9, Z0: 16, XD: -6, ZD: [-2, -9, -16], OFF: [0, 5.3, 10.6], DROP: 1.4, STEPS: 3 };
  const HEAD_PAT = [[0, 0, 3.2], [0.75, 0, 1.4], [0, 0, 2.2], [-0.75, 0, 1.4], [0, 0, 2.6], [0, -0.55, 3], [0, 0, 1.8]]; // yaw, pitch, seconds
  const HEAD_LEN = HEAD_PAT.reduce((a, p) => a + p[2], 0), HEAD_OFF = [0, 5.2, 10.4];
  const eS = { show: false, x: 0, y: 0, z: 0, dir: 0, pose: 0, carry: 0, dropped: false };      // one elf's state, reused
  const wE = new THREE.Matrix4(), wP = new THREE.Matrix4(), wH = new THREE.Matrix4(), wT = new THREE.Matrix4(), wB = new THREE.Matrix4(), wS = new THREE.Vector3();
  const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];                                                    // a quarter turn about y, exact
  const turnY = (m, dir, x, y, z) => m.set(COS[dir], 0, SIN[dir], x, 0, 1, 0, y, -SIN[dir], 0, COS[dir], z, 0, 0, 0, 1);
  const stepTop = px => { const c = px - 1; return c <= -5 ? 2 : c <= -3 ? 1 : 0; };               // the door sill and two steps
  // An elf's loop, a pure function of the clock: out of the door along +x, down the lane along -z, a turn to the
  // sleigh and the parcel set down, back up the lane and in. Positions are whole units, a pose change every 3.
  function elfAt(i, clock, o) {
    const E = ELF, zd = E.ZD[i], n1 = E.X - E.XD, n2 = E.Z0 - zd, d1 = n1 / E.V, d2 = n2 / E.V;
    let t = (clock + E.OFF[i]) % E.C, n;
    o.show = true; o.carry = 0; o.pose = 0; o.z = E.Z0; o.x = E.X; o.dropped = false;
    if (t < d1) { n = Math.min(n1, Math.floor(t * E.V)); o.dir = 0; o.x = E.XD + n; o.carry = 1; o.pose = Math.floor(n / E.STEPS) & 1; }
    else if ((t -= d1) < d2) { n = Math.min(n2, Math.floor(t * E.V)); o.dir = 1; o.z = E.Z0 - n; o.carry = 1; o.pose = Math.floor((n1 + n) / E.STEPS) & 1; }
    else if ((t -= d2) < E.DROP) { o.dir = 2; o.z = zd; o.carry = t < 0.5 ? 1 : t < 1 ? 2 : 0; o.dropped = t >= 1; }
    else if ((t -= E.DROP) < d2) { n = Math.min(n2, Math.floor(t * E.V)); o.dir = 3; o.z = zd + n; o.dropped = true; o.pose = Math.floor((n1 + n2 + n) / E.STEPS) & 1; }
    else if ((t -= d2) < d1) { n = Math.min(n1, Math.floor(t * E.V)); o.dir = 2; o.x = E.X - n; o.dropped = true; o.pose = Math.floor((n1 + 2 * n2 + n) / E.STEPS) & 1; }
    else { o.show = false; o.dropped = true; }                                                     // inside, a moment
    o.y = o.dir === 0 || o.dir === 2 && o.z === E.Z0 ? stepTop(o.x) : 0;
  }
  const bowAt = (w, k, m) => { wT.copy(m).multiply(wB.makeTranslation(2, 5.5, 0)).scale(wS.set(2, 1, 2)); w.lampM.setMatrixAt(w.bowIdx + k, wT); };
  function runWorkshop(dt) {
    const w = ws, E = ELF;
    w.clock += dt;
    for (let i = 0; i < 3; i++) {
      elfAt(i, w.clock, eS);
      if (eS.dropped) w.dropped[i] = true;
      if (eS.show) {
        turnY(wE, eS.dir, eS.x, eS.y, eS.z);
        w.elfA.setMatrixAt(i, eS.pose ? ZERO : wE); w.elfB.setMatrixAt(i, eS.pose ? wE : ZERO);
        if (eS.carry) { wP.copy(wE); if (eS.carry === 2) wP.elements[13] -= 2; w.parcel.setMatrixAt(i, wP); bowAt(w, i, wP); } // 2: set down
        else { w.parcel.setMatrixAt(i, ZERO); w.lampM.setMatrixAt(w.bowIdx + i, ZERO); }
      } else { w.elfA.setMatrixAt(i, ZERO); w.elfB.setMatrixAt(i, ZERO); w.parcel.setMatrixAt(i, ZERO); w.lampM.setMatrixAt(w.bowIdx + i, ZERO); }
      if (w.dropped[i]) { turnY(wP, 2, E.X, -2, E.ZD[i]); w.parcel.setMatrixAt(3 + i, wP); bowAt(w, 3 + i, wP); } else { w.parcel.setMatrixAt(3 + i, ZERO); w.lampM.setMatrixAt(w.bowIdx + 3 + i, ZERO); } // the pile by the sleigh
    }
    w.elfA.instanceMatrix.needsUpdate = w.elfB.instanceMatrix.needsUpdate = w.parcel.instanceMatrix.needsUpdate = w.lampM.instanceMatrix.needsUpdate = true;
    // the reindeer lift, turn and lower their heads, each on its own offset; the matrices only change at a change of pose
    for (let i = 0; i < 3; i++) {
      let t = (w.clock + HEAD_OFF[i]) % HEAD_LEN, k = 0;
      while (t >= HEAD_PAT[k][2]) t -= HEAD_PAT[k++][2];
      if (w.headK[i] === k) continue;
      w.headK[i] = k;
      turnY(wH, 1, 1, 0, DEER_ZC[i] + 1);
      wH.multiply(wT.makeTranslation(2.5, 6, 0)).multiply(wT.makeRotationY(HEAD_PAT[k][0])).multiply(wT.makeRotationZ(HEAD_PAT[k][1])).multiply(wT.makeTranslation(-2.5, -6, 0));
      w.headM.setMatrixAt(i, wH); w.headM.instanceMatrix.needsUpdate = true;
      if (i === 2) { wH.multiply(wT.makeTranslation(6.2, 8.8, 0)).scale(wS.set(2.4, 2.4, 2.4)); w.lampM.setMatrixAt(w.noseIdx, wH); w.lampM.instanceMatrix.needsUpdate = true; }
    }
  }
  const [WS_OX, WS_OZ] = Gf(WS_X, 0).map(Math.round);
  const WL = (dx, dy) => [Math.round(0.7071 * dx - 1.4142 * dy), Math.round(-0.7071 * dx - 1.4142 * dy)]; // screen offset (right, up) -> local x, z
  const wsScreen = (x, z) => [(x - z) * SXK, -(x + z) * K];                                                 // local ground point -> screen offset
  function buildWorkshop(g, parts) {
    const v = new Vox(), wg = new THREE.Group();
    wg.position.set(WS_OX, 0, WS_OZ);
    const lm = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    const lights = [], kinds = [], spillL = [], spillK = [], poolL = [], poolK = [], discs = [];
    const light = (m, kind) => { lights.push(m); kinds.push(kind); };
    const spill = (m, k = 1) => { spillL.push(m); spillK.push(k); };
    const pool = m => { poolL.push(m); poolK.push(1); };
    const stone = (x, y, z) => ((x * 7 + z * 3 + y) & 3) === 0 ? C.stone2 : C.stone;
    const S0 = sAt(WS_X);

    /* ground cover: 2 x 2 cells in the flat mesh, irregular like the village road */
    const taken = new Set(), TROD = C.path, TROD2 = C.path2;
    const cell = (x, z, col, h = 0.3) => parts.push(colorBox(2, h, 2, col, new THREE.Matrix4().makeTranslation(WS_OX + x + 1, h / 2, WS_OZ + z + 1)));
    const trodden = (pts, wid) => {
      for (let s = 0; s < pts.length - 1; s++) {
        const [ax, az] = pts[s], [bx, bz] = pts[s + 1], len = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t <= len; t++) {
          const px = ax + (bx - ax) * t / len, pz = az + (bz - az) * t / len, R = wid * 0.7 + 2;
          for (let cx = Math.floor((px - R) / 2) * 2; cx <= px + R; cx += 2) for (let cz = Math.floor((pz - R) / 2) * 2; cz <= pz + R; cz += 2) {
            const k = cx + ',' + cz;
            if (taken.has(k) || Math.hypot(cx + 1 - px, cz + 1 - pz) > wid * 0.5 * (0.55 + 0.8 * hash(cx, cz, 31))) continue;
            taken.add(k); cell(cx, cz, hash(cx, cz, 32) < 0.35 ? TROD2 : TROD);
          }
        }
      }
    };

    /* the hall: a log cabin, long axis along z; its long wall (+x) faces right-down, its gable end (+z) left-down */
    const WH = 14, HX0 = -37, HX1 = -12, HZ0 = -7, HZ1 = 38;
    const logs = y => ((y >> 1) & 1 ? C.timber : C.timber2);
    v.box(HX0, 0, HZ0, HX1, 1, HZ1, stone);
    for (let y = 2; y < WH; y++) for (let x = HX0; x <= HX1; x++) for (let z = HZ0; z <= HZ1; z++) {
      const px = x < HX0 + 2 || x > HX1 - 2, pz = z < HZ0 + 2 || z > HZ1 - 2;
      if (px || pz) v.set(x, y, z, px && pz ? C.timber : logs(y));
    }
    // roof: ridge along z, steep, red with snow thicker toward the crest; the end walls rise to it
    const RX0 = HX0 - 1, RX1 = HX1 + 1, RZ0 = HZ0 - 1, RZ1 = HZ1 + 1;
    const dist = x => Math.min(x - RX0, RX1 - x), rise = x => Math.floor(dist(x) * 1.0);
    for (let x = RX0; x <= RX1; x++) for (let z = RZ0; z <= RZ1; z++) {
      const base = WH + rise(x), end = z === RZ0 || z === RZ1, eave = dist(x) === 0;
      for (let y = WH; y <= base; y++) v.set(x, y, z, end && y < base - 1 ? C.timber2 : C.red);
      // snow in a few large calm patches and bands along the slope (a slow value noise), thicker toward the crest;
      // the red shows between them, as on the village roofs
      const sn = vnoise(z, x * 2.2, 12, 21) + 0.4 * Math.pow(dist(x) / 13, 1.3), snowy = !eave && !end && sn > 0.84;
      v.set(x, base + 1, z, end || eave ? C.red : snowy ? (sn < 0.88 ? C.snow2 : C.snow) : C.red);
    }
    // openings through a 2-thick wall: trim, a cross of bars, a lit pane behind. X: in a +x wall at xf; Z: in a +z wall at zf
    const opX = (z0, z1, y0, y1, xf, bars) => {
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) { v.del(xf, y, z); v.del(xf - 1, y, z); }
      for (let z = z0 - 1; z <= z1 + 1; z++) for (const x of [xf, xf - 1]) { v.set(x, y0 - 1, z, C.cream); v.set(x, y1 + 1, z, C.cream); }
      for (let y = y0; y <= y1; y++) for (const z of [z0 - 1, z1 + 1]) { v.set(xf, y, z, C.cream); v.set(xf - 1, y, z, C.cream); }
      if (bars) { const mz = (z0 + z1) >> 1, my = (y0 + y1) >> 1; for (let y = y0; y <= y1; y++) v.set(xf, y, mz, C.timber); for (let z = z0; z <= z1; z++) v.set(xf, my, z, C.timber); }
      light(lm(xf - 0.7, (y0 + y1 + 1) / 2, (z0 + z1 + 1) / 2, 0.3, y1 - y0 + 1, z1 - z0 + 1), 0);
      const w = z1 - z0 + 1, zc = (z0 + z1 + 1) / 2;
      spill(lm(xf + 1.1, (y0 - 1) / 2 + 1, zc, w + 4, y0 + 1, 1, Math.PI / 2));
      pool(lm(xf + 4.5, 0.35, zc, 10, w + 6, 1, 0, -Math.PI / 2));
    };
    const opZ = (x0, x1, y0, y1, zf, bars) => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { v.del(x, y, zf); v.del(x, y, zf - 1); }
      for (let x = x0 - 1; x <= x1 + 1; x++) for (const z of [zf, zf - 1]) { v.set(x, y0 - 1, z, C.cream); v.set(x, y1 + 1, z, C.cream); }
      for (let y = y0; y <= y1; y++) for (const x of [x0 - 1, x1 + 1]) { v.set(x, y, zf, C.cream); v.set(x, y, zf - 1, C.cream); }
      if (bars) { const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1; for (let y = y0; y <= y1; y++) v.set(mx, y, zf, C.timber); for (let x = x0; x <= x1; x++) v.set(x, my, zf, C.timber); }
      light(lm((x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, zf - 0.7, x1 - x0 + 1, y1 - y0 + 1, 0.3), 0);
      const w = x1 - x0 + 1, xc = (x0 + x1 + 1) / 2;
      spill(lm(xc, (y0 - 1) / 2 + 1, zf + 1.1, w + 4, y0 + 1));
      pool(lm(xc, 0.35, zf + 4.5, w + 6, 10, 1, 0, -Math.PI / 2));
    };
    opX(-3, 2, 6, 12, HX1, true); opX(28, 33, 6, 12, HX1, true);               // the long wall, either side of the porch
    opZ(-34, -30, 6, 12, HZ1, true); opZ(-20, -16, 6, 12, HZ1, true);           // the gable end
    {   // a lit round-ish window in the gable, framed in cream
      const xm = -24, y0 = WH + 2, y1 = WH + 6, zf = RZ1 + 1;
      v.box(xm - 3, y0 - 1, zf, xm + 2, y0 - 1, zf, C.cream); v.box(xm - 3, y1 + 1, zf, xm + 2, y1 + 1, zf, C.cream);
      v.box(xm - 3, y0, zf, xm - 3, y1, zf, C.cream); v.box(xm + 2, y0, zf, xm + 2, y1, zf, C.cream);
      v.box(xm, y0, zf, xm - 1, y1, zf, C.timber); v.box(xm - 2, (y0 + y1) >> 1, zf, xm + 1, (y0 + y1) >> 1, zf, C.timber);
      light(lm(xm - 0.5, (y0 + y1 + 1) / 2, zf + 0.1, 4, y1 - y0 + 1, 0.2), 0);
    }

    /* the porch: a cross-gable on the long wall, the great door under it */
    const PZ = 16, PW = 9, PX1 = HX1 + 6;
    for (let y = 2; y < WH; y++) for (let x = HX1 + 1; x <= PX1; x++) for (let z = PZ - PW; z < PZ + PW; z++) {
      const front = x >= PX1 - 1, side = z < PZ - PW + 2 || z >= PZ + PW - 2;
      if (front || side) v.set(x, y, z, front && side ? C.timber : logs(y));
    }
    v.box(HX1 + 1, 0, PZ - PW, PX1, 1, PZ + PW - 1, stone);
    for (let x = HX1 + 1; x <= PX1; x++) for (let z = PZ - PW; z < PZ + PW; z++) {
      const top = WH + Math.floor((PW - Math.abs(z + 0.5 - PZ)) * 1.1), front = x >= PX1 - 1;
      for (let y = WH; y <= top; y++) v.set(x, y, z, front && y < top - 1 ? C.timber2 : C.red);
      if (!front && vnoise(x * 1.5, z, 6, 23) + 0.1 * (top - WH) / 9 > 0.52) v.set(x, top + 1, z, C.snow); else v.set(x, top + 1, z, C.red);
    }
    const DZ0 = PZ - 4, DZ1 = PZ + 3, DY1 = 12;                                    // the door: 8 wide, 11 high
    for (let z = DZ0; z <= DZ1; z++) for (let y = 2; y <= DY1; y++) { v.del(PX1, y, z); v.del(PX1 - 1, y, z); }
    for (let y = 2; y <= DY1 + 1; y++) for (const z of [DZ0 - 1, DZ1 + 1]) { v.set(PX1, y, z, C.gold); v.set(PX1 - 1, y, z, C.gold); }
    for (let z = DZ0 - 1; z <= DZ1 + 1; z++) { v.set(PX1, DY1 + 1, z, C.gold); v.set(PX1 - 1, DY1 + 1, z, C.gold); }
    for (const [z0, z1] of [[DZ0 - 4, DZ0 - 3], [DZ1 + 3, DZ1 + 4]]) v.box(PX1 + 1, 2, z0, PX1 + 5, DY1, z1, C.door); // leaves swung out
    v.box(PX1 + 1, 0, DZ0 - 2, PX1 + 3, 0, DZ1 + 2, C.stone2); v.box(PX1 + 1, 1, DZ0 - 1, PX1 + 1, 1, DZ1 + 1, C.stone2); // steps
    light(lm(PX1 - 0.7, (2 + DY1 + 1) / 2, PZ, 0.3, DY1 - 1, 8), 3);
    pool(lm(PX1 + 8, 0.35, PZ, 14, 20, 1, 0, -Math.PI / 2));
    // sign board over the door, and a gold star on the gable
    v.box(PX1 + 1, WH + 1, PZ - 5, PX1 + 1, WH + 3, PZ + 4, C.cream);
    v.box(PX1 + 1, WH + 1, PZ - 5, PX1 + 1, WH + 1, PZ + 4, C.gold); v.box(PX1 + 1, WH + 3, PZ - 5, PX1 + 1, WH + 3, PZ + 4, C.gold);
    for (let z = PZ - 4; z <= PZ + 3; z += 2) v.set(PX1 + 1, WH + 2, z, C.red);
    v.box(PX1 - 1, WH + 9, PZ - 1, PX1, WH + 13, PZ, C.gold); v.box(PX1 - 1, WH + 11, PZ - 3, PX1, WH + 12, PZ + 2, C.gold);
    // chimney on the long slope, with its smoke
    const CHX = -22, CHZ = 2;
    v.box(CHX, WH + 2, CHZ, CHX + 3, WH + 15, CHZ + 3, (x, y) => hash(x, y, 9) < 0.3 ? C.stone2 : C.brick);
    v.box(CHX - 1, WH + 16, CHZ - 1, CHX + 4, WH + 16, CHZ + 4, C.snow);
    const smokeAt = new THREE.Vector3(CHX + 1.5 + WS_OX, WH + 18, CHZ + 1.5 + WS_OZ);
    // warm light along the roof's long edge at night: a strip lying on the slope, bright at the eave
    {
      const n = new THREE.Vector3(Math.SQRT1_2, Math.SQRT1_2, 0), up = new THREE.Vector3(-Math.SQRT1_2, Math.SQRT1_2, 0);
      const yAx = up.clone().negate(), xAx = new THREE.Vector3().crossVectors(yAx, n);
      const m = new THREE.Matrix4().makeBasis(xAx, yAx, n).scale(new THREE.Vector3(HZ1 - HZ0 + 4, 7, 1));
      m.setPosition(RX1 - 2.6, WH + 2.9, (HZ0 + HZ1) / 2 + 0.5);
      spill(m, 0.95);
    }

    /* paths: from the door past the sleigh, and along to the plank crossing and the platform's end */
    trodden([[-4, 16], [2, 10], [6, 0], [5, -9], [4, -14]], 8);
    trodden([[-4, 16], [20, 14], [40, 10], [54, 8]], 7);
    trodden([[54, 8], [52, 18], [41, 30]], 6);
    parts.push(part(S0 + 33, 0, 0.95, 7, 0.4, 12, C.timber2));                         // planks over the line
    parts.push(...strip(S0 - 37, S0 + 8, 6, 0.4, 0.8, 4.4, C.stone), ...strip(S0 - 37, S0 + 8, 4.1, 0.85, 0.15, 0.7, C.cream)); // the platform

    const gift = (x, y, z, w, h, d, col, rib) => {
      v.box(x, y, z, x + w - 1, y + h - 1, z + d - 1, col);
      v.box(x + w - 1, y, z + (d >> 1), x + w - 1, y + h - 1, z + (d >> 1), rib);   // down the +x face
      v.box(x + (w >> 1), y, z + d - 1, x + (w >> 1), y + h - 1, z + d - 1, rib);   // down the +z face
      v.box(x, y + h - 1, z + (d >> 1), x + w - 1, y + h - 1, z + (d >> 1), rib);   // over the top, both ways
      v.box(x + (w >> 1), y + h - 1, z, x + (w >> 1), y + h - 1, z + d - 1, rib);
    };
    gift(-6, 0, 29, 5, 4, 5, C.red, C.gold); gift(-1, 0, 31, 4, 4, 4, C.elfBlue, C.cream); gift(-5, 4, 30, 4, 3, 4, C.giftGreen, C.gold); // one group by the porch

    /* the sleigh: long axis along z, facing -z (up-right on screen). Curled-up runners, a gap under the body, a high
       curved back, a low front, a full sack. l runs from the back (0) to the front (24); xo across (0..7). */
    const SXL = -3, SZ0 = -14;
    const SB = (l0, l1, y0, y1, x0, x1, c) => v.box(SXL + x0, y0, SZ0 - l1, SXL + x1, y1, SZ0 - l0, c);
    for (const [a, b] of [[0, 1], [6, 7]]) {
      SB(1, 19, 0, 1, a, b, C.gold); SB(0, 0, 1, 2, a, b, C.gold);                                   // runners, thin, curling up at the front
      SB(19, 20, 2, 3, a, b, C.gold); SB(21, 22, 4, 5, a, b, C.gold); SB(23, 24, 6, 8, a, b, C.gold);
      SB(4, 5, 2, 4, a, b, C.post); SB(14, 15, 2, 4, a, b, C.post);                                  // struts: open air between runner and body
      SB(5, 13, 6, 7, a, b, C.red); SB(5, 13, 8, 8, a, b, C.gold);                                   // sides, with a gold rim
      SB(14, 19, 6, 6, a, b, C.red); SB(14, 19, 7, 7, a, b, C.gold);                                 // lower toward the front
      SB(4, 4, 6, 8, a, b, C.red); SB(4, 4, 9, 9, a, b, C.gold);
    }
    SB(1, 19, 5, 5, 0, 7, C.carriage);                                                                // floor
    SB(1, 1, 6, 14, 0, 7, C.red); SB(1, 1, 15, 15, 0, 7, C.gold);                                     // the back: high, and curling over
    SB(2, 2, 6, 12, 0, 7, C.red); SB(2, 2, 13, 13, 0, 7, C.gold);
    SB(3, 3, 6, 10, 0, 7, C.red); SB(3, 3, 11, 11, 0, 7, C.gold);
    SB(0, 0, 13, 16, 1, 6, C.gold);
    SB(19, 19, 6, 9, 0, 7, C.red); SB(19, 19, 10, 10, 1, 6, C.gold); SB(20, 20, 8, 10, 2, 5, C.gold); // the dash, with a scroll
    SB(4, 5, 6, 6, 2, 5, C.cream);                                                                    // seat
    SB(6, 13, 6, 8, 2, 5, C.sack); SB(6, 13, 9, 10, 1, 6, C.sack); SB(7, 12, 11, 11, 1, 6, C.sack);   // the sack: full, bulging over the rim
    SB(7, 12, 12, 12, 2, 5, C.sack); SB(8, 11, 13, 13, 3, 4, C.sack); SB(9, 10, 14, 14, 3, 4, C.red); SB(9, 10, 15, 15, 3, 4, C.sack);
    gift(SXL + 1, 6, SZ0 - 17, 5, 3, 4, C.elfBlue, C.cream);                                           // a parcel in the front
    gift(-10, 0, -20, 4, 4, 4, C.giftGreen, C.gold);                                                    // and one on the snow
    SB(1, 1, 16, 18, 7, 7, C.iron);                                                                    // lantern post at the back
    light(lm(SXL + 7.5, 19.5, SZ0 - 0.5, 3, 3, 3), 1);
    discs.push(lm(SXL + 4, 0.4, SZ0 - 12, 14, 32, 1, 0, -Math.PI / 2));                               // warm on the snow round it
    spill(lm(SXL + 8.1, 5.5, SZ0 - 12, 24, 6, 1, Math.PI / 2), 0.3);                                   // warm on its side

    /* three reindeer in a line in front of the sleigh (the village's shapes), facing -z. Only bodies and legs are here;
       the heads are one instanced mesh (below), so they can lift and turn. Gold reins join them to the sleigh. */
    const deer = zc => {
      const put = (a0, y0, d0, a1, y1, d1, c) => v.box(d0, y0, zc + 3 - a1, d1, y1, zc + 3 - a0, c);
      put(0, 3, 0, 5, 5, 1, C.deer); put(-1, 4, 0, 0, 5, 1, C.cream);
      put(0, 0, 0, 1, 2, 1, C.deer); put(4, 0, 0, 5, 2, 1, C.deer);
      put(2, 3, 0, 2, 5, 1, C.gold);                                       // harness strap
    };
    for (const zc of DEER_ZC) deer(zc);
    v.box(0, 5, -44, 0, 5, -42, C.gold); v.box(0, 6, -41, 0, 6, -39, C.gold); v.box(0, 7, -38, 0, 7, -36, C.gold); v.set(0, 8, -35, C.gold); // up to the dash
    v.box(0, 5, -59, 0, 5, -51, C.gold); v.box(0, 5, -74, 0, 5, -66, C.gold);                                         // deer to deer
    poolL.push(lm(1, 0.35, -62, 15, 48, 1, 0, -Math.PI / 2)); poolK.push(0.4);                                         // a faint warm pool under the team at night
    light(lm(1, 8, -80, 2, 2, 2), 4);                                                                                    // the lead's red nose (moved with its head)
    const noseIdx = lights.length - 1;
    const bowIdx = lights.length; for (let k = 0; k < 6; k++) light(lm(0, -50, 0, 0.001, 0.001, 0.001), 6); // a gold bow on each parcel (unlit, so the parcels read at night); placed by runWorkshop

    /* a short striped pole, a small decorated tree standing alone, two low lamps */
    { const px = -6, pz = -10; for (let y = 0; y < 12; y++) v.box(px, y, pz, px + 1, y, pz + 1, ((y >> 1) & 1) ? C.cream : C.red); v.box(px - 1, 12, pz - 1, px + 2, 13, pz + 2, C.gold); } // short, above the line by the door, clear of the elves' lanes
    {
      const [TX, TZ] = WL(44, 0);
      v.box(TX - 1, 0, TZ - 1, TX, 3, TZ, C.trunk);
      for (let t = 0; t < 3; t++) {
        const y0 = 3 + t * 4, r = 6 - t * 2;
        for (let y = 0; y < 4; y++) { const rr = Math.max(1, r - Math.floor(y * 0.9)); v.box(TX - rr, y0 + y, TZ - rr, TX + rr - 1, y0 + y, TZ + rr - 1, (x, yy, z) => (hash(x, z + yy, 3) < 0.35 ? C.pine : C.pine2)); }
        if (t) for (let k = 0; k < 5; k++) { const a = hash(t, k, 4) * 6.28; v.set(Math.round(TX + Math.cos(a) * (r - 1)), y0 + 1, Math.round(TZ + Math.sin(a) * (r - 1)) + 1, [C.red, C.gold, C.elfBlue][k % 3]); }
      }
      v.box(TX - 1, 15, TZ - 1, TX, 18, TZ, C.gold); v.box(TX - 3, 16, TZ - 1, TX + 2, 17, TZ, C.gold);
      for (let k = 0; k < 8; k++) { const a = k * 0.8 + 0.3, r = 5 - (k >> 1) * 1.2, y = 4 + k * 1.3 | 0; light(lm(TX + Math.cos(a) * r, y + 1, TZ + Math.sin(a) * r + 1.2, 1.4, 1.4, 1.4), 2 + 10 * k); }
    }
    const lamp = (x, z) => {
      v.box(x, 0, z, x + 1, 7, z + 1, C.post); v.box(x - 1, 8, z - 1, x + 2, 8, z + 2, C.post); v.box(x - 1, 12, z - 1, x + 2, 12, z + 2, C.snow);
      light(lm(x + 1, 10, z + 1, 3, 3, 3), 1);
      discs.push(lm(x + 1, 0.4, z + 1, 22, 22, 1, 0, -Math.PI / 2));
    };
    { const [lx, lz] = WL(30, -12); lamp(lx, lz); const [px, pz] = WL(-41, -27); lamp(px, pz); }

    /* the foreground: a frozen pond like the village's, and three small pines, low and sparse */
    {
      const [pcx, pcy, rx, ry] = [-10, -46, 17, 5.2];
      for (let cx = -80; cx <= 120; cx += 2) for (let cz = -20; cz <= 140; cz += 2) {
        const [sx, sy] = wsScreen(cx + 1, cz + 1), ex = (sx - pcx) / rx, ey = (sy - pcy) / ry;
        const d = Math.hypot(ex, ey);                               // the village pond: a clear oval, a darker rim outside 0.74
        if (d < 1) cell(cx, cz, d > 0.74 ? C.ice : C.pond, 0.25);
      }
      for (const [sx, sy, h] of [[-54, -40, 14], [47, -42, 12], [31, -55, 13]]) {
        const [x, z] = WL(sx, sy);
        v.box(x - 1, 0, z - 1, x, 2, z, C.trunk);
        for (let t = 0; t < 3; t++) { const r = 4 - t, y0 = 3 + t * 3; v.box(x - r, y0, z - r, x + r - 1, y0 + 1, z + r - 1, (xx, yy, zz) => (hash(xx, zz, 17) < 0.4 ? C.pine : C.pine2)); v.box(x - r + 1, y0 + 2, z - r + 1, x + r - 2, y0 + 2, z + r - 2, C.snow); }
        v.box(x - 1, 12, z - 1, x, 13, z, C.pine2); v.box(x - 1, 14, z - 1, x, 14, z, C.snow);
      }
    }

    const mesh = v.mesh(chunkMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    wg.add(mesh);
    const lampM = new THREE.InstancedMesh(wsBox, windows.material, lights.length);
    lights.forEach((m, i) => { lampM.setMatrixAt(i, m); lampM.setColorAt(i, DARK); });
    lampM.frustumCulled = false; wg.add(lampM);
    const spillMesh = new THREE.InstancedMesh(windows.geometry, spills.material, spillL.length);
    const poolMesh = new THREE.InstancedMesh(windows.geometry, pools.material, poolL.length);
    spillL.forEach((m, i) => { spillMesh.setMatrixAt(i, m); spillMesh.setColorAt(i, DARK); });
    poolL.forEach((m, i) => { poolMesh.setMatrixAt(i, m); poolMesh.setColorAt(i, DARK); });
    spillMesh.frustumCulled = poolMesh.frustumCulled = false; wg.add(spillMesh, poolMesh);
    const discMesh = instanced(windows.geometry, lampPoolMat, discs); discMesh.instanceColor = null; wg.add(discMesh);
    const mk = (geo, n) => { const m = new THREE.InstancedMesh(geo, deerMat, n); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; wg.add(m); return m; };
    const elfA = mk(ELF_GEO[0], 3), elfB = mk(ELF_GEO[1], 3), parcel = mk(PARCEL_GEO, 6), headM = mk(HEAD_GEO, 3);
    g.add(wg);
    ws = { lampM, kinds, spillMesh, poolMesh, spillK, poolK, nSpill: spillL.length, nPool: poolL.length, elfA, elfB, parcel, headM, noseIdx, bowIdx,
      clock: 0, dropped: [false, false, false], headK: [-1, -1, -1] };
    runWorkshop(0);
    for (let k = 0; k < WS_PUFFS; k++) smokeAt.toArray(puffO, (nHouse + STEAM + k) * 3);
    g.userData.ws = true;
  }

  function buildChunk(i) {
    const g = new THREE.Group(), x0 = X0(i), x1 = x0 + CHUNK, parts = [];
    const s0 = sAt(x0), s1 = sAt(x1);
    for (let s = s0; s < s1; s += 3) parts.push(part(s + 1.5, 0, 0.2, 3.4, 0.4, 7, C.ballast));
    for (let s = Math.ceil((s0 - 2) / 4) * 4 + 2; s < s1; s += 4) parts.push(part(s, 0, 0.5, 2, 0.4, 6, C.timber));
    if (TRIP_B >= x0 && TRIP_B < x1) buildWorkshop(g, parts); // Santa's workshop at the stop
    const track = new THREE.Mesh(mergeGeometries(parts), chunkMat);
    for (const p of parts) p.dispose();
    track.receiveShadow = true; track.castShadow = false;
    g.add(track);
    // trees: woods in uneven clumps with open clearings and one dead stand per stretch; sparse in the scene.
    // The line and a band in front of it are kept clear.
    const plan = plantChunk(i), mats = TREE_TIERS.map(() => []), dead = DEAD_GEO.map(() => []);
    // turned in 90 degree steps, by position, so neighbours don't match
    const turn = (x, z, sd) => Math.floor(hash(Math.floor(x * 8), Math.floor(z * 8), sd) * 4) * Math.PI / 2;
    for (const [k, x, z] of plan.pines) mats[k].push(new THREE.Matrix4().makeRotationY(turn(x, z, 48)).setPosition(x, 0, z));
    for (const [k, x, z] of plan.dead) dead[k].push(new THREE.Matrix4().makeRotationY(turn(x, z, 49)).setPosition(x, 0, z));
    const addTrees = (geo, list) => {
      if (!list.length) return;
      const im = instanced(geo, treeShapeMat, list);
      // the trip's trees cast no shadows (the woods would double the cost of the shadow pass). A chunk's trees are
      // culled as a whole when off screen, so the chunks preloaded either side of the view cost nothing to draw.
      im.instanceColor = null; im.castShadow = false; im.receiveShadow = true;
      im.computeBoundingSphere(); im.frustumCulled = true;
      g.add(im);
    };
    mats.forEach((m, k) => addTrees(TREE_GEO[k], m));
    dead.forEach((m, k) => addTrees(DEAD_GEO[k], m));
    travel.add(g);
    chunks.set(i, g);
  }
  function dropChunk(i) {
    const g = chunks.get(i);
    if (g.userData.ws) ws = null;
    g.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); // tree shapes are shared: kept
    travel.remove(g);
    chunks.delete(i);
  }
  function runTrip(dt) {
    if (trip.active) { // the view follows the loco, from the village to its copy one loop on
      const target = Math.min(TRIP_L, Math.max(0, trackFrame(train.a).X));
      trip.camX += (target - trip.camX) * Math.min(1, dt * 1.2);
      setVillage(trip.camX > TRIP_L / 2 ? TRIP_L : 0); // swapped while it's far off screen (the scene in between)
    }
    const moved = pan(false);
    // hide the village while it's off screen; its lights stay (the light count is part of every shader, and
    // changing it mid-glide would recompile them all)
    const show = Math.abs(trip.shownX - trip.villageX) < 330;
    if (show !== trip.villageShown) { trip.villageShown = show; for (const o of village.children) if (!o.isLight) o.visible = show; }
    // load chunks near the screen (one per frame, so nothing hitches), drop far ones
    let built = false;
    for (let i = 0; i < NCH; i++) {
      const d = Math.abs(X0(i) + CHUNK / 2 - trip.shownX), has = chunks.has(i);
      if (!has && d < 290 && !built) { buildChunk(i); built = true; }
      else if (has && d > 360) dropChunk(i);
    }
    return moved;
  }
  /* ---------- smoke and steam ---------- */
  const PUFFS = 8, STEAM = 10, nHouse = chimneys.length * PUFFS, nPuffs = nHouse + STEAM + WS_PUFFS;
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
  travel.add(smoke); // house smoke origins are in village coordinates (+ the village's offset), steam in root coordinates
  const puffLife = i => (i < nHouse ? 6 : i < nHouse + STEAM ? 2.5 : 5);
  const puffAge = Float32Array.from({ length: nPuffs }, (_, i) => (i < nHouse ? (i % PUFFS) / PUFFS : i < nHouse + STEAM ? (i - nHouse) / STEAM : (i - nHouse - STEAM) / WS_PUFFS) * puffLife(i));

  let lampOn = 0, elapsed = 0;
  const col = new THREE.Color();
  return {
    // test hooks: 'halt' parks the train at the halt; 'steep' parks it on the steepest part of the curve (right of
    // the halt, climbing toward the bridge); 'none' hides it; a number 0..1 runs it from the left edge to the right
    setTrain(f) {
      if (f === 'halt') Object.assign(train, { state: 'dwell', timer: 1e9, dir: 1, a: HALT_S + 17 });
      else if (f === 'steep') Object.assign(train, { state: 'dwell', timer: 1e9, dir: 1, a: sAt(70) });
      else if (typeof f === 'string' && f[0] === '@') Object.assign(train, { state: 'dwell', timer: 1e9, dir: 1, a: sAt(+f.slice(1)) }); // '@300': stands at screen x 300 on the trip's line
      else if (f === 'none') Object.assign(train, { state: 'gap', timer: 1e9 });
      else Object.assign(train, { state: 'out', dir: 1, v: MAXV, a: S_LEFT + f * (S_RIGHT - S_LEFT) });
      placeTrain();
    },
    trainState: () => ({ ...train }),
    panning: false,
    // the J key: take the next train out on a trip (bring one in from the left if the line is empty)
    requestTrip() { trip.want = true; if (train.state === 'gap') train.timer = Math.min(train.timer, 0.5); },
    villageOffset: village.position, // where the village group sits (the shadow grid is aligned to it)
    // the view's position along the line, not reset at the end of a trip (the falling snow slides by its changes)
    viewX: () => trip.shownX + trip.loops * TRIP_L,
    // test hooks: put the view at X now (loading every chunk near it), and count the woods' trees against the old rule
    setView(X) {
      trip.camX = X; pan(true);
      setVillage(X > TRIP_L / 2 ? TRIP_L : 0);
      const show = Math.abs(trip.shownX - trip.villageX) < 330;
      trip.villageShown = show; for (const o of village.children) if (!o.isLight) o.visible = show;
      for (let i = 0; i < NCH; i++) {
        const d = Math.abs(X0(i) + CHUNK / 2 - trip.shownX), has = chunks.has(i);
        if (!has && d < 290) buildChunk(i); else if (has && d > 360) dropChunk(i);
      }
    },
    woodsStats() {
      const n = { pines: 0, dead: 0, legacyPines: 0 };
      for (let i = 0; i < NCH; i++) if (!isScene(i)) {
        const a = plantChunk(i), b = plantChunk(i, true);
        n.pines += a.pines.length; n.dead += a.dead.length; n.legacyPines += b.pines.length;
      }
      return n;
    },
    tripState: () => ({ active: trip.active, want: trip.want, camX: trip.shownX, villageX: trip.villageX, chunks: [...chunks.keys()] }),
    // test hook: force every deer into a pose ('graze', 'up', 'lookL', 'lookR', 'walk' = mid-stride), or 'free'
    setDeer(pose) {
      for (const d of herd) {
        if (pose === 'free') { d.forced = false; d.state = 'up'; d.t = 1; continue; }
        d.forced = true; d.state = pose; d.x = d.hx; d.z = d.hz; d.dir = d.hdir; d.legT = 0.3; // back home, facing its home way
      }
      runDeer(0);
    },
    deerState: () => herd.map(d => d.state),
    // test hook: set the workshop's clock (seconds); the elves' loop and the reindeers' heads follow it. Returns the clock, or null with no workshop
    workshopClock(c) { if (!ws) return null; if (c !== undefined) { ws.clock = c; ws.headK.fill(-1); ws.dropped.fill(false); runWorkshop(0); } return ws.clock; },
    calm(on) { smoke.visible = !on; },
    update(t, dt) {
      elapsed += dt;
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
        for (let i = first; i < first + count - 1; i++, p++) { // front windows: wall spill and snow pool
          spills.setColorAt(p, col.setScalar(winLevel[i] * 0.6));
          pools.setColorAt(p, col.setScalar(winLevel[i] * 0.8));
        }
        const avg = sum / count;
        mat.emissive.setRGB(0.035 * avg, 0.02 * avg, 0.008 * avg);
      }
      spills.instanceColor.needsUpdate = pools.instanceColor.needsUpdate = true;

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
      for (let i = 0; i < glowM.length; i++) {
        const k = glowKind[i];
        glows.setColorAt(i, k === 0 ? col.copy(CLOCK_DAY).lerp(CLOCK_NIGHT, lampOn)
          : k === 1 ? col.copy(DARK).lerp(WARM, lampOn * 0.6)
          : col.copy(STABLE_DAY).lerp(STABLE_NIGHT, lampOn));
      }
      glows.instanceColor.needsUpdate = true;
      glassMat.color.copy(DARK).lerp(WARM, lampOn);

      if (ws) { // the workshop's lights are on all day, brighter at dusk
        const { lampM, kinds, spillMesh, poolMesh } = ws, day = 0.72 + 0.28 * lampOn;
        for (let i = 0; i < kinds.length; i++) {
          const k = kinds[i];
          if (k === 0) col.copy(DARK).lerp(WARM, day);
          else if (k === 1) col.copy(GLASS).lerp(LAMP, lampOn);
          else if (k === 3) col.copy(WARM).multiplyScalar(0.85 + 0.15 * lampOn);
          else if (k === 4) col.setRGB(1, 0.03, 0.02);
          else if (k === 6) col.copy(WARM);                                  // the lead's nose
          else col.copy(DARK).lerp(FAIRY[(k / 10 | 0) % FAIRY.length], Math.max(0.35, lampOn * (0.75 + 0.25 * Math.sin(elapsed * 1.7 + k * 0.37))));
          lampM.setColorAt(i, col);
        }
        lampM.instanceColor.needsUpdate = true;
        for (let i = 0; i < ws.nSpill; i++) spillMesh.setColorAt(i, col.setScalar(0.6 * lampOn * ws.spillK[i]));
        for (let i = 0; i < ws.nPool; i++) poolMesh.setColorAt(i, col.setScalar(0.8 * lampOn * ws.poolK[i]));
        spillMesh.instanceColor.needsUpdate = poolMesh.instanceColor.needsUpdate = true;
      }
      if (ws) runWorkshop(dt);
      runTrain(dt);
      this.panning = runTrip(dt);
      runDeer(dt);

      const trainVisible = train.state !== 'gap';
      for (let i = 0; i < nPuffs; i++) {
        const life = puffLife(i);
        let a = puffAge[i] + dt;
        if (a >= life) { a -= life; if (i >= nHouse && i < nHouse + STEAM) locoChimney.toArray(puffO, i * 3); }
        puffAge[i] = a;
        const k = a / life, rise = i < nHouse ? a * 2.1 : i < nHouse + STEAM ? a * 3 : a * 2.4;
        const ox = i < nHouse ? village.position.x : 0, oz = i < nHouse ? village.position.z : 0;
        M.compose(V.set(puffO[i * 3] + ox + a * 0.9 + Math.sin(a * 2) * 0.4, puffO[i * 3 + 1] + rise, puffO[i * 3 + 2] + oz - a * 0.4),
          Q.identity(), S.setScalar(2 + a * (i < nHouse ? 0.5 : i < nHouse + STEAM ? 1 : 0.7)));
        smoke.setMatrixAt(i, M);
        puffAlpha.array[i] = (i >= nHouse && i < nHouse + STEAM && !trainVisible) || (i >= nHouse + STEAM && !ws) ? 0 : Math.min(1, k * 12) * (1 - k) * 0.8;
      }
      smoke.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
  };
}
