// Procedural voxel generation. Each job gets an island with a themed scene on it.
// Coordinates are integer voxel cells; y = 0 is the ground layer, things stand from y = 1.
import * as THREE from 'three';

export const ISLAND_D = 26; // z from -13 to 12
export const LANE_Z = 9.5; // the eastbound lane the player car drives in

const WIDTHS = { garage: 24, warehouse: 26, lab: 20, campus: 30, port: 30, tower: 28, market: 24, hub: 28, office: 24, sidework: 32 };
export const islandWidth = (scene) => WIDTHS[scene] ?? 24;

// ---------- helpers ----------

export function hashString(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tmp = new THREE.Color();
export function jitter(hex, r, amt = 0.05) {
  return tmp.setHex(hex).offsetHSL(0, 0, (r() - 0.5) * amt).getHex();
}

export class VoxelGrid {
  constructor(r) {
    this.r = r;
    this.cells = new Map();
    this.props = []; // moving parts a scene hands to main.js: { name, grid, at: [x, y, z] }
  }
  key(x, y, z) {
    return `${x},${y},${z}`;
  }
  set(x, y, z, color, flags) {
    const c = typeof color === 'function' ? color(x, y, z) : color;
    this.cells.set(this.key(x, y, z), { x, y, z, color: c, ...flags });
  }
  delete(x, y, z) {
    this.cells.delete(this.key(x, y, z));
  }
  has(x, y, z) {
    return this.cells.has(this.key(x, y, z));
  }
  fill(x0, y0, z0, x1, y1, z1, color) {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, color);
  }
  // Drop voxels that are fully enclosed — they can never be seen.
  visible() {
    const out = [];
    for (const v of this.cells.values()) {
      const { x, y, z } = v;
      const hidden =
        this.has(x + 1, y, z) && this.has(x - 1, y, z) &&
        this.has(x, y + 1, z) && this.has(x, y - 1, z) &&
        this.has(x, y, z + 1) && this.has(x, y, z - 1);
      if (!hidden) out.push(v);
    }
    return out;
  }
}

// ---------- palette ----------

const C = {
  grass: 0x9cbf63, sand: 0xc9a27a, rock: 0x8f7a8c,
  asphalt: 0x5d6b78, sidewalk: 0xd9dfe2, line: 0xf2e6b3, white: 0xf5f5f5,
  trunk: 0x6d4c41, leaf: 0x5a8f29, leaf2: 0x7cb342,
  glass: 0x8ecae6, lit: 0xffe08a, water: 0x4fa3d1, concrete: 0xbdbdbd,
};
const SHIRTS = [0xef5350, 0x42a5f5, 0xffca28, 0x26a69a, 0xab47bc, 0xff7043, 0x5c6bc0, 0xeeeeee];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const CARS = [0x1e88e5, 0xfdd835, 0xeeeeee, 0x43a047, 0x8e24aa, 0x26a69a]; // no red: that's the hero car

// ---------- props ----------

function tree(g, x, z, y0 = 1) {
  const r = g.r;
  const h = 2 + Math.floor(r() * 2);
  g.fill(x, y0, z, x, y0 + h - 1, z, C.trunk);
  const R = r() < 0.5 ? 1 : 2;
  const cy = y0 + h + R - 1;
  for (let dx = -R; dx <= R; dx++)
    for (let dy = -R; dy <= R; dy++)
      for (let dz = -R; dz <= R; dz++) {
        if (dx * dx + dy * dy + dz * dz > R * R + 0.6) continue;
        if (R > 1 && r() < 0.12) continue;
        g.set(x + dx, cy + dy, z + dz, jitter(r() < 0.5 ? C.leaf : C.leaf2, r, 0.08));
      }
}

function bush(g, x, z, y0 = 1) {
  g.set(x, y0, z, jitter(C.leaf, g.r, 0.1));
}

function person(g, x, z, shirt, y0 = 1) {
  const r = g.r;
  g.set(x, y0, z, shirt ?? SHIRTS[Math.floor(r() * SHIRTS.length)]);
  g.set(x, y0 + 1, z, SKIN[Math.floor(r() * SKIN.length)]);
}

function lamp(g, x, z) {
  g.fill(x, 1, z, x, 3, z, 0x424242);
  g.set(x, 4, z, C.lit);
}

function bench(g, x, z) {
  g.set(x, 1, z, 0x8d6e63);
  g.set(x + 1, 1, z, 0x8d6e63);
}

// Car `len` voxels long along `axis`, 2 wide, starting at (x, z).
export function car(g, x, z, color, axis = 'x', len = 4) {
  const r = g.r;
  color ??= CARS[Math.floor(r() * CARS.length)];
  for (let i = 0; i < len; i++)
    for (let j = 0; j < 2; j++) {
      const [cx, cz] = axis === 'x' ? [x + i, z + j] : [x + j, z + i];
      g.set(cx, 1, cz, color);
      if (i > 0 && i < len - 1) g.set(cx, 2, cz, i === len - 2 ? 0x90caf9 : color);
    }
}

function truck(g, x, z, accent, axis = 'z') {
  // box truck: cargo box (white, 3 tall) + cab (accent)
  const box = 4, cab = 2;
  for (let i = 0; i < box + cab; i++)
    for (let j = 0; j < 2; j++) {
      const [cx, cz] = axis === 'x' ? [x + i, z + j] : [x + j, z + i];
      if (i < box) {
        g.fill(cx, 1, cz, cx, 3, cz, (_, y) => (y === 2 ? accent : C.white));
      } else {
        g.set(cx, 1, cz, accent);
        g.set(cx, 2, cz, i === box + cab - 1 ? 0x90caf9 : accent);
      }
    }
}

// Walls + windows + flat roof. Returns the roof height.
function building(g, o) {
  const r = g.r;
  const {
    x0, z0, w, d, h, y0 = 1, wall, glass = C.glass, lit = C.lit, litChance = 0.22,
    floor = 3, col = 3, windows = true, roof = 0x8d99ae, parapet = true, trim = wall, door,
  } = o;
  const x1 = x0 + w - 1, z1 = z0 + d - 1;
  for (let y = y0; y < y0 + h; y++) {
    const band = (y - y0) % floor === floor - 1;
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const edgeX = x === x0 || x === x1, edgeZ = z === z0 || z === z1;
        if (!edgeX && !edgeZ) continue;
        const along = edgeZ ? x - x0 : z - z0;
        const win = windows && !(edgeX && edgeZ) && !band && along % col !== 0;
        g.set(x, y, z, win ? (r() < litChance ? lit : jitter(glass, r, 0.05)) : jitter(wall, r, 0.04));
      }
  }
  const top = y0 + h;
  g.fill(x0, top, z0, x1, top, z1, () => jitter(roof, r, 0.04));
  if (parapet)
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++)
        if (x === x0 || x === x1 || z === z0 || z === z1) g.set(x, top + 1, z, trim);
  if (door) {
    const mx = x0 + Math.floor(w / 2);
    g.fill(mx - 1, y0, z1, mx, y0 + 1, z1, door);
  }
  return top + (parapet ? 1 : 0);
}

// Pitched roof sloping along z, sitting on walls that end at yBase - 1.
function gableRoof(g, x0, z0, w, d, yBase, roof, wall) {
  const r = g.r;
  let k = 0;
  for (; ; k++) {
    const za = z0 - 1 + k, zb = z0 + d - k;
    if (za > zb) break;
    for (let x = x0 - 1; x <= x0 + w; x++) {
      g.set(x, yBase + k, za, jitter(roof, r, 0.06));
      g.set(x, yBase + k, zb, jitter(roof, r, 0.06));
    }
    for (let z = za + 1; z < zb; z++) {
      g.set(x0, yBase + k, z, wall);
      g.set(x0 + w - 1, yBase + k, z, wall);
    }
  }
  return yBase + k;
}

// ---------- island + road ----------

function island(base, W, withRoad = true, D = ISLAND_D, [ox, oz] = [0, 0]) {
  const r = base.r;
  const x0 = ox - W / 2, x1 = ox + W / 2 - 1, z0 = oz - D / 2, z1 = oz + D / 2 - 1;
  const inside = (x, z, k) => x >= x0 + k && x <= x1 - k && z >= z0 + k && z <= z1 - k;
  for (let x = x0; x <= x1; x++)
    for (let z = z0; z <= z1; z++) {
      if ((x === x0 || x === x1) && (z === z0 || z === z1)) continue; // rounded corners
      base.set(x, 0, z, jitter(C.grass, r, 0.05));
      // Underside: sandstone over dusty mauve, stepping in so the ledges show from above.
      const strata = [[0, C.sand], [0, C.sand], [1, C.rock], [1, C.rock], [3, C.rock], [5, C.rock], [8, C.rock]];
      strata.forEach(([inset, c], i) => {
        if (!inside(x, z, inset)) return;
        const rim = !inside(x, z, inset + 1);
        if (rim && i > 0 && r() < 0.2) return; // ragged edges
        // grass drips a little way down the rim
        const drip = rim && i < 2 && r() < (i === 0 ? 0.35 : 0.12);
        base.set(x, -1 - i, z, jitter(drip ? C.grass : c, r, 0.08));
      });
    }
  if (withRoad) road(base, x0, x1);
}

export function road(g, x0, x1) {
  const r = g.r;
  for (let x = x0; x <= x1; x++) {
    const clear = { noSnow: true }; // ploughed
    g.set(x, 0, 5, jitter(C.sidewalk, r, 0.04), clear);
    g.set(x, 0, 11, jitter(C.sidewalk, r, 0.04), clear);
    for (let z = 6; z <= 10; z++) {
      const dash = z === 8 && ((x % 6) + 6) % 6 < 2;
      g.set(x, 0, z, dash ? C.line : jitter(C.asphalt, r, 0.04), clear);
    }
  }
}

export function bridge(g, x0, x1) {
  road(g, x0, x1);
  for (let x = x0; x <= x1; x++) {
    g.set(x, 1, 5, 0x78909c);
    g.set(x, 1, 11, 0x78909c);
    for (let z = 5; z <= 11; z++) g.set(x, -1, z, 0x90a4ae);
  }
}

// A view of a grid shifted by (dx, dz), so a scene can be reused at an offset.
function shifted(g, dx, dz) {
  return {
    r: g.r,
    props: g.props,
    set: (x, y, z, c) => g.set(x + dx, y, z + dz, c),
    fill: (x0, y0, z0, x1, y1, z1, c) => g.fill(x0 + dx, y0, z0 + dz, x1 + dx, y1, z1 + dz, c),
  };
}

// ---------- scenes ----------
// Each fills `s` (structures, animated in) and may edit `base`. Returns the label height.

const scenes = {
  // Small consultant: a house office next to the Raspberry Pi–automated parking lot.
  garage(s, base, accent) {
    building(s, { x0: -10, z0: -10, w: 8, d: 7, h: 4, wall: 0xf3e2c7, floor: 5, parapet: false, roof: 0xf3e2c7, door: accent });
    const top = gableRoof(s, -10, -10, 8, 7, 5, 0xc65d3b, 0xf3e2c7);
    // parking lot
    for (let x = 0; x <= 10; x++)
      for (let z = -7; z <= 4; z++) base.set(x, 0, z, (x % 3 === 0 && z <= -3) ? C.white : jitter(0x5c6670, base.r, 0.04));
    car(s, 1, -7, null, 'z');
    car(s, 7, -7, null, 'z');
    // barrier gate + the Pi box that ran it
    s.fill(10, 1, 3, 10, 2, 3, 0x212121);
    s.set(10, 3, 3, 0xfdd835);
    const arm = new VoxelGrid(s.r);
    for (let x = -6; x <= -1; x++) arm.set(x, 0, 0, x % 2 ? 0xe53935 : C.white);
    s.props.push({ name: 'barrier', grid: arm, at: [10, 3, 3] });
    s.set(10, 1, 2, 0x2e7d32);
    tree(s, -3, -11); tree(s, -11, 1); tree(s, 9, -11);
    bush(s, -2, 2); bush(s, -1, 3);
    person(s, -5, 2); person(s, 6, 1);
    return top + 3;
  },

  // ERP + logistics: a warehouse with loading docks and delivery trucks.
  warehouse(s, base, accent) {
    const top = building(s, { x0: -12, z0: -11, w: 17, d: 10, h: 6, wall: 0xb0bec5, windows: false, roof: 0x90a4ae, trim: 0xb0bec5 });
    for (let x = -12; x <= 4; x++) s.set(x, 6, -2, accent);
    for (const dx of [-10, -6, -2])
      for (let x = dx; x <= dx + 2; x++)
        for (let y = 1; y <= 3; y++) s.set(x, y, -2, y % 2 ? 0x607d8b : 0x78909c);
    for (let x = -12; x <= 4; x++) for (let z = -1; z <= 4; z++) base.set(x, 0, z, jitter(C.concrete, base.r, 0.05));
    truck(s, -10, -1, accent);
    truck(s, -6, -1, accent);
    building(s, { x0: 6, z0: -9, w: 6, d: 6, h: 4, wall: C.white, roof: 0x9e9e9e, door: accent });
    // pallets with boxes
    for (const [x, z] of [[-2, 1], [-1, 1], [-2, 2]]) {
      s.set(x, 1, z, 0xa1887f);
      s.set(x, 2, z, 0xd7b98e);
    }
    person(s, 0, 2); person(s, 8, 1);
    tree(s, 10, 2); tree(s, 7, -12);
    bush(s, 11, -4);
    return top + 4;
  },

  // Security research: a dark lab behind a fence, dish and antenna on the roof.
  lab(s, base, accent) {
    const top = building(s, { x0: -7, z0: -9, w: 10, d: 8, h: 5, wall: 0x37474f, glass: 0x263238, lit: accent, litChance: 0.45, roof: 0x455a64, trim: 0x37474f, door: 0x212121 });
    // satellite dish
    s.fill(-4, top, -6, -4, top + 1, -6, 0x9e9e9e);
    s.fill(-5, top + 2, -7, -3, top + 2, -5, C.white);
    s.set(-4, top + 3, -6, 0x9e9e9e);
    // antenna
    s.fill(1, top, -3, 1, top + 6, -3, 0x9e9e9e);
    s.set(1, top + 7, -3, 0xe53935);
    // fence with a gate
    for (let x = -9; x <= 8; x++) if (x < -1 || x > 0) s.set(x, 1, 3, 0x78909c);
    for (let z = -11; z <= 3; z++) { s.set(-9, 1, z, 0x78909c); s.set(8, 1, z, 0x78909c); }
    // camera on a post
    s.fill(-9, 2, 3, -9, 3, 3, 0x616161);
    s.set(-8, 3, 3, 0x212121);
    person(s, 2, 1, 0x263238);
    bush(s, -6, 0); bush(s, 4, 0); tree(s, 6, -11);
    return top + 9;
  },

  // Big tech campus: two buildings, a skybridge, a courtyard and a roof garden.
  campus(s, base, accent) {
    const topA = building(s, { x0: -13, z0: -11, w: 10, d: 10, h: 15, wall: 0xf5f5f5, glass: 0x9ad1d4, roof: 0xb0bec5, door: accent });
    const topB = building(s, { x0: 3, z0: -10, w: 10, d: 11, h: 9, wall: 0xe8e2d4, glass: 0x9ad1d4, parapet: false, roof: C.grass, door: accent });
    for (const [x, z] of [[5, -8], [8, -6], [10, -3], [6, -2]]) bush(s, x, z, topB + 1);
    tree(s, 9, -9, topB + 1);
    // skybridge
    for (let x = -3; x <= 2; x++)
      for (let z = -7; z <= -5; z++) {
        s.set(x, 7, z, 0x90a4ae);
        s.set(x, 8, z, z === -6 ? 0x90a4ae : 0x9ad1d4);
        s.set(x, 9, z, 0x90a4ae);
      }
    // courtyard
    for (let x = -13; x <= 13; x++) for (let z = 0; z <= 4; z++) base.set(x, 0, z, (x + z) % 2 ? 0xd7ccc8 : 0xe0d6d0);
    s.fill(0, 1, 2, 0, 3, 2, accent);
    s.set(1, 1, 2, accent);
    for (const x of [-11, -6, 6, 11]) tree(s, x, 3);
    bench(s, -3, 4); bench(s, 3, 4);
    for (const [x, z] of [[-8, 1], [-4, 2], [2, 0], [4, 3], [8, 1]]) person(s, x, z);
    return Math.max(topA, topB) + 3;
  },

  // Freight: a container port with a ship, stacks and a gantry crane.
  port(s, base, accent) {
    const r = s.r;
    // dig the harbour: water one level down along the back
    for (let x = -15; x <= 14; x++)
      for (let z = -13; z <= -5; z++) {
        base.delete(x, 0, z);
        if (x > -15 && x < 14 && z > -13) base.set(x, -1, z, jitter(C.water, r, 0.06), { noSnow: true });
      }
    for (let x = -15; x <= 14; x++) for (let z = -4; z <= 4; z++) base.set(x, 0, z, jitter(C.concrete, r, 0.05));
    // ship
    for (let x = -13; x <= 5; x++)
      for (let z = -11; z <= -7; z++) {
        const bow = x === 5 && (z === -11 || z === -7);
        if (bow) continue;
        s.set(x, 0, z, 0x8e2b2b);
        s.set(x, 1, z, 0x37474f);
      }
    for (let x = -11; x <= 1; x += 3)
      for (let z = -10; z <= -8; z++) {
        const c = CARS[Math.floor(r() * CARS.length)];
        const hgt = 2 + Math.floor(r() * 2);
        for (let y = 2; y <= hgt; y++) s.fill(x, y, z, x + 2, y, z, c);
      }
    s.fill(3, 2, -10, 4, 5, -8, C.white);
    s.fill(3, 5, -10, 4, 5, -8, 0x90caf9);
    // container stacks on the quay
    for (let x = 4; x <= 12; x += 3)
      for (let z = -3; z <= 1; z += 2) {
        const hgt = 1 + Math.floor(r() * 3);
        for (let y = 1; y <= hgt; y++) {
          const c = CARS[Math.floor(r() * CARS.length)];
          s.fill(x, y, z, x + 2, y, z + 1, () => jitter(c, r, 0.08));
        }
      }
    // gantry crane spanning quay → ship
    for (const x of [-6, -2]) {
      s.fill(x, 1, -3, x, 12, -3, accent);
      s.fill(x, 1, 2, x, 12, 2, accent);
    }
    for (let z = -12; z <= 4; z++) for (const x of [-6, -2]) s.set(x, 13, z, accent);
    s.fill(-5, 13, -3, -3, 13, -3, accent);
    s.fill(-5, 13, 2, -3, 13, 2, accent);
    const trolley = new VoxelGrid(s.r);
    trolley.fill(0, -3, 0, 0, 0, 0, 0x424242);
    trolley.fill(-1, -4, 0, 1, -4, 0, 0x1e88e5);
    s.props.push({ name: 'trolley', grid: trolley, at: [-4, 12, -9] });
    truck(s, -12, -2, accent, 'x');
    person(s, 0, 3); person(s, 2, 0, 0xff9800);
    return 17;
  },

  // Fintech tower: glass tower on a podium with a roof garden, plus a fountain.
  tower(s, base, accent) {
    const podium = building(s, { x0: -11, z0: -11, w: 20, d: 14, h: 4, wall: 0x455a64, glass: 0x90caf9, col: 2, floor: 5, parapet: false, roof: C.grass, door: accent });
    for (const [x, z] of [[-10, 1], [6, 1], [-10, -10], [7, -10]]) tree(s, x, z, podium + 1);
    const top = building(s, { x0: -8, z0: -9, w: 12, d: 10, y0: podium + 1, h: 21, wall: 0xcfd8dc, glass: 0x7fb3d5, col: 2, roof: 0x90a4ae });
    building(s, { x0: -6, z0: -7, w: 8, d: 6, y0: top + 1, h: 3, wall: 0xcfd8dc, glass: 0x7fb3d5, col: 2, roof: accent, trim: accent });
    s.fill(-2, top + 5, -4, -2, top + 11, -4, 0x9e9e9e);
    s.set(-2, top + 12, -4, 0xe53935);
    // fountain
    for (let x = 9; x <= 13; x++)
      for (let z = -3; z <= 1; z++) {
        const edge = x === 9 || x === 13 || z === -3 || z === 1;
        s.set(x, 1, z, edge ? C.concrete : jitter(C.water, s.r, 0.08), edge ? undefined : { noSnow: true });
      }
    s.fill(11, 2, -1, 11, 3, -1, 0xb3e5fc);
    for (const [x, z] of [[-6, 4], [-1, 3], [3, 4], [10, 3]]) person(s, x, z);
    lamp(s, 8, 4); lamp(s, -12, 4);
    return top + 15;
  },

  // Grocery: a market with a striped awning, produce crates and carts.
  market(s, base, accent) {
    const top = building(s, { x0: -10, z0: -11, w: 13, d: 9, h: 5, wall: 0xfff3e0, col: 4, floor: 6, roof: 0xa1887f, trim: 0xd7ccc8, door: accent });
    for (let x = -10; x <= 2; x++) {
      s.set(x, 4, -2, x % 2 ? accent : C.white);
      s.set(x, 3, -1, x % 2 ? accent : C.white);
    }
    const produce = [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835, 0x8e24aa, 0x43a047];
    [-9, -7, -5, -3, -1, 1].forEach((x, i) => {
      s.set(x, 1, 0, 0x8d6e63);
      s.set(x, 2, 0, jitter(produce[i], s.r, 0.1));
    });
    // shopping carts
    for (const x of [4, 6]) {
      s.set(x, 1, 1, 0x90a4ae);
      s.set(x, 2, 2, 0x607d8b);
    }
    for (let x = 4; x <= 10; x++) for (let z = -10; z <= -3; z++) base.set(x, 0, z, (x === 7 && z <= -6) ? C.white : jitter(0x5c6670, base.r, 0.04));
    car(s, 5, -9, null, 'z');
    car(s, 8, -9, accent, 'z');
    for (const [x, z] of [[-6, 2], [0, 3], [8, 2]]) person(s, x, z);
    tree(s, -11, 2); tree(s, 10, 3);
    return top + 5;
  },

  // Current job: a parcel sort hub with dock doors, a conveyor, parcel stacks and a flag.
  hub(s, base, accent) {
    const r = s.r;
    const top = building(s, { x0: -12, z0: -11, w: 16, d: 10, h: 7, wall: 0xeceff1, windows: false, roof: 0xb0bec5, trim: 0xcfd8dc });
    for (let x = -11; x <= 2; x++) if (x % 2) s.set(x, 6, -2, jitter(C.glass, r, 0.05));
    for (let z = -10; z <= -3; z++) if (z % 2) s.set(3, 6, z, jitter(C.glass, r, 0.05));
    for (let x = -12; x <= 3; x++) s.set(x, 7, -2, accent);
    for (const dx of [-10, -6])
      for (let x = dx; x <= dx + 2; x++)
        for (let y = 1; y <= 3; y++) s.set(x, y, -2, y % 2 ? 0x607d8b : 0x78909c);
    for (let x = -12; x <= 3; x++) for (let z = -1; z <= 4; z++) base.set(x, 0, z, jitter(C.concrete, r, 0.05));
    // conveyor carrying parcels out of the hub
    for (let z = -1; z <= 3; z++) {
      s.set(-2, 1, z, 0x37474f);
      if (z === -1) {
        for (let k = 0; k < 3; k++) {
          const parcel = new VoxelGrid(r);
          parcel.set(0, 0, 0, jitter(0xc8a26b, r, 0.1));
          s.props.push({ name: 'parcel', grid: parcel, at: [-2, 2, -1 + k * 2] });
        }
      }
    }
    truck(s, -10, -1, accent);
    truck(s, -6, -1, accent);
    // office annex with the "you are here" flag
    const annex = building(s, { x0: 6, z0: -11, w: 7, d: 6, h: 6, wall: 0xfafafa, glass: 0x80cbc4, roof: 0xb0bec5, door: accent });
    s.fill(9, annex, -8, 9, annex + 6, -8, 0x9e9e9e);
    s.fill(10, annex + 5, -8, 12, annex + 6, -8, accent);
    // parcel stacks
    for (let x = 6; x <= 11; x += 2)
      for (let z = -3; z <= 1; z += 2) {
        const hgt = 1 + Math.floor(r() * 3);
        for (let y = 1; y <= hgt; y++) s.set(x, y, z, jitter(0xc8a26b, r, 0.12));
      }
    for (const [x, z] of [[-1, 1], [1, 3], [8, 3]]) person(s, x, z, 0xff9800);
    tree(s, 12, 3); tree(s, -13, 3);
    return Math.max(top, annex + 7) + 3;
  },

  // Side work: the security lab on the left, the invoicing business on the right.
  sidework(s, base, accent) {
    const labTop = scenes.lab(shifted(s, -6, 0), base, accent);
    const top = building(s, { x0: 6, z0: -8, w: 8, d: 7, h: 5, wall: 0xfff8e1, glass: 0x80cbc4, roof: 0xbcaaa4, trim: 0xd7ccc8, door: 0x5c6bc0 });
    // stacks of invoices outside, and a server cabinet humming away
    for (const [x, z, h] of [[7, 1, 3], [9, 1, 2], [8, 2, 1]])
      for (let y = 1; y <= h; y++) s.set(x, y, z, y % 2 ? C.white : 0xeceff1);
    s.fill(12, 1, 0, 12, 3, 0, 0x37474f);
    s.set(12, 2, 1, 0x69f0ae);
    person(s, 10, 2);
    tree(s, 14, -11); bush(s, 5, 3);
    return Math.max(labTop, top + 6);
  },

  // Current job: a bright modern office with a flag on the roof.
  office(s, base, accent) {
    const top = building(s, { x0: -9, z0: -10, w: 11, d: 9, h: 9, wall: 0xfafafa, glass: 0x80cbc4, roof: 0xb0bec5, door: accent });
    for (let x = -9; x <= 1; x++) s.set(x, 3, -1, accent); // canopy
    s.fill(-5, top, -6, -5, top + 6, -6, 0x9e9e9e);
    s.fill(-4, top + 5, -6, -2, top + 6, -6, accent);
    // terrace with tables
    for (let x = 4; x <= 10; x++) for (let z = -6; z <= 3; z++) base.set(x, 0, z, (x + z) % 2 ? 0xd7ccc8 : 0xbcaaa4);
    for (const [x, z] of [[5, -4], [8, -1], [5, 2]]) {
      s.set(x, 1, z, 0x795548);
      person(s, x + 1, z);
    }
    tree(s, 10, -9); tree(s, -11, 2); tree(s, 10, 3);
    person(s, -3, 3); bush(s, -11, -11);
    return top + 9;
  },
};

// Build the two grids (base = island, s = structures) for one job.
export function generateJob(job, { withRoad = true } = {}) {
  const r = mulberry32(hashString(job.company ?? job.title));
  const base = new VoxelGrid(r);
  const s = new VoxelGrid(r);
  const W = islandWidth(job.scene);
  island(base, W, withRoad);
  const make = scenes[job.scene] ?? scenes.office;
  const labelY = make(s, base, job.accent ?? 0xff7043);
  return { base, s, W, labelY, props: s.props };
}

// Fluffy cloud, centred on the origin: overlapping rounded puffs with a flat underside.
export function cloud(r) {
  const g = new VoxelGrid(r);
  const puffs = 3 + Math.floor(r() * 3);
  for (let i = 0; i < puffs; i++) {
    const cx = Math.round((i - (puffs - 1) / 2) * 3 + (r() - 0.5) * 2);
    const cz = Math.round((r() - 0.5) * 3);
    const R = 2 + r() * 1.6;
    for (let x = -4; x <= 4; x++)
      for (let y = 0; y <= 4; y++)
        for (let z = -4; z <= 4; z++)
          if ((x * x) / (R * R) + (y * y) / (R * R * 0.55) + (z * z) / (R * R * 0.8) <= 1) g.set(cx + x, y, cz + z, 0xffffff);
  }
  return g;
}

// The hero car: 6 long, 3 wide, coral with a spoiler, so it never reads as a parked car.
// Centred on the origin, facing +x.
export const HERO = 0xff5a36;
export function heroCar(g) {
  const TYRE = 0x263238;
  for (let x = -3; x <= 2; x++)
    for (let z = -1; z <= 1; z++) {
      const wheel = (x === -2 || x === 1) && z !== 0;
      g.set(x, 1, z, wheel ? TYRE : HERO);
      const cabin = x >= -2 && x <= 0;
      g.set(x, 2, z, cabin ? (z === 0 ? HERO : 0x9fd3f0) : HERO);
      if (cabin) g.set(x, 3, z, HERO);
    }
  for (const z of [-1, 1]) {
    g.set(2, 2, z, 0xfff59d); // headlights
    g.set(-3, 2, z, 0xd32f2f); // tail lights
  }
  g.fill(-3, 3, -1, -3, 3, 1, TYRE); // spoiler
  return g;
}

// ---------- the "off the clock" island (about page) ----------
// One big island in four zones around a crossroads: mountain (back-left), home
// (back-right), beach (front-left) and BBQ (front-right). Moving parts go in `props`.

// Main island: x −30…41, z −26…25 (the extra room east of the house is the pool).
export const ABOUT_W = 72, ABOUT_D = 52, ABOUT_CX = 6;

// Tiered pine: 5 → 3 → 1 wide, with snow resting on each tier.
function pine(g, x, z, y0) {
  const r = g.r;
  g.set(x, y0, z, C.trunk);
  [2, 2, 1, 1, 0].forEach((R, k) => {
    const lastOfTier = k === 1 || k === 3 || k === 4;
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        if (R === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue; // round the corners
        g.set(x + dx, y0 + 1 + k, z + dz, lastOfTier && r() < 0.7 ? 0xf3f7fb : jitter(0x2e6b3f, r, 0.08));
      }
  });
}

function palm(g, x, z) {
  const r = g.r;
  let tx = x;
  for (let k = 0; k < 7; k++) {
    tx = x + Math.floor(k / 3);
    g.set(tx, 1 + k, z, jitter(0x9c7a54, r, 0.08));
  }
  const ty = 8;
  g.set(tx, ty, z, 0x4caf50);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]])
    for (let i = 1; i <= 3; i++) g.set(tx + dx * i, ty - (i === 3 ? 1 : 0), z + dz * i, jitter(0x4caf50, r, 0.1));
  g.set(tx, ty - 1, z + 1, 0x6d4c41); // coconuts
  g.set(tx + 1, ty - 1, z, 0x6d4c41);
}

export function generateAbout() {
  const r = mulberry32(hashString('off the clock'));
  const base = new VoxelGrid(r);
  const s = new VoxelGrid(r);
  island(base, ABOUT_W, false, ABOUT_D, [ABOUT_CX, 0]);

  // crossroads: paths between the four zones
  for (let x = -30; x <= 41; x++) for (let z = -2; z <= 1; z++) base.set(x, 0, z, jitter(C.sidewalk, r, 0.04), { noSnow: true });
  for (let z = -26; z <= 25; z++) for (let x = -2; x <= 1; x++) base.set(x, 0, z, jitter(C.sidewalk, r, 0.04), { noSnow: true });

  // ---- mountain (snowboard + ski)
  const MX = -16, MZ = -13;
  const height = new Map();
  for (let x = -29; x <= -4; x++)
    for (let z = -23; z <= -4; z++) {
      const d = Math.hypot(x - MX, z - MZ);
      const h = Math.floor(16.5 - d * 1.25 + (r() - 0.5) * 0.5);
      if (h < 1) continue;
      height.set(`${x},${z}`, h);
      // snow up high, patchy snow on the shoulders, grass at the foot; rock on the sides
      const top = h >= 8 ? 0xf3f7fb : h >= 4 ? (r() < 0.6 ? 0xf3f7fb : 0x8f8a96) : C.grass;
      for (let y = 1; y <= h; y++) s.set(x, y, z, y === h ? jitter(top, r, 0.04) : y > 9 ? jitter(0xf3f7fb, r, 0.03) : jitter(0x8f8a96, r, 0.1));
    }
  const ground = (x, z) => height.get(`${Math.round(x)},${Math.round(z)}`) ?? 0;
  for (let i = 0; i < 70; i++) {
    const x = -29 + Math.floor(r() * 26), z = -23 + Math.floor(r() * 20);
    const h = ground(x, z);
    if (h >= 1 && h <= 4 && r() < 0.5) pine(s, x, z, h + 1);
  }
  // two riders carving down the camera-facing slope, in a zigzag
  const slope = (amp, turns) =>
    Array.from({ length: 80 }, (_, i) => {
      const t = i / 79;
      const along = 1.5 + t * 11;
      const side = Math.sin(t * Math.PI * turns) * amp;
      const x = MX + along * 0.71 + side * 0.71, z = MZ + along * 0.71 - side * 0.71;
      return [x, ground(x, z) + 1, z];
    });
  const rider = (board, jacket) => {
    const g = new VoxelGrid(r);
    g.fill(-1, 0, 0, 1, 0, 0, board === 'snowboard' ? 0x263238 : 0xfdd835); // board, or skis
    g.set(0, 1, 0, jacket);
    g.set(0, 2, 0, 0xf1c27d);
    g.set(0, 3, 0, board === 'snowboard' ? 0x37474f : 0xe53935); // beanie / helmet
    return g;
  };
  const boardPath = slope(3, 5), skiPath = slope(2, 7);
  s.props.push({ name: 'rider', grid: rider('snowboard', 0xff5a36), at: [0, 0, 0], path: boardPath, phase: 0 });
  s.props.push({ name: 'rider', grid: rider('ski', 0x4fc3f7), at: [0, 0, 0], path: skiPath, phase: 0.5 });
  // groomed piste: the carving tracks, pressed into the slope
  for (const [x, , z] of [...boardPath, ...skiPath]) {
    const gx = Math.round(x), gz = Math.round(z), h = ground(gx, gz);
    if (h > 0) s.set(gx, h, gz, 0xfafdff);
  }
  // chairlift up the front-left face: posts, a cable, and chairs (props) riding it
  const liftA = [-25, -6], liftB = [-18, -12];
  const top = (x, z) => ground(x, z) + 7;
  const P0 = [liftA[0], top(...liftA), liftA[1]], P1 = [liftB[0], top(...liftB), liftB[1]];
  for (const [px, , pz] of [P0, P1]) s.fill(px, ground(px, pz) + 1, pz, px, top(px, pz) - 1, pz, 0x546e7a);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    s.set(Math.round(P0[0] + (P1[0] - P0[0]) * t), Math.round(P0[1] + (P1[1] - P0[1]) * t), Math.round(P0[2] + (P1[2] - P0[2]) * t), 0x37474f);
  }
  for (let k = 0; k < 3; k++) {
    const chair = new VoxelGrid(r);
    chair.set(0, -1, 0, 0x37474f);
    chair.set(0, -2, 0, [0xffca28, 0x4fc3f7, 0xff5a36][k]);
    chair.set(1, -2, 0, [0xffca28, 0x4fc3f7, 0xff5a36][k]);
    s.props.push({ name: 'chair', grid: chair, at: P0, path: [P0, P1], phase: k / 3 });
  }

  // ---- home (games + code): a cutaway dollhouse, open toward the camera
  const WALL = 0xefe4d3;
  for (let x = 4; x <= 28; x++) for (let z = -22; z <= -4; z++) base.set(x, 0, z, x % 2 ? 0xc8a27a : 0xbd976f, { noSnow: true });
  for (let x = 4; x <= 28; x++)
    for (let y = 1; y <= 7; y++) {
      const win = x >= 17 && x <= 21 && y >= 3 && y <= 5;
      s.set(x, y, -22, win ? 0x9fd3f0 : jitter(WALL, r, 0.03));
    }
  for (let z = -22; z <= -4; z++)
    for (let y = 1; y <= 7; y++) {
      const win = z >= -10 && z <= -7 && y >= 3 && y <= 5;
      s.set(4, y, z, win ? 0x9fd3f0 : jitter(WALL, r, 0.03));
    }
  // rug, TV wall, console, couch
  for (let x = 9; x <= 15; x++) for (let z = -17; z <= -11; z++) base.set(x, 0, z, (x + z) % 2 ? 0x7e57c2 : 0x8e6fd8, { noSnow: true });
  for (let x = 8; x <= 15; x++) for (let y = 2; y <= 6; y++) s.set(x, y, -21, 0x212121);
  const tv = new VoxelGrid(r);
  for (let x = 0; x <= 5; x++) for (let y = 0; y <= 2; y++) tv.set(x, y, 0, 0xffffff);
  s.props.push({ name: 'tv', grid: tv, at: [9, 3, -20.6] });
  s.fill(9, 1, -21, 14, 1, -20, 0x5d4037);
  s.set(11, 2, -20, C.white); // console
  s.set(12, 2, -20, 0x37474f);
  s.fill(9, 1, -13, 14, 1, -13, 0x5c6bc0); // seat
  s.fill(9, 1, -12, 14, 2, -12, 0x3f51b5); // backrest
  s.fill(8, 1, -13, 8, 2, -12, 0x3f51b5);
  s.fill(15, 1, -13, 15, 2, -12, 0x3f51b5);
  person(s, 10, -13, 0x26a69a, 2);
  person(s, 13, -13, 0xffca28, 2);
  s.set(12, 2, -13, 0xff9800); // the cat
  s.set(12, 3, -13, 0xff9800);
  // coding desk on the left wall: monitor faces into the room
  s.fill(5, 2, -19, 7, 2, -15, 0x6d4c41);
  for (const z of [-19, -15]) s.set(7, 1, z, 0x4e342e);
  s.fill(5, 3, -18, 5, 4, -16, 0x212121);
  const code = new VoxelGrid(r);
  const LINES = [0x80cbc4, 0xffcc80, 0xce93d8, 0x90caf9];
  for (let z = 0; z <= 2; z++) for (let y = 0; y <= 1; y++) code.set(0, y, z, r() < 0.7 ? LINES[(y * 3 + z) % 4] : 0x1e2430);
  s.props.push({ name: 'code', grid: code, at: [5.6, 3, -18] });
  s.set(9, 1, -17, 0x455a64); // chair
  s.fill(10, 1, -17, 10, 3, -17, 0x455a64);
  person(s, 9, -17, 0x5c6bc0, 2);
  // arcade cabinet in the corner, someone mid-game, and a bean bag
  s.fill(24, 1, -21, 25, 5, -20, 0x5e35b1);
  s.fill(24, 1, -19, 25, 2, -19, 0x5e35b1);
  s.fill(24, 3, -19, 25, 3, -19, 0x212121); // control panel
  s.set(24, 3, -18, 0xe53935); // buttons
  s.set(25, 3, -18, 0x1e88e5);
  s.fill(24, 6, -21, 25, 6, -19, 0xfdd835); // marquee
  const arcade = new VoxelGrid(r);
  arcade.fill(0, 0, 0, 1, 1, 0, 0xffffff);
  s.props.push({ name: 'arcade', grid: arcade, at: [24, 4, -19.4] });
  person(s, 24, -16, 0xef5350);
  s.fill(19, 1, -14, 21, 1, -12, 0xc62828); // bean bag
  s.fill(19, 2, -14, 20, 2, -13, 0xd32f2f);
  // bookshelf, plant, lamp
  for (let z = -8; z <= -5; z++)
    for (let y = 1; y <= 5; y++) s.set(5, y, z, y % 2 ? 0x6d4c41 : [0xe57373, 0x64b5f6, 0xffd54f, 0x81c784][(z + y + 9) % 4]);
  s.set(27, 1, -21, 0x8d6e63);
  s.fill(27, 2, -21, 27, 3, -21, C.leaf);
  s.fill(26, 1, -6, 26, 4, -6, 0x424242);
  s.set(26, 5, -6, C.lit);

  // ---- the pool at home, east of the house: deck, diving board, loungers, a swimmer
  for (let x = 30; x <= 41; x++)
    for (let z = -24; z <= -6; z++) {
      const water = x >= 32 && x <= 39 && z >= -21 && z <= -10;
      if (water) {
        base.delete(x, 0, z);
        base.set(x, -1, z, jitter(0x4fc3f7, r, 0.05), { noSnow: true });
      } else base.set(x, 0, z, (x + z) % 2 ? 0xeceff1 : 0xe0e0e0, { noSnow: true });
    }
  s.fill(35, 1, -23, 36, 1, -21, C.white); // diving board
  s.fill(35, 1, -24, 36, 1, -24, 0x90a4ae);
  s.fill(39, 1, -10, 39, 2, -10, 0xb0bec5); // ladder
  for (const x of [32, 35, 38]) {
    s.fill(x, 1, -8, x + 1, 1, -8, C.white); // lounger
    s.set(x + 1, 2, -8, 0x4fc3f7);
  }
  s.fill(41, 1, -7, 41, 4, -7, C.white); // umbrella
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) s.set(41 + dx, 5, -7 + dz, (dx + dz) % 2 ? 0x4fc3f7 : C.white);
  person(s, 36, -8, 0xffca28, 2); // sunbathing on a lounger
  const swimmer = new VoxelGrid(r);
  swimmer.set(0, 0, 0, 0xf1c27d);
  swimmer.set(0, -1, 0, 0xef5350);
  s.props.push({ name: 'swimmer', grid: swimmer, at: [34, -0.2, -15] });
  const ring = new VoxelGrid(r);
  for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) ring.set(x, 0, z, (x + z) % 2 ? 0xf06292 : C.white);
  s.props.push({ name: 'float', grid: ring, at: [37, -0.4, -13] });

  // ---- beach
  for (let x = -29; x <= -4; x++)
    for (let z = 3; z <= 25; z++) {
      if (z >= 18) {
        base.delete(x, 0, z);
        base.set(x, -1, z, jitter(z === 18 ? 0x7fd6e8 : 0x4fb3d9, r, 0.06), { noSnow: true }); // shallows at the shore
      } else base.set(x, 0, z, jitter(0xe9d6a4, r, 0.05), { noSnow: true });
    }
  palm(s, -25, 6);
  palm(s, -9, 7);
  palm(s, -21, 13);
  // umbrella and towels
  s.fill(-14, 1, 10, -14, 5, 10, C.white);
  for (let dx = -3; dx <= 3; dx++)
    for (let dz = -3; dz <= 3; dz++) {
      const d = Math.hypot(dx, dz);
      const stripe = (Math.atan2(dz, dx) * 3 / Math.PI + 6) % 2 < 1 ? 0xff7043 : C.white;
      if (d <= 2.2) s.set(-14 + dx, 6, 10 + dz, stripe);
      else if (d <= 3.3) s.set(-14 + dx, 5, 10 + dz, stripe);
    }
  for (let z = 11; z <= 14; z++) {
    base.set(-17, 0, z, z % 2 ? 0x42a5f5 : C.white, { noSnow: true });
    base.set(-12, 0, z, z % 2 ? 0xffca28 : 0xff7043, { noSnow: true });
  }
  s.set(-12, 1, 12, 0xef5350); // someone sunbathing
  s.set(-12, 1, 13, 0xf1c27d);
  s.fill(-7, 1, 13, -6, 1, 14, 0xd9c28c); // sandcastle
  s.set(-7, 2, 13, 0xd9c28c);
  s.set(-7, 3, 13, 0xe53935);
  for (let k = 0; k < 5; k++) s.set(-23 + Math.floor(k / 2), 1 + k, 7, k === 2 ? 0xe53935 : 0xffb74d); // surfboard leaning on a palm
  const ball = new VoxelGrid(r);
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) if (Math.abs(x) + Math.abs(y) + Math.abs(z) <= 2) ball.set(x, y, z, y === 0 ? 0xe53935 : 0xffffff);
  s.props.push({ name: 'ball', grid: ball, at: [-10, 2, 9] });
  const foam = new VoxelGrid(r);
  for (let x = 0; x <= 25; x++) if (r() < 0.45) foam.set(x, 0, Math.floor(r() * 2), 0xf5fbff);
  s.props.push({ name: 'wave', grid: foam, at: [-29, -0.4, 18] });
  const crab = new VoxelGrid(r);
  crab.fill(0, 0, 0, 1, 0, 0, 0xe64a19);
  s.props.push({ name: 'crab', grid: crab, at: [-20, 1, 16] });

  // ---- BBQ with friends & family
  for (let x = 10; x <= 22; x++) for (let z = 8; z <= 16; z++) base.set(x, 0, z, (x + z) % 2 ? 0xd7ccc8 : 0xcfc4bf);
  s.fill(6, 1, 8, 6, 1, 9, 0x37474f); // grill legs
  s.fill(8, 1, 8, 8, 1, 9, 0x37474f);
  s.fill(6, 2, 8, 8, 2, 9, 0x263238);
  s.set(7, 2, 9, 0xff7043); // embers
  s.fill(6, 3, 8, 8, 3, 8, 0x263238); // lid, half open
  s.props.push({ name: 'smoke', grid: null, at: [7, 3.5, 9] });
  person(s, 9, 10, C.white); // on grill duty
  // picnic table + benches, food, family
  s.fill(13, 2, 11, 18, 2, 12, (x, y, z) => ((x + z) % 2 ? 0xe53935 : 0xffffff)); // checkered tablecloth
  for (const x of [13, 18]) s.fill(x, 1, 11, x, 1, 12, 0x8d6e63);
  s.fill(13, 1, 10, 18, 1, 10, 0x8d6e63);
  s.fill(13, 1, 13, 18, 1, 13, 0x8d6e63);
  [[14, 11, 0xffffff], [15, 12, 0xe53935], [16, 11, 0x7cb342], [17, 12, 0xfdd835]].forEach(([x, z, c]) => s.set(x, 3, z, c));
  person(s, 14, 10, 0xab47bc, 2);
  person(s, 17, 10, 0x42a5f5, 2);
  person(s, 15, 13, 0xef5350, 2);
  person(s, 18, 13, 0x26a69a, 2);
  s.set(21, 1, 15, 0xffca28); // a kid
  s.set(21, 2, 15, 0xf1c27d);
  // string lights between four posts
  const BULBS = [0xffe08a, 0xff8a65, 0x81d4fa, 0xa5d6a7];
  const posts = [[10, 8], [22, 8], [10, 16], [22, 16]];
  for (const [x, z] of posts) {
    s.fill(x, 1, z, x, 6, z, 0x8d6e63);
    s.set(x, 7, z, BULBS[(x + z) % 4]);
  }
  // single bulbs, spaced out and sagging in the middle, so the party stays visible
  const sag = (i, n) => (i > n * 0.25 && i < n * 0.75 ? 5 : 6);
  for (let x = 12; x <= 20; x += 2) for (const z of [8, 16]) s.set(x, sag(x - 10, 12), z, BULBS[(x / 2) % 4]);
  for (let z = 10; z <= 14; z += 2) s.set(22, sag(z - 8, 8), z, BULBS[(z / 2) % 4]);
  s.fill(24, 1, 11, 25, 2, 12, (x, y) => (y === 2 ? C.white : 0x1e88e5)); // cooler
  tree(s, 26, 5);
  tree(s, 37, 8);
  tree(s, 35, 21);
  for (let x = 30; x <= 40; x += 2) bush(s, x, 24);
  tree(s, 27, 20);
  tree(s, 5, 21);
  for (const [x, z] of [[24, 18], [12, 20], [19, 21]]) bush(s, x, z);
  const dog = new VoxelGrid(r);
  dog.fill(-1, 0, 0, 0, 0, 0, 0x8d6e63);
  dog.set(1, 1, 0, 0x8d6e63);
  dog.set(-1, 1, 0, 0x6d4c41); // tail
  s.props.push({ name: 'dog', grid: dog, at: [16, 1, 18] });

  // ---- tacos, Mexico & Canada: its own island off the east path, joined by a bridge.
  // Layout keeps the camera's view of the truck clear: nothing tall stands in front of it.
  const FX = 59, FZ = 0; // centre; island spans x 45…72, z −12…11
  island(base, 28, false, 24, [FX, FZ]);
  for (let x = 42; x <= 44; x++)
    for (let z = -2; z <= 1; z++) {
      base.set(x, 0, z, jitter(0xa1887f, r, 0.06), { noSnow: true });
      if (z === -2 || z === 1) s.set(x, 1, z, 0x8d6e63); // bridge rails
    }
  for (let x = 45; x <= FX + 6; x++) for (let z = -2; z <= 1; z++) base.set(x, 0, z, (x + z) % 2 ? 0xe8c9a0 : 0xdcb78a, { noSnow: true }); // terracotta plaza path
  // taco truck at the back: yellow body, serving window facing the plaza, striped awning
  const TX = FX - 6, TZ = -10; // truck spans x TX…TX+8, z TZ…TZ+3
  s.fill(TX, 1, TZ, TX + 8, 5, TZ + 3, (x, y) => (y === 1 ? 0xe0a100 : 0xffb300));
  s.fill(TX + 6, 2, TZ, TX + 8, 4, TZ + 3, (x, y) => (y === 3 && x === TX + 8 ? 0x9fd3f0 : 0xffb300)); // cab
  s.fill(TX + 1, 3, TZ + 3, TX + 4, 4, TZ + 3, 0x3e2723); // serving window
  s.fill(TX + 1, 2, TZ + 4, TX + 4, 2, TZ + 4, 0xbcaaa4); // counter
  for (let x = TX; x <= TX + 5; x++) s.set(x, 5, TZ + 4, x % 2 ? 0xe53935 : C.white); // awning
  for (const x of [TX + 1, TX + 6]) for (const z of [TZ, TZ + 3]) s.set(x, 1, z, 0x263238); // wheels
  s.set(TX + 2, 3, TZ + 4, 0xf6c453); // a taco on the counter
  person(s, TX + 3, TZ + 6, 0x42a5f5); // in line for tacos
  person(s, TX + 1, TZ + 7, 0xab47bc);
  // the giant taco on the roof: a U of tortilla with lettuce, meat and tomato, spinning
  const taco = new VoxelGrid(r);
  const TORTILLA = 0xf6c453;
  for (let z = 0; z <= 1; z++) {
    for (let x = -1; x <= 1; x++) taco.set(x, 0, z, TORTILLA);
    for (let y = 1; y <= 2; y++) {
      taco.set(-2, y, z, TORTILLA);
      taco.set(2, y, z, TORTILLA);
    }
    taco.set(-1, 1, z, 0x795548);
    taco.set(0, 1, z, z ? 0xe53935 : 0x795548);
    taco.set(1, 1, z, 0x795548);
    for (let x = -1; x <= 1; x++) taco.set(x, 2, z, x === 0 && z ? 0xe53935 : 0x7cb342);
  }
  s.props.push({ name: 'taco', grid: taco, at: [TX + 3, 7, TZ + 1] });
  s.fill(TX + 3, 6, TZ + 1, TX + 3, 6, TZ + 2, 0x6d4c41); // sign post on the roof
  // papel picado strung behind the truck, where it frames it instead of hiding it
  const PAPEL = [0xec407a, 0xffa726, 0xffee58, 0x66bb6a, 0x42a5f5, 0xab47bc];
  const [pa, pb, pz] = [FX - 12, FX + 6, FZ - 11];
  s.fill(pa, 1, pz, pa, 8, pz, 0x8d6e63);
  s.fill(pb, 1, pz, pb, 8, pz, 0x8d6e63);
  for (let x = pa + 1; x < pb; x++) s.set(x, x - pa > 4 && pb - x > 4 ? 7 : 8, pz, x % 2 ? PAPEL[(x - pa) % PAPEL.length] : 0x5d4037);
  // flags, apart: Mexico at the front-left corner, Canada at the back-right (9×6, waving props)
  const flag = (cols) => {
    const g = new VoxelGrid(r);
    for (let x = 0; x <= 8; x++) for (let y = 0; y <= 5; y++) g.set(x, y, 0, cols(x, y));
    return g;
  };
  const EMBLEM = { '4,3': 0x8d6e63, '4,2': 0x6d4c41, '3,2': 0x558b2f, '5,2': 0x558b2f };
  const mexico = flag((x, y) => EMBLEM[`${x},${y}`] ?? (x <= 2 ? 0x006847 : x >= 6 ? 0xce1126 : C.white));
  const LEAF = new Set(['4,4', '3,3', '4,3', '5,3', '2,2', '3,2', '4,2', '5,2', '6,2', '3,1', '4,1', '5,1', '4,0']);
  const canada = flag((x, y) => (x <= 1 || x >= 7 || LEAF.has(`${x},${y}`) ? 0xd52b1e : C.white));
  [[FX - 13, FZ + 9, mexico], [FX + 3, FZ - 11, canada]].forEach(([x, z, g]) => {
    s.fill(x, 1, z, x, 12, z, 0x9e9e9e);
    s.props.push({ name: 'flag', grid: g, at: [x + 1, 7, z] });
  });
  // cactus by Mexico's flag, a red maple by Canada's
  const CACTUS = 0x2e7d32;
  const [cx, cz] = [FX - 9, FZ + 7];
  s.fill(cx, 1, cz, cx, 5, cz, CACTUS);
  s.fill(cx - 1, 3, cz, cx - 1, 4, cz, CACTUS);
  s.fill(cx + 1, 2, cz, cx + 1, 3, cz, CACTUS);
  s.set(cx, 6, cz, 0xec407a); // flower
  const [mx, mz] = [FX + 10, FZ - 6];
  s.fill(mx, 1, mz, mx, 3, mz, C.trunk);
  for (let dx = -2; dx <= 2; dx++)
    for (let dy = 0; dy <= 2; dy++)
      for (let dz = -2; dz <= 2; dz++)
        if (dx * dx + dy * dy * 2 + dz * dz <= 5 && r() > 0.1) s.set(mx + dx, 4 + dy, mz + dz, jitter(r() < 0.6 ? 0xd84315 : 0xf4511e, r, 0.08));
  // the plaza: three tables with friends eating tacos
  for (const [tx, tz] of [[FX - 3, FZ + 5], [FX + 3, FZ + 7], [FX + 8, FZ + 3]]) {
    s.fill(tx, 2, tz, tx + 1, 2, tz + 1, (x, y, z) => ((x + z) % 2 ? 0xec407a : 0xffee58)); // bright oilcloth
    s.set(tx, 1, tz, 0x8d6e63);
    s.set(tx, 3, tz, TORTILLA);
    person(s, tx - 1, tz);
    person(s, tx + 2, tz + 1);
  }

  // ---- your car, parked at the crossroads, snowboard on the roof
  const car = heroCar(new VoxelGrid(r));
  car.fill(-2, 4, 0, 1, 4, 0, (x) => (x === 0 ? 0x4fc3f7 : 0x263238)); // snowboard on the roof
  s.props.push({ name: 'car', grid: car, at: [-1, 0, 0] });

  return { base, s, props: s.props, mountain: [MX, MZ] };
}
