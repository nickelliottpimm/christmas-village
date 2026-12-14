import * as THREE from 'three';

/* ---------- seeded random so the village is the same every visit ---------- */
let seed = 1224;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// stateless hash -> [0,1): for patterns that must not depend on build order
export function hash(a, b, s = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ---------- voxel mesher: hidden faces removed, baked corner shading ---------- */
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
export class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, c) { this.m.set(x + ',' + y + ',' + z, c); }
  del(x, y, z) { this.m.delete(x + ',' + y + ',' + z); }
  has(x, y, z) { return this.m.has(x + ',' + y + ',' + z); }
  box(x0, y0, z0, x1, y1, z1, c) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++)
      this.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c);
  }
  // opts.ao: corner shading strength (0 = none). opts.lift: tilt side-face normals toward up (ground: soft steps, no outline)
  mesh(material, { ao: aoK = 0.13, lift = 0 } = {}) {
    const pos = [], nor = [], col = [], idx = [], color = new THREE.Color();
    const sideN = lift ? new THREE.Vector3() : null;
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
          const ao = 1 - aoK * Math.min(3, s1 + s2 + s3);
          pos.push(x + c[0], y + c[1], z + c[2]);
          if (lift && ny === 0) { sideN.set(nx, lift, nz).normalize(); nor.push(sideN.x, sideN.y, sideN.z); }
          else nor.push(nx, ny, nz);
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
export const C = {
  snow: 0xc9d6ea, snow2: 0xbccbe3, path: 0x8f9bb5, path2: 0x7d89a6, cobble: 0xa4aec4, cobble2: 0x96a0b8, rim: 0x80869b, earth: 0x5a4136, earth2: 0x4a352e, rock: 0x55586a,
  stone: 0x8b8a93, stone2: 0x74737f, plaster: 0xe3cfa6, plaster2: 0xd1a35f, plaster3: 0xb9715a,
  timber: 0x5b3523, timber2: 0x7a4a2c,
  roofRed: 0x8f2f2c, roofGreen: 0x3d5a4a, roofBrown: 0x6b4a3a, roofSlate: 0x4b5a72, plaster4: 0xd49a8f,
  ice: 0x5d7592, ice2: 0x6a829e, pond: 0x9db1c8, shadow: 0x1c1a22, straw: 0xb8964a, robe: 0x3d5a8a, skin: 0xd9a77f, deer: 0x4a3428, deer2: 0x3a281e,
  copper: 0x3f6b5a, ballast: 0x767a89, loco: 0x24483a, carriage: 0x7d2b2a, cream: 0xd8c9a3,
  door: 0x2f5a46, pine: 0x1f4a3c, pine2: 0x2b5c46, trunk: 0x4a2f22, deadwood: 0x56402f, deadwood2: 0x3f2d22,
  iron: 0x23232c, post: 0x3b3f50, red: 0xb5302f, gold: 0xe0a93a, carrot: 0xe0782f,
  sea: 0x35567f, sea2: 0x3e6490, shallow: 0x5b86a8, elfGreen: 0x2f8a4a, elfBlue: 0x3f6fd0, sack: 0x9a7a58, giftGreen: 0x2f7a4c, brick: 0xa4574a, barn: 0x6b625b, barn2: 0x574e49, barn3: 0x857a70,
  hutBlue: 0x4d6a86, hutBlue2: 0x3f5a73, hutRed: 0x8c4b43, hutRed2: 0x763f39, ochre: 0xb08d4c, ochre2: 0x967538, cliff: 0x6d655d, cliff2: 0x57514c, cliff3: 0x7e7469, surf: 0x93b4cb,
  plum: 0x6e4468, plum2: 0x573452, teal: 0x2f706d, teal2: 0x255a5a, amber: 0xd99a40, amber2: 0xb57c30, cocoa: 0x5e3a2a, rose: 0xc4607e, butter: 0xecc65e, // the fair's soft dusk palette (red only on the big top)
};
