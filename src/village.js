import * as THREE from 'three';
import { Vox, C, rnd, hash } from './vox.js';

/*
  Scale: 1 voxel = 2 px at zoom 2 (FRAME_W 160), 3 px at zoom 3 (FRAME_W 107).
  Camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide at zoom 2:
  facade details (posts, windows, door, wreath) are at least 2 voxels wide.

  Axes as seen on screen: +x runs to the right and down, +z to the left and down.
  Far corner of the tile (-x,-z) is at the top. Houses on the back sides face +z or +x.

  Reserved zones (nothing else may be built here), x/z in voxels:
    PLAZA   -14..13 both axes   cleared market square, big tree goes at 0,0
    CHURCH  -40..-28 both axes  far corner, top centre
    TRACK   ring where max(|x|,|z|) is 40..46: train runs behind the houses and
            along the front edge, never across the plaza
*/
export const R = 48; // tile is 2R x 2R voxels
export const PLAZA = { x0: -14, x1: 13, z0: -14, z1: 13 };

const DARK = new THREE.Color(0x27344d), WARM = new THREE.Color(0xffb44a);
const FAIRY = [0xff4b3e, 0xffc23d, 0x5ee07a, 0x5aa8ff];

const HOUSES = [
  { cx: -4, cz: -25, rot: 0, hx: 8, hz: 5, wallH: 10, wall: C.plaster, roof: C.roofRed,
    door: [-1, 1], windows: [[-5, -3], [3, 5]], side: ['+x'], chimney: -4, fairy: true },
  { cx: -25, cz: 4, rot: 1, hx: 7, hz: 5, wallH: 10, wall: C.plaster3, roof: C.roofGreen,
    door: [-1, 1], windows: [[-5, -3], [2, 4]], side: ['-x'], chimney: 2 },
  { cx: 14, cz: -25, rot: 0, hx: 6, hz: 5, wallH: 9, wall: C.plaster2, roof: C.roofBrown,
    door: [-3, -1], windows: [[1, 3]], side: ['+x'], chimney: -3 },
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

export function buildVillage(world) {
  const windows = [], fairy = [], lamps = [], chimneys = [], houses = [];
  const poolTex = poolTexture();

  /* ---------- the floating tile ---------- */
  const ground = new Vox();
  for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
    // 2x2 patches rather than single speckles, so nothing is thinner than 2 voxels
    ground.set(x, -1, z, hash(x >> 1, z >> 1) < 0.14 ? C.snow2 : C.snow);
    const edge = x === -R || x === R - 1 || z === -R || z === R - 1;
    if (edge) {
      ground.set(x, -2, z, C.snow2);
      for (let y = -6; y <= -3; y++) ground.set(x, y, z, y < -4 ? (rnd() < 0.3 ? C.rock : C.earth2) : C.earth);
      if (rnd() < 0.5) ground.set(x, -7, z, C.rock);
    }
  }
  // cleared square: dark stone rim two voxels wide, cobbles inside
  for (let x = PLAZA.x0; x <= PLAZA.x1; x++) for (let z = PLAZA.z0; z <= PLAZA.z1; z++) {
    const rim = x < PLAZA.x0 + 2 || x > PLAZA.x1 - 2 || z < PLAZA.z0 + 2 || z > PLAZA.z1 - 2;
    const h = hash(x >> 1, z >> 1, 7);
    ground.set(x, -1, z, rim ? C.rim : h < 0.18 ? C.snow2 : h < 0.5 ? C.cobble2 : C.cobble);
  }
  const lane = (x0, x1, z0, z1) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
      ground.set(x, -1, z, hash(x >> 1, z >> 1, 3) < 0.2 ? C.snow2 : C.path);
  };

  /* ---------- houses ---------- */
  function addWindow(group, u0, u1, y0, h, face, hz, hx) {
    const w = u1 - u0 + 1;
    const glass = new THREE.MeshBasicMaterial({ color: DARK.clone() });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
    if (face === 'front') pane.position.set(u0 + w / 2, y0 + h / 2, hz + 0.05);
    else {
      pane.rotation.y = face === '+x' ? Math.PI / 2 : -Math.PI / 2;
      pane.position.set(face === '+x' ? hx + 0.05 : -hx - 0.05, y0 + h / 2, u0 + w / 2);
    }
    group.add(pane);
    const win = { glass, level: 0, delay: 0, pool: null };
    if (face === 'front') {
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(w + 5, 9), new THREE.MeshBasicMaterial({
        map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(u0 + w / 2, 0.06, hz + 4.5);
      group.add(pool);
      win.pool = pool;
    }
    windows.push(win);
  }

  function house(s) {
    const { hx, hz, wallH } = s;
    const x0 = -hx, x1 = hx - 1, z0 = -hz, z1 = hz - 1;
    const v = new Vox();
    // stone base 2 high, plaster, timber top plate 2 high, timber corner posts 2x2
    v.box(x0, 0, z0, x1, 1, z1, () => (rnd() < 0.35 ? C.stone2 : C.stone));
    v.box(x0, 2, z0, x1, wallH - 3, z1, s.wall);
    v.box(x0, wallH - 2, z0, x1, wallH - 1, z1, C.timber);
    for (const [px, pz] of [[x0, z0], [x1 - 1, z0], [x0, z1 - 1], [x1 - 1, z1 - 1]])
      v.box(px, 2, pz, px + 1, wallH - 3, pz + 1, C.timber);

    // roof, ridge along x: steps 2 high x 2 deep (45 degrees), colour under snow
    const dist = z => Math.min(z + hz + 1, hz - z);
    const base = z => wallH + 2 * Math.floor(dist(z) / 2);
    for (let z = -hz - 1; z <= hz; z++) for (let x = -hx - 1; x <= hx; x++) {
      v.set(x, base(z), z, s.roof);
      v.set(x, base(z) + 1, z, hash(x >> 1, z >> 1, 5) < 0.2 ? C.snow2 : C.snow);
    }
    for (const x of [x0, x1]) for (let z = z0; z <= z1; z++)
      for (let y = wallH; y < base(z); y++) v.set(x, y, z, s.wall);

    // chimney, 3x3, on the back slope
    v.box(s.chimney, wallH, -4, s.chimney + 2, wallH + 8, -2, () => (rnd() < 0.3 ? C.stone2 : C.stone));
    v.box(s.chimney, wallH + 9, -4, s.chimney + 2, wallH + 9, -2, C.snow);

    // door (3 wide), step (2 deep), wreath (2x2, protruding)
    const [d0, d1] = s.door, dh = 5;
    v.box(d0, 0, z1, d1, dh - 1, z1, C.door);
    v.box(d0 - 1, 0, z1 + 1, d1 + 1, 0, z1 + 2, C.stone2);
    v.box(d0, dh - 3, z1 + 1, d0 + 1, dh - 2, z1 + 1, C.red);

    // snow banked against the walls in 2x2 clumps
    for (let x = x0 - 1; x <= x1; x += 2)
      if ((x + 1 < d0 - 1 || x > d1 + 1) && hash(x >> 1, hz, 11) < 0.5) v.box(x, 0, z1 + 1, x + 1, 0, z1 + 2, C.snow);
    for (let z = z0; z <= z1; z += 2) for (const x of [x0 - 2, x1 + 1])
      if (hash(z >> 1, x, 13) < 0.45) v.box(x, 0, z, x + 1, 0, z + 1, C.snow);

    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(0x000000) });
    g.add(v.mesh(mat));
    const first = windows.length;

    // windows: bare 3x3 panes, no frames or mullions (they would be under 2 px wide)
    const wy = wallH - 6;
    for (const [u0, u1] of s.windows) addWindow(g, u0, u1, wy, 3, 'front', hz, hx);
    for (const side of s.side) addWindow(g, -1, 1, wy, 3, side, hz, hx);

    if (s.fairy) {
      let i = 0;
      for (let x = x0 + 2; x <= x1 - 2; x += 4, i++) {
        const mat = new THREE.MeshBasicMaterial();
        const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
        m.position.set(x + 1, wallH - 1.5, hz + 1.3);
        g.add(m);
        fairy.push({ mat, color: new THREE.Color(FAIRY[i % 4]), i });
      }
    }

    houses.push({ mat, wins: windows.slice(first) });
    g.position.set(s.cx, 0, s.cz);
    g.rotation.y = s.rot * Math.PI / 2;
    world.add(g);
    g.updateMatrixWorld(true);
    chimneys.push(new THREE.Vector3(s.chimney + 1.5, wallH + 10.5, -3).applyMatrix4(g.matrixWorld));

    // lane from the door to the square
    const door = new THREE.Vector3((d0 + d1 + 1) / 2, 0, hz + 2).applyMatrix4(g.matrixWorld);
    if (s.rot === 0) lane(Math.round(door.x) - 2, Math.round(door.x) + 1, Math.round(door.z), PLAZA.z0 + 1);
    else lane(Math.round(door.x), PLAZA.x0 + 1, Math.round(door.z) - 2, Math.round(door.z) + 1);
  }
  HOUSES.forEach(house);
  world.add(ground.mesh());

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
          const d = Math.abs(x + 0.5) + Math.abs(z + 0.5) + Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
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
  pine(-36, 14, 3); pine(-34, 28, 2); pine(36, -6, 4); pine(30, -36, 3);
  pine(-18, -37, 2); pine(34, 22, 3); pine(24, 34, 2);

  /* ---------- props: snowman, lamp posts ---------- */
  const props = new Vox();
  const sx = 18, sz = 5;
  props.box(sx, 0, sz, sx + 3, 1, sz + 3, C.snow);
  props.box(sx + 1, 2, sz + 1, sx + 2, 3, sz + 2, C.snow);
  props.box(sx + 1, 4, sz + 1, sx + 2, 4, sz + 2, C.red);
  props.box(sx + 1, 5, sz + 1, sx + 2, 6, sz + 2, C.snow);
  props.box(sx + 1, 7, sz + 1, sx + 2, 8, sz + 2, C.iron);
  world.add(props.mesh());

  function lamp(x, z, real) {
    const v = new Vox();
    v.box(0, 0, 0, 1, 3, 1, C.iron);          // pole 2x2
    v.box(-1, 4, -1, 2, 4, 2, C.iron);        // lantern floor 4x4
    v.box(-1, 8, -1, 2, 8, 2, C.iron);        // lantern roof
    v.box(-1, 9, -1, 2, 9, 2, C.snow);
    const m = v.mesh();
    m.position.set(x, 0, z);
    world.add(m);
    const mat = new THREE.MeshBasicMaterial({ color: DARK.clone() });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), mat);
    bulb.position.set(x + 1, 6.5, z + 1);
    world.add(bulb);
    let light = null;
    if (real) {
      light = new THREE.PointLight(0xff9d3c, 0, 30, 1.4);
      light.position.set(x + 1, 7, z + 1);
      light.userData.power = 120;
      world.add(light);
    }
    lamps.push({ mat, light });
  }
  lamp(-11, -11, true);
  lamp(10, 10, true);

  /* ---------- chimney smoke ---------- */
  const smokeGeo = new THREE.BoxGeometry(1, 1, 1);
  const puffs = [];
  for (const p of chimneys) for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(smokeGeo, new THREE.MeshLambertMaterial({ color: 0xaab3c8, transparent: true }));
    world.add(m);
    puffs.push({ m, origin: p, age: (i / 8) * 6 });
  }

  windows.forEach((w, i) => { w.delay = (i * 0.618) % 1; });

  let lampOn = 0, elapsed = 0;
  const warm = new THREE.Color();
  return {
    update(t, dt) {
      elapsed += dt;
      // windows switch on one by one at dusk, off one by one after dawn
      for (const w of windows) {
        const on = t > 0.715 + w.delay * 0.06 || t < 0.265 + w.delay * 0.04;
        w.level += ((on ? 1 : 0) - w.level) * Math.min(1, dt * 5);
        w.glass.color.copy(DARK).lerp(WARM, w.level);
        if (w.pool) w.pool.material.opacity = w.level * 0.5;
      }
      // walls pick up a little of their own windows' warmth (there is no real light per house)
      for (const h of houses) {
        const avg = h.wins.reduce((a, w) => a + w.level, 0) / h.wins.length;
        h.mat.emissive.setRGB(0.035 * avg, 0.02 * avg, 0.008 * avg);
      }
      const lampWanted = t > 0.73 || t < 0.29;
      lampOn += ((lampWanted ? 1 : 0) - lampOn) * Math.min(1, dt * 4);
      for (const f of fairy) {
        const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.7 + f.i * 2.1);
        f.mat.color.copy(DARK).lerp(f.color, Math.max(0.25, lampOn * twinkle));
      }
      warm.set(0xffd27a);
      for (const l of lamps) {
        l.mat.color.copy(DARK).lerp(warm, lampOn);
        if (l.light) l.light.intensity = lampOn * l.light.userData.power;
      }
      for (const p of puffs) {
        p.age = (p.age + dt) % 6;
        const a = p.age;
        p.m.position.set(p.origin.x + a * 0.9 + Math.sin(a * 2) * 0.4, p.origin.y + a * 2.1, p.origin.z - a * 0.4);
        p.m.scale.setScalar(2 + a * 0.5);
        p.m.material.opacity = Math.min(1, a * 2) * (1 - a / 6) * 0.8;
      }
    },
  };
}
