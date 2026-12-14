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
// THE SCHEDULE: what each pass of the train is, in order, round and round for ever. 'village' is an ordinary visit to the home village (the usual
// train pass and halt, no journey); 'workshop', 'seaside' and 'fair' take that journey. The first cycle after load starts at the top. Change it here.
export const VISITS = ['village', 'village', 'workshop', 'village', 'village', 'seaside', 'village', 'village', 'fair'];
const JOURNEYS = ['workshop', 'seaside', 'fair'];   // the J key takes these in turn
const TRIP_L = 1340, TRIP_B = 670;
// Gentle S-curves through the woods so the train is rarely seen side-on: a sine of n half-waves between two level points,
// windowed by sin^2 so the line leaves and joins level with no kink. Steepest slope = amp * 2 pi n / length (kept near 0.3,
// the village's own S-curve). A different shape in each stretch: the first woods (1.5 waves, ending level at X 520 so the seaside's bend can start at 541 and the workshop's stop is level),
// and the second woods (1 wave the other way, wider). Both trips share the first woods exactly: chunks are laid before the kind is chosen. The waves
// start after the village's own track mesh (to X 170) and end before the village copy's (from X 1170), so every drawn piece meets the line.
const wave = (X, X0, X1, amp, n) => X <= X0 || X >= X1 ? 0 : amp * Math.sin(2 * Math.PI * n * (X - X0) / (X1 - X0)) * Math.sin(Math.PI * (X - X0) / (X1 - X0)) ** 2;
const WOODS_1 = X => wave(X, 180, 520, 10, 1.5), WOODS_2 = X => wave(X, 780, 1170, -15, 1);
const tripSy = X => X <= 120 ? trackSy(X) : X >= TRIP_L - 120 ? trackSy(X - TRIP_L)
  : TRACK_RIGHT + (TRACK_LEFT - TRACK_RIGHT) * smooth(900, 1100, X) + WOODS_1(X) + WOODS_2(X);
// the centre line in the world, sampled every 1 unit of screen x, with arc length along it
const Gf = (sx, sy) => { const v = sx / SXK, u = (-7 * CY - sy) / K; return [(u + v) / 2, (u - v) / 2]; };

/* SEASIDE (round 1): the second journey. Out and back on the same line: village, woods, coast, woods, village. The
   line ends in a covered station on the shore. Everything there is placed from the view's centre at the stop
   (screen x SEA_XC along the line, the loco's view while the train stands). The track runs level, then bends into
   the station's straight, which lies along world -z (up and to the right on screen, the village's isometric angle):
   the open end faces the arriving train at +z. SEA_OX, SEA_OZ is the open end's centre (whole units); the bend's
   start is worked out from it so the line meets that point exactly. */
const SEA_XC = 690;
const [SEA_OX, SEA_OZ] = Gf(SEA_XC - 36, 6).map(Math.round);                     // the open end, about (-36, +6) from the view's centre
const SEA_LS = 58;                                                                 // the station's length along the track
const SEA_X1 = SXK * (SEA_OX - SEA_OZ), SEA_Y1 = -7 * CY - (SEA_OX + SEA_OZ) * K;  // screen position of the open end
const SEA_XB = SEA_X1 - (SEA_Y1 + 22) * 4;                                         // the bend starts here (level -22, easing to slope 0.5)
const seaSy = X => X <= SEA_XB ? tripSy(X) : X < SEA_X1 ? TRACK_RIGHT + 0.5 * (X - SEA_XB) ** 2 / (2 * (SEA_X1 - SEA_XB)) : SEA_Y1 + 0.5 * (X - SEA_X1);
// the coast, in screen units from the view's centre: a stepped shore (bands of 12, jogs of 4), a rocky point with
// the lighthouse, the sea beyond. Used by the ground, the woods (nothing in the water) and the scene.
const seaStep = sy => 4 * Math.round((hash(Math.floor((sy + 90) / 12), 7) - 0.5) * 3);
const rag = (a, b, sd) => hash(Math.floor(a / 6), Math.floor(b / 6), sd) - 0.5;   // blocky ragged edges, in bands of 6
const coveK = sy => smooth(-58, -50, sy) * (1 - smooth(-14, -6, sy));          // the cove, lower right: the shore pulled in by 14
const shoreRel = sy => (sy > 14 ? 41 : 30) + seaStep(sy) - 14 * coveK(sy);     // x of the shore; further out under the cliffs
const onPoint = (rx, sy) => (rx < 74 && ((rx - 59) / 15) ** 2 + ((sy - 10) / 11) ** 2 < 1) || (rx < 59 && Math.abs(sy - 10) < 6);
// the cliffs: a headland along the coast from sy ~24 up and off the top edge, and a spur on along the top for widescreen.
// A low terrace on the landward sides, the high cap inside; the faces drop straight into the sea.
const spurAt = (rx, sy) => rx > 38 && sy > 54 + 4 * rag(rx, 0, 44);
const headAt = (rx, sy) => rx > 22 + 8 * rag(sy, 0, 42) && sy > 19 + 6 * rag(rx, 0, 41) && rx < shoreRel(sy) && !onPoint(rx, sy);
const cliffAt = (rx, sy) => {
  const sp = spurAt(rx, sy);
  if (!sp && !headAt(rx, sy)) return 0;
  const cap = sp ? sy > 60 + 4 * rag(rx, 0, 44) : rx > 28 + 8 * rag(sy, 0, 42) && sy > 25 + 6 * rag(rx, 0, 41), q = hash(Math.floor(rx / 4), Math.floor(sy / 4), 43);
  return cap ? 12 + Math.floor(q * 3) : 6 + Math.floor(q * 2);
};
const inSea = (rx, sy) => rx > shoreRel(sy) && !onPoint(rx, sy) && !spurAt(rx, sy);

function makeLine(syOf, xEnd) {
  const pts = [], s = [];
  for (let a = -340, len = 0; a <= xEnd; a++) {
    const p = Gf(a, syOf(a)), q = pts[pts.length - 1];
    if (q) len += Math.hypot(p[0] - q[0], p[1] - q[1]);
    pts.push(p); s.push(len);
  }
  return { pts, s, len: s[s.length - 1] };
}
/* THE FAIR (round 1): the third journey, a loop like the workshop's. Its line is the workshop's with a dip round the stop, so the halt
   lies low (sy -40) and the fair has the picture above it. The dip starts after X 540 (every chunk built before the kind is chosen lies
   on the shared line), eases down 18 to a level stretch from X 640 to 740 (the stop's view, centred on FAIR_X), and back up by X 840,
   steepest 0.27 (the village's own S-curve is about 0.3). */
const FAIR_X = TRIP_B + 17, FAIR_DIP = 18;
const fairSy = X => tripSy(X) - FAIR_DIP * smooth(540, 640, X) * (1 - smooth(740, 840, X));
/* THE WORKSHOP'S BEND (fair round 4): the workshop's line was dead straight across its stop. It now sags gently round the stop: a raised
   cosine, WS_BEND low at the stop's view centre (TRIP_B + 17), rising softly to the shared line WS_BEND_W either side (X 567 to 807), level
   where it joins. Steepest 0.13. Every chunk built before the kind is chosen (X < 540) lies on the shared line, so nothing pops. */
const WS_BEND = 10, WS_BEND_W = 120;
const wsBend = X => Math.abs(X - TRIP_B - 17) < WS_BEND_W ? WS_BEND * (0.5 + 0.5 * Math.cos(Math.PI * (X - TRIP_B - 17) / WS_BEND_W)) : 0;
const wsSy = X => tripSy(X) - wsBend(X);
const SY_OF = { workshop: wsSy, seaside: seaSy, fair: fairSy };
const syOfKind = kind => SY_OF[kind] || tripSy;   // no kind (at home): the shared line, which every kind follows near the village
const LINES = { workshop: makeLine(wsSy, TRIP_L + 340), seaside: makeLine(seaSy, SEA_XC + 120), fair: makeLine(fairSy, TRIP_L + 340) };
let LINE = LINES.workshop; // the line in use: the workshop's loop, the seaside's out-and-back or the fair's loop (all the same up to screen x ~540; at home, the workshop's)
const sAt = a => LINE.s[Math.round(a) + 340]; // arc length at screen x a
const arcAt = (line, X) => { const i = Math.floor(X) + 340; return line.s[i] + (line.s[i + 1] - line.s[i]) * (X - Math.floor(X)); };
// position and heading at arc length s, offset c across the track (+ toward the camera)
function trackFrame(s, c = 0) {
  const TRACK_S = LINE.s, TRACK_PTS = LINE.pts;
  s = Math.min(LINE.len, Math.max(0, s));
  let lo = 0, hi = TRACK_S.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TRACK_S[m] <= s) lo = m; else hi = m; }
  const [ax, az] = TRACK_PTS[lo], [bx, bz] = TRACK_PTS[hi], f = (s - TRACK_S[lo]) / (TRACK_S[hi] - TRACK_S[lo] || 1);
  const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l; // tangent; across is (-tz, tx)
  return { x: ax + (bx - ax) * f - tz * c, z: az + (bz - az) * f + tx * c, angle: Math.atan2(-tz, tx), X: lo - 340 + f };
}
const TRACK_LINE = LINES.workshop.pts.slice(0, 681).filter((_, i) => i % 6 === 0); // the village's part, coarse, for distance tests
const nearTrack = (x, z, m) => segDist(x, z, TRACK_LINE) < m;

const DARK = new THREE.Color(0x27344d), GLASS = new THREE.Color(0x8792ab), WARM = new THREE.Color(0xffb44a), LAMP = new THREE.Color(0xffd27a);
// bulb colours: light tints, so each bulb is bright in black and white too, not just in colour
const FAIRY = [0xff6a5c, 0xffd658, 0x8cf59c, 0x8cc6ff, 0xfff3d4].map(c => new THREE.Color(c));
const FAIR_BULBS = [0xffc25a, 0xfff0cc, 0x8fe6d8, 0xf2a6cc].map(c => new THREE.Color(c)); // the fair's bulbs: amber, cream, soft teal, soft rose (light kinds 100 and up)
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
// 'spill' half-disc whose bright edge sits against a wall (last row); 'wall' bright at the top, fading down;
// 'discSoft', 'poolSoft', 'wallSoft': the same three, fading to nothing at every edge (the workshop's)
function glowTexture(shape) {
  const n = 16, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = shape === 'disc' ? Math.hypot(x - 7.5, y - 7.5) / 8
      : shape === 'spill' ? Math.hypot((x - 7.5) / 8, (n - 0.5 - y) / n)
      : shape === 'discSoft' ? Math.hypot(x - 7.5, y - 7.5) / 7.5
      : shape === 'poolSoft' ? Math.hypot((x - 7.5) / 7.5, (n - 0.5 - y) / (n - 1))
      : shape === 'wallSoft' ? Math.hypot((x - 7.5) / 7.5, (n - 0.5 - y) / n * 0.95)
      : (n - 0.5 - y) / n * 0.95 + Math.abs(x - 7.5) / 40;
    // the soft shapes reach nothing at their outer rows and columns, so no plane shows a straight cut edge
    const a = shape.endsWith('Soft') ? (d < 0.4 ? 1 : d < 0.62 ? 0.7 : d < 0.82 ? 0.4 : d < 1 ? 0.18 : 0)
      : d < 0.45 ? 1 : d < 0.75 ? 0.55 : d < 1 ? 0.25 : 0;
    data.set([255, 168, 70, Math.round(a * 255)], (y * n + x) * 4);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// the lighthouse beam: a soft wedge lying flat at the lantern's height. Along its length (texture x, 0 at the lantern):
// narrow at the lantern, widening, fading to nothing at the far end; across it, soft edges. Linear filtering, no hard edge anywhere.
function beamTexture() {
  const W = 128, H = 64, data = new Uint8Array(W * H * 4), ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  for (let iy = 0; iy < H; iy++) for (let ix = 0; ix < W; ix++) {
    const u = (ix + 0.5) / W, vv = (iy + 0.5) / H, hw = 0.03 + 0.47 * u, d = Math.abs(vv - 0.5) / hw;
    const a = (1 - ss(0.3, 1, d)) * Math.pow(1 - u, 1.3) * ss(0, 0.05, u) * (0.6 + 0.4 * (1 - Math.min(1, d)));
    data.set([255, 232, 170, Math.round(a * 255)], (iy * W + ix) * 4);
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}
const BEAM_TURN = 12, BEAM_L = 70, BEAM_W = 42; // seconds a turn; the wedge's length and its width at the far end (voxels)
// off by day, faint at dusk, full at night, easing out through the dawn (the lamps come on at t 0.73)
const beamLevel = t => t > 0.5 ? 0.25 * smooth(0.70, 0.73, t) + 0.75 * smooth(0.76, 0.86, t)
  : 0.75 * (1 - smooth(0.14, 0.24, t)) + 0.25 * (1 - smooth(0.27, 0.30, t));
const FACE_CAM = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(0.6124, 0.5, 0.6124), new THREE.Vector3(), new THREE.Vector3(0, 1, 0))); // a plane that faces the camera
const FLARE = new THREE.Color(0xfff0c8);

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
// dead trees: dark trunk (2x2) with a few long, slim, forked limbs that climb up and out. No snow. A limb is a clean staircase: each step
// is one voxel thick and one voxel tall (2 x 2 only for the first step off the trunk), 'adv' voxels further out and one higher than the
// last, and overlaps it by exactly one voxel along the limb, so each step shares a face with the next: solid, with no bulges, jogs or gaps.
// adv 2 is a shallow limb, adv 1 a steep one. A fork leaves the top of a step across the limb (toward or away from the camera), a clear
// 90 degrees to it, and climbs as a thin staircase of its own. Few limbs, well apart, so the crown reads as branching, not as a mass.
function deadGeometry(kind) {
  const parts = [], M = new THREE.Matrix4(), D = C.deadwood, D2 = C.deadwood2;
  const box = (w, h, d, x, y, z = 0, c = D) => parts.push(tagSnow(colorBox(w, h, d, c, M.makeTranslation(x, y + h / 2, z))));
  // one block: along `axis` from lo to hi, up from y by h, across from p0 by t
  const seg = (axis, lo, hi, y, h, p0, t) => axis === 'x' ? box(hi - lo, h, t, (lo + hi) / 2, y, p0 + t / 2) : box(t, h, hi - lo, p0 + t / 2, y, (lo + hi) / 2);
  // axis 'x' or 'z', dir +1/-1, d0 the first step's reach from the trunk's face, y0 its base; fork = [step, steps, side +1/-1]
  const limb = (axis, dir, d0, y0, n, steep = false, fork = null) => {
    const adv = steep ? 1 : 2, cross = axis === 'x' ? 'z' : 'x';
    for (let i = 0; i < n; i++) {
      const lo = i === 0 ? 0 : d0 + adv * i - 1, hi = d0 + adv * (i + 1), y = y0 + i, big = i === 0;
      seg(axis, dir > 0 ? lo : -hi, dir > 0 ? hi : -lo, y, big ? 2 : 1, big ? -1 : 0, big ? 2 : 1);
      if (fork && fork[0] === i) {
        const [, m, side] = fork, p0 = dir > 0 ? lo + 1 : -(lo + 2);
        for (let j = 0; j < m; j++) {
          const flo = j === 0 ? 0 : 2 * j - 1, fhi = 2 * (j + 1);
          seg(cross, side > 0 ? flo : 1 - fhi, side > 0 ? fhi : 1 - flo, y + 1 + j, 1, p0, 1);
        }
      }
    }
  };
  const stem = (h, c = D2, x = 0) => box(2, h, 2, x, 0, 0, c);
  if (kind === 0) {            // tall, bare spruce: four limbs, one fork
    stem(16); box(1, 6, 1, 0, 16);
    limb('x', 1, 1, 6, 4, false, [2, 2, 1]); limb('z', -1, 1, 9, 3); limb('x', -1, 1, 12, 4); limb('z', 1, 1, 15, 2); limb('x', 1, 1, 18, 2);
  } else if (kind === 1) {     // medium, a jog in the trunk, a broken top
    stem(8); box(2, 5, 2, 0.5, 8, 0, D2); box(1, 2, 1, 1, 13);
    limb('x', -1, 1, 5, 4, false, [2, 2, -1]); limb('x', 1, 1, 9, 3, true); limb('z', 1, 1, 11, 2);
  } else if (kind === 2) {     // short, the trunk forks in two at once, one fork longer
    stem(5);
    limb('x', -1, 1, 5, 4, true); limb('x', 1, 1, 5, 3, false, [1, 2, 1]);
  } else {                     // tallest and slimmest: a few limbs, a Y at the crown
    stem(20); box(1, 6, 1, 0, 20);
    limb('x', 1, 1, 9, 4, false, [2, 2, 1]); limb('z', -1, 1, 13, 3); limb('x', -1, 1, 16, 3);
    limb('x', 1, 1, 20, 3, true); limb('x', -1, 1, 21, 3, true);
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
  const modelIn = vox => (cx, cz, rot, y0 = 0) => {
    const put = (x, y, z, c) => { const [wx, wz] = turn(x + 0.5, z + 0.5, rot); vox.set(cx + Math.floor(wx), y + y0, cz + Math.floor(wz), c); };
    const box = (x0, y0_, z0, x1, y1, z1, c) => {
      for (let x = x0; x <= x1; x++) for (let y = y0_; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, typeof c === 'function' ? c(x, y, z) : c);
    };
    const at = (x, y, z) => { const [wx, wz] = turn(x, z, rot); return V.set(cx + wx, y + y0, cz + wz); };
    return { put, box, at };
  };
  const model = modelIn(stat);
  // a market stall, front (+z local) open with a counter, a striped awning and three bulbs under it; the village's and the fair's.
  // awn: [stripe, stripe]; goods: two colours on the counter; bulb(p, x) and glow(p) take world points
  function stallShape({ box, put, at }, n, awn, goods, bulb, glow) {
    box(0, 0, 0, 5, 4, 0, C.timber2);
    box(0, 0, 1, 0, 1, 1, C.timber2); box(5, 0, 1, 5, 1, 1, C.timber2);
    box(0, 0, 2, 1, 4, 3, C.timber); box(4, 0, 2, 5, 4, 3, C.timber);
    box(2, 0, 2, 3, 1, 3, C.timber2);
    box(2, 2, 2, 2, 2, 3, goods[0]); box(3, 2, 2, 3, 2, 3, goods[1]);
    box(-1, 5, -1, 6, 5, 3, C.timber);
    box(-1, 6, -1, 6, 6, 3, (x, y, z) => (hash(x, z, n) < 0.2 ? C.snow2 : C.snow));
    for (let x = -1; x <= 6; x++) { const c = awn[((x + 1) >> 1) % 2]; put(x, 5, 4, c); put(x, 4, 4, c); }
    for (const x of [0.5, 3, 5.5]) bulb(at(x, 3.5, 5), x);
    glow(at(3, 0, 6));
  }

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
  let treeMat, TREE;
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
    const f0 = fairyM.length;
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
    // what the workshop's copy shares: the needles' geometry and material, the bulbs' positions and phases, the star's height
    TREE = { px: PX, pz: PZ, geo: m.geometry, mat: treeMat, fairy: fairyM.slice(f0), fairyD: fairyD.slice(f0), starY: y + 1 };
    // no glow pool at its foot; its real light stands out in the square, so it lights the cobbles, not the needles
    realLight(new THREE.Vector3(PX + 9, 10, PZ + 9), 55, 22);

    const AWN = [[C.red, C.cream], [C.roofGreen, C.cream], [C.roofSlate, C.cream], [C.red, C.gold]];
    const GOODS = [C.gold, C.red, C.pine2, C.carriage];
    const stall = (cx, cz, rot, n) => stallShape(model(cx, cz, rot), n, AWN[n], [GOODS[n % 4], GOODS[(n + 1) % 4]],
      (p, x) => { fairyM.push(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)); fairyD.push(n * 3 + x * 2); }, p => groundGlow(p, 6, 6));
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
  // The village's own bed and sleepers run 340 units left of the centre, well past any screen at home. When the village stands again at the end of the workshop's loop
  // that left end lies over the chunks' track (a different line there): so it is drawn apart, and only while the village stands at home. (Round 3: the extra track in wide views.)
  const LEFT_S = sAt(-170), BED = strip(0, sAt(340), 0, 0.2, 0.4, 7, C.ballast), LEFT_N = BED.filter((_, i) => 3 * i + 1.5 < LEFT_S).length;
  const trackParts = [
    ...BED.slice(LEFT_N),                                                     // bed, edge to edge and beyond (the trip's part is built in chunks); its left end is a mesh of its own (see leftBed)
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
  // The left end of the bed and sleepers (one mesh, built below) shows only while the village stands at home; at the loop's end it would lie over the chunks' track.
  // Called wherever the village's visibility changes.
  function bedEnds() { leftBed.visible = trip.villageShown && trip.villageX === 0; }
  const leftParts = BED.slice(0, LEFT_N);   // and, below, the sleepers that stand on it, as boxes of the same colour
  const sleeperM = [], leftSleepers = [];

  for (let s = 2; s < sAt(340); s += 4) if (Math.abs(s - CROSS_S) > 4) {
    const f = trackFrame(s);
    (s < LEFT_S ? leftSleepers : sleeperM).push(new THREE.Matrix4().compose(V.set(f.x, 0.5, f.z), Q.setFromAxisAngle(UP, f.angle), S.set(1, 1, 1)));
  }
  const sleepers = instanced(colorBox(2, 0.4, 6, 0xffffff, new THREE.Matrix4()), new THREE.MeshLambertMaterial({ color: C.timber }), sleeperM);
  sleepers.instanceColor = null; sleepers.receiveShadow = true;
  village.add(sleepers);
  for (const m of leftSleepers) leftParts.push(colorBox(2, 0.4, 6, C.timber, m));
  const leftBed = new THREE.Mesh(mergeGeometries(leftParts), trackMesh.material);
  leftBed.receiveShadow = true; leftBed.castShadow = true; leftBed.userData.bedEnd = true; village.add(leftBed);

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
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), dM = new THREE.Matrix4(), hM = new THREE.Matrix4(), pM = new THREE.Matrix4(), aM = new THREE.Matrix4();
  const ANT_C = new THREE.Vector3(4, 10.5, 0); // the antlers' middle in the deer parts' frame (the turn about it keeps the bar square to the body)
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
      // the antlers go with the head but keep the body's heading: turned with the head, at a turn of about 45 degrees the pair lines up along the view and reads as one horn
      aM.copy(hM).multiply(pM.makeTranslation(ANT_C.x, ANT_C.y, ANT_C.z)).multiply(pM.makeRotationY(-d.look)).multiply(pM.makeTranslation(-ANT_C.x, -ANT_C.y, -ANT_C.z));
      deerMesh.antUp.setMatrixAt(i, d.stag && head === 'up' ? aM : ZERO);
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
  // the workshop's glows: same material kind (so no new program), soft-edged textures
  const wsSpillMat = additive(glowTexture('wallSoft')), wsPoolMat = additive(glowTexture('poolSoft')), wsDiscMat = additive(glowTexture('discSoft'));
  const fairDiscMat = additive(wsDiscMat.map);   // the fair's discs: the soft disc with a colour per copy, like the pools (no new program)
  const beamMat = additive(beamTexture()), haloMat = additive(wsDiscMat.map);   // the same material kind as the other glows (map, instanced, per-copy colour): no new program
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
  const MAXV = 12, ACC = 2.5, DWELL = 9, DWELL_TRIP = 25, OFFS = [0, -12, -23, -34];
  const S_LEFT = sAt(-170), S_RIGHT = sAt(170), entry = dir => (dir > 0 ? S_LEFT - 10 : S_RIGHT + 10);
  let visitIdx = 0; const visitLog = []; let visitTotal = 0; // where the schedule (VISITS) has got to; the last 64 visits taken, for the tests
  const train = { state: 'gap', timer: 4, dir: 1, a: S_LEFT, v: 0, stops: [], dwell: [], turn: [], inside: false, visit: 'village' };
  // a trip: from the village halt, stop at the placeholder halt, then at the village halt again one loop on
  // dwell: the workshop 30 s; the village halt 25 s after a journey (and 25 s before one, below)
  // the loops (workshop, fair) each on their own line: the stops and the loop's length in arc length differ, the fair's line having its dip
  const loopOf = line => ({ stops: [arcAt(line, TRIP_B) + 17, arcAt(line, TRIP_L + HALT_A) + 17], ds: arcAt(line, TRIP_L + HALT_A) - arcAt(line, HALT_A) });
  const LOOPS = { workshop: loopOf(LINES.workshop), fair: loopOf(LINES.fair) }, TRIP_DWELL = [30, DWELL_TRIP];
  // kind: 'workshop' or 'fair' (the loops) or 'seaside' (out and back). The schedule (VISITS) says which; a trip asked for by key
  // (wantKind) takes that kind, and J (no kind) takes the next of JOURNEYS after the last kind taken (the first J: the workshop).
  const trip = { gliding: false, target: 0, seaHeld: false, active: false, want: false, wantKind: null, kind: null, last: 'fair', camX: 0, shownX: 0, villageX: 0, villageShown: true, loops: 0 };
  const nextJourney = () => JOURNEYS[(JOURNEYS.indexOf(trip.last) + 1) % JOURNEYS.length];
  // the seaside's stops: deep inside the covered station (SEA_STOP, centred so the whole train is hidden), then the
  // village halt on the way home (arriving from the right, stopping like any leftward train)
  const SEA_STOP = arcAt(LINES.seaside, SEA_X1) + SEA_LS - 10, SEA_OPEN = arcAt(LINES.seaside, SEA_X1), SEA_DWELL = 25, SEA_TURN = 33;
  let hiddenSteam = null, hideTrainTest = false; // test hook: hide the train and its steam, to compare frames with and without it
  const locoChimney = new THREE.Vector3();
  function placeTrain() {
    const vis = train.state !== 'gap' && !hideTrainTest;
    for (const m of trainParts) m.visible = vis;
    // the loco's chimney is under the station's roof: its steam stops (puffs already out finish their life)
    train.inside = trip.kind === 'seaside' && train.a + train.dir * 4 > SEA_OPEN + 3;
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
      if (T.timer <= 0) { // the next pass: a key's trip (the schedule then carries on where it was), else the next of VISITS
        if (trip.want) T.visit = trip.wantKind || nextJourney();
        else { T.visit = VISITS[visitIdx]; visitIdx = (visitIdx + 1) % VISITS.length; }
        visitTotal++; visitLog.push(T.visit); if (visitLog.length > 64) visitLog.shift();
        T.dir = T.visit !== 'village' ? 1 : Math.random() < 0.5 ? 1 : -1;   // a journey leaves to the right; a village visit comes from either side
        T.a = entry(T.dir); T.v = MAXV; T.state = 'in';
      }
    } else if (T.state === 'in') {
      const stopA = T.stops.length ? T.stops[0] : HALT_S + T.dir * 17, dist = (stopA - T.a) * T.dir; // centred on the platform
      T.v = Math.max(0.6, Math.min(MAXV, T.v + ACC * dt, Math.sqrt(2 * ACC * Math.max(0, dist)))); // speeds up, then brakes
      T.a += T.dir * Math.min(T.v * dt, Math.max(0, dist));
      if (dist <= 0.01) {
        T.state = 'dwell'; T.timer = T.stops.length && T.dwell.length ? T.dwell[0] : T.visit !== 'village' ? DWELL_TRIP : DWELL; T.v = 0; // a train that will take a journey waits 25 s first
        // the terminus: the train is completely hidden now, so turn it round, engine leading the way out. The new
        // span (loco front to last car) is exactly the old one, so nothing is left outside the station
        if (T.turn[0]) { const d = T.dir; T.dir = -d; T.a -= d * SEA_TURN; }
      }
    } else if (T.state === 'dwell') {
      T.timer -= dt;
      if (T.timer <= 0) {
        if (T.stops.length) { T.stops.shift(); T.dwell.shift(); T.turn.shift(); }
        if (T.stops.length) T.state = 'in';                       // on to the next stop of the trip
        else if (trip.active) { endTrip(); T.state = 'out'; }    // back at the village: shift everything home
        else if (T.dir > 0 && (T.visit !== 'village' || trip.want)) { startTrip(); T.state = 'in'; }   // a journey visit (or a key's trip asked for meanwhile) leaves for it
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
  function startTrip() {
    const kind = trip.wantKind || (train.visit !== 'village' ? train.visit : nextJourney());
    trip.wantKind = null; trip.want = false; trip.active = true; trip.kind = trip.last = kind;
    LINE = LINES[kind]; showSeaGround(kind === 'seaside');
    if (kind === 'seaside') { train.stops = [SEA_STOP, HALT_S - 17]; train.dwell = [SEA_DWELL, DWELL]; train.turn = [true, false]; }
    else { train.stops = LOOPS[kind].stops.slice(); train.dwell = TRIP_DWELL.slice(); train.turn = [false, false]; }
  }
  function endTrip() { // the train stands at the village halt: a loop (workshop, fair) shifts everything back by the loop length (the seaside never moved the village)
    if (trip.kind !== 'seaside') { train.a -= LOOPS[trip.kind].ds; trip.camX -= TRIP_L; trip.loops++; }
    trip.active = false; trip.kind = null; LINE = LINES.workshop; showSeaGround(false);
    setVillage(0); pan(true); placeTrain();
    for (const i of [...chunks.keys()]) dropChunk(i);
  }
  function setVillage(X) { if (trip.villageX !== X) { trip.villageX = X; village.position.set(OFFX(X), 0, -OFFX(X)); bedEnds(); } }
  // slide the root so the view follows; in whole render pixels (0.5 screen units at zoom 2), so nothing shimmers
  function pan(force) {
    const X = Math.round(trip.camX * 2) / 2;
    if (X === trip.shownX && !force) return false;
    trip.shownX = X; world.position.set(-OFFX(X), 0, OFFX(X));
    return true;
  }
  // flat snow under the trip, in world-aligned 2x2 cells like the village ground (one quad, a repeating texture).
  // The workshop's loop has one quad all the way round; the seaside's ends at the coast (SEA_Q), where the coast's own
  // ground takes over (land, shore and sunk sea), and the far sea is a second quad. Only the one in use is shown.
  const SEA_Q = SEA_XC + 6, SEA_FAR = SEA_XC + 80, SEA_Y = -2;                       // the quad ends here; the far sea starts here; water level
  const flatPlane = (corners, y, mat) => {
    const pts = corners.map(([X, sy]) => Gf(X, sy)), pos = [], uv = [];
    for (const k of [0, 3, 1, 1, 3, 2]) { const [x, z] = pts[k]; pos.push(x, y, z); uv.push(x / 128, z / 128); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    travel.add(m);
    return m;
  };
  const cellTexture = (pick) => {
    const n = 64, data = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = pick(i, j);
      data.set([c.r, c.g, c.b].map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)).concat(255), (j * n + i) * 4);
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    return tex;
  };
  const snowC = [new THREE.Color(C.snow), new THREE.Color(C.snow2)], seaC = [new THREE.Color(C.sea), new THREE.Color(C.sea2)];
  const snowTex = cellTexture((i, j) => snowC[hash(i, j) < 0.14 ? 1 : 0]);
  // the same material parameters as the snow's, so the seaside shows no new shader
  const planeMat = tex => new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  const snowPlane = flatPlane([[168, 80], [TRIP_L - 168, 80], [TRIP_L - 168, -95], [168, -95]], -0.03, planeMat(snowTex));
  const snowPlaneSea = flatPlane([[168, 80], [SEA_Q, 80], [SEA_Q, -95], [168, -95]], -0.03, new THREE.MeshLambertMaterial({ map: snowTex, side: THREE.DoubleSide }));
  const farSea = flatPlane([[SEA_FAR - 4, 95], [SEA_XC + 420, 95], [SEA_XC + 420, -110], [SEA_FAR - 4, -110]], SEA_Y - 0.05, planeMat(cellTexture((i, j) => seaC[hash(i, j, 5) < 0.22 ? 1 : 0])));
  snowPlaneSea.visible = farSea.visible = false;
  const showSeaGround = on => { snowPlane.visible = !on; snowPlaneSea.visible = farSea.visible = on; };
  // chunks of 100 screen units between the village and its copy: dense woods, or the placeholder scene round TRIP_B
  const CHUNK = 100, NCH = (TRIP_L - 340) / CHUNK, chunks = new Map(), chunkMat = trainMat; // already compiled: no shader hitch
  const X0 = i => 170 + i * CHUNK, isScene = i => X0(i) + CHUNK > TRIP_B - 100 && X0(i) < TRIP_B + 100;
  const chunkWanted = i => trip.kind !== 'seaside' || X0(i) < SEA_FAR - 10; // the seaside's line ends at the coast: past it, only sea
  // Where the trip's trees go, per chunk. Grid points as before (9 x 8 units, jittered), kept by a slow value noise so
  // the woods come in uneven clumps; two open clearings in each stretch; and a dead stand (mostly dead trees, open
  // snow, the odd pine) that lies mostly above the line. In the scene round the halt: sparse, as before.
  const vnoise = (X, Y, sc, sd) => {
    const gx = X / sc, gy = Y / sc, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, sd), b = hash(ix + 1, iy, sd), c = hash(ix, iy + 1, sd), d = hash(ix + 1, iy + 1, sd);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
  const BARN_RX = 34, BARN_RY = 22;                                                // the barn's clearing, screen units about its middle
  const TEAM_RX = 50, TEAM_RY = 38;                                                 // the reindeer's clearing, screen units about the middle deer
  const CLEARINGS = [[225, -2, 24], [505, -60, 27], [835, 30, 25], [1110, -58, 28]]; // X, sy, radius (screen units)
  // is a tree's base (jx, jy) too near the real curve? The line is read across the tree's width (+-8 units of x) so a sloping track
  // cannot clip it: nothing from 18 below the line (the tree would stand in front of the train) to 14 above it (its trunk on the sleepers)
  const nearLine = (syOf, jx, jy) => { for (let dx = -8; dx <= 8; dx += 4) { const d = jy - syOf(jx + dx); if (d > -18 && d < 14) return true; } return false; };
  const STANDS = [[320, 28], [920, 28]];                                            // X, height above the line; 90 x 56 ellipse
  const STAND_RX = 45, STAND_RY = 28, STAND_N = 12, SEP_X = 15, SEP_Y = 18; // ~12 dead trees; silhouettes kept apart by an ellipse of 15 x 18 units
  const standCache = [];
  function standTrees(si) { // dart throwing, in order of a hash: a candidate stays if clear of every tree already kept
    if (standCache[si]) return standCache[si];
    const [sx, up] = STANDS[si], cy = tripSy(sx) + up, out = [];
    for (let n = 0; n < 160 && out.length < STAND_N; n++) {
      const a = hash(n, si, 81) * Math.PI * 2, rad = Math.sqrt(hash(n, si, 82)), jx = sx + Math.cos(a) * rad * STAND_RX, jy = cy + Math.sin(a) * rad * STAND_RY;
      if (nearLine(tripSy, jx, jy)) continue;
      if (out.some(([, ox, oy]) => ((jx - ox) / SEP_X) ** 2 + ((jy - oy) / SEP_Y) ** 2 < 1)) continue;
      out.push([Math.floor(hash(n, si, 83) * 4), jx, jy]);
    }
    return (standCache[si] = out);
  }
  // keep-clear boxes at the coast (screen units from the view's centre): the station and its approach, the cabin's
  // opening, the lighthouse's point, the jetty's shore. [x0, x1, y0, y1]
  const SEA_QUIET = [[-52, 24, -6, 58], [-58, 62, -70, -8], [14, 100, -20, 80]]; // the station and its approach, the fishing village and jetty, the cliffs and lighthouse
  const seaQuiet = (rx, sy) => SEA_QUIET.some(([a, b, c, d]) => rx > a && rx < b && sy > c && sy < d);
  const CLUMP_LO = 0.31, CLUMP_HI = 0.50;                                           // noise range between gap and clump
  const FAIR_RX = 80, FAIR_RY = 60;                                                 // the fair's open snow: an ellipse about the stop's view (screen units)
  // the fair's back fence: two straight runs on the world axes, at local x = FAIR_FENCE[0] (the left run, along z) and z = FAIR_FENCE[1] (the right run,
  // along x), meeting in a peak behind the helter-skelter; behind the big top's far edge and the wheel's back feet by 6 or more. FAIR_FENCE_SX: its ends
  const FAIR_FENCE = [-60, -60], FAIR_FENCE_SX = 80;
  function plantChunk(i, legacy = false, kind = trip.kind) {
    const sea = kind === 'seaside', fairK = kind === 'fair', syOf = syOfKind(kind);
    const x0 = X0(i), x1 = x0 + CHUNK, scene = !sea && isScene(i), out = { pines: [], dead: [] };
    const stepX = 9, stepY = 8;
    for (let X = x0; X < x1; X += stepX) for (let sy = -88; sy < 80; sy += stepY) {
      const jx = X + (hash(X, sy, 51) - 0.5) * stepX * 0.8, jy = sy + (hash(X, sy, 52) - 0.5) * stepY * 0.8;
      // the workshop's trees stay where they were before its bend: its clearings are still measured from the straight line, and nothing grows
      // where that line ran; the bent line also keeps its own band clear
      const ty = (kind === 'workshop' ? tripSy : syOf)(jx);
      if (nearLine(syOf, jx, jy) || (kind === 'workshop' && nearLine(tripSy, jx, jy))) continue;
      if (hash(X, sy, 54) > 0.88) continue;
      if (scene && !legacy && fairK) { // the fair's clearing: open snow over the whole picture, pines only past its corners and edges
        const dx = jx - FAIR_X, ex = dx / FAIR_RX, ey = (jy - 4) / FAIR_RY;
        const back = Math.max(FAIR_FENCE[0] - (0.7071 * dx - 1.4142 * jy), FAIR_FENCE[1] - (-0.7071 * dx - 1.4142 * jy)); // world units behind the back fence (< 0 in front)
        if (Math.abs(back) < 8 && Math.abs(dx) < FAIR_FENCE_SX + 6) continue;      // nothing on the fence
        if (ex * ex + ey * ey < 1) {
          if (back < 8) continue;                                                   // the fair itself: open snow
          // behind the fence: a loose, ragged line of mixed heights with a few gaps, joining the corner woods; none behind the wheel (its spokes read against snow)
          if (dx > 14 && dx < 60 && jy < 40) continue;
          if (hash(X, sy, 56) >= (back < 30 ? 0.62 : 0.42) * smooth(0.16, 0.3, vnoise(jx, jy, 22, 63))) continue;
        } else {
          if (jy < ty - 10 && Math.abs(dx) < 110) continue;                         // nothing in front of the line at the halt
          if (hash(X, sy, 56) >= (Math.abs(dx) < 120 ? 0.85 : 0.1 + 0.92 * smooth(CLUMP_LO, CLUMP_HI, vnoise(jx, jy, 38, 61)))) continue;
        }
      } else if (scene && !legacy) { // the workshop's clearing: open snow in an ellipse, a quiet foreground, dense pines round and behind
        const dx = jx - WS_X, ex = dx / 66, ey = (jy - (WS_Y + 30)) / 44;
        if (ex * ex + ey * ey < 1) continue;
        const [tx, ty2] = wsScreen(1, DEER_ZC[1]), tex = (jx - WS_X - tx) / TEAM_RX, tey = (jy - ty2) / TEAM_RY; // open snow all round the reindeer team
        if (tex * tex + tey * tey < 1) continue;
        const [bx, by] = wsScreen(-29.5, -57.5), bex = (jx - WS_X - bx) / BARN_RX, bey = (jy - by - 3) / BARN_RY; // and round the barn above it
        if (bex * bex + bey * bey < 1) continue;
        if (jy < ty - 18 && Math.abs(dx) < 80) continue;
        if (hash(X, sy, 56) >= (Math.abs(dx) < 120 ? 0.9 : 0.1 + 0.92 * smooth(CLUMP_LO, CLUMP_HI, vnoise(jx, jy, 38, 61)))) continue;
      } else if (!scene && !legacy) {
        let keep = 0.05 + 0.92 * smooth(CLUMP_LO, CLUMP_HI, vnoise(jx, jy, 38, 61));
        for (const [cx, cy, r] of CLEARINGS) if (Math.hypot(jx - cx, (jy - cy) * 1.25) < r + (hash(X, sy, 55) - 0.5) * 5) keep = 0;
        for (const [sx, up] of STANDS) if (Math.hypot((jx - sx) / STAND_RX, (jy - tripSy(sx) - up) / STAND_RY) < 1) keep = 0.1; // the odd pine
        if (sea) { // thinning toward the shore; nothing in the water, nor round the station, the cabin and the jetty
          const rx = jx - SEA_XC;
          keep *= 1 - 0.86 * smooth(-200, 10, rx);
          if (inSea(rx + 5, jy) || onPoint(rx + 5, jy) || cliffAt(rx + 5, jy) || spurAt(rx + 5, jy) || seaQuiet(rx, jy)) keep = 0;
        }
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
  // the coast's lit boxes (panes, lanterns, bulbs) win any tie in depth against the wall or hull they sit in or against, so which surface shows can't change with the
  // world's position or the depth buffer's rounding (on a real GPU a pane flush with its reveal flipped between yellow and wall as the view moved). Depth state only: same program.
  const seaLampMat = new THREE.MeshBasicMaterial(); seaLampMat.polygonOffset = true; seaLampMat.polygonOffsetFactor = -2; seaLampMat.polygonOffsetUnits = -4;
  let ws = null; // the live workshop: its lights and animated parts, to be driven by update()
  let sea = null; // the live coast: its lights, the station's vent
  let fair = null; // the live fair: its lights, the wheel's bulbs and gondolas' lit bands, the gondolas, the horses (still in round 1b)
  /* the workshop's one moving part: the reindeers' heads, an instanced mesh on the deer's compiled material (so nothing
     compiles on arrival). The elves' animation (two leg poses, carried parcels, a dropped pile) was taken out in the
     freeze; it is recoverable from commit 3388449 (elfAt, runWorkshop, ELF_GEO, PARCEL_GEO). */
  const DEER_ZC = [-48, -63, -78]; // the team, nearest the sleigh first; the lead is the last, farthest
  const HEAD_GEO = DEER_GEO.up;                                                                      // neck and head; the antlers are a mesh of their own (they keep the body's heading, as the stag's do)
  const HEAD_PAT = [[0, 0, 3.2], [0.75, 0, 1.4], [0, 0, 2.2], [-0.75, 0, 1.4], [0, 0, 2.6], [0, -0.55, 3], [0, 0, 1.8]]; // yaw, pitch, seconds
  const HEAD_LEN = HEAD_PAT.reduce((a, p) => a + p[2], 0), HEAD_OFF = [0, 5.2, 10.4];
  const wH = new THREE.Matrix4(), wT = new THREE.Matrix4(), wS = new THREE.Vector3();
  const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];                                                    // a quarter turn about y, exact
  const turnY = (m, dir, x, y, z) => m.set(COS[dir], 0, SIN[dir], x, 0, 1, 0, y, -SIN[dir], 0, COS[dir], z, 0, 0, 0, 1);
  function runWorkshop(dt) {
    const w = ws;
    w.clock += dt;
    // the reindeer lift, turn and lower their heads, each on its own offset; the matrices only change at a change of pose
    for (let i = 0; i < 3; i++) {
      let t = (w.clock + HEAD_OFF[i]) % HEAD_LEN, k = 0;
      while (t >= HEAD_PAT[k][2]) t -= HEAD_PAT[k++][2];
      if (w.headK[i] === k) continue;
      w.headK[i] = k;
      turnY(wH, 1, 1, 0, DEER_ZC[i] + 1);
      wH.multiply(wT.makeTranslation(2.5, 6, 0)).multiply(wT.makeRotationY(HEAD_PAT[k][0])).multiply(wT.makeRotationZ(HEAD_PAT[k][1])).multiply(wT.makeTranslation(-2.5, -6, 0));
      w.headM.setMatrixAt(i, wH); w.headM.instanceMatrix.needsUpdate = true;
      wH.multiply(wT.makeTranslation(ANT_C.x, ANT_C.y, ANT_C.z)).multiply(wT.makeRotationY(-HEAD_PAT[k][0])).multiply(wT.makeTranslation(-ANT_C.x, -ANT_C.y, -ANT_C.z));
      w.antM.setMatrixAt(i, wH); w.antM.instanceMatrix.needsUpdate = true;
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
    const BX0 = -35, BX1 = -24, BZ0 = -65, BZ1 = -50, BWH = 7, BDZ0 = -61, BDZ1 = -54;   // the barn: 12 x 16, walls 7 high, an 8 wide door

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
      pool(lm(xf + 5, 0.35, zc, w + 8, 8, 1, Math.PI / 2, -Math.PI / 2));    // bright edge on the wall's foot (-x), fading out over 8
    };
    const opZ = (x0, x1, y0, y1, zf, bars) => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { v.del(x, y, zf); v.del(x, y, zf - 1); }
      for (let x = x0 - 1; x <= x1 + 1; x++) for (const z of [zf, zf - 1]) { v.set(x, y0 - 1, z, C.cream); v.set(x, y1 + 1, z, C.cream); }
      for (let y = y0; y <= y1; y++) for (const x of [x0 - 1, x1 + 1]) { v.set(x, y, zf, C.cream); v.set(x, y, zf - 1, C.cream); }
      if (bars) { const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1; for (let y = y0; y <= y1; y++) v.set(mx, y, zf, C.timber); for (let x = x0; x <= x1; x++) v.set(x, my, zf, C.timber); }
      light(lm((x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, zf - 0.7, x1 - x0 + 1, y1 - y0 + 1, 0.3), 0);
      const w = x1 - x0 + 1, xc = (x0 + x1 + 1) / 2;
      pool(lm(xc, 0.35, zf + 5, w + 8, 8, 1, 0, -Math.PI / 2));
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
    pool(lm(PX1 + 4 + 7, 0.35, PZ, 12, 14, 1, Math.PI / 2, -Math.PI / 2));            // starts at the foot of the steps (x = PX1 + 4), between the door leaves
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
      for (const [za, zb] of [[HZ0 - 1, PZ - PW - 2], [PZ + PW + 2, HZ1 + 2]]) { // either side of the porch's gable, which would cut a long strip
        const m = new THREE.Matrix4().makeBasis(xAx, yAx, n).scale(new THREE.Vector3(zb - za, 7, 1));
        m.setPosition(RX1 - 2.6, WH + 2.9, (za + zb) / 2);
        spill(m, 0.95);
      }
    }


    /* the barn: above the team, up-left of the lead (screen about +18, +30 from the stop's centre). Ridge along z, parallel to
       the reindeer line; a gambrel roof (steep lower slope, shallow upper) in dark slate under snow; weathered grey-brown
       upright boards on 2-thick walls; a wide double door on the +x wall facing the team (one leaf open, warm inside), a
       hayloft opening in the +z gable, and hay bales. Static, in this mesh; its only glows are the lit panes and one pool. */
    {
      const bc = (x, y, z) => { const a = hash(x + z, 5 + (y >> 2), 61); return ((x * 3 + z) & 1) ? (a < 0.3 ? C.barn3 : C.barn) : (a < 0.3 ? C.barn : C.barn2); }; // upright boards
      v.box(BX0, 0, BZ0, BX1, 0, BZ1, stone);
      for (let y = 1; y < BWH; y++) for (let x = BX0; x <= BX1; x++) for (let z = BZ0; z <= BZ1; z++)
        if (x < BX0 + 2 || x > BX1 - 2 || z < BZ0 + 2 || z > BZ1 - 2) v.set(x, y, z, bc(x, y, z));
      const R = [0, 2, 4, 5, 6, 7];                                                    // roof rise by distance from the eave: steep, then shallow
      for (let x = BX0; x <= BX1; x++) for (let z = BZ0; z <= BZ1; z++) {
        const top = BWH + R[Math.min(x - BX0, BX1 - x)], end = z === BZ0 || z === BZ1;
        for (let y = BWH; y <= top; y++) {
          const crown = y === top, n = hash(x, z, 71);
          v.set(x, y, z, end && !crown && y < top - 1 ? C.barn2 : crown ? (n < 0.12 ? C.roofSlate : n < 0.6 ? C.snow : C.snow2) : y === top - 1 && !end && n > 0.45 ? C.snow2 : C.roofSlate);
        }
      }
      // the door: 6 wide (DZ0..DZ1), 5 high. Left half open (warm inside), right half a closed leaf, a third leaf swung out at the open side
      for (let z = BDZ0; z <= BDZ1; z++) for (let y = 1; y <= 5; y++) { v.del(BX1, y, z); v.del(BX1 - 1, y, z); }
      for (let z = BDZ0 - 1; z <= BDZ1 + 1; z++) for (const x of [BX1, BX1 - 1]) v.set(x, 6, z, C.barn3);
      for (let y = 1; y <= 5; y++) for (const z of [BDZ0 - 1, BDZ1 + 1]) for (const x of [BX1, BX1 - 1]) v.set(x, y, z, C.barn3);
      for (let z = BDZ0 + 4; z <= BDZ1; z++) for (let y = 1; y <= 5; y++) for (const x of [BX1, BX1 - 1]) v.set(x, y, z, y === 3 ? C.barn3 : C.timber);
      v.box(BX1 + 1, 1, BDZ0 - 3, BX1 + 3, 5, BDZ0 - 2, (x, y) => (y === 3 ? C.barn3 : C.timber));   // the open leaf, swung out 3 beyond the jamb
      light(lm(BX1 - 0.7, 3.5, BDZ0 + 2, 0.3, 5, 4), 3);                                  // the open half, warm
      // the hayloft: 4 x 4 in the +z gable, a lit pane at the back
      const HX0 = BX0 + 4, HX1 = HX0 + 3, HY0 = 8, HY1 = 11;
      for (let x = HX0; x <= HX1; x++) for (let y = HY0; y <= HY1; y++) { v.del(x, y, BZ1); v.del(x, y, BZ1 - 1); }
      for (let x = HX0 - 1; x <= HX1 + 1; x++) for (const z of [BZ1, BZ1 - 1]) { v.set(x, HY0 - 1, z, C.barn3); v.set(x, HY1 + 1, z, C.barn3); }
      for (let y = HY0; y <= HY1; y++) for (const x of [HX0 - 1, HX1 + 1]) for (const z of [BZ1, BZ1 - 1]) v.set(x, y, z, C.barn3);
      light(lm((HX0 + HX1 + 1) / 2, (HY0 + HY1 + 1) / 2, BZ1 - 0.7, 4, 4, 0.3), 0);
      // hay bales by the door, on the +z side clear of the opening
      const bale = (x, y, z, w, h, d) => v.box(x, y, z, x + w - 1, y + h - 1, z + d - 1, (xx, yy, zz) => (hash(xx, zz + yy * 3, 8) < 0.3 ? C.sack : C.straw));
      bale(BX1 + 1, 0, BDZ1 + 3, 3, 2, 4); bale(BX1 + 1, 2, BDZ1 + 4, 3, 2, 2);
      // one soft pool on the snow in front of the door
      pool(lm(BX1 + 1 + 4.5, 0.35, BDZ0 + 2, 11, 9, 1, Math.PI / 2, -Math.PI / 2));
      // a short trodden path from the door toward the team
      trodden([[BX1 + 3, BDZ0 + 2], [-14, BDZ0 + 2], [-7, BDZ0 + 3]], 4);
    }

    /* paths: from the door past the sleigh, and along to the plank crossing and the platform's end */
    trodden([[-4, 16], [2, 10], [6, 0], [5, -9], [4, -14]], 8);
    trodden([[-4, 16], [20, 14], [40, 10], [54, 8]], 7);
    { const f = trackFrame(S0 + 33, -5); trodden([[54, 8], [f.x - WS_OX, f.z - WS_OZ]], 7); }   // on down to the planks, which drop with the line's bend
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
    gift(-4, 0, 27, 5, 4, 5, C.red, C.gold); gift(1, 0, 28, 4, 4, 4, C.elfBlue, C.cream); gift(-3, 4, 28, 4, 3, 4, C.giftGreen, C.gold); // one neat group by the door, clear of the path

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
    gift(8, 0, -27, 5, 4, 5, C.red, C.gold); gift(13, 0, -25, 4, 4, 4, C.elfBlue, C.cream); gift(9, 4, -26, 4, 3, 4, C.giftGreen, C.gold); // and a neat group on the snow beside it, off the path
    discs.push(lm(SXL + 4, 0.4, SZ0 - 12, 14, 32, 1, 0, -Math.PI / 2));                               // warm on the snow round it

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
    for (const zc of DEER_ZC) discs.push(lm(1.5, 0.4, zc, 14, 15, 1, 0, -Math.PI / 2));                                // a faint warm oval under each deer at night

    /* a short striped pole, the market tree standing alone (its lit star is below, with the other lamps), two low lamps */
    { const px = -6, pz = -10; for (let y = 0; y < 12; y++) v.box(px, y, pz, px + 1, y, pz + 1, ((y >> 1) & 1) ? C.cream : C.red); v.box(px - 1, 12, pz - 1, px + 2, 13, pz + 2, C.gold); } // short, above the line by the door, clear of the elves' lanes
    const WT = WL(46, -8);                                                                                      // the tree's foot (local x, z): right of the door, clear of the team
    light(lm(WT[0], TREE.starY, WT[1], 2, 2, 2), 3);                                                             // the star, lit day and night
    const lamp = (x, z) => {
      v.box(x, 0, z, x + 1, 7, z + 1, C.post); v.box(x - 1, 8, z - 1, x + 2, 8, z + 2, C.post); v.box(x - 1, 12, z - 1, x + 2, 12, z + 2, C.snow);
      light(lm(x + 1, 10, z + 1, 3, 3, 3), 1);
      discs.push(lm(x + 1, 0.4, z + 1, 22, 22, 1, 0, -Math.PI / 2));
    };
    { const [lx, lz] = WL(30, -12); lamp(lx, lz); const [px, pz] = WL(-41, -27 - Math.round(wsBend(WS_X - 41))); lamp(px, pz); }   // the platform's lamp drops with the line's bend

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
    const spillMesh = new THREE.InstancedMesh(windows.geometry, wsSpillMat, spillL.length);
    const poolMesh = new THREE.InstancedMesh(windows.geometry, wsPoolMat, poolL.length);
    spillL.forEach((m, i) => { spillMesh.setMatrixAt(i, m); spillMesh.setColorAt(i, DARK); });
    poolL.forEach((m, i) => { poolMesh.setMatrixAt(i, m); poolMesh.setColorAt(i, DARK); });
    spillMesh.frustumCulled = poolMesh.frustumCulled = false; wg.add(spillMesh, poolMesh);
    const discMesh = instanced(windows.geometry, wsDiscMat, discs); discMesh.instanceColor = null; wg.add(discMesh);
    // the market tree: the village's needles (shared geometry and material), moved here, with its bulbs and star
    const treeMesh = new THREE.Mesh(TREE.geo, TREE.mat); treeMesh.position.set(WT[0] - TREE.px, 0, WT[1] - TREE.pz); wg.add(treeMesh);
    const tOff = new THREE.Matrix4().makeTranslation(WT[0] - TREE.px, 0, WT[1] - TREE.pz), tFair = new THREE.InstancedMesh(fairy.geometry, fairy.material, TREE.fairy.length);
    TREE.fairy.forEach((m, i) => { tFair.setMatrixAt(i, m.clone().premultiply(tOff)); tFair.setColorAt(i, DARK); });
    tFair.frustumCulled = false; wg.add(tFair);
    const mk = (geo, n) => { const m = new THREE.InstancedMesh(geo, deerMat, n); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; wg.add(m); return m; };
    const headM = mk(HEAD_GEO, 3), antM = mk(DEER_GEO.antUp, 3);
    g.add(wg);
    ws = { lampM, kinds, spillMesh, poolMesh, spillK, poolK, nSpill: spillL.length, nPool: poolL.length, headM, antM, tree: { mesh: tFair, d: TREE.fairyD },
      clock: 0, headK: [-1, -1, -1] };
    runWorkshop(0);
    for (let k = 0; k < WS_PUFFS; k++) smokeAt.toArray(puffO, (nHouse + STEAM + k) * 3);
    g.userData.ws = true;
  }

  /* ---------- the Christmas fair (round 1b: layout only, for approval) ----------
     The third journey's scene, at the stop (screen x FAIR_X), built like the workshop: in the chunk that holds TRIP_B, everything aligned to
     the world axes like the village houses (+x faces screen right-down, +z left-down), so two sides and the roofs show. Only the halt (the
     platform, the crossing, the nameboard and the arch of bulbs) follows the track. One voxel mesh on the chunks' compiled material (big top,
     wheel frame, helter-skelter, merry-go-round base and roof, stalls; casts shadows), trodden snow in the chunk's flat mesh, the fair's
     bulbs and lit panes in one instanced mesh (light kinds 100 and up: amber, cream, soft teal, soft rose), soft pools and discs on the snow.
     No real lights, no new shader programs. Built for round 2: the wheel's frame is still, and its gondolas (two instanced meshes, one per
     colour) and rim bulbs and the gondolas' lit window bands (together in one instanced mesh) are separate parts that can travel round it;
     the merry-go-round's roof and base are still, and its four horses are two instanced meshes (one per coat). Nothing moves yet.
     Local coordinates are world units from the ground point under screen (FAIR_X, 0); P(sx, sy) gives the local point under a screen
     offset from the stop's view centre. Heights: 1 voxel up is 0.866 screen units up. */
  const [FX, FZ] = Gf(FAIR_X, 0).map(Math.round);
  const fairPart = (fill, dx, dy, dz) => { const v = new Vox(); fill(v); const g = v.mesh(deerMat).geometry; g.translate(dx, dy, dz); return g; };
  const FAIR_WHEEL = { R: 19, HH: 29, N: 8, BULBS: 32 };   // rim radius, hub height, gondolas, rim bulbs
  const FAIR_GEO = {
    // a gondola, hung from its axle (the origin) between the two rims: the axle runs along z through both rims, the cab hangs below,
    // upright. One per colour (an instance colour would need a new shader variant): plum and amber, with cream roofs. Its lit window
    // band is a box of its own (after the rim bulbs, in their mesh), so it glows warm at night like the village's windows
    gondola: [[C.plum, C.plum2], [C.amber, C.amber2]].map(([body, dark]) => fairPart(v => {
      v.box(0, 0, -5, 0, 0, 5, C.iron);                                     // the axle, 11 long: through both rims
      for (const z of [-2, 2]) v.box(0, -1, z, 0, -1, z, C.iron);          // hangers
      v.box(-4, -2, -3, 4, -2, 3, C.cream);                                 // roof, 9 x 7: it fills the gap between the rims
      v.box(-3, -8, -3, 3, -3, 3, body);                                    // the cab, 7 x 6 x 7
      v.box(-3, -8, -3, 3, -8, 3, dark);                                    // its floor
    }, -0.5, -0.5, -0.5)),
    // a merry-go-round horse (round 2: small and simple, it need not read as a horse), nose along +x, on its gold pole (the origin at the
    // pole's foot). Two coats (an instance colour would need a new shader variant): cream and amber, each with a plum saddle
    horse: [[C.cream, C.amber], [C.amber, C.cream]].map(([H, M]) => fairPart(v => {
      v.box(-2, 3, 0, 1, 4, 0, H);                                          // body
      v.box(2, 4, 0, 2, 5, 0, H); v.box(2, 6, 0, 3, 6, 0, H);               // neck and head
      v.set(-2, 1, 0, H); v.set(-2, 2, 0, H); v.set(1, 1, 0, H); v.set(1, 2, 0, H); // legs
      v.set(-3, 4, 0, M);                                                   // tail
      v.set(-1, 5, 0, C.plum);                                              // saddle
      for (let y = 0; y <= 10; y++) if (y < 3 || y > 5) v.set(0, y, 0, C.gold); // the pole, below and above (up into the canopy)
    }, -0.5, 0, -0.5)),
  };
  /* the fair's movement (round 2), on one clock that loops every 80 s (5 turns of the merry-go-round, 2 of the wheel), held while the
     lights are held (calm). Sleepy: the merry-go-round turns once in 16 s, its horses bobbing gently (a 4 s swell, each a sixth behind the
     next); the wheel once in 40 s, its gondolas and their lit bands always upright. Both turn the same way their bulbs chase. */
  const FAIR_LOOP = 80, CAR_TURN = 16, CAR_BOB = 4, WHEEL_TURN = 40;
  const fM = new THREE.Matrix4(), fQ = new THREE.Quaternion(), fV = new THREE.Vector3(), fS = new THREE.Vector3(1, 1, 1), fB = new THREE.Vector3(7.3, 1.6, 7.1), fUp = new THREE.Vector3(0, 1, 0);
  function runFair(dt) {
    const f = fair;
    if (!still) f.clock = (f.clock + dt) % FAIR_LOOP;
    const t = f.clock, { car, wheel } = f, ca = 2 * Math.PI * t / CAR_TURN, wa = 2 * Math.PI * t / WHEEL_TURN;
    for (let k = 0; k < car.n; k++) {
      const a = k * 2 * Math.PI / car.n + ca, bob = 0.6 * Math.sin(2 * Math.PI * t / CAR_BOB + k * Math.PI / 3);
      fM.compose(fV.set(car.x + car.r * Math.cos(a), 2.3 + bob, car.z + car.r * Math.sin(a)), fQ.setFromAxisAngle(fUp, -a - Math.PI / 2), fS);
      f.horses[k % 2].setMatrixAt(k >> 1, fM);
    }
    for (const h of f.horses) h.instanceMatrix.needsUpdate = true;
    const wm = f.wheelBulbs.mesh, nb = f.wheelBulbs.kinds.length;
    for (let k = 0; k < wheel.n; k++) {
      const a = k * 2 * Math.PI / wheel.n + Math.PI / 2 + wa, gx = wheel.x + wheel.r * Math.cos(a), gy = wheel.y + wheel.r * Math.sin(a);
      fM.makeTranslation(gx, gy, wheel.z); f.gondolas[k % 2].setMatrixAt(k >> 1, fM);
      fM.compose(fV.set(gx, gy - 5, wheel.z), fQ.identity(), fB); wm.setMatrixAt(nb + k, fM);   // its lit window band
    }
    for (const gm of f.gondolas) gm.instanceMatrix.needsUpdate = true;
    wm.instanceMatrix.needsUpdate = true;
  }
  // the slow chases: a gentle swell travelling round (0.55 to 1 of the bulb's light), never a flash. Three crests round the merry-go-round's
  // canopy, each going round in 8 s; four round the wheel's rim, each in 20 s
  const fairChase = (a, crests, period) => { const w = 0.5 + 0.5 * Math.cos(crests * a - 2 * Math.PI * fair.clock / period); return 0.55 + 0.45 * w * w; };
  function buildFair(g, parts) {
    const v = new Vox(), fg = new THREE.Group();
    fg.position.set(FX, 0, FZ);
    const lm = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    const lights = [], kinds = [], poolL = [], poolK = [], discs = [], discK = [], wheelB = [], wheelK = [];
    const light = (m, kind) => { lights.push(m); kinds.push(kind); };
    const pool = (m, k = 1) => { poolL.push(m); poolK.push(k); };
    const disc = (x, z, d, k = 1, y = 0.4) => { discs.push(lm(x, y, z, d, d, 1, 0, -Math.PI / 2)); discK.push(k); };   // a soft round glow on the snow; k: its strength against a lamp's
    let bulbN = 0;
    const bulbK = c => { const i = bulbN++; return 100 + 10 * (c === undefined ? i % 2 : c) + (i * 3) % 10; };   // colour (0 amber, 1 cream, 2 teal, 3 rose) and a twinkle phase
    const bulb = (x, y, z, c) => light(lm(Math.floor(x) + 0.5, Math.floor(y) + 0.5, Math.floor(z) + 0.5), bulbK(c));   // 1 voxel, like the village's
    const P = (sx, sy) => WL(sx, sy);
    const facing = a => Math.cos(a - Math.PI / 4) > -0.3;   // a point round a ride at angle a (atan2 z, x) the camera can see
    const local = f => [f.x - FX, f.z - FZ];
    const S0 = sAt(FAIR_X);

    /* trodden snow: 2 x 2 cells in the flat mesh, ragged like the village road */
    const taken = new Set();
    const cell = (x, z, col, h = 0.3) => parts.push(colorBox(2, h, 2, col, new THREE.Matrix4().makeTranslation(FX + x + 1, h / 2, FZ + z + 1)));
    const trodden = (pts, wid) => {
      for (let s = 0; s < pts.length - 1; s++) {
        const [ax, az] = pts[s], [bx, bz] = pts[s + 1], len = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t <= len; t++) {
          const px = ax + (bx - ax) * t / len, pz = az + (bz - az) * t / len, R = wid * 0.7 + 2;
          for (let cx = Math.floor((px - R) / 2) * 2; cx <= px + R; cx += 2) for (let cz = Math.floor((pz - R) / 2) * 2; cz <= pz + R; cz += 2) {
            const k = cx + ',' + cz;
            if (taken.has(k) || Math.hypot(cx + 1 - px, cz + 1 - pz) > wid * 0.5 * (0.55 + 0.8 * hash(cx, cz, 91))) continue;
            taken.add(k); cell(cx, cz, hash(cx, cz, 92) < 0.35 ? C.path2 : C.path);
          }
        }
      }
    };

    /* the halt: a low platform on the near side and a nameboard at its left end; right of the train, a crossing (three boards in the
       path's colours over the line, trodden snow to it along the near side) and over it, on the far side, an arch of bulbs: the way in.
       Track-aligned, in the chunk's track mesh. */
    parts.push(...strip(S0 - 37, S0 + 9, 6, 0.4, 0.8, 4.4, C.stone), ...strip(S0 - 37, S0 + 9, 4.1, 0.85, 0.15, 0.7, C.cream));
    parts.push(part(S0 - 35, 7.4, 2.2, 1, 3.6, 0.8, C.post), part(S0 - 29, 7.4, 2.2, 1, 3.6, 0.8, C.post),
      part(S0 - 32, 7.4, 4.4, 8, 2, 0.6, C.plum), part(S0 - 32, 7.5, 4.4, 6, 0.8, 0.6, C.amber));                 // nameboard
    const AS = S0 + 53, AC = -8, AR = 5, AY = 9;                                                                // the arch: centre along the line, across it, half width, post height
    for (const [d, col] of [[-2.2, C.path], [0, C.path2], [2.2, C.path]]) parts.push(part(AS + d, 0, 0.8, 1.8, 0.3, 9, col)); // the crossing's boards, between the sleepers
    for (const d of [-AR, AR]) parts.push(part(AS + d, AC, AY / 2, 2, AY, 2, C.plum));                          // posts
    for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; parts.push(part(AS + AR * Math.cos(a), AC, AY + AR * Math.sin(a), 2, 2, 2, C.teal)); }
    for (let k = 0; k <= 6; k++) { const a = Math.PI * k / 6, [x, z] = local(trackFrame(AS + AR * Math.cos(a), AC + 1.5)); light(lm(x, AY + AR * Math.sin(a), z), bulbK(k % 2)); }
    for (const d of [-AR, AR]) for (const y of [2.5, 5.5]) { const [x, z] = local(trackFrame(AS + d, AC + 1.5)); light(lm(x, y, z), bulbK(3)); }
    { const [x, z] = local(trackFrame(AS, AC - 1)); disc(x, z, 16); }
    const archIn = local(trackFrame(AS, AC - 4)), archOut = local(trackFrame(AS, AC + 2));
    trodden([local(trackFrame(S0 + 10, 6.5)), local(trackFrame(AS - 6, 6.5)), local(trackFrame(AS, 5))], 5);   // from the platform's end to the crossing
    trodden([archOut, archIn], 6);

    /* the merry-go-round, centre: the warm heart (round 2: two-thirds of round 1b's size, in scale with the stalls and the train). A round
       base with a gold rim, a lit column, a pointed roof in plum and cream over a scalloped canopy with a ring of bulbs under it (they chase
       slowly round), rounding boards, a glowing floor and a warm ring on the snow; six small horses (their own meshes) go round on their
       poles, bobbing, while roof and base stay still. */
    const [cx, cz] = P(-7, -24), RC = 8, CR = 7.5, CH = 13, HR = 5.6, NH = 6;                 // centre, the base's radius, the canopy's radius and height, the horses' circle
    const sector = (x, z, n) => Math.floor((Math.atan2(z + 0.5, x + 0.5) + Math.PI) / (2 * Math.PI) * n) % n;
    const carB = [];                                                                           // the canopy's bulbs: [index in the light mesh, angle], for the chase
    {
      for (let x = -RC - 1; x <= RC; x++) for (let z = -RC - 1; z <= RC; z++) {
        const d = Math.hypot(x + 0.5, z + 0.5), st = sector(x, z, 12) % 2 ? C.cream : C.plum;
        if (d <= RC) { v.set(cx + x, 0, cz + z, C.plum2); v.set(cx + x, 1, cz + z, d > RC - 1.3 ? C.gold : hash(x, z, 71) < 0.3 ? C.timber : C.timber2); }
        if (d <= CR) v.set(cx + x, CH, cz + z, st);                                            // the canopy, inside the base's edge
        if (d > CR - 1.5 && d <= CR && sector(x, z, 24) % 2) v.set(cx + x, CH - 1, cz + z, st); // scalloped edge
      }
      for (let y = CH + 1; y <= CH + 4; y++) {                                                 // the pointed roof
        const r = CR - 1.8 * (y - CH);
        for (let x = -RC; x <= RC; x++) for (let z = -RC; z <= RC; z++) if (Math.hypot(x + 0.5, z + 0.5) <= r) v.set(cx + x, y, cz + z, sector(x, z, 12) % 2 ? C.cream : C.plum);
      }
      v.box(cx - 1, CH + 5, cz - 1, cx, CH + 6, cz, C.gold);                                   // finial
      for (let y = 2; y < CH; y++) v.box(cx - 1, y, cz - 1, cx, y, cz, y === 2 || y === CH - 1 ? C.gold : C.plum); // the column, 2 x 2
      light(lm(cx + 1.1, 7.5, cz, 0.25, 9, 2), 3); light(lm(cx, 7.5, cz + 1.1, 2, 9, 0.25), 3); // its lit mirror panels, on the two faces the camera sees: warm all day
      disc(cx, cz, 17, 2.2, 2.06);                                                             // the floor under the canopy glows at night
      for (let k = 0; k < 24; k++) {                                                           // bulbs under the scallops, on the side the camera sees
        const a = (k + 0.5) * Math.PI / 12 - Math.PI;
        if (facing(a)) { carB.push([lights.length, a]); bulb(cx + (CR - 0.3) * Math.cos(a), CH - 2, cz + (CR - 0.3) * Math.sin(a), k % 2); }
      }
      for (let k = 0; k < 12; k++) {                                                           // the rounding boards: a lit panel on each plum stripe of the canopy's edge, warm all day
        const a = (k + 0.5) * Math.PI / 6 - Math.PI;
        if (k % 2 === 0 && facing(a)) light(lm(cx + (CR + 0.1) * Math.cos(a), CH + 0.5, cz + (CR + 0.1) * Math.sin(a), 0.3, 0.8, 2.4, -a), 0);
      }
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4 - Math.PI; if (facing(a)) bulb(cx + 6 * Math.cos(a), CH + 1.6, cz + 6 * Math.sin(a), k % 2 ? 3 : 0); } // a ring on the roof
      disc(cx, cz, 30, 1.4);                                                                   // a warm ring on the snow round it at night
    }
    const horseM = [[], []];                                                                   // placed each frame by runFair; this is the start
    for (let k = 0; k < NH; k++) { const a = k * 2 * Math.PI / NH; horseM[k % 2].push(lm(cx + HR * Math.cos(a), 2.3, cz + HR * Math.sin(a), 1, 1, 1, -a - Math.PI / 2)); }

    /* the big top, upper left: wide red and cream stripes on the walls and the roof, a scalloped edge, a glowing doorway facing the
       camera with teal flaps pulled back, a gold pole and one amber flag (approved in round 1) */
    const [bx, bz] = P(-35, 9), BR = 15;
    {
      const stripe = (x, z) => sector(x, z, 12) % 2 ? C.cream : C.red;
      const doorA = Math.PI / 4, dOff = (x, z) => { let d = Math.atan2(z + 0.5, x + 0.5) - doorA; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) * BR; };
      const roofH = d => 8 + (d > 7 ? (BR + 1.2 - d) * 0.6 : (BR + 1.2 - 7) * 0.6 + (7 - d) * 1.4);
      for (let x = -BR - 2; x <= BR + 1; x++) for (let z = -BR - 2; z <= BR + 1; z++) {
        const d = Math.hypot(x + 0.5, z + 0.5), od = dOff(x, z);
        if (d > BR - 1.6 && d <= BR) for (let y = 0; y <= 7; y++) if (!(od < 3.5 && y <= 5)) v.set(bx + x, y, bz + z, stripe(x, z));
        if (d > BR && d <= BR + 1.3 && od >= 3.5 && od < 5.5) for (let y = 0; y <= 5; y++) v.set(bx + x, y, bz + z, C.teal); // the flaps, pulled back
        if (d <= BR + 1.2) { const top = Math.round(roofH(d)); for (let y = Math.max(8, top - 1); y <= top; y++) v.set(bx + x, y, bz + z, stripe(x, z)); }
        if (d > BR && d <= BR + 1.2 && sector(x, z, 24) % 2) v.set(bx + x, 7, bz + z, stripe(x, z)); // scallops under the eave
      }
      // round 3: a string of small warm bulbs round the eave, just outside the scallops (amber and cream in turn), and three strings
      // from the eave up to the top of the pole under the flag, straight like guy lines. Fair bulbs: lit all day, twinkling like the village's
      for (let k = 0; k < 40; k++) { const a = (k + 0.5) * Math.PI / 20 - Math.PI; if (facing(a)) bulb(bx + (BR + 1.7) * Math.cos(a), 7, bz + (BR + 1.7) * Math.sin(a), k % 2); }
      for (const a of [Math.PI / 4 - 1.15, Math.PI / 4, Math.PI / 4 + 1.15]) for (let j = 1; j < 10; j++) {
        const f = j / 10, d = (BR + 1.7) * (1 - f);
        bulb(bx + d * Math.cos(a), 7 + f * 19, bz + d * Math.sin(a), j % 2);
      }
      v.box(bx - 1, 22, bz - 1, bx, 25, bz, C.gold); for (let y = 26; y <= 30; y++) v.set(bx, y, bz, C.gold);   // the pole
      v.box(bx + 1, 27, bz, bx + 6, 30, bz, C.amber); v.del(bx + 6, 28, bz); v.del(bx + 6, 29, bz);   // the flag, a notch in its tail
      const dx = Math.cos(doorA), dz = Math.sin(doorA);
      light(lm(bx + (BR - 2.4) * dx, 3, bz + (BR - 2.4) * dz, 7, 6, 0.5, Math.PI / 4), 0);       // the lit inside, seen through the doorway
      v.box(bx + Math.round((BR - 3) * dx) - 3, 0, bz + Math.round((BR - 3) * dz) - 3, bx + Math.round((BR - 3) * dx) + 2, 0, bz + Math.round((BR - 3) * dz) + 2, C.straw); // sawdust inside the door
      pool(lm(bx + (BR + 4.5) * dx, 0.35, bz + (BR + 4.5) * dz, 12, 9, 1, Math.PI / 4, -Math.PI / 2), 1.2);
      disc(bx + (BR + 2.5) * dx, bz + (BR + 2.5) * dz, 10, 0.55);                               // round 3: a slightly stronger doorway glow on the snow
    }
    const bigTopDoor = [bx + (BR + 3) * Math.cos(Math.PI / 4), bz + (BR + 3) * Math.sin(Math.PI / 4)];

    /* the helter-skelter, upper middle: a tall round tower in upright stripes of two teals with a plum pointed cap, and round it one continuous
       slide, 3 wide and 3 deep with a raised outer edge, falling steadily all the way: from a dark doorway at the top on the left, two and an eighth
       turns down past the front each time, to a run-out on toward the right. Each lap is 12 below the last, so the spiral reads; bulbs
       along its edge show it at night. */
    const [hx, hz] = P(0, 10), TOP = 26, TURNS = 2.125, DROP = (TOP - 1) / TURNS, A0 = 3 * Math.PI / 4, RI = 3.6, RO = 6.6;
    {
      const turnOf = th => { let f = (A0 - th) / (2 * Math.PI); return f - Math.floor(f); };   // how far round from the top, 0..1
      for (let ox = -7; ox <= 6; ox++) for (let oz = -7; oz <= 6; oz++) {
        const px = ox + 0.5, pz = oz + 0.5, d = Math.hypot(px, pz), th = Math.atan2(pz, px);
        if (d <= RI) for (let y = 0; y <= TOP + 3; y++) v.set(hx + ox, y, hz + oz, d > 2.6 && y > TOP && Math.abs(turnOf(th) - Math.round(turnOf(th))) < 0.07 ? C.iron : sector(ox, oz, 12) % 2 ? C.teal2 : C.teal); // the tower in upright stripes, darker than the slide (so its bands read as a slide, not rings), a doorway at the top
        if (d <= RI || d > RO) continue;
        for (let n = 0; n < 3; n++) {
          const t = turnOf(th) + n;
          if (t > TURNS + 1e-6) continue;
          const y = TOP - Math.round(t * DROP);
          v.set(hx + ox, y, hz + oz, C.butter); v.set(hx + ox, y - 1, hz + oz, d > RO - 1 ? C.amber : C.plum2); v.set(hx + ox, y - 2, hz + oz, C.plum2); // 3 deep: a bright surface, its outer face amber
          if (d > RO - 1) v.set(hx + ox, y + 1, hz + oz, C.plum);                            // the raised outer edge
        }
      }
      for (let ox = 0; ox <= 12; ox++) for (let oz = 4; oz <= 6; oz++) { v.set(hx + ox, 1, hz + oz, C.butter); v.set(hx + ox, 0, hz + oz, C.plum2); if (oz === 6) v.set(hx + ox, 2, hz + oz, C.plum); } // the run-out, on along +x
      for (let k = 0; k < 5; k++) {                                                            // the cap
        const r = 5.2 - k;
        for (let ox = -6; ox <= 5; ox++) for (let oz = -6; oz <= 5; oz++) if (Math.hypot(ox + 0.5, oz + 0.5) <= r) v.set(hx + ox, TOP + 4 + k, hz + oz, sector(ox, oz, 8) % 2 ? C.plum : C.plum2);
      }
      v.box(hx - 1, TOP + 9, hz - 1, hx, TOP + 10, hz, C.gold);
      for (let k = 0; k < 12; k++) { const a = (k + 0.5) * Math.PI / 6 - Math.PI; if (facing(a)) bulb(hx + 4.4 * Math.cos(a), TOP + 3, hz + 4.4 * Math.sin(a), k % 2 ? 2 : 3); } // bulbs under the cap
      for (let k = 1; k < TURNS * 14; k++) {                                                   // bulbs along the slide's edge, on the side the camera sees
        const t = k / 14, a = A0 - 2 * Math.PI * t;
        if (Math.cos(a - Math.PI / 4) > 0) bulb(hx + 6.6 * Math.cos(a), TOP - Math.round(t * DROP) + 2, hz + 6.6 * Math.sin(a), k % 2 ? 2 : 3);
      }
      disc(hx + 3, hz + 3, 20);
      // the slide's surface glows softly at dusk and night (soft discs on it, by lampOn), top to ground and along the run-out
      for (let t = 0.5 / 24; t < TURNS; t += 1 / 24) { const a = A0 - 2 * Math.PI * t; disc(hx + 5.1 * Math.cos(a), hz + 5.1 * Math.sin(a), 4.4, 2.6, TOP - Math.round(t * DROP) + 1.06); }
      for (let ox = 0.5; ox < 13; ox += 1.5) disc(hx + ox + 0.5, hz + 5.5, 4.4, 2.6, 2.06);
      for (let t = 0.5 / 28; t < TURNS; t += 1 / 28) {                                         // and a soft upright glow along its edge on the side the camera sees
        const a = A0 - 2 * Math.PI * t;
        if (Math.cos(a - Math.PI / 4) > 0.1) { discs.push(lm(hx + 6.9 * Math.cos(a), TOP - Math.round(t * DROP) + 0.8, hz + 6.9 * Math.sin(a), 3.2, 2.6, 1, Math.PI / 4)); discK.push(1.6); }
      }
      for (let ox = 1; ox < 13; ox += 2) { discs.push(lm(hx + ox + 0.5, 1.6, hz + 7.2, 3.2, 2.4, 1, Math.PI / 4)); discK.push(1.6); }
    }
    const helterFoot = [hx + 14, hz + 5];

    /* the ferris wheel, upper right, in 3/4 view (approved in round 1): its face turned down-left (+z), toward the middle. Two rims 9
       apart in depth (teal, the far one darker), eight spokes each, an axle on two A-frames (plum), a boarding deck; eight gondolas hung
       between the rims and 32 bulbs round the near rim, all in meshes of their own */
    const [wx, wzm] = P(36, -7), { R: WR, HH, N: WN, BULBS: WB } = FAIR_WHEEL, ZN = wzm + 4, ZF = wzm - 5;
    {
      for (let x = -WR - 2; x <= WR + 1; x++) for (let y = -WR - 2; y <= WR + 1; y++) {
        const px = x + 0.5, py = y + 0.5, d = Math.hypot(px, py);
        let col = null, far = null;
        if (d > WR - 1 && d <= WR + 1) { col = C.teal; far = C.teal2; }
        else if (d <= 2.6) { col = C.amber; far = C.teal2; }
        else if (d <= WR - 1) for (let k = 0; k < 8; k++) {                                   // spokes, between the gondolas
          const a = (k + 0.5) * Math.PI / 4, along = px * Math.cos(a) + py * Math.sin(a), across = -px * Math.sin(a) + py * Math.cos(a);
          if (along > 0 && Math.abs(across) < 0.9) { col = C.cream; far = C.teal2; break; }
        }
        if (!col || HH + y < 0) continue;
        const rim = d > WR - 1;
        v.set(wx + x, HH + y, ZN, col); if (rim) v.set(wx + x, HH + y, ZN + 1, col);
        v.set(wx + x, HH + y, ZF + 1, far); if (rim) v.set(wx + x, HH + y, ZF, far);
      }
      v.box(wx - 1, HH - 1, ZF - 3, wx, HH, ZN + 4, C.iron);                                   // the axle
      for (const zs of [[ZN + 3, ZN + 4], [ZF - 3, ZF - 2]]) for (const side of [-1, 1]) for (let y = 0; y < HH; y++) {   // the A-frames, both sides
        const xc = wx + side * 12 * (1 - (y + 0.5) / HH), x0 = Math.round(xc - 1);
        v.box(x0, y, zs[0], x0 + 1, y, zs[1], C.plum);
      }
      for (const side of [-1, 1]) for (const zs of [ZN + 2, ZF - 4]) v.box(wx + side * 12 - 2, 0, zs, wx + side * 12 + 1, 1, zs + 3, C.stone); // feet
      v.box(wx - 6, 0, ZF - 1, wx + 5, 0, ZN + 2, (x, y, z) => ((x + z) & 1 ? C.timber : C.timber2)); // the boarding deck
      for (let k = 0; k < WB; k++) { const a = k * 2 * Math.PI / WB; wheelB.push(lm(wx + WR * Math.cos(a), HH + WR * Math.sin(a), ZN + 2.5)); wheelK.push(bulbK(k % 4 === 3 ? 3 : k % 2)); }
      disc(wx, wzm, 22);
    }
    const gondolaM = [[], []], gondolaL = [];
    for (let k = 0; k < WN; k++) {
      const a = k * 2 * Math.PI / WN + Math.PI / 2, gx = wx + WR * Math.cos(a), gy = HH + WR * Math.sin(a);
      gondolaM[k % 2].push(lm(gx, gy, wzm + 0.5));
      gondolaL.push(lm(gx, gy - 5, wzm + 0.5, 7.3, 1.6, 7.1));                               // its lit window band, all round the cab
    }
    const wheelFoot = [wx + 7, wzm + 7];

    /* the stalls: seven, a quarter bigger than the village's (7 wide, 5 deep, roofs 9 x 7 under snow, posts 7 high), in two gently curved rows that
       line lanes in to the merry-go-round: four lower left facing +x (screen right-down), three lower right facing +z (left-down), with
       the crossing's lane running along them. Striped awnings in plum, teal, amber and cream (no red), four bulbs under each, a warm lit
       counter front and back, a glow on the snow; three wear a chunky sign on the roof: a candy cane, a star and a mug. */
    const AWN_F = [[C.plum, C.cream], [C.teal, C.cream], [C.amber, C.plum], [C.cream, C.teal], [C.teal, C.amber], [C.amber, C.cream], [C.plum, C.amber]];
    const GOODS_F = [[C.amber, C.plum], [C.cream, C.teal], [C.rose, C.cream], [C.plum, C.amber], [C.amber2, C.cream], [C.cocoa, C.cream], [C.teal, C.gold]];
    const fm = modelIn(v);
    const SIGNS = {
      cane: ({ put }) => {                                                                      // a candy cane, 2 thick, rose and cream stripes
        for (const [x, y] of [[2, 9], [3, 9], [2, 10], [3, 10], [2, 11], [3, 11], [2, 12], [3, 12], [2, 13], [3, 13], [2, 14], [3, 14], [3, 15], [4, 15], [4, 16], [5, 16], [5, 15], [6, 15], [6, 14], [5, 14], [6, 13], [5, 13]])
          for (const z of [2, 3]) put(x, y, z, ((x + y) & 3) < 2 ? C.rose : C.cream);
      },
      star: ({ put }) => {                                                                      // a gold star, five chunky points
        const rows = { 17: [[3, 4]], 16: [[3, 4]], 15: [[2, 5]], 14: [[-2, 9]], 13: [[-1, 8]], 12: [[0, 7]], 11: [[0, 7]], 10: [[-1, 2], [5, 8]], 9: [[-2, 0], [7, 9]] };
        for (const y in rows) for (const [a, b] of rows[y]) for (let x = a; x <= b; x++) for (const z of [2, 3]) put(x, +y, z, C.gold);
      },
      mug: ({ box }) => {                                                                       // a mug of hot chocolate: cream, cocoa at the top, a handle
        box(1, 9, 2, 5, 14, 3, C.cream); box(2, 14, 2, 4, 14, 3, C.cocoa); box(6, 10, 2, 7, 13, 3, C.cream); box(6, 11, 3, 6, 12, 3, C.cocoa);
      },
    };
    const steamAt = new THREE.Vector3();
    const fstall = (sx, sy, rot, n, sign) => {
      const [X, Z] = P(sx, sy), [ox, oz] = turn(3.5, 2.5, rot), m = fm(Math.round(X - ox), Math.round(Z - oz), rot), { box, put, at } = m;
      const awn = AWN_F[n], goods = GOODS_F[n];
      box(0, 0, 0, 6, 6, 0, C.timber2);                                                        // back wall
      box(0, 0, 1, 0, 1, 2, C.timber2); box(6, 0, 1, 6, 1, 2, C.timber2);                      // low sides
      box(0, 0, 3, 1, 6, 4, C.timber); box(5, 0, 3, 6, 6, 4, C.timber);                        // front posts, 2 x 2
      box(2, 0, 3, 4, 1, 4, C.timber2);                                                        // the counter
      box(2, 2, 3, 2, 2, 4, goods[0]); box(3, 2, 3, 3, 2, 4, goods[1]); box(4, 2, 3, 4, 2, 4, goods[0]); // goods on it
      box(-1, 7, -1, 7, 7, 5, C.timber);                                                       // roof
      box(-1, 8, -1, 7, 8, 5, (x, y, z) => (hash(x + 7 * n, z, n) < 0.2 ? C.snow2 : C.snow));   // its snow
      for (let x = -1; x <= 7; x++) { const c = awn[((x + 1) >> 1) % 2]; put(x, 7, 6, c); put(x, 6, 6, c); if ((x + 1) % 2 === 0) put(x, 5, 6, c); } // striped awning, scalloped
      for (const x of [0, 2.4, 4.6, 7]) { const p = at(x, 4.5, 6.6); light(lm(p.x, p.y, p.z), bulbK(n % 2 ? 0 : undefined)); }
      { const p = at(3.5, 1, 5.06); light(lm(p.x, p.y, p.z, rot % 2 ? 0.25 : 3, 1.6, rot % 2 ? 3 : 0.25), 0); } // the lit counter front
      { const p = at(3.5, 4, 1.15); light(lm(p.x, p.y, p.z, rot % 2 ? 0.3 : 5, 3, rot % 2 ? 5 : 0.3), 0); } // a warm lit back wall inside the booth
      { const p = at(3.5, 0, 8.5); disc(p.x, p.z, 12, 1.3); }
      if (sign) SIGNS[sign](m);
      if (sign === 'mug') { const p = at(3.5, 15, 2.5); steamAt.set(FX + p.x, p.y, FZ + p.z); } // where the steam rises (world coordinates, like the smoke)
      const f = at(3.5, 0, 9); return [f.x, f.z];
    };
    const bow = k => 2 * Math.sin(Math.PI * k / 3);                                          // the left row's gentle curve, world units out toward its lane
    const leftFronts = [], rightFronts = [];
    for (let k = 0; k < 4; k++) leftFronts.push(fstall(-48 + 7.6 * k + 1.41 * bow(k), -30.5 + 3.8 * k - 0.71 * bow(k), 1, k, [null, 'cane', null, 'star'][k]));
    [[10, -27], [22, -29.5], [34, -31]].forEach(([sx, sy], k) => rightFronts.push(fstall(sx, sy, 0, 4 + k, [null, 'mug', null][k])));

    /* the back fence (round 1c): low post and rail like the village's (2 x 2 posts 4 high every 6 with snow on top, one rail 2 high), in two
       straight runs on the world axes from the left woods up to a peak behind the helter-skelter and down to the right woods; well behind
       every ride. Lantern posts just inside it where it shows between the rides: a soft lamp (lit at dusk and night) and a small glow. */
    {
      const [XL, ZR] = FAIR_FENCE, ZE = Math.round(XL + FAIR_FENCE_SX / SXK), XE = Math.round(ZR + FAIR_FENCE_SX / SXK);   // the runs' far ends
      const post = (x, z) => { v.box(x, 0, z, x + 1, 3, z + 1, C.timber); v.box(x, 4, z, x + 1, 4, z + 1, C.snow); };
      for (let z = ZR; z <= ZE; z++) { v.set(XL + 1, 1, z, C.timber2); v.set(XL + 1, 2, z, C.timber2); }       // the left run's rail, along z
      for (let x = XL; x <= XE; x++) { v.set(x, 1, ZR + 1, C.timber2); v.set(x, 2, ZR + 1, C.timber2); }       // the right run's rail, along x
      for (let z = ZR; z <= ZE; z += 6) post(XL, z);
      for (let x = XL + 6; x <= XE; x += 6) post(x, ZR);
      const lantern = (x, z) => {
        v.box(x, 0, z, x + 1, 5, z + 1, C.post); v.box(x - 1, 9, z - 1, x + 2, 9, z + 2, C.post); v.box(x, 10, z, x + 1, 10, z + 1, C.snow);
        light(lm(x + 1, 7.5, z + 1, 2.4, 3, 2.4), 1);
        disc(x + 1, z + 1, 14, 0.8);
      };
      for (const sx of [-70, -56, -13]) lantern(XL + 4, Math.round(XL + 4 - sx / SXK));              // on the left run
      for (const sx of [13, 60, 72]) lantern(Math.round(ZR + 4 + sx / SXK), ZR + 4);                   // on the right run
    }

    /* paths: over the crossing and in through the arch, along the right-hand lane to the merry-go-round, round it, down the left-hand
       lane, and out to each of the rides */
    const cFront = [cx + 7, cz + 7], cLeft = [cx - 3, cz + 10], cBack = [cx - 9, cz - 4], cRight = [cx + 10, cz - 3];
    trodden([archIn, rightFronts[2], rightFronts[1], rightFronts[0], cFront], 6);
    trodden([cFront, cLeft, leftFronts[3], leftFronts[2], leftFronts[1], leftFronts[0]], 5);
    trodden([cBack, [bigTopDoor[0] + 2, bigTopDoor[1] + 2]], 5);
    trodden([cRight, helterFoot], 4);
    trodden([cRight, [cRight[0] + 10, cRight[1] - 8], wheelFoot], 5);

    const mesh = v.mesh(chunkMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    fg.add(mesh);
    const lampM = new THREE.InstancedMesh(wsBox, seaLampMat, lights.length);
    lights.forEach((m, i) => { lampM.setMatrixAt(i, m); lampM.setColorAt(i, DARK); });
    const wheelM = new THREE.InstancedMesh(wsBox, seaLampMat, wheelB.length + gondolaL.length);   // the rim bulbs, then the gondolas' window bands: they go round together
    [...wheelB, ...gondolaL].forEach((m, i) => { wheelM.setMatrixAt(i, m); wheelM.setColorAt(i, DARK); });
    const poolMesh = new THREE.InstancedMesh(windows.geometry, wsPoolMat, poolL.length);
    poolL.forEach((m, i) => { poolMesh.setMatrixAt(i, m); poolMesh.setColorAt(i, DARK); });
    const discMesh = new THREE.InstancedMesh(windows.geometry, fairDiscMat, discs.length);   // the soft disc, each with its own strength (same program as the pools)
    discs.forEach((m, i) => { discMesh.setMatrixAt(i, m); discMesh.setColorAt(i, DARK); });
    for (const m of [lampM, wheelM, poolMesh, discMesh]) m.frustumCulled = false;
    fg.add(lampM, wheelM, poolMesh, discMesh);
    const mk = (geo, list) => { const m = new THREE.InstancedMesh(geo, deerMat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; fg.add(m); return m; };
    const gondolas = FAIR_GEO.gondola.map((geo, i) => mk(geo, gondolaM[i])), horses = FAIR_GEO.horse.map((geo, i) => mk(geo, horseM[i]));
    g.add(fg);
    fair = { lampM, kinds, spillMesh: null, poolMesh, spillK: [], poolK, nSpill: 0, nPool: poolL.length, wheelBulbs: { mesh: wheelM, kinds: wheelK },
      discs: { mesh: discMesh, k: discK }, gondolas, horses, clock: 0,
      car: { x: cx, z: cz, r: HR, n: NH, bulbs: carB }, wheel: { x: wx, y: HH, z: wzm + 0.5, r: WR, n: WN } };
    runFair(0);
    for (let k = 0; k < WS_PUFFS; k++) steamAt.toArray(puffO, (nHouse + STEAM + k) * 3);   // the hot chocolate's steam: the vent's puffs
    g.userData.fair = true;
  }

  /* ---------- the seaside (round 1: layout blockout) ----------
     Built in the chunk that holds the view's centre (SEA_XC), in the village's isometric frame: everything aligned to
     the world axes. One voxel mesh (the chunks' compiled material, casting shadows): station, lighthouse and rocks,
     cabin, jetty, boat. The coast's ground is its own mesh of 2x2 cells (land at 0, sea sunk to SEA_Y, banks between,
     snowy pebbles along the edge); the far sea is a flat quad. Lights are the workshop's instanced glow meshes
     (no real lights). Water movement, the lighthouse beam, foam and the boat's bobbing are round 2. */
  function coastMesh(calmAt, lamps, lant) {
    const pos = [], nor = [], col = [], idx = [], c = new THREE.Color(), W = [];   // W: the sea's top faces, for the water's movement
    const pm = (a, n) => ((a % n) + n) % n;
    const rel = (i, j) => { const x = i * 2 + 1, z = j * 2 + 1; return [(x - z) * SXK - SEA_XC, -7 * CY - (x + z) * K]; };
    const RX0 = SEA_Q - SEA_XC - 4, RX1 = SEA_FAR - SEA_XC + 48, SY0 = -100, SY1 = 92; // out to rx ~128: the cliffs carry on for widescreen
    const box = [[RX0, SY0], [RX1, SY0], [RX1, SY1], [RX0, SY1]].map(([a, b]) => Gf(SEA_XC + a, b));
    const i0 = Math.floor(Math.min(...box.map(p => p[0])) / 2) - 1, i1 = Math.ceil(Math.max(...box.map(p => p[0])) / 2) + 1;
    const j0 = Math.floor(Math.min(...box.map(p => p[1])) / 2) - 1, j1 = Math.ceil(Math.max(...box.map(p => p[1])) / 2) + 1;
    const isSea = (i, j) => { const [rx, sy] = rel(i, j); return inSea(rx, sy); };
    const near = (i, j, want) => { // Chebyshev distance (1 or 2) to the nearest cell of the other kind, else 3
      for (let r = 1; r <= 2; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++)
        if (Math.max(Math.abs(a), Math.abs(b)) === r && isSea(i + a, j + b) === want) return r;
      return 3;
    };
    const HL = (i, j) => { const [rx, sy] = rel(i, j); return cliffAt(rx, sy); };   // headland height of a land cell, 0 on the flat
    const H = (i, j) => isSea(i, j) ? SEA_Y : HL(i, j);
    const nearCliff = (i, j) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (!isSea(i + a, j + b) && HL(i + a, j + b) > 0) return true; return false; };
    const LAYER = [C.cliff, C.cliff2, C.cliff3, C.cliff2, C.stone2];              // strata of the rock face, bands of 3, ragged cell by cell
    const quad = (pts, n, color) => {
      const base = pos.length / 3;
      c.set(color);
      for (const p of pts) { pos.push(...p); nor.push(...n); col.push(c.r, c.g, c.b); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const [rx, sy] = rel(i, j);
      if (rx < RX0 || rx > RX1 || sy < SY0 || sy > SY1) continue;
      const sea = isSea(i, j), hl = sea ? 0 : HL(i, j), h = sea ? SEA_Y : hl, x0 = i * 2, z0 = j * 2, x1 = x0 + 2, z1 = z0 + 2, r = hash(i, j, 5), cp = hash(pm(i, 64), pm(j, 64), sea ? 5 : 0);
      let color;
      if (sea) { const d = near(i, j, false), cf = d < 3 && nearCliff(i, j); color = d === 1 ? (cf ? C.surf : C.shallow) : d === 2 ? (r < (cf ? 0.6 : 0.5) ? (cf ? C.surf : C.shallow) : C.sea2) : cp < 0.22 ? C.sea2 : C.sea; } // a pale ring at the cliffs' foot
      else if (hl) {   // the cliff's top: snow, rock showing at the edges
        const edge = H(i + 1, j) < h || H(i, j + 1) < h || H(i - 1, j) < h || H(i, j - 1) < h;
        color = edge ? (r < 0.45 ? C.cliff3 : r < 0.75 ? C.snow2 : C.snow) : r < 0.14 ? C.snow2 : C.snow;
      } else {
        const d = near(i, j, true), pt = onPoint(rx, sy);
        if (d === 1) color = r < 0.3 ? C.snow2 : [C.stone, C.stone2, C.ballast][Math.floor(hash(i, j, 6) * 3)];            // the pebble edge, snowy in patches
        else if (d === 2) color = r < 0.62 ? C.snow : r < 0.8 ? C.snow2 : [C.stone2, C.ballast][Math.floor(hash(i, j, 6) * 2)];
        else if (pt) color = r < 0.28 ? C.snow : r < 0.5 ? C.snow2 : [C.stone, C.stone2, C.rock][Math.floor(hash(i, j, 6) * 3)]; // the rocky point
        else color = cp < 0.14 ? C.snow2 : C.snow;                                                                         // the same cells as the snow quad
      }
      const vb0 = pos.length / 3;
      quad([[x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0]], [0, 1, 0], color);
      if (sea) { // the water's record: where its colour lives, its base colour, where it is, how far in from the shore, how calm (the jetty's shade), the lights near it
        const d = near(i, j, false), cx = x0 + 1, cz = z0 + 1;
        let lamp = 0; for (const [lx, lz] of lamps) { const q = Math.hypot(lx - cx, lz - cz); if (q < 12) lamp += (1 - q / 12) ** 2; }
        W.push(vb0 * 3, c.r, c.g, c.b, cx, cz, d, (d === 1 ? 0.35 : d === 2 ? 0.6 : 1) * calmAt(cx, cz), Math.min(1, lamp), Math.atan2(-(cz - lant[2]), cx - lant[0]), Math.hypot(cx - lant[0], cz - lant[2]));
      }
      for (const [nx, nz] of [[1, 0], [0, 1]]) {
        const lo = H(i + nx, j + nz);
        if (lo >= h) continue;
        if (!hl) { // the sea's low bank
          if (nx) quad([[x1, lo, z1], [x1, lo, z0], [x1, h, z0], [x1, h, z1]], [1, 0, 0], r < 0.5 ? C.stone2 : C.rim);
          else quad([[x0, lo, z1], [x1, lo, z1], [x1, h, z1], [x0, h, z1]], [0, 0, 1], r < 0.5 ? C.stone2 : C.rim);
          continue;
        }
        for (let y0 = lo; y0 < h;) { // a cliff face in strata
          const y1 = Math.min(h, (Math.floor(y0 / 3) + 1) * 3), b = Math.floor(y0 / 3), lc = LAYER[(b + (hash(i, j, b + 20) < 0.28 ? 1 : 0) + 8) % LAYER.length];
          if (nx) quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], lc);
          else quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], lc);
          y0 = y1;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const colA = new THREE.Float32BufferAttribute(col, 3); colA.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('color', colA);
    g.setIndex(idx);
    const m = new THREE.Mesh(g, chunkMat);
    m.castShadow = false; m.receiveShadow = true;
    m.userData.water = { attr: colA, n: W.length / 11, w: new Float32Array(W) };
    return m;
  }
  function buildSeaside(g, parts) {
    const v = new Vox(); let beamAt = null;
    const lm = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    const lights = [], kinds = [], spillL = [], spillK = [], poolL = [], poolK = [], discs = [];
    const light = (m, kind) => { lights.push(m); kinds.push(kind); };
    const spill = (m, k = 1) => { spillL.push(m); spillK.push(k); };
    const pool = (m, k = 1) => { poolL.push(m); poolK.push(k); };
    const stone = (x, y, z) => ((x * 7 + z * 3 + y) & 3) === 0 ? C.stone2 : C.stone;
    const snowAt = (x, z) => hash(x, z, 3) < 0.18 ? C.snow2 : C.snow;
    const wp = (rx, ry) => Gf(SEA_XC + rx, ry).map(Math.round);
    const cell = (x, z, col, h = 0.3) => parts.push(colorBox(2, h, 2, col, new THREE.Matrix4().makeTranslation(x + 1, h / 2, z + 1)));
    // the station's windows: trimmed in cream, a dim lit pane (opaque), a small quiet pool on the snow. No wall wash.
    const stWin = (z0, z1, y0, y1, xf) => {
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) { v.del(xf, y, z); v.del(xf - 1, y, z); }
      for (let z = z0 - 1; z <= z1 + 1; z++) for (const x of [xf, xf - 1]) { v.set(x, y0 - 1, z, C.cream); v.set(x, y1 + 1, z, C.cream); }
      for (let y = y0; y <= y1; y++) for (const z of [z0 - 1, z1 + 1]) { v.set(xf, y, z, C.cream); v.set(xf - 1, y, z, C.cream); }
      light(lm(xf - 0.7, (y0 + y1 + 1) / 2, (z0 + z1 + 1) / 2, 0.3, y1 - y0 + 1, z1 - z0 + 1), 6);
      pool(lm(xf + 1 + 2, 0.35, (z0 + z1 + 1) / 2, z1 - z0 + 3, 4, 1, Math.PI / 2, -Math.PI / 2), 0.35);   // bright edge on the wall's foot, fading out over 4
    };
    // a hut's window (no trim, at least 3 wide), a lit pane; X in a +x wall (outer layer xf), Z in a +z wall (outer layer zf)
    const winX = (z0, z1, y0, y1, xf, pl = true) => {
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) { v.del(xf, y, z); v.del(xf - 1, y, z); }
      light(lm(xf - 0.7, (y0 + y1 + 1) / 2, (z0 + z1 + 1) / 2, 0.3, y1 - y0 + 1, z1 - z0 + 1), 0);
      if (pl) pool(lm(xf + 1 + 3, 0.35, (z0 + z1 + 1) / 2, z1 - z0 + 5, 6, 1, Math.PI / 2, -Math.PI / 2), 0.9);
    };
    const winZ = (x0, x1, y0, y1, zf, pl = true) => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { v.del(x, y, zf); v.del(x, y, zf - 1); }
      light(lm((x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, zf - 0.7, x1 - x0 + 1, y1 - y0 + 1, 0.3), 0);
      if (pl) pool(lm((x0 + x1 + 1) / 2, 0.35, zf + 1 + 3, x1 - x0 + 5, 6, 1, 0, -Math.PI / 2), 0.9);
    };

    /* ---- the covered station: ridge and track along z, open end at +z facing the arriving train ----
       Outer 12 wide (x OX-6..OX+5), interior 8 wide and 12 high, walls 2 thick: stone base, boarding above. The track
       runs down the middle. Seen from the camera (+x+z side) a ray through the open end only reaches the first 8 units
       of depth (the far long wall's inner face, the floor), so a train deeper than that is hidden by the near wall. */
    const OX = SEA_OX, OZ = SEA_OZ, XA = OX - 6, XB = OX + 5, ZA = OZ - SEA_LS, ZB = OZ - 1, WH = 12;
    for (let y = 0; y < WH; y++) for (let x = XA; x <= XB; x++) for (let z = ZA; z <= ZB; z++) {
      if (!(x <= XA + 1 || x >= XB - 1 || z >= ZB - 1 || z <= ZA + 1)) continue;
      const corner = (x <= XA + 1 || x >= XB - 1) && (z >= ZB - 1 || z <= ZA + 1);
      v.set(x, y, z, y < 3 ? stone(x, y, z) : y === WH - 1 ? C.cream : corner ? C.timber : (((x <= XA + 1 || x >= XB - 1) ? z : x) >> 1) & 1 ? C.timber2 : C.timber);
    }
    // the open end: an 8 x 11 opening between stone piers, a timber lintel over it
    for (let x = OX - 4; x <= OX + 3; x++) for (let y = 0; y <= 10; y++) { v.del(x, y, ZB); v.del(x, y, ZB - 1); }
    for (let y = 0; y <= 10; y++) for (const x of [XA, XA + 1, XB - 1, XB]) for (const z of [ZB, ZB - 1]) v.set(x, y, z, y < 11 ? stone(x, y, z + 3) : C.cream);
    for (let x = OX - 5; x <= OX + 4; x++) for (const z of [ZB, ZB - 1]) v.set(x, 11, z, C.cream);
    // the roof: solid, ridge along z, 45 degrees, thick snow over slate; the slate shows at the gable and the eaves
    const RX0 = XA - 1, RX1 = XB + 1, dist = x => Math.min(x - RX0, RX1 - x);
    for (let x = RX0; x <= RX1; x++) for (let z = ZA; z <= ZB; z++) {
      const top = WH + dist(x), gable = z === ZB || z === ZA;
      for (let y = WH; y <= top; y++) v.set(x, y, z, gable && y < top ? (hash(x, y, 4) < 0.16 ? C.snow2 : C.roofSlate) : y === top ? snowAt(x, z) : y === WH ? C.roofSlate : C.snow2);
    }
    // the porch: a canopy over the open end, 3 deep, held by one stone pier on the far (left) side and the wall on the
    // near side, so nothing stands in front of the opening as the camera sees it
    for (let x = XA; x <= XB; x++) for (let z = OZ; z <= OZ + 2; z++) { v.set(x, 11, z, C.roofSlate); v.set(x, 12, z, snowAt(x, z)); }
    for (const x of [XA, XA + 1]) for (const z of [OZ + 1, OZ + 2]) for (let y = 0; y <= 10; y++) v.set(x, y, z, stone(x, y, z));
    // the vent: a brick stack near the far end of the ridge, capped with snow (it puffs while the train waits)
    const VZ = ZA + 14;
    v.box(OX - 2, WH + 7, VZ - 2, OX + 1, WH + 10, VZ + 1, (x, y) => (hash(x, y, 9) < 0.3 ? C.stone2 : C.brick));
    v.box(OX - 3, WH + 11, VZ - 3, OX + 2, WH + 11, VZ + 2, C.snow);
    const vent = new THREE.Vector3(OX, WH + 13, VZ);
    // warm high windows on the long wall facing the camera (+x)
    for (let k = 0; k < 5; k++) stWin(OZ - 12 - 9 * k, OZ - 10 - 9 * k, 7, 10, XB);
    // inside, seen through the open end: warm panes on the far wall's inner face, a floor, the buffers
    light(lm(OX - 3.8, 6.5, OZ - 4.5, 0.3, 4, 3), 5); light(lm(OX - 3.8, 6.5, OZ - 10.5, 0.3, 4, 3), 5);   // dim
    for (let x = OX - 4; x < OX + 4; x += 2) for (let z = ZA + 2; z < OZ + 3; z += 2) cell(x, z, hash(x, z, 2) < 0.3 ? C.stone2 : C.stone, 0.3);
    v.box(OX - 3, 1, ZA + 2, OX + 2, 3, ZA + 3, C.post); v.box(OX - 3, 4, ZA + 2, OX + 2, 4, ZA + 3, C.red);   // the buffer stop
    discs.push(lm(OX, 0.45, OZ - 7, 8, 12, 1, 0, -Math.PI / 2));                                               // a little warm on the floor inside the mouth
    discs.push(lm(OX, 0.4, OZ + 6, 11, 11, 1, 0, -Math.PI / 2));                                               // and a small one outside on the track
    light(lm(XA + 1, 9.5, OZ + 3.4, 2, 2, 2), 1); discs.push(lm(XA + 1, 0.4, OZ + 5, 8, 8, 1, 0, -Math.PI / 2));    // a lantern on the pier
    light(lm(XB - 0.5, 9.5, OZ + 1.4, 2, 2, 2), 1);                                                                    // and one on the wall's end

    /* ---- the lighthouse on its rocky point, upper right ---- */
    {
      const [lx, lz] = wp(54, 8), Hh = 26, R = (y) => 5.2 - 2.3 * y / Hh;
      for (let dx = -13; dx <= 13; dx++) for (let dz = -13; dz <= 13; dz++) { // a mound of rock under it, a little uneven
        const d = Math.hypot(dx + 0.5, dz + 0.5) + (hash(lx + dx, lz + dz, 11) - 0.5) * 3, hgt = Math.round(5.4 - d * 0.42);
        for (let y = 0; y < hgt; y++) v.set(lx + dx, y, lz + dz, y === hgt - 1 && hash(lx + dx, lz + dz, 12) < 0.5 ? C.snow2 : hash(lx + dx, y, lz + dz) < 0.35 ? C.stone2 : hash(dx, lz + dz, y) < 0.5 ? C.rock : C.stone);
      }
      for (const [dx, dz, r, h] of [[10, -4, 3, 4], [-9, 6, 3, 3], [7, 9, 2.5, 3], [-4, -11, 3, 4], [12, 5, 2, 2]]) // boulders at the rim
        for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (Math.hypot(a, b) <= r) for (let y = 0; y < Math.round(h - Math.hypot(a, b) * 0.5); y++)
          v.set(lx + dx + a, y, lz + dz + b, y > h - 3 && hash(a, b, y) < 0.45 ? C.snow2 : hash(a, y, b) < 0.5 ? C.stone2 : C.rock);
      const y0 = 5;
      for (let y = 0; y < Hh; y++) {
        const r = R(y);
        for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) if ((dx + 0.5) ** 2 + (dz + 0.5) ** 2 <= r * r)
          v.set(lx + dx, y0 + y, lz + dz, y < 3 ? C.stone2 : (Math.floor((y - 3) / 5) & 1) ? C.red : C.cream);
      }
      const rg = R(Hh) + 2.4;                                                            // the gallery: a platform, 2 thick, with a stone-grey edge
      for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) if ((dx + 0.5) ** 2 + (dz + 0.5) ** 2 <= rg * rg) { v.set(lx + dx, y0 + Hh, lz + dz, C.iron); v.set(lx + dx, y0 + Hh + 1, lz + dz, C.post); }
      const ly = y0 + Hh + 2;                                                            // the lantern room: iron corner posts, a lit glass block between
      for (const [a, b] of [[-3, -3], [2, -3], [-3, 2]]) v.box(lx + a, ly, lz + b, lx + a + 1, ly + 3, lz + b + 1, C.iron); // no post at the corner the camera looks at: the glass shows whole
      light(lm(lx, ly + 2, lz, 7, 4, 7), 7); beamAt = [lx, ly + 2, lz];                  // the lantern (kind 7: it flares as the beam swings to the camera)
      for (let k = 0; k < 5; k++) { const r = 5.2 - k; for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) if ((dx + 0.5) ** 2 + (dz + 0.5) ** 2 <= r * r) v.set(lx + dx, ly + 4 + k, lz + dz, k === 4 ? C.snow : C.red); }
      v.box(lx - 1, ly + 9, lz - 1, lx, ly + 10, lz, C.gold);
      discs.push(lm(lx, 5.2, lz + 1, 20, 20, 1, 0, -Math.PI / 2));                      // a warm pool round the foot at night
    }

    /* ---- the cliffs' dressing: a few pines on top, boulders and a pale ring at the foot (the headland itself is the coast mesh) ---- */
    {
      const pine = (x, z, y0, k = 3) => {
        v.box(x - 1, y0, z - 1, x, y0 + 2, z, C.trunk);
        for (let t = 0; t < k; t++) { const r = k + 1 - t, yy = y0 + 3 + t * 3; v.box(x - r, yy, z - r, x + r - 1, yy + 1, z + r - 1, (xx, y, zz) => (hash(xx, zz, 17) < 0.4 ? C.pine : C.pine2)); v.box(x - r + 1, yy + 2, z - r + 1, x + r - 2, yy + 2, z + r - 2, C.snow); }
        v.box(x - 1, y0 + 3 + k * 3, z - 1, x, y0 + 4 + k * 3, z, C.pine2); v.box(x - 1, y0 + 5 + k * 3, z - 1, x, y0 + 5 + k * 3, z, C.snow);
      };
      const capH = (rx, sy) => { const c = cliffAt(rx, sy); return c; };
      for (const [rx, sy, k] of [[30, 38, 3], [27, 52, 2], [34, 56, 3], [24, 46, 2]]) { // on the cap, inside its edge
        const [x, z] = wp(rx, sy), h = capH(rx, sy);
        if (h >= 12) pine(x, z, h, k);
      }
      const boulder = (x, z, r, h) => { for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (Math.hypot(a, b) <= r) for (let y = SEA_Y; y < SEA_Y + Math.round(h - Math.hypot(a, b) * 0.6); y++)
        v.set(x + a, y, z + b, y > SEA_Y + h - 3 && hash(a, b, y) < 0.4 ? C.snow2 : hash(a, y, b) < 0.5 ? C.stone2 : C.rock); };
      for (const [sy, d, r, h] of [[26, 3, 3, 6], [31, 3, 2.5, 5], [38, 4, 3, 6], [46, 3, 2.5, 5]]) { const [x, z] = wp(shoreRel(sy) + d, sy); boulder(x, z, r, h); }   // at the foot, just off the shore
    }

    /* ---- the fishing village: weathered shanties and huts below the track, round the jetty's landward end ---- */
    const WC = { blue: [C.hutBlue, C.hutBlue2, C.barn3], red: [C.hutRed, C.hutRed2, C.barn2], ochre: [C.ochre, C.ochre2, C.barn3], grey: [C.barn, C.barn2, C.barn3], log: null };
    const boardsOf = (wc, sd) => wc ? (x, y, z) => { const a = hash(x + z, y >> 2, sd); return a < 0.2 ? wc[2] : ((x * 3 + z) & 1) ? wc[0] : wc[1]; } : (x, y) => (((y >> 1) & 1) ? C.timber : C.timber2);
    // a snow roof over x0..x1, z0..z1 from y = wy: 'gz' ridge along z, 'gx' ridge along x, 'sx'/'sz' one slope falling toward +x / +z. pitch: rise per step across.
    const roof = (x0, z0, x1, z1, wy, kind, pitch, sd, end) => {
      const a0 = x0 - 1, a1 = x1 + 1, b0 = z0 - 1, b1 = z1 + 1;
      for (let x = a0; x <= a1; x++) for (let z = b0; z <= b1; z++) {
        const top = wy + Math.floor(pitch * (kind === 'gz' ? Math.min(x - a0, a1 - x) : kind === 'gx' ? Math.min(z - b0, b1 - z) : kind === 'sx' ? (a1 - x) : (b1 - z))) + (kind[0] === 's' ? 1 : 0);
        const gable = kind === 'gz' ? (z === b0 || z === b1) : kind === 'gx' ? (x === a0 || x === a1) : false;
        for (let y = wy; y <= top; y++) v.set(x, y, z, gable && y < top - 1 ? end(x, y, z) : y === top ? (hash(x, z, sd) < 0.2 ? C.roofSlate : snowAt(x, z)) : y === top - 1 && hash(x, z, sd + 1) < 0.45 ? C.snow2 : C.roofSlate);
      }
    };
    // a hut: x0,z0 the low corner, w along x, d along z, wh the wall height above its floor. o: col, sd, roof, pitch, stilts, door [face, offset], pipe [x, z, top]
    const hut = (x0, z0, w, d, wh, o) => {
      const x1 = x0 + w - 1, z1 = z0 + d - 1, col = boardsOf(WC[o.col], o.sd || 5), by = o.stilts ? 4 : 2, wy = by + wh;
      if (o.stilts) {
        for (let px = x0; px <= x1 - 1; px += Math.max(2, Math.floor((w - 2) / 2))) for (const pz of [z0, z1 - 1]) v.box(px, -3, pz, px + 1, by - 3, pz + 1, C.post);
        v.box(x0 - 1, by - 2, z0 - 1, x1 + 1, by - 1, z1 + 1, C.timber2);                       // the floor, 2 thick, a little wider than the walls
      } else v.box(x0, 0, z0, x1, 1, z1, stone);
      for (let y = by; y < wy; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
        if (x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) v.set(x, y, z, col(x, y, z));
      roof(x0, z0, x1, z1, wy, o.roof, o.pitch || 1, o.sd || 5, (x, y, z) => col(x, y, z));
      if (o.door) { const [f, off] = o.door; for (let t = 0; t < 3; t++) for (let y = by; y < by + 5; y++) for (const q of [0, 1]) { if (f === 'z') v.set(x0 + off + t, y, z1 - q, C.timber); else v.set(x1 - q, y, z0 + off + t, C.timber); } }
      if (o.pipe) { const [px, pz, top] = o.pipe; v.box(px, wy, pz, px + 1, wy + top, pz + 1, C.iron); v.box(px - 1, wy + top + 1, pz - 1, px + 2, wy + top + 1, pz + 2, C.snow); }
      return { x1, z1, by, wy };
    };
    // the places, as screen positions from the view's centre (to adjust by eye); each returns its world corner
    const spot = (rx, sy, w, d) => { const [cx, cz] = wp(rx, sy); return [cx - (w >> 1), cz - (d >> 1)]; };
    // Christmas: a 2 x 2 wreath on a door (green, a red bow), and fairy lights hung evenly under the front eave (bulbs 1 voxel, 3 apart)
    let bulbN = 0;
    const bulb = (x, y, z, c) => { const i = bulbN++; light(lm(Math.floor(x) + 0.5, Math.floor(y) + 0.5, Math.floor(z) + 0.5, 1, 1, 1), 10 + 10 * (c === undefined ? i % 5 : c) + (i * 3) % 10); };   // 1 voxel, like the village's
    const wreath = (h, x0, z0, off, face) => {
      const y = h.by + 2;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const c = a === 1 && b === 0 ? C.red : C.elfGreen;
        if (face === 'z') v.set(x0 + off + 0 + a, y + b, h.z1 + 1, c); else v.set(h.x1 + 1, y + b, z0 + off + a, c);
      }
    };
    const eaveX = (h, z0, z1) => { for (let z = z0 + 1; z <= z1 - 2; z += 3) bulb(h.x1 + 2, h.wy - 1, z + 1); };   // along the +x eave
    const eaveZ = (h, x0, x1) => { for (let x = x0 + 1; x <= x1 - 2; x += 3) bulb(x + 1, h.wy - 1, h.z1 + 2); };   // along the +z eave
    const HUTS = {};
    {
      // the log cabin, moved down into the village: ridge along z, door on the +z end, a stone chimney
      let [x0, z0] = spot(-38, -32, 14, 17);
      let h = hut(x0, z0, 14, 17, 6, { col: 'log', roof: 'gz', pitch: 1, sd: 31, door: ['z', 5] });
      winX(z0 + 5, z0 + 8, h.by + 1, h.by + 4, x0 + 13); winZ(x0 + 2, x0 + 5, h.by + 1, h.by + 4, z0 + 16);
      v.box(x0 + 3, h.wy + 2, z0 + 3, x0 + 4, h.wy + 10, z0 + 4, (x, y) => (hash(x, y, 9) < 0.3 ? C.stone2 : C.brick)); v.box(x0 + 2, h.wy + 11, z0 + 2, x0 + 5, h.wy + 11, z0 + 5, C.snow);
      wreath(h, x0, z0, 5, 'z'); eaveX(h, z0, z0 + 16); HUTS.cabin = { x1: h.x1, z0, wy: h.wy };
      // the blue boathouse: ridge along z, a big door on the +z end, a stovepipe
      [x0, z0] = spot(-16, -40, 12, 17);
      h = hut(x0, z0, 12, 17, 7, { col: 'blue', roof: 'gz', pitch: 0.8, sd: 41, door: ['z', 4], pipe: [x0 + 3, z0 + 3, 9] });
      winX(z0 + 6, z0 + 9, h.by + 2, h.by + 5, x0 + 11);
      wreath(h, x0, z0, 4, 'z'); eaveX(h, z0, z0 + 16);
      // the red shanty, ridge along x, a lean-to on its +x side
      [x0, z0] = spot(-12, -20, 10, 11);
      h = hut(x0, z0, 10, 11, 6, { col: 'red', roof: 'gx', pitch: 1, sd: 51, door: ['z', 4], pipe: [x0 + 6, z0 + 2, 8] });
      winX(z0 + 4, z0 + 7, h.by + 1, h.by + 4, x0 + 9, false);
      winZ(x0 + 1, x0 + 2, h.by + 1, h.by + 4, z0 + 10, false);
      wreath(h, x0, z0, 4, 'z'); eaveZ(h, x0, x0 + 9); HUTS.red = { x1: h.x1, z1: h.z1, wy: h.wy };
      const lean = hut(x0 + 10, z0 + 1, 6, 8, 5, { col: 'grey', roof: 'sx', pitch: 0.7, sd: 53 });
      winX(z0 + 4, z0 + 6, lean.by + 1, lean.by + 3, x0 + 15);
      // the ochre shack, a single slope, up-left of the others
      [x0, z0] = spot(-52, -14, 10, 10);
      h = hut(x0, z0, 10, 10, 6, { col: 'ochre', roof: 'sx', pitch: 0.45, sd: 61, door: ['z', 4], pipe: [x0 + 2, z0 + 2, 7] });
      winX(z0 + 4, z0 + 6, h.by + 1, h.by + 4, x0 + 9);
      wreath(h, x0, z0, 4, 'z'); eaveX(h, z0, z0 + 9);
      // one on stilts at the water's edge of the cove
      [x0, z0] = spot(22, -17, 11, 11);
      h = hut(x0, z0, 11, 11, 6, { col: 'grey', roof: 'gz', pitch: 1, sd: 71, stilts: true, door: ['z', 4], pipe: [x0 + 2, z0 + 2, 9] });
      winX(z0 + 4, z0 + 6, h.by + 1, h.by + 4, x0 + 10, false);
      v.box(x0 + 3, h.by - 2, z0 + 11, x0 + 6, h.by - 1, z0 + 15, C.timber);                       // a landing in front of the door
      wreath(h, x0, z0, 4, 'z'); eaveX(h, z0, z0 + 10);
    }

    // one gentle swag of small lights from the red shanty's front eave to the cabin's, over the path: bulbs only, no string, 3 apart
    {
      const A = [HUTS.red.x1 + 2, HUTS.red.wy - 1, HUTS.red.z1 + 2], B = [HUTS.cabin.x1 + 2, HUTS.cabin.wy - 1, HUTS.cabin.z0 + 1];
      const len = Math.hypot(B[0] - A[0], B[2] - A[2]), n = Math.round(len / 3);
      for (let i = 1; i < n; i++) { const f = i / n; bulb(A[0] + (B[0] - A[0]) * f, A[1] - 4 * 4 * f * (1 - f) + 0.5, A[2] + (B[2] - A[2]) * f); }   // sags 4 at the middle
    }

    const vd = new Vox(), vb = new Vox();   // the dinghy and the fishing boat, meshes of their own
    let fishP = [0, 0, 0], dingP = [0, 0, 0]; const fishL = [0, 0];   // the boats' pivots, and the range of the fishing boat's lights
    /* ---- the fishing jetty, the main feature: along +x (down-right) out into the cove, on posts, with a T head ---- */
    const [jx, jz] = wp(8, -28), JL = 36, W0 = jz - 4, W1 = jz + 3, E = jx + JL;   // deck 8 wide (z W0..W1), 36 long; E is its end
    {
      for (let x = jx; x < E; x++) for (let z = W0; z <= W1; z++) for (let y = 0; y <= 1; y++) v.set(x, y, z, (z <= W0 + 1 || z >= W1 - 1) ? C.timber2 : ((x >> 1) & 1) ? C.straw : C.sack);
      for (let x = E - 6; x < E; x++) for (let z = W0 - 6; z <= W1 + 6; z++) for (let y = 0; y <= 1; y++) v.set(x, y, z, ((x >> 1) & 1) ? C.straw : C.sack);   // the T head: 6 thick, 20 long
      for (let x = jx + 2; x < E - 6; x += 6) for (const z of [W0, W1 - 1]) v.box(x, -3, z, x + 1, -1, z + 1, C.post);
      for (const x of [E - 5, E - 3]) for (const z of [W0 - 6, W0 - 1, W1, W1 + 5]) v.box(x, -3, z, x + 1, -1, z + 1, C.post);
      // lanterns: a slim brown post 2 x 2 and 5 high with a small lit 2 x 2 x 2 square on top, as bright as a hut window (kind 0); no cap,
      // no arm. A soft pool on the planking beneath
      const lantern = (x, z) => {
        v.box(x, 2, z, x + 1, 6, z + 1, C.timber2);                                // the post
        light(lm(x + 1, 7, z + 1, 2, 2, 2), 0);                                    // the lantern
        discs.push(lm(x + 1, 2.12, z + 1, 5, 5, 1, 0, -Math.PI / 2));             // a small soft pool on the planking
      };
      lantern(jx + 3, W0 + 1); lantern(E - 4, W0 - 3);
      // the head's front edge: three bollards (2 x 2 x 3, a rope-coloured cap) at its two corners and its middle
      for (const z of [W0 - 6, jz - 1, W1 + 5]) { v.box(E - 3, 2, z, E - 2, 4, z + 1, C.post); v.box(E - 3, 5, z, E - 2, 5, z + 1, C.sack); }
      // one clump on the far side near the shore end (barrels and pots), the rest of the planking left open. All at least 2 voxels across
      const barrel = (x, z) => { v.box(x, 2, z, x + 2, 5, z + 2, C.timber2); v.box(x, 3, z, x + 2, 3, z + 2, C.iron); v.box(x, 6, z, x + 2, 6, z + 2, C.timber); };
      const pot = (x, z) => { v.box(x, 2, z, x + 3, 3, z + 2, C.timber2); v.box(x + 1, 4, z, x + 2, 4, z + 2, C.timber); v.box(x, 2, z, x + 3, 2, z, C.iron); };
      barrel(jx + 11, W0 + 1); barrel(jx + 14, W0 + 1); barrel(jx + 12, W0 + 4); pot(jx + 17, W0 + 1); pot(jx + 17, W0 + 4);
      // fairy lights on the jetty: short rail posts along both edges of the walkway and at the head's ends, a bulb on each
      for (let x = jx + 7; x < E - 7; x += 4) { const z = (x - jx) % 8 === 7 ? W0 : W1 - 1; v.box(x, 2, z, x + 1, 5, z + 1, C.timber); bulb(x + 1, 7, z + 1); }   // alternating sides, 4 apart
      // the boats are their own meshes (round 2: they bob and roll; their bulbs follow). vd: the dinghy, vb: the fishing boat; pivots at each hull's middle
      // two rowing boats moored alongside, clear of the deck with water showing all round: 14 long, 6 wide, afloat (waterline SEA_Y), seats and oars
      const boat = (bx, bz, hull, trim) => {
        for (let k = 0; k < 14; k++) {
          const hw = Math.min(3, 1 + Math.min(k, 13 - k));
          for (let z = bz - hw; z < bz + hw; z++) {
            const rim = z === bz - hw || z === bz + hw - 1 || k === 0 || k === 13;
            vd.set(bx + k, SEA_Y, z, C.timber2);
            if (rim) { vd.set(bx + k, SEA_Y + 1, z, trim); vd.set(bx + k, SEA_Y + 2, z, hull); }
          }
        }
        for (const k of [3, 7]) vd.box(bx + k, SEA_Y + 1, bz - 2, bx + k + 1, SEA_Y + 1, bz + 1, C.timber);   // seats, 2 wide
      };
      boat(jx + 21, W1 + 11, C.hutBlue, C.cream); dingP = [jx + 21 + 7, SEA_Y, W1 + 11];   // one dinghy only: the second, red-rimmed one lay on the shore and read as a brown oval
      // the fishing boat, moored off the head: 22 long, 9 wide, a wheelhouse, a short mast and a line of lights from its top down to bow and stern
      fishL[0] = lights.length;
      {
        const FL = 22, [cbx, bz] = wp(50, -13), bx = cbx - 11, hwMax = 4.5;
        fishP = [cbx, SEA_Y, bz];
        for (let k = 0; k < FL; k++) {
          const hw = Math.min(hwMax, 1.5 + Math.min(k * 0.9, (FL - 1 - k) * 1.5)) | 0 || 1;
          const up = k >= FL - 4 ? 1 : 0;   // a raised bow
          for (let z = bz - hw; z < bz + hw; z++) {
            const rim = z === bz - hw || z === bz + hw - 1 || k === 0 || k === FL - 1;
            vb.set(bx + k, SEA_Y, z, C.timber2); vb.set(bx + k, SEA_Y + 1, z, C.timber2);
            if (rim) { for (let y = SEA_Y + 2; y <= SEA_Y + 3 + up; y++) vb.set(bx + k, y, z, y === SEA_Y + 2 ? C.cream : C.hutRed); }
          }
        }
        // the deck, and a wheelhouse aft, 6 long, 6 wide, a lit window on the camera's side (+x end faces the camera? the side is +z)
        for (let k = 1; k < FL - 1; k++) for (let z = bz - 3; z < bz + 3; z++) if (k < FL - 1) vb.set(bx + k, SEA_Y + 2, z, C.timber);
        vb.box(bx + 3, SEA_Y + 3, bz - 3, bx + 8, SEA_Y + 8, bz + 2, C.hutBlue); vb.box(bx + 2, SEA_Y + 9, bz - 4, bx + 9, SEA_Y + 10, bz + 3, C.snow);
        for (let y = SEA_Y + 5; y <= SEA_Y + 7; y++) for (let x = bx + 4; x <= bx + 7; x++) { vb.del(x, y, bz + 2); }
        light(lm(bx + 6, SEA_Y + 6.5, bz + 1.8, 4, 3, 0.3), 0);
        // the mast: 2 x 2, 14 high, a bulb at its top; lights run down to the bow and the stern, one every 4 along
        const mx = bx + 12, mt = SEA_Y + 19;
        vb.box(mx, SEA_Y + 3, bz - 1, mx + 1, mt, bz, C.post); vb.box(mx - 1, mt + 1, bz - 2, mx + 2, mt + 1, bz + 1, C.snow);
        bulb(mx + 1, mt + 3, bz);
        for (const end of ['bow', 'stern']) for (let i = 1; i <= 7; i++) {
          const f = i / 7.4, lx = mx + 1 + (end === 'bow' ? 1 : -1) * Math.round(f * (end === 'bow' ? FL - 3 - 12 : 11)), ly = (mt + 2) - f * ((mt + 2) - (SEA_Y + (end === 'bow' ? 6 : 9)));
          bulb(lx, ly, bz);
        }
        for (const k of [3, 7, 11, 15, 19]) { const hw = Math.min(hwMax, 1.5 + Math.min(k * 0.9, (FL - 1 - k) * 1.5)) | 0 || 1; bulb(bx + k, SEA_Y + 4, bz + hw - 1); }   // along the gunwale on the camera's side
      }
      fishL[1] = lights.length;
    }

    /* ---- Christmas dressing: the village's market tree (shared needles, bulbs and star) in open snow, dressed at its foot with pots, rope and floats ---- */
    const [tx, tz] = wp(3, -2);
    {
      light(lm(tx, TREE.starY, tz, 2, 2, 2), 3);                                          // the same lit star, day and night
      // a ring of small pots (2 x 2 x 2, green and brown), a rope coil and a few red and cream floats, all kept low and clear of the needles
      const pots = [[9, 1, 0], [6, 7, 1], [-3, 9, 0], [-9, 2, 1], [-5, -7, 0], [4, -8, 1]];
      for (const [dx, dz, brown] of pots) {
        const x = tx + dx, z = tz + dz;
        v.box(x, 0, z, x + 1, 1, z + 1, brown ? C.timber : C.giftGreen);
        light(lm(x + 1, 2.5, z + 1, 2, 1, 2), 8);                                     // a warm lit top, so the pots show at night
      }
      // the rope coil: a flat ring two voxels wide, one high, in the straw colour, with the snow showing through its middle
      for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) {
        const hole = x >= 2 && x <= 3 && z >= 2 && z <= 3;
        if (!hole && !((x === 0 || x === 5) && (z === 0 || z === 5))) v.set(tx + 3 + x, 0, tz - 6 + z, C.straw);
      }
      v.box(tx + 3, 1, tz - 4, tx + 4, 1, tz - 3, C.straw);
      // floats
      const floats = [[8, 4, C.red], [0, 9, C.cream], [-9, -3, C.red], [1, -8, C.cream]];
      for (const [dx, dz, c] of floats) v.box(tx + dx, 0, tz + dz, tx + dx + 1, 1, tz + dz + 1, c);
      discs.push(lm(tx, 0.45, tz, 30, 30, 1, 0, -Math.PI / 2));   // a warm soft pool on the snow round its foot at night
    }

    const mesh = v.mesh(chunkMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    // the sea's own quiet: the water's colours drift (see seaMotion), shaded to nothing under the jetty and soft near the shore; the boats are meshes of their own
    const lampPts = []; lights.forEach((m, i) => { const y = m.elements[13]; if (y > 2 && y < 24 && (kinds[i] === 0 || kinds[i] >= 10)) lampPts.push([m.elements[12], m.elements[14]]); });
    const calmAt = (x, z) => (x > jx - 2 && x < E + 3 && z > W0 - 8 && z < W1 + 8) ? 0 : (x > jx - 2 && x < E + 3 && z > W0 - 12 && z < W1 + 12) ? 0.5 : 1;
    const coast = coastMesh(calmAt, lampPts, beamAt); g.add(coast);
    const boats = [[fishP, vb, fishL[0], fishL[1], 0], [dingP, vd, 0, 0, 2.1]].map(([p, vx, l0, l1, ph]) => {
      const grp = new THREE.Group(), bm = vx.mesh(chunkMat); bm.castShadow = true; bm.receiveShadow = true; bm.position.set(-p[0], -p[1], -p[2]);
      grp.position.set(p[0], p[1], p[2]); grp.add(bm); g.add(grp);
      const base = []; for (let i = l0; i < l1; i++) base.push(lights[i].clone());
      return { grp, p, l0, l1, ph, base };
    });
    const treeMesh = new THREE.Mesh(TREE.geo, TREE.mat); treeMesh.position.set(tx - TREE.px, 0, tz - TREE.pz); g.add(treeMesh);
    const tOff = new THREE.Matrix4().makeTranslation(tx - TREE.px, 0, tz - TREE.pz), tFair = new THREE.InstancedMesh(fairy.geometry, fairy.material, TREE.fairy.length);
    TREE.fairy.forEach((m, i) => { tFair.setMatrixAt(i, m.clone().premultiply(tOff)); tFair.setColorAt(i, DARK); });
    tFair.frustumCulled = false; g.add(tFair);
    const lampM = new THREE.InstancedMesh(wsBox, seaLampMat, lights.length);
    lights.forEach((m, i) => { lampM.setMatrixAt(i, m); lampM.setColorAt(i, DARK); });
    lampM.frustumCulled = false; g.add(lampM);
    const poolMesh = new THREE.InstancedMesh(windows.geometry, wsPoolMat, poolL.length);
    poolL.forEach((m, i) => { poolMesh.setMatrixAt(i, m); poolMesh.setColorAt(i, DARK); });
    poolMesh.frustumCulled = false; g.add(poolMesh);
    const discMesh = instanced(windows.geometry, wsDiscMat, discs); discMesh.instanceColor = null; g.add(discMesh);
    const beamMesh = new THREE.InstancedMesh(windows.geometry, beamMat, 1), haloMesh = new THREE.InstancedMesh(windows.geometry, haloMat, 1);
    for (const m of [beamMesh, haloMesh]) { m.setColorAt(0, DARK); m.frustumCulled = false; m.visible = false; m.renderOrder = 2; g.add(m); }
    sea = { tree: { mesh: tFair, d: TREE.fairyD }, water: coast.userData.water, boats, lampM, kinds, spillMesh: null, poolMesh, spillK, poolK, nSpill: 0, nPool: poolL.length, beam: { mesh: beamMesh, halo: haloMesh, x: beamAt[0], y: beamAt[1], z: beamAt[2] } };
    for (let k = 0; k < WS_PUFFS; k++) vent.toArray(puffO, (nHouse + STEAM + k) * 3);
    g.userData.sea = true;
  }

  function buildChunk(i) {
    const g = new THREE.Group(), x0 = X0(i), x1 = x0 + CHUNK, parts = [];
    const sea = trip.kind === 'seaside', fairK = trip.kind === 'fair';
    g.userData.line = sea ? 'seaside' : fairK ? 'fair' : 'workshop';   // the line this chunk's track and trees were laid against
    const s0 = sAt(x0), s1 = sea ? Math.min(sAt(x1), SEA_STOP + 12) : sAt(x1); // the seaside's line ends at the buffers
    for (let s = s0; s < s1; s += 3) parts.push(part(s + 1.5, 0, 0.2, 3.4, 0.4, 7, C.ballast));
    for (let s = Math.ceil((s0 - 2) / 4) * 4 + 2; s < s1; s += 4) parts.push(part(s, 0, 0.5, 2, 0.4, 6, C.timber));
    if (!sea && TRIP_B >= x0 && TRIP_B < x1) (fairK ? buildFair : buildWorkshop)(g, parts); // Santa's workshop, or the fair, at the stop
    if (sea && SEA_XC >= x0 && SEA_XC < x1) buildSeaside(g, parts);   // the coast
    if (parts.length) {
      const track = new THREE.Mesh(mergeGeometries(parts), chunkMat);
      track.receiveShadow = true; track.castShadow = false;
      g.add(track);
    }
    for (const p of parts) p.dispose();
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
    if (g.userData.sea) sea = null;
    if (g.userData.fair) fair = null;
    g.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); // tree shapes are shared: kept
    travel.remove(g);
    chunks.delete(i);
  }
  // how far the view's centre may be from the village before the village is off screen: its own reach (330 with the usual 4:3 view) or, in a wider window, 200 plus half the view
  let viewHalf = 80;
  const villageReach = () => Math.max(330, 200 + viewHalf);
  function runTrip(dt) {
    bedEnds();
    if (trip.active) { // the view follows the loco, from the village to its copy one loop on
      let target = Math.min(TRIP_L, Math.max(0, trackFrame(train.a).X));
      // the seaside: the view settles on the coast before the train reaches the station (eased, from 70 to 20 units
      // short of it), and stays there until the train has come out again
      if (trip.kind === 'seaside') target += (SEA_XC - target) * smooth(SEA_XC - 70, SEA_XC - 20, target);
      // (round 3) once it has settled on the coast it holds there while the train is in the station: turning round (the loco jumps to the
      // train's other end) no longer creeps the view a unit, which would fade the shadows out and in again
      if (trip.kind === 'seaside' && train.inside && (trip.seaHeld || target > SEA_XC - 1e-6)) { trip.seaHeld = true; target = SEA_XC; } else trip.seaHeld = false;
      trip.camX += (target - trip.camX) * Math.min(1, dt * 1.2);
      // the view still has somewhere to go: main fades the ground shadows out meanwhile. Once the target stands still and the view is
      // nearly there, it settles exactly on it (its last half-pixel step, if any, now, while the shadows are still held)
      trip.gliding = Math.abs(target - trip.camX) > 0.15 || Math.abs(target - trip.target) > 1e-4;
      if (!trip.gliding) trip.camX = target;
      trip.target = target;
      setVillage(trip.camX > TRIP_L / 2 ? TRIP_L : 0); // swapped while it's far off screen (the scene in between)
    } else trip.gliding = false;
    const moved = pan(false);
    // hide the village while it's off screen; its lights stay (the light count is part of every shader, and
    // changing it mid-glide would recompile them all)
    const show = Math.abs(trip.shownX - trip.villageX) < villageReach();
    if (show !== trip.villageShown) { trip.villageShown = show; for (const o of village.children) if (!o.isLight && !o.userData.bedEnd) o.visible = show; bedEnds(); }
    // load chunks near the screen (one per frame, so nothing hitches), drop far ones
    let built = false;
    for (let i = 0; i < NCH; i++) {
      const d = Math.abs(X0(i) + CHUNK / 2 - trip.shownX), has = chunks.has(i);
      if (!has && d < 290 && !built && chunkWanted(i)) { buildChunk(i); built = true; }
      else if (has && d > 360) dropChunk(i);
    }
    return moved;
  }
  /* ---------- the seaside's water (round 2): the sea's colours drift, a foam line breathes along the shore, the boats bob ----------
     No shader work: the coast's top faces carry vertex colours, and a few times a second those are re-written from preallocated
     records (three broad, slow bands; a foam blend on the cells beside the shore; a faint warm hint of the beam and the lamps at
     night). The boats are meshes of their own: a rise and fall of one voxel over 6 s and a slight roll, their bulbs' matrices following. */
  const FOAM = new THREE.Color(0xb4cfe0), bobM = new THREE.Matrix4(), bobR = new THREE.Matrix4(), bobT = new THREE.Matrix4();
  const TAU = Math.PI * 2;
  let waterTick = 0;
  function seaMotion(t) {
    const T = elapsed;
    for (const b of sea.boats) {   // 6 s a cycle, a roll of ~1 degree on its own beat
      const ph = T * (Math.PI * 2 / 6) + b.ph;
      b.grp.position.y = b.p[1] - 0.25 + 0.5 * Math.sin(ph); b.grp.rotation.x = 0.018 * Math.sin(ph * 0.83 + 1.1);
      if (b.l1 > b.l0) {
        bobM.makeTranslation(b.p[0], b.grp.position.y, b.p[2]).multiply(bobR.makeRotationX(b.grp.rotation.x)).multiply(bobT.makeTranslation(-b.p[0], -b.p[1], -b.p[2]));
        for (let i = b.l0; i < b.l1; i++) sea.lampM.setMatrixAt(i, bobT.multiplyMatrices(bobM, b.base[i - b.l0]));
        sea.lampM.instanceMatrix.needsUpdate = true;
      }
    }
    if (waterTick++ % 3) return;
    const { attr, n, w } = sea.water, A = attr.array, L = beamLevel(t), night = lampOn;
    const ba = beamHold !== null ? beamHold : still ? 0 : T * (Math.PI * 2 / BEAM_TURN);
    for (let i = 0, o = 0; i < n; i++, o += 11) {
      const x = w[o + 4], z = w[o + 5], d = w[o + 6], amp = w[o + 7];
      const s = 0.6 * Math.sin(0.2 * x + 0.11 * z - 0.1 * T) + 0.4 * Math.sin(0.07 * x - 0.16 * z - 0.07 * T + 1.3);   // broad bands, ~30 and ~50 units across, drifting about half a unit a second
      const m = 1 + 0.1 * amp * s;
      let fw = 0;
      if (d < 3) { const f = Math.sin(0.78 * T + x * 0.06 + z * 0.045); fw = d === 1 ? 0.3 + 0.25 * f : 0.4 * Math.max(0, f); }   // an 8 s breath: the near cells hold foam, the next row takes it on the swell
      let r = w[o + 1] * m, g = w[o + 2] * m, b = w[o + 3] * m;
      if (fw) { r += (FOAM.r - r) * fw; g += (FOAM.g - g) * fw; b += (FOAM.b - b) * fw; }
      const lw = w[o + 8] * night * 0.025; r += lw; g += lw * 0.7; b += lw * 0.3;   // the lamps' faint warmth on the water (the weight is 0..1)
      if (L > 0.003 && amp > 0) { let df = (w[o + 9] - ba) % TAU; if (df > Math.PI) df -= TAU; else if (df < -Math.PI) df += TAU; if (df < 0) df = -df; if (df < 0.2 && w[o + 10] < BEAM_L) { const bw = (1 - df / 0.2) ** 2 * (1 - w[o + 10] / BEAM_L) * L * 0.07; r += bw; g += bw * 0.8; b += bw * 0.35; } }
      // the guard: no channel above 1, and none more than 0.15 over the cell's own base colour, whatever the terms add up to
      const c1 = w[o + 1] + 0.15, c2 = w[o + 2] + 0.15, c3 = w[o + 3] + 0.15;
      if (r > c1) r = c1; if (g > c2) g = c2; if (b > c3) b = c3;
      const k = w[o];
      for (let v = 0; v < 12; v += 3) { A[k + v] = r; A[k + v + 1] = g; A[k + v + 2] = b; }
    }
    attr.needsUpdate = true;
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
  // the train's steam stops while it is under the station's roof, and the station's vent puffs only while the train
  // waits there: a puff that reaches the end of its life while its group is off stays gone until the group starts again
  const puffDead = new Uint8Array(nPuffs), reviveIn = [0, 0];
  puffDead.fill(1, nHouse + STEAM);                // the workshop's chimney and the station's vent start off
  const puffAge = Float32Array.from({ length: nPuffs }, (_, i) => (i < nHouse ? (i % PUFFS) / PUFFS : i < nHouse + STEAM ? (i - nHouse) / STEAM : (i - nHouse - STEAM) / WS_PUFFS) * puffLife(i));

  const bq1 = new THREE.Quaternion(), bq2 = new THREE.Quaternion(), bv = new THREE.Vector3(), bs = new THREE.Vector3(), bm = new THREE.Matrix4(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
  let trainHold = false; // test hook: freeze the train where it stands, so a long frame sequence keeps one view
  let beamHold = null; // test hook: hold the beam at an angle
  let lampOn = 0, elapsed = 0, still = false; // still: the test hook holds the lights' twinkle, so two shots can be compared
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
    travelling: () => trip.gliding,   // the view is on its way somewhere on a trip (not at a stop): main hides the shadows
    // the J key: take the next train out on a trip (bring one in from the left if the line is empty)
    // kind: 'workshop', 'seaside' or 'fair' for that one; none takes whichever is next
    requestTrip(kind) { trip.want = true; trip.wantKind = kind || null; if (train.state === 'gap') train.timer = Math.min(train.timer, 0.5); },
    hideTrain(on) { // test hook: the train and its steam (alphas are restored when it comes back)
      if (on === hideTrainTest) return;
      hideTrainTest = on;
      if (on) { hiddenSteam = puffAlpha.array.slice(nHouse, nHouse + STEAM); puffAlpha.array.fill(0, nHouse, nHouse + STEAM); }
      else if (hiddenSteam) puffAlpha.array.set(hiddenSteam, nHouse);
      puffAlpha.needsUpdate = true; placeTrain();
    },
    villageOffset: village.position, // where the village group sits (the shadow grid is aligned to it)
    // the view's position along the line, not reset at the end of a trip (the falling snow slides by its changes)
    viewX: () => trip.shownX + trip.loops * TRIP_L,
    // test hooks: put the view at X now (loading every chunk near it), and count the woods' trees against the old rule
    setView(X, kind) {
      if (kind) { trip.kind = kind; LINE = LINES[kind]; showSeaGround(kind === 'seaside'); for (const i of [...chunks.keys()]) dropChunk(i); }
      trip.camX = X; pan(true);
      setVillage(X > TRIP_L / 2 ? TRIP_L : 0);
      const show = Math.abs(trip.shownX - trip.villageX) < villageReach();
      trip.villageShown = show; for (const o of village.children) if (!o.isLight && !o.userData.bedEnd) o.visible = show; bedEnds();
      for (let i = 0; i < NCH; i++) {
        const d = Math.abs(X0(i) + CHUNK / 2 - trip.shownX), has = chunks.has(i);
        if (!has && d < 290 && chunkWanted(i)) buildChunk(i); else if (has && d > 360) dropChunk(i);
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
    // test hooks for tools/track-check.js: where the loco is against the track that is drawn under it; every chunk's line; static line values
    trackProbe() {
      const f = trackFrame(train.a), sx = SXK * (f.x - f.z), sy = -7 * CY - (f.x + f.z) * K;
      let drawn = null, src = 'none';
      if (Math.abs(sx - trip.villageX) < 170) { drawn = trackSy(sx - trip.villageX); src = 'village'; }
      else { const i = Math.floor((sx - 170) / CHUNK), g = chunks.get(i); if (g) { drawn = syOfKind(g.userData.line)(sx); src = 'chunk ' + i + ' ' + g.userData.line; } }
      return { sx, sy, drawn, src, line: Object.keys(LINES).find(k => LINES[k] === LINE), chunkLines: [...chunks].map(([i, g]) => [i, g.userData.line]) };
    },
    // the track that is really drawn: every ballast box in the village's mesh and in every chunk's mesh, read from the geometry (24 vertices a box, 0.4 high on the ground),
    // as (screen x, screen y, source). tools/track-check.js tests these against the followed line.
    trackAudit() {
      const ball = new THREE.Color(C.ballast), segs = []; let stride = 0;
      const scan = (mesh, ox, oz, src, line) => {
        const P = mesh.geometry.attributes.position, Cc = mesh.geometry.attributes.color;
        if (!Cc) return;
        if (P.count % 24) stride++;
        for (let b = 0; b + 24 <= P.count; b += 24) {
          if (Math.abs(Cc.getX(b) - ball.r) > 1e-4 || Math.abs(Cc.getY(b) - ball.g) > 1e-4 || Math.abs(Cc.getZ(b) - ball.b) > 1e-4) continue;
          let x = 0, z = 0, y0 = 1e9, y1 = -1e9;
          for (let k = 0; k < 24; k++) { x += P.getX(b + k); z += P.getZ(b + k); const y = P.getY(b + k); if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (y0 > 0.01 || Math.abs(y1 - 0.4) > 0.01) continue;   // the bed: 0.4 high, on the ground
          x = x / 24 + ox; z = z / 24 + oz;
          segs.push([SXK * (x - z), -7 * CY - (x + z) * K, src, line]);
        }
      };
      for (const o of [trackMesh, leftBed]) if (o.visible) scan(o, village.position.x, village.position.z, 'village', 'village');   // what is drawn: hidden meshes don't count
      for (const [i, g] of chunks) for (const o of g.children) if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.color && o.material === chunkMat) scan(o, 0, 0, 'chunk ' + i, g.userData.line);
      return { segs, stride, kind: trip.kind, active: trip.active, villageX: trip.villageX, shownX: trip.shownX };
    },
    lineSy: (kind, X) => syOfKind(kind)(X),
    villageSy: X => trackSy(X),
    // every tree the plan puts down for a kind, tested against the real line: the nearest the line comes within the tree's width, as base heights above/below it
    treeCheck(kind) {
      const bad = [], stats = { pines: 0, dead: 0 }, syOf = syOfKind(kind);
      for (let i = 0; i < NCH; i++) {
        if (kind === 'seaside' && !(X0(i) < SEA_FAR - 10)) continue;
        const plan = plantChunk(i, false, kind);
        for (const [list, nm] of [[plan.pines, 'pine'], [plan.dead, 'dead']]) for (const [k, x, z] of list) {
          stats[nm === 'pine' ? 'pines' : 'dead']++;
          const sx = SXK * (x - z), sy = -7 * CY - (x + z) * K;
          let worst = 1e9;
          for (let dx = -8; dx <= 8; dx += 2) { const d = sy - syOf(sx + dx); if (d > -18 && d < 14) worst = Math.min(worst, Math.abs(d)); }
          if (worst < 1e9) bad.push({ nm, k, sx: +sx.toFixed(1), sy: +sy.toFixed(1), line: +syOf(sx).toFixed(1) });
        }
      }
      return { stats, bad };
    },
    schedule: () => VISITS.slice(),
    tripState: () => ({ visits: visitLog.slice(), visitTotal, visitIdx, active: trip.active, want: trip.want, kind: trip.kind, last: trip.last, seaOpen: SEA_OPEN, seaStop: SEA_STOP, camX: trip.shownX, villageX: trip.villageX, chunks: [...chunks.keys()] }),
    // test hook: force every deer into a pose ('graze', 'up', 'lookL', 'lookR', 'walk' = mid-stride), or 'free'
    setDeer(pose, dir) {   // dir (0..3): face that way instead of the home way
      for (const d of herd) {
        if (pose === 'free') { d.forced = false; d.state = 'up'; d.t = 1; continue; }
        d.forced = true; d.state = pose; d.x = d.hx; d.z = d.hz; d.dir = dir === undefined ? d.hdir : dir; d.legT = 0.3; // back home, facing its home way
      }
      runDeer(0);
    },
    deerState: () => herd.map(d => d.state),
    // test hook: set the workshop's clock (seconds); the elves' loop and the reindeers' heads follow it. Returns the clock, or null with no workshop
    workshopClock(c) { if (!ws) return null; if (c !== undefined) { ws.clock = c; ws.headK.fill(-1); runWorkshop(0); } return ws.clock; },
    setViewHalf(h) { viewHalf = h; },                      // main: half the width of what the window shows, in screen units (wide windows keep the village drawn longer)
    calm(on) { smoke.visible = !on; still = on; },
    fairClock(t) { if (fair) { if (t !== undefined) { fair.clock = ((t % FAIR_LOOP) + FAIR_LOOP) % FAIR_LOOP; runFair(0); } return fair.clock; } return null; }, // test hook: set the fair's movement clock (s)
    boatState: () => sea ? sea.boats.map(b => ({ y: b.grp.position.y - b.p[1], roll: b.grp.rotation.x })) : null,   // test hook: each boat's rise (voxels) and roll (radians)
    holdTrain(on) { trainHold = on; },
    // test hook: over every sea cell, the biggest colour channel written, the biggest rise of any channel over the cell's base colour, and the biggest lamp weight
    waterStats() {
      if (!sea) return null;
      const { attr, n, w } = sea.water, A = attr.array; let max = 0, rise = 0, lamp = 0;
      for (let i = 0, o = 0; i < n; i++, o += 11) {
        const k = w[o]; lamp = Math.max(lamp, w[o + 8]);
        for (let v = 0; v < 12; v += 3) for (let c = 0; c < 3; c++) { const x = A[k + v + c]; if (x > max) max = x; if (x - w[o + 1 + c] > rise) rise = x - w[o + 1 + c]; }
      }
      return { cells: n, max, rise, lamp };
    },
    setBeam(a) { beamHold = a; },                         // test hook: hold the beam at an angle (radians), or null to let it turn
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
        const twinkle = 0.75 + 0.25 * Math.sin((still ? 0 : elapsed) * 1.7 + fairyD[i] * 2.1); // lit all day, dusk and night
        fairy.setColorAt(i, col.copy(DARK).lerp(FAIRY[fairyD[i] % FAIRY.length], twinkle));
      }
      fairy.instanceColor.needsUpdate = true;
      bulbMat.color.copy(GLASS).lerp(LAMP, lampOn);
      lampPoolMat.color.setScalar(lampOn * 0.45); wsDiscMat.color.copy(lampPoolMat.color);
      for (const l of lampLights) l.intensity = lampOn * l.userData.power;
      for (let i = 0; i < glowM.length; i++) {
        const k = glowKind[i];
        glows.setColorAt(i, k === 0 ? col.copy(CLOCK_DAY).lerp(CLOCK_NIGHT, lampOn)
          : k === 1 ? col.copy(DARK).lerp(WARM, lampOn * 0.6)
          : col.copy(STABLE_DAY).lerp(STABLE_NIGHT, lampOn));
      }
      glows.instanceColor.needsUpdate = true;
      glassMat.color.copy(DARK).lerp(WARM, lampOn);

      // the lighthouse beam: one wedge lying flat at the lantern, turning once every BEAM_TURN seconds, and a halo that flares as it swings toward the camera
      let flare = 0;
      if (sea) {
        seaMotion(t);
        const b = sea.beam, L = beamLevel(t), on = L > 0.003;
        b.mesh.visible = b.halo.visible = on;
        if (on) {
          const a = beamHold !== null ? beamHold : still ? 0 : elapsed * (Math.PI * 2 / BEAM_TURN);
          bq2.setFromAxisAngle(AY, a); bq1.setFromAxisAngle(AX, -Math.PI / 2); bq2.multiply(bq1);
          bv.set(b.x + Math.cos(a) * BEAM_L / 2, b.y, b.z - Math.sin(a) * BEAM_L / 2);
          b.mesh.setMatrixAt(0, bm.compose(bv, bq2, bs.set(BEAM_L, BEAM_W, 1)));
          const cf = Math.max(0, Math.cos(a + Math.PI / 4));                    // 1 when the beam points at the camera along (1, 0, 1)
          b.mesh.setColorAt(0, col.setScalar(0.5 * L * (1 - 0.92 * Math.pow(cf, 8))));   // foreshortened then, so it fades rather than smearing down the tower
          flare = Math.pow(cf, 24) * L;                                         // a short glint
          bv.set(b.x, b.y, b.z);
          b.halo.setMatrixAt(0, bm.compose(bv, FACE_CAM, bs.setScalar(9 + 6 * flare)));
          b.halo.setColorAt(0, col.setScalar(0.08 * L + 0.4 * flare));
          b.mesh.instanceMatrix.needsUpdate = b.halo.instanceMatrix.needsUpdate = b.mesh.instanceColor.needsUpdate = b.halo.instanceColor.needsUpdate = true;
        }
      }
      const lit = ws || sea || fair, tw = still ? 0 : elapsed;
      const fairBulb = k => col.copy(DARK).lerp(FAIR_BULBS[((k - 100) / 10 | 0) % FAIR_BULBS.length], 0.75 + 0.25 * Math.sin(tw * 1.7 + k * 0.37));
      if (lit) { // the workshop's, the coast's and the fair's lights are on all day, brighter at dusk
        const { lampM, kinds, spillMesh, poolMesh } = lit, day = 0.72 + 0.28 * lampOn;
        for (let i = 0; i < kinds.length; i++) {
          const k = kinds[i];
          if (k === 0) col.copy(DARK).lerp(WARM, day);
          else if (k === 1) col.copy(GLASS).lerp(LAMP, lampOn);
          else if (k === 3) col.copy(WARM).multiplyScalar(0.85 + 0.15 * lampOn);
          else if (k === 4) col.copy(DARK).lerp(WARM, 0.12 + 0.88 * lampOn);           // the merry-go-round's mirrors: dark by day, bright at night
          else if (k === 8) col.copy(GLASS).lerp(LAMP, lampOn).multiplyScalar(0.4);   // the tree foot's pot tops: a soft warm glow, well under the tree
          else if (k === 7) col.copy(WARM).multiplyScalar(0.62 + 0.12 * lampOn).lerp(FLARE, flare * 0.6);   // the lighthouse lantern, flaring as the beam comes round
          else if (k === 5) col.copy(DARK).lerp(WARM, 0.28 + 0.2 * lampOn);             // the station's lit inside, seen through its open end: quiet
          else if (k === 6) col.copy(DARK).lerp(WARM, 0.34 + 0.2 * lampOn);             // the station's windows: dim
          else if (k >= 100) fairBulb(k);                                                // the fair's bulbs
          else col.copy(DARK).lerp(FAIRY[(k / 10 | 0) % FAIRY.length], 0.75 + 0.25 * Math.sin((still ? 0 : elapsed) * 1.7 + k * 0.37));
          lampM.setColorAt(i, col);
        }
        lampM.instanceColor.needsUpdate = true;
        if (spillMesh) { for (let i = 0; i < lit.nSpill; i++) spillMesh.setColorAt(i, col.setScalar(0.6 * lampOn * lit.spillK[i])); spillMesh.instanceColor.needsUpdate = true; }
        for (let i = 0; i < lit.nPool; i++) poolMesh.setColorAt(i, col.setScalar(0.8 * lampOn * lit.poolK[i]));
        poolMesh.instanceColor.needsUpdate = true;
      }
      if (ws) { // the workshop's copy of the market tree: its bulbs twinkle as the village's do, all day
        const { mesh, d } = ws.tree;
        for (let i = 0; i < d.length; i++) mesh.setColorAt(i, col.copy(DARK).lerp(FAIRY[d[i] % FAIRY.length], 0.75 + 0.25 * Math.sin((still ? 0 : elapsed) * 1.7 + d[i] * 2.1)));
        mesh.instanceColor.needsUpdate = true;
      }
      if (sea) { // the seaside's copy of the market tree
        const { mesh, d } = sea.tree;
        for (let i = 0; i < d.length; i++) mesh.setColorAt(i, col.copy(DARK).lerp(FAIRY[d[i] % FAIRY.length], 0.75 + 0.25 * Math.sin((still ? 0 : elapsed) * 1.7 + d[i] * 2.1)));
        mesh.instanceColor.needsUpdate = true;
      }
      if (fair) { // the wheel's rim bulbs: their own mesh (round 2 turns them with the gondolas), the same twinkle as the fair's other bulbs
        const { mesh, kinds: wk } = fair.wheelBulbs;
        runFair(dt);
        for (let i = 0; i < wk.length; i++) mesh.setColorAt(i, fairBulb(wk[i]).multiplyScalar(fairChase(i * 2 * Math.PI / wk.length, 4, 20)));
        for (const [i, a] of fair.car.bulbs) fair.lampM.setColorAt(i, fairBulb(fair.kinds[i]).multiplyScalar(fairChase(a, 3, 8)));
        col.copy(DARK).lerp(WARM, 0.72 + 0.28 * lampOn);                                // after them, the gondolas' window bands: warm like the village's windows
        for (let i = wk.length; i < mesh.count; i++) mesh.setColorAt(i, col);
        mesh.instanceColor.needsUpdate = true;
        const dm = fair.discs.mesh, dk = fair.discs.k;
        for (let i = 0; i < dk.length; i++) dm.setColorAt(i, col.setScalar(Math.min(1, lampOn * 0.45 * dk[i])));
        dm.instanceColor.needsUpdate = true;
      }
      if (ws) runWorkshop(dt);
      if (!trainHold) runTrain(dt);
      this.panning = runTrip(dt);
      runDeer(dt);

      const trainVisible = train.state !== 'gap' && !hideTrainTest;
      const steamOn = trainVisible && !train.inside;
      const ventOn = ws || fair ? true : sea ? train.state === 'dwell' && train.inside && trip.kind === 'seaside' : false;
      for (const [g, lo, n, on, gap] of [[0, nHouse, STEAM, steamOn, 0.25], [1, nHouse + STEAM, WS_PUFFS, ventOn, fair ? 1.6 : 0.5]]) {
        reviveIn[g] -= dt;
        if (on && reviveIn[g] <= 0) for (let i = lo; i < lo + n; i++) if (puffDead[i]) {
          puffDead[i] = 0; puffAge[i] = 0; reviveIn[g] = gap;
          if (g === 0) locoChimney.toArray(puffO, i * 3);
          break;
        }
      }
      for (let i = 0; i < nPuffs; i++) {
        const life = puffLife(i);
        let a = puffAge[i] + dt;
        if (a >= life) {
          a -= life;
          if (i >= nHouse && i < nHouse + STEAM) { if (steamOn) locoChimney.toArray(puffO, i * 3); else { puffDead[i] = 1; a = 0; } }
          else if (i >= nHouse + STEAM && !ventOn) { puffDead[i] = 1; a = 0; }
        }
        if (puffDead[i]) a = 0;
        puffAge[i] = a;
        const k = a / life, rise = i < nHouse ? a * 2.1 : i < nHouse + STEAM ? a * 3 : a * 2.4;
        const ox = i < nHouse ? village.position.x : 0, oz = i < nHouse ? village.position.z : 0;
        M.compose(V.set(puffO[i * 3] + ox + a * 0.9 + Math.sin(a * 2) * 0.4, puffO[i * 3 + 1] + rise, puffO[i * 3 + 2] + oz - a * 0.4),
          Q.identity(), S.setScalar(2 + a * (i < nHouse ? 0.5 : i < nHouse + STEAM ? 1 : 0.7)));
        smoke.setMatrixAt(i, M);
        puffAlpha.array[i] = puffDead[i] || (i >= nHouse && i < nHouse + STEAM && !trainVisible) ? 0 : Math.min(1, k * 12) * (1 - k) * 0.8;
      }
      smoke.instanceMatrix.needsUpdate = true;
      puffAlpha.needsUpdate = true;
    },
  };
}
