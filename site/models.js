// Smooth, rounded models: the cartoon replacement for the voxel scenes. Positions use the
// same cell coordinates as world.js, so a model lines up with the roads, labels and
// walkers around it, and a scene here mirrors the layout of its voxel version.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32, hashString, islandWidth, ISLAND_D, ABOUT_W, ABOUT_D, ABOUT_CX } from './world.js';

const opts = { snowy: false, reduceMotion: false };
export function configureModels(o) {
  Object.assign(opts, o);
}

const C = {
  grass: 0x86c33a, sand: 0xd9a86c, rock: 0xa07d9c, rockDeep: 0x8f6b8c, snow: 0xf3f7fb,
  asphalt: 0x4f5b68, lot: 0x5c6670, sidewalk: 0xe8ecef, line: 0xffd54f, white: 0xffffff,
  glass: 0x7fd0f5, tyre: 0x263238, water: 0x4fc3f7, concrete: 0xc9ced3, metal: 0x9e9e9e,
  trunk: 0x7a5236, leaf: 0x5fae2e, leaf2: 0x7cb342, leaf3: 0x6cb836, parcel: 0xd2a165,
};
const SHIRTS = [0xef5350, 0x42a5f5, 0xffca28, 0x26a69a, 0xab47bc, 0xff7043, 0x5c6bc0, 0xeeeeee];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const CARS = [0x1e88e5, 0xfdd835, 0xeeeeee, 0x43a047, 0x8e24aa, 0x26a69a];
const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
const shade = (hex, r, amt) => new THREE.Color(hex).offsetHSL(0, 0, (r() - 0.5) * amt).getHex();

const materials = new Map();
const mat = (hex) => materials.get(hex) ?? materials.set(hex, new THREE.MeshLambertMaterial({ color: hex })).get(hex);
// Winter: anything facing the sky that would hold snow (grass, roofs) turns white.
const glows = new Map();
const glowMat = (hex) => glows.get(hex) ?? glows.set(hex, new THREE.MeshBasicMaterial({ color: hex })).get(hex);
const capped = (hex) => (opts.snowy ? new THREE.Color(hex).lerp(new THREE.Color(C.snow), 0.88).getHex() : hex);

// Geometries are shared between identical pieces (every crate, wheel and window band).
const geometries = new Map();
const geo = (key, make) => geometries.get(key) ?? geometries.set(key, make()).get(key);

// Shape helpers that add to `group`, shifted by (dx, dz) so a scene can be reused at an
// offset. `box` takes inclusive cell extents like VoxelGrid.fill; `block` takes a size
// and a centre, for pieces smaller than a cell.
function kit(group, dx = 0, dz = 0) {
  const put = (g, material, x, y, z) => {
    const m = new THREE.Mesh(g, material);
    m.position.set(x + dx, y, z + dz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const k = {
    box(x0, y0, z0, x1, y1, z1, hex, r = 0.35) {
      return k.block(x1 - x0 + 1, y1 - y0 + 1, z1 - z0 + 1, hex, r, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    },
    block(w, h, d, hex, r, x, y, z) {
      const radius = Math.max(Math.min(r, w / 2, h / 2, d / 2) - 0.001, 0.001);
      return put(geo(`box${w},${h},${d},${radius}`, () => new RoundedBoxGeometry(w, h, d, 3, radius)), mat(hex), x, y, z);
    },
    ball: (r, hex, x, y, z) => put(geo(`ball${r}`, () => new THREE.SphereGeometry(r, 20, 14)), mat(hex), x, y, z),
    // upright cylinder; axis 'x' or 'z' lays it down (wheels)
    cyl(r, h, hex, x, y, z, axis) {
      const m = put(geo(`cyl${r},${h}`, () => new THREE.CylinderGeometry(r, r, h, 18)), mat(hex), x, y, z);
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      if (axis === 'z') m.rotation.x = Math.PI / 2;
      return m;
    },
    // cone with its base at y (pine tiers, snow caps)
    cone(r, h, hex, x, y, z, segments = 16) {
      return put(geo(`cone${r},${h},${segments}`, () => new THREE.ConeGeometry(r, h, segments)), mat(hex), x, y + h / 2, z);
    },
    // thin cylinder from point a to point b (cables, wires)
    rod(a, b, r, hex) {
      const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
      const len = from.distanceTo(to);
      const m = put(geo(`cyl${r},${len.toFixed(2)}`, () => new THREE.CylinderGeometry(r, r, len, 8)), mat(hex), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
      return m;
    },
    // unlit ball that reads as a light (bulbs, embers)
    glow: (r, hex, x, y, z) => put(geo(`ball${r}`, () => new THREE.SphereGeometry(r, 20, 14)), glowMat(hex), x, y, z),
    // four-sided pointed spire with its base at y
    spire(r, h, hex, x, y, z) {
      const m = put(geo(`spire${r},${h}`, () => new THREE.ConeGeometry(r, h, 4)), mat(hex), x, y + h / 2, z);
      m.rotation.y = Math.PI / 4;
      return m;
    },
    capsule: (r, len, hex, x, y, z) => put(geo(`cap${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 6, 14)), mat(hex), x, y, z),
    mesh(g, material, x, y, z) {
      if (Array.isArray(g)) [g, material] = g; // a [geometry, material] pair, like bagSign()
      const m = put(g, material, x, y, z);
      if (material.transparent) m.castShadow = false;
      return m;
    },
    // a whole model (car, truck) placed as one piece
    add(obj, x, y, z, rotY = 0) {
      obj.position.set(x + dx, y, z + dz);
      obj.rotation.y = rotY;
      obj.traverse((m) => (m.castShadow = m.receiveShadow = true));
      group.add(obj);
      return obj;
    },
    shifted: (ox, oz) => kit(group, dx + ox, dz + oz),
  };
  return k;
}

// ---------- props ----------

// Trunk and a cluster of foliage balls, standing on the surface at y0.
function tree(k, x, z, r, y0 = 0.5) {
  const s = 0.85 + r() * 0.35;
  k.cyl(0.3, 2.4 * s, C.trunk, x, y0 + 1.2 * s, z);
  k.ball(1.3 * s, capped(C.leaf), x, y0 + 0.1 + 3 * s, z);
  k.ball(0.95 * s, capped(C.leaf2), x + 0.7 * s, y0 + 0.1 + 3.8 * s, z + 0.4 * s);
  k.ball(0.85 * s, capped(C.leaf3), x - 0.6 * s, y0 + 0.1 + 3.6 * s, z - 0.5 * s);
}

function bush(k, x, z, r, y0 = 0.5) {
  k.ball(0.7, capped(shade(C.leaf, r, 0.1)), x, y0 + 0.45, z);
  k.ball(0.5, capped(C.leaf2), x + 0.4, y0 + 0.55, z + 0.3);
}

// Standing on the cell below y0 (y0 = 2 sits them on a seat one cell up).
function person(k, x, z, r, shirt, y0 = 1) {
  k.capsule(0.42, 0.55, shirt ?? pick(SHIRTS, r), x, y0 + 0.25, z);
  k.ball(0.42, pick(SKIN, r), x, y0 + 1.25, z);
}

// Small square parcel with its bottom at y.
function crate(k, x, y, z, r, size = 0.9) {
  return k.block(size, size, size, shade(C.parcel, r, 0.12), 0.12, x, y + size / 2, z);
}

function lamp(k, x, z) {
  k.cyl(0.12, 3.2, 0x424242, x, 2.1, z);
  k.ball(0.35, 0xffe08a, x, 3.9, z);
}

function bench(k, x, z) {
  k.block(1.8, 0.25, 0.6, 0x8d6e63, 0.1, x + 0.5, 1, z);
  for (const bx of [x - 0.2, x + 1.2]) k.block(0.2, 0.5, 0.5, 0x5d4037, 0.05, bx, 0.7, z);
}

// Flat pad (lot, yard, terrace) over cells x0…x1, z0…z1, sitting on the grass.
function pad(k, x0, z0, x1, z1, hex, r = 0.2) {
  return k.block(x1 - x0 + 1, 0.2, z1 - z0 + 1, hex, r, (x0 + x1) / 2, 0.55, (z0 + z1) / 2);
}

// Checkered tiles, the kitchen-floor look, as one textured slab. `pattern` picks colour a
// or b per cell (planks, stripes); y and h place the slab (a table top, a raised deck).
function tiles(k, x0, z0, x1, z1, a, b, { y = 0.55, h = 0.2, pattern = (x, z) => (x + z) % 2 } = {}) {
  const w = x1 - x0 + 1, d = z1 - z0 + 1;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: d });
  const g = canvas.getContext('2d');
  for (let i = 0; i < w; i++)
    for (let j = 0; j < d; j++) {
      g.fillStyle = `#${new THREE.Color(Math.abs(pattern(x0 + i, z0 + j)) % 2 ? a : b).getHexString()}`;
      g.fillRect(i, j, 1, 1);
    }
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  const top = new THREE.MeshLambertMaterial({ map });
  const side = mat(b);
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z
  return k.mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side], (x0 + x1) / 2, y, (z0 + z1) / 2);
}

// Flat sign of a green shopping bag with a white S (a textured plane) for a facade.
function bagSign(size = 4.4) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = canvas.getContext('2d');
  const green = '#7ab55c';
  // handle, then the bag body: slightly wider at the bottom, rounded corners
  g.strokeStyle = green;
  g.lineWidth = 18;
  g.beginPath();
  g.arc(128, 78, 40, Math.PI, 0);
  g.stroke();
  g.fillStyle = green;
  g.beginPath();
  g.moveTo(58, 74);
  g.lineTo(198, 74);
  g.lineTo(214, 226);
  g.quadraticCurveTo(216, 240, 200, 240);
  g.lineTo(56, 240);
  g.quadraticCurveTo(40, 240, 42, 226);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = '900 140px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('S', 128, 166);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.3 });
  return [geo(`sign${size}`, () => new THREE.PlaneGeometry(size, size)), material];
}

// Low fence rail from (x0, z0) to (x1, z1), along x or z.
function fence(k, x0, z0, x1, z1, hex = 0x78909c) {
  k.block(Math.abs(x1 - x0) + 0.3, 0.7, Math.abs(z1 - z0) + 0.3, hex, 0.12, (x0 + x1) / 2, 0.95, (z0 + z1) / 2);
}

// Car `len` cells long: built along x (cells −2…1, z −1…0) with its nose towards −x.
function carModel(color, len = 4) {
  const g = new THREE.Group();
  const k = kit(g);
  const x0 = -2, x1 = x0 + len - 1;
  k.box(x0, 0.8, -1, x1, 1.9, 0, color, 0.45);
  k.box(x0 + 0.8, 1.8, -0.9, x1 - 0.6, 2.7, -0.1, color, 0.4);
  k.box(x0 + 0.65, 2, -0.95, x1 - 0.8, 2.5, -0.05, 0x9fd3f0, 0.2);
  for (const x of [x0 + 0.5, x1 - 0.5]) for (const z of [-1.55, 0.55]) k.cyl(0.45, 0.35, C.tyre, x, 0.6, z, 'z');
  for (const z of [-0.9, -0.1]) k.ball(0.2, 0xfff59d, x0 - 0.45, 1.4, z);
  return g;
}

// Parked car over cells x0…x0+1, z0…z0+3 (pointing along z).
function parkedCar(k, x0, z0, color) {
  k.add(carModel(color), x0 + 1, 0, z0 + 1, Math.PI / 2);
}

// Box truck over cells x…x+1, z…z+5 pointing +z (cab last); axis 'x' lays it along x from (x, z).
function truck(k, x, z, accent, axis = 'z') {
  const g = new THREE.Group();
  const t = kit(g);
  t.box(0, 1, 0, 1, 3.6, 3.6, C.white, 0.4);
  t.box(-0.05, 1.8, 2, 1.05, 2.4, 3.6, accent, 0.15);
  t.box(0, 1, 4, 1, 2.8, 5.4, accent, 0.45);
  t.box(0.1, 2.1, 5.3, 0.9, 2.6, 5.45, C.glass, 0.1);
  for (const wz of [1, 4.6]) for (const wx of [-0.55, 1.55]) t.cyl(0.55, 0.35, C.tyre, wx, 0.65, wz, 'x');
  if (axis === 'z') k.add(g, x, 0, z);
  else k.add(g, x, 0, z + 1, Math.PI / 2);
}

// Pitched roof over cells x0…x0+w−1, z0…z0+d−1 with its ridge along `ridge`, eaves at y.
function gableRoof(k, x0, z0, w, d, y, hex, ridge = 'x') {
  const [span, len] = ridge === 'x' ? [d, w] : [w, d];
  const half = (span + 1.2) / 2, rise = half * 0.85;
  const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rise)]);
  const g = geo(`gable${w},${d},${ridge}`, () => {
    const e = new THREE.ExtrudeGeometry(shape, { depth: len + 0.6, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 3 });
    e.translate(0, 0, -(len + 0.6) / 2);
    if (ridge === 'x') e.rotateY(Math.PI / 2);
    return e;
  });
  k.mesh(g, mat(capped(hex)), x0 + (w - 1) / 2, y, z0 + (d - 1) / 2);
  return y + rise;
}

// Rounded block building over cells x0…x0+w−1, z0…z0+d−1 with walls from y0 for h cells:
// ribbon windows every `floor` cells (alternating with `lit` if given), a roof slab that
// takes snow, an optional trim band and a door on the front. Returns the roof cell, like
// world.js building(), so the next storey starts at the result + 1.
function building(k, o) {
  const { x0, z0, w, d, h, y0 = 1, wall, glass = C.glass, lit, roof = 0xb9c4cc, trim, floor = 3, windows = true, door } = o;
  const cx = x0 + (w - 1) / 2, cz = z0 + (d - 1) / 2;
  const bottom = y0 - 0.5, top = y0 + h + 0.5;
  k.block(w, top - bottom, d, wall, 0.5, cx, (top + bottom) / 2, cz);
  if (windows)
    for (let f = y0, n = 0; f + floor - 2 <= y0 + h - 1; f += floor, n++) {
      const bh = (floor - 1) * 0.8, by = f - 0.5 + (floor - 1) / 2 + 0.1;
      const c = lit && n % 2 ? lit : glass;
      for (const z of [z0 - 0.54, z0 + d - 0.46]) k.block(w - 1.2, bh, 0.12, c, 0.05, cx, by, z);
      for (const x of [x0 - 0.54, x0 + w - 0.46]) k.block(0.12, bh, d - 1.2, c, 0.05, x, by, cz);
    }
  k.block(w - 0.9, 0.3, d - 0.9, capped(roof), 0.15, cx, top + 0.15, cz);
  if (trim) k.block(w + 0.15, 0.45, d + 0.15, trim, 0.22, cx, top - 0.15, cz);
  if (door) k.block(2, 2.2, 0.15, door, 0.08, x0 + Math.floor(w / 2) - 0.5, bottom + 1.1, z0 + d - 0.46);
  return y0 + h;
}

// ---------- island + road ----------

// Grass cushion over sandstone and rock tiers, stepping in underneath, centred on (ox, oz).
// `harbour` cuts the grass back to z > harbour and floods the strip behind it one level
// down; `grass: false` leaves the top for the caller to lay out.
function island(k, W, D = ISLAND_D, { harbour, ox = 0, oz = 0, grass = true } = {}) {
  const x0 = ox - W / 2, x1 = ox + W / 2 - 1, z0 = oz - D / 2, z1 = oz + D / 2 - 1;
  if (harbour === undefined) {
    if (grass) k.box(x0, -0.5, z0, x1, 0, z1, capped(C.grass), 0.6);
    k.box(x0 + 0.5, -2.5, z0 + 0.5, x1 - 0.5, -0.6, z1 - 0.5, C.sand, 0.7);
  } else {
    // concrete basin with its water one level below the quay
    const cx = (x0 + x1) / 2, hd = harbour - z0 + 1, hz = (z0 + harbour) / 2;
    k.box(x0, -0.5, harbour + 1, x1, 0, z1, capped(C.grass), 0.6);
    k.box(x0 + 0.5, -2.5, harbour + 1.5, x1 - 0.5, -0.6, z1 - 0.5, C.sand, 0.7);
    k.block(W, 1.6, hd, C.concrete, 0.4, cx, -1.5, hz);
    k.block(W - 1, 0.3, hd - 0.8, C.water, 0.1, cx, -0.65, hz + 0.2);
  }
  k.box(x0 + 2, -5.5, z0 + 2, x1 - 2, -2.6, z1 - 2, C.rock, 0.9);
  k.box(x0 + 5, -8, z0 + 5, x1 - 5, -5.6, z1 - 5, C.rockDeep, 1);
}

// Same footprint as world.js road(): sidewalks at z 5 and 11, asphalt 6–10, dashes on 8.
function road(k, x0, x1) {
  k.box(x0, 0, 5, x1, 0.25, 5, C.sidewalk, 0.15);
  k.box(x0, 0, 11, x1, 0.25, 11, C.sidewalk, 0.15);
  k.box(x0, -0.1, 6, x1, 0.1, 10, C.asphalt, 0.1);
  for (let x = Math.ceil(x0 / 6) * 6; x + 1 <= x1; x += 6) k.box(x, 0.1, 8, x + 1, 0.2, 8, C.line, 0.1);
}

// ---------- scenes ----------
// Each adds structures to `s` (dropped in by the build animation) and may add to `base`.
// Returns the label height.

const scenes = {
  // Small consultant: a house office next to the Raspberry Pi–automated parking lot.
  garage(s, base, accent, r, props) {
    building(s, { x0: -10, z0: -10, w: 8, d: 7, h: 4, wall: 0xf3e2c7, floor: 5, roof: 0xf3e2c7, door: accent });
    const top = gableRoof(s, -10, -10, 8, 7, 5.6, 0xc65d3b);
    // parking lot with bay lines
    pad(base, 0, -7, 10, 4, C.lot);
    for (const x of [0, 3, 6, 9]) base.block(0.25, 0.05, 4, C.white, 0.02, x, 0.67, -5.5);
    parkedCar(s, 1, -7, pick(CARS, r));
    parkedCar(s, 7, -7, pick(CARS, r));
    // barrier gate + the Pi box that runs it
    s.block(0.7, 2, 0.7, 0x212121, 0.15, 10, 1.5, 3);
    s.ball(0.3, 0xfdd835, 10, 2.8, 3);
    s.block(0.6, 0.8, 0.5, 0x2e7d32, 0.12, 10, 0.9, 2);
    const arm = new THREE.Group();
    const a = kit(arm);
    for (let x = -6; x <= -1; x++) a.block(1, 0.3, 0.3, x % 2 ? 0xe53935 : C.white, 0.12, x, 0, 0);
    props.push({ name: 'barrier', mesh: arm, at: [10, 3, 3] });
    tree(s, -3, -11, r); tree(s, -11, 1, r); tree(s, 9, -11, r);
    bush(s, -2, 2, r); bush(s, -1, 3, r);
    person(s, -5, 2, r); person(s, 6, 1, r);
    return top + 3;
  },

  // ERP + logistics: a warehouse with loading docks and delivery trucks.
  warehouse(s, base, accent, r) {
    const top = building(s, { x0: -12, z0: -11, w: 17, d: 10, h: 6, wall: 0xb0bec5, windows: false, roof: 0x90a4ae });
    s.block(17.3, 0.6, 0.2, accent, 0.1, -4, 6, -1.45);
    for (const dx of [-10, -6, -2]) s.block(3, 3, 0.15, 0x607d8b, 0.12, dx + 1, 2, -1.45);
    pad(base, -12, -1, 4, 4, C.concrete);
    truck(s, -10, -1, accent);
    truck(s, -6, -1, accent);
    building(s, { x0: 6, z0: -9, w: 6, d: 6, h: 4, wall: C.white, roof: 0x9e9e9e, door: accent });
    // pallets with boxes
    for (const [x, z] of [[-2, 1], [-1, 1], [-2, 2]]) {
      s.block(0.95, 0.25, 0.95, 0xa1887f, 0.05, x, 0.75, z);
      crate(s, x, 0.88, z, r, 0.8);
    }
    person(s, 0, 2, r); person(s, 8, 1, r);
    tree(s, 10, 2, r); tree(s, 7, -12, r);
    bush(s, 11, -4, r);
    return top + 4;
  },

  // Security research: a dark lab behind a fence, dish and antenna on the roof.
  lab(s, base, accent, r) {
    const top = building(s, { x0: -7, z0: -9, w: 10, d: 8, h: 5, wall: 0x37474f, glass: 0x263238, lit: accent, floor: 2, roof: 0x455a64, door: 0x212121 });
    // satellite dish
    s.cyl(0.15, 1.6, C.metal, -4, top + 1.3, -6);
    const dish = s.ball(1.1, C.white, -4, top + 2.3, -6);
    dish.scale.y = 0.35;
    dish.rotation.x = -0.5;
    // antenna
    s.cyl(0.1, 7, C.metal, 1, top + 4, -3);
    s.ball(0.3, 0xe53935, 1, top + 7.6, -3);
    // fence with a gate, and a camera on a post
    fence(s, -9, 3, -2, 3);
    fence(s, 1, 3, 8, 3);
    fence(s, -9, -11, -9, 3);
    fence(s, 8, -11, 8, 3);
    s.cyl(0.12, 2.6, 0x616161, -9, 1.8, 3);
    s.block(0.8, 0.45, 0.45, 0x212121, 0.12, -8.6, 3.1, 3);
    person(s, 2, 1, r, 0x263238);
    bush(s, -6, 0, r); bush(s, 4, 0, r);
    tree(s, 6, -11, r);
    return top + 9;
  },

  // Shopify's Ottawa office at 150 Elgin (Performance Court): a 21-storey glass tower on a
  // podium with a 7th-floor roof terrace, between the brick Grant House and the stone First
  // Baptist Church. Elgin Street runs along the front as a tiled plaza.
  campus(s, base, accent, r) {
    // podium, its glass lobby (the winter garden) and the terrace on top
    const podium = building(s, { x0: -5, z0: -11, w: 12, d: 10, h: 6, wall: 0x4f97b3, glass: 0xa6dcec, floor: 2, roof: C.grass, trim: 0xe3e8ea });
    s.block(10, 2.6, 0.3, 0xc4ecf6, 0.12, 0.5, 2.3, -1.5);
    const terrace = podium + 0.8;
    for (const [x, z] of [[-4, -2], [6, -2], [6, -10]]) tree(s, x, z, r, terrace);
    for (const [x, z] of [[-2, -2], [0, -2], [2, -2], [4, -2]]) bush(s, x, z, r, terrace);
    // tower: blue-green curtain wall, set back from the street, with a crown
    const top = building(s, { x0: -4, z0: -10, w: 10, d: 7, y0: podium + 1, h: 16, wall: 0x4f97b3, glass: 0xa6dcec, floor: 2, roof: 0xb0bec5, trim: 0xe3e8ea });
    s.block(6, 1.4, 3.5, 0xe3e8ea, 0.3, 0.5, top + 1.5, -6.5); // mechanical penthouse
    // the green shopping bag sign near the top, facing Elgin
    s.mesh(bagSign(), null, 0.5, top - 2.5, -3.3);
    // Grant House: red brick, white trim, steep roof
    building(s, { x0: -14, z0: -8, w: 6, d: 5, h: 4, wall: 0xa8432f, windows: false, roof: 0xa8432f, door: 0xf5f5f5 });
    gableRoof(s, -14, -8, 6, 5, 5.6, 0x4e4e4e);
    for (const x of [-13, -9.5]) for (const y of [2.2, 4.2]) {
      s.block(0.8, 1, 0.15, 0xf5f5f5, 0.1, x, y, -3.46);
      s.block(0.55, 0.75, 0.17, 0x3f5d8a, 0.08, x, y, -3.45);
    }
    // First Baptist Church: stone nave facing Elgin, a bell tower and spire on the corner
    const STONE = 0xb9ad98;
    building(s, { x0: 8, z0: -10, w: 6, d: 8, h: 5, wall: STONE, windows: false, roof: STONE });
    gableRoof(s, 8, -10, 6, 8, 6.6, 0x5d6470, 'z');
    for (const x of [10.5, 12.5]) s.block(0.6, 2.2, 0.15, 0x3f5d8a, 0.25, x, 3.3, -2.46);
    building(s, { x0: 8, z0: -4, w: 3, d: 3, h: 10, wall: STONE, windows: false, roof: STONE });
    s.block(0.6, 1.4, 0.15, 0x3f5d8a, 0.25, 9, 8.5, -1.46);
    s.spire(2.2, 6, 0x5d6470, 9, 11.8, -3);
    // Elgin Street plaza
    tiles(base, -15, 0, 14, 4, 0xd7ccc8, 0xece4de);
    for (const x of [-11, -2, 6, 11]) tree(s, x, 3, r);
    bench(s, -6, 4); bench(s, 3, 4);
    lamp(s, -14, 4); lamp(s, 13, 4);
    for (const [x, z] of [[-8, 1], [-4, 2], [1, 0], [4, 3], [9, 1]]) person(s, x, z, r);
    return top + 4;
  },

  // Freight: a container port with a ship, stacks and a gantry crane.
  port(s, base, accent, r, props) {
    pad(base, -15, -4, 14, 4, C.concrete, 0.1);
    // ship: hull, deck, containers and the bridge
    s.block(19, 1.4, 5, 0x8e2b2b, 0.7, -4, -0.6, -9);
    s.block(18.4, 0.5, 4.4, 0x37474f, 0.2, -4, 0.35, -9);
    for (let x = -11; x <= 1; x += 3)
      for (let z = -10; z <= -8; z++) {
        const hgt = 2 + Math.floor(r() * 2);
        for (let y = 2; y <= hgt; y++) s.block(2.8, 0.9, 0.9, pick(CARS, r), 0.15, x + 1, y - 0.9, z);
      }
    building(s, { x0: 3, z0: -10, w: 2, d: 3, h: 3, y0: 1.1, wall: C.white, glass: 0x90caf9, floor: 2, roof: 0x90caf9 });
    // container stacks on the quay
    for (let x = 4; x <= 12; x += 3)
      for (let z = -3; z <= 1; z += 2) {
        const hgt = 1 + Math.floor(r() * 3);
        for (let y = 1; y <= hgt; y++) s.block(2.8, 0.9, 1.8, shade(pick(CARS, r), r, 0.08), 0.15, x + 1, y + 0.05, z + 0.5);
      }
    // gantry crane spanning quay → ship
    for (const x of [-6, -2]) {
      for (const z of [-3, 2]) s.block(0.6, 12.2, 0.6, accent, 0.2, x, 6.6, z);
      s.block(0.6, 0.6, 17, accent, 0.2, x, 13, -4);
    }
    for (const z of [-3, 2]) s.block(4.6, 0.5, 0.5, accent, 0.2, -4, 13, z);
    const trolley = new THREE.Group();
    const t = kit(trolley);
    t.block(1.2, 0.5, 0.8, 0x424242, 0.15, 0, 0, 0);
    t.cyl(0.06, 3.2, 0x424242, 0, -1.8, 0);
    t.block(2.8, 0.9, 0.9, 0x1e88e5, 0.15, 0, -3.8, 0);
    props.push({ name: 'trolley', mesh: trolley, at: [-4, 12.5, -9] });
    truck(s, -12, -2, accent, 'x');
    person(s, 0, 3, r); person(s, 2, 0, r, 0xff9800);
    return 17;
  },

  // Fintech tower: glass tower on a podium with a roof garden, plus a fountain.
  tower(s, base, accent, r) {
    const podium = building(s, { x0: -11, z0: -11, w: 20, d: 14, h: 4, wall: 0x455a64, glass: 0x90caf9, floor: 5, roof: C.grass, door: accent });
    for (const [x, z] of [[-10, 1], [6, 1], [-10, -10], [7, -10]]) tree(s, x, z, r, podium + 0.8);
    const top = building(s, { x0: -8, z0: -9, w: 12, d: 10, y0: podium + 1, h: 21, wall: 0xcfd8dc, glass: 0x7fb3d5, roof: 0x90a4ae });
    building(s, { x0: -6, z0: -7, w: 8, d: 6, y0: top + 1, h: 3, wall: 0xcfd8dc, glass: 0x7fb3d5, floor: 4, roof: accent, trim: accent });
    s.cyl(0.12, 7, C.metal, -2, top + 8, -4);
    s.ball(0.3, 0xe53935, -2, top + 11.6, -4);
    // fountain: rim, water and a jet
    s.box(9, 0.5, -3, 13, 1.2, 1, C.concrete, 0.4);
    s.block(3.6, 0.2, 3.6, C.water, 0.1, 11, 1.25, -1);
    s.cyl(0.25, 2, 0xb3e5fc, 11, 2.2, -1);
    s.ball(0.45, 0xb3e5fc, 11, 3.2, -1);
    for (const [x, z] of [[-6, 4], [-1, 3], [3, 4], [10, 3]]) person(s, x, z, r);
    lamp(s, 8, 4); lamp(s, -12, 4);
    return top + 15;
  },

  // Grocery: a market with a striped awning, produce crates and carts.
  market(s, base, accent, r) {
    const top = building(s, { x0: -10, z0: -11, w: 13, d: 9, h: 5, wall: 0xfff3e0, floor: 6, roof: 0xa1887f, trim: 0xd7ccc8, door: accent });
    // striped awning sloping out over the crates
    for (let x = -10; x <= 2; x++) {
      const stripe = s.block(1, 0.2, 2.4, x % 2 ? accent : C.white, 0.08, x, 3.9, -1.6);
      stripe.rotation.x = 0.45;
    }
    const produce = [0xe53935, 0xfb8c00, 0x7cb342, 0xfdd835, 0x8e24aa, 0x43a047];
    [-9, -7, -5, -3, -1, 1].forEach((x, i) => {
      s.block(0.95, 0.7, 0.95, 0x8d6e63, 0.12, x, 0.85, 0);
      for (const [ox, oz] of [[-0.2, -0.2], [0.2, 0.15], [-0.15, 0.2], [0.2, -0.2]]) s.ball(0.25, produce[i], x + ox, 1.35, oz);
    });
    // shopping carts
    for (const x of [4, 6]) {
      s.block(0.9, 0.6, 1.3, 0x90a4ae, 0.12, x, 1.3, 1.5);
      for (const z of [1.1, 1.9]) s.ball(0.15, 0x37474f, x, 0.7, z);
    }
    // parking lot
    pad(base, 4, -10, 10, -3, C.lot);
    base.block(0.25, 0.05, 5, C.white, 0.02, 7, 0.67, -8);
    parkedCar(s, 5, -9, pick(CARS, r));
    parkedCar(s, 8, -9, accent);
    for (const [x, z] of [[-6, 2], [0, 3], [8, 2]]) person(s, x, z, r);
    tree(s, -11, 2, r); tree(s, 10, 3, r);
    return top + 5;
  },

  // Current job: a parcel sort hub with dock doors, a conveyor, parcel stacks and a flag.
  hub(s, base, accent, r, props) {
    const roof = capped(0xb9c4cc);
    base.box(-12, -0.1, -1, 3, 0.15, 4, C.concrete, 0.2); // yard
    s.box(-12, 0.5, -11, 3, 7, -2, 0xf4f1ec, 0.6);
    s.box(-11.4, 7, -10.4, 2.4, 7.6, -2.6, roof, 0.4);
    s.box(-12.2, 6.2, -2.3, 3.2, 6.8, -1.8, accent, 0.3);
    for (let x = -11; x <= 2; x += 2) s.box(x, 4.6, -1.9, x, 5.4, -1.8, C.glass, 0.15);
    for (const dx of [-10, -6]) s.box(dx, 0.5, -1.95, dx + 2, 3.5, -1.8, 0x6d8693, 0.2);
    // conveyor; its parcels are props so they can ride it
    s.box(-2.4, 0.3, -1, -1.6, 1, 3, 0x37474f, 0.25);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      crate(kit(g), 0, 0, 0, r, 0.7);
      props.push({ name: 'parcel', mesh: g, at: [-2, 1.5, -1 + i * 2] }); // resting on the belt (top at 1.5)
    }
    truck(s, -10, -1, accent);
    truck(s, -6, -1, accent);
    // office annex with the "you are here" flag
    s.box(6, 0.5, -11, 12, 6, -6, C.white, 0.6);
    s.box(6.6, 6, -10.4, 11.4, 6.5, -6.6, roof, 0.3);
    for (const x of [7, 11]) for (const y of [2.5, 4.5]) s.box(x - 0.4, y - 0.5, -5.95, x + 0.4, y + 0.5, -5.8, 0x6fd3c3, 0.15);
    s.box(8.4, 0.5, -5.95, 9.6, 2.8, -5.8, accent, 0.2);
    s.cyl(0.18, 6.5, C.metal, 9, 9.3, -8);
    s.box(9.2, 11, -8.1, 11.8, 12.4, -7.9, accent, 0.25);
    // parcel stacks
    for (let x = 6; x <= 11; x += 2)
      for (let z = -3; z <= 1; z += 2) {
        const h = 1 + Math.floor(r() * 3);
        for (let y = 0; y < h; y++) crate(s, x, 0.5 + y * 0.9, z, r);
      }
    for (const [x, z] of [[-1, 1], [1, 3], [8, 3]]) person(s, x, z, r, 0xff9800);
    tree(s, 12, 3, r);
    tree(s, -13, 3, r);
    return 15;
  },

  // Side work: the security lab on the left, the invoicing business on the right.
  sidework(s, base, accent, r, props) {
    const labTop = scenes.lab(s.shifted(-6, 0), base, accent, r, props);
    const top = building(s, { x0: 6, z0: -8, w: 8, d: 7, h: 5, wall: 0xfff8e1, glass: 0x80cbc4, roof: 0xbcaaa4, trim: 0xd7ccc8, door: 0x5c6bc0 });
    // stacks of invoices outside, and a server cabinet humming away
    for (const [x, z, h] of [[7, 1, 3], [9, 1, 2], [8, 2, 1]])
      for (let y = 0; y < h; y++) s.block(0.9, 0.9, 0.9, y % 2 ? 0xeceff1 : C.white, 0.1, x, 0.95 + y * 0.9, z);
    s.block(0.9, 2.8, 0.9, 0x37474f, 0.15, 12, 1.9, 0);
    s.ball(0.15, 0x69f0ae, 12, 2.2, 0.5);
    person(s, 10, 2, r);
    tree(s, 14, -11, r); bush(s, 5, 3, r);
    return Math.max(labTop, top + 6);
  },
};

// Pieces drop into place like the voxels do: hidden until their delay, then fall 12 units.
function assembly(group, r) {
  let duration = 0;
  for (const m of group.children) {
    m.userData.home = m.position.y;
    m.userData.delay = Math.max(m.position.y, 0) * 28 + r() * 350; // bottom first, with a little scatter
    duration = Math.max(duration, m.userData.delay + 500);
  }
  const anim = { start: null, firstStart: null, duration, uStart: { value: opts.reduceMotion ? -1e9 : 1e9 } };
  anim.update = (now) => {
    for (const m of group.children) {
      const t = Math.min(Math.max((now - anim.uStart.value - m.userData.delay) / 500, 0), 1);
      m.visible = t > 0;
      m.position.y = m.userData.home + (1 - (1 - (1 - t) ** 3)) * 12;
    }
  };
  anim.update(0);
  return anim;
}

// A job's island as rounded models (base = island and ground, s = everything that builds in).
export function modelJob(job, { withRoad = true } = {}) {
  const make = scenes[job.scene];
  if (!make) return null;
  const r = mulberry32(hashString(job.company ?? job.title));
  const W = islandWidth(job.scene);
  const base = new THREE.Group(), s = new THREE.Group();
  const kb = kit(base);
  island(kb, W, ISLAND_D, { harbour: job.scene === 'port' ? -5 : undefined });
  if (withRoad) road(kb, -W / 2, W / 2 - 1);
  const props = [];
  const labelY = make(kit(s), kb, job.accent ?? 0xff7043, r, props);
  s.userData.anim = assembly(s, r);
  return { base, s, W, labelY, props, anim: s.userData.anim };
}

// The player's car, nose towards +x, sitting where world.js heroCar would.
export function heroCarModel() {
  const g = new THREE.Group();
  const k = kit(g);
  const RED = 0xe53935;
  k.box(-3, 0.8, -1, 2, 2.2, 1, RED, 0.55);
  k.box(-2.2, 2, -0.9, 0.2, 3.1, 0.9, RED, 0.45);
  k.box(-2, 2.2, -0.95, 0.35, 2.9, 0.95, 0x9fd3f0, 0.3);
  for (const x of [-2, 1]) for (const z of [-1.1, 1.1]) k.cyl(0.55, 0.4, C.tyre, x, 0.75, z, 'z');
  for (const z of [-0.6, 0.6]) {
    k.ball(0.25, 0xfff59d, 2.45, 1.7, z);
    k.ball(0.2, 0xd32f2f, -3.45, 1.7, z);
  }
  return g;
}

// Bridge between islands: the same road on a slab, with low rails along both sidewalks.
export function bridgeModel(x0, x1) {
  const g = new THREE.Group();
  const k = kit(g);
  road(k, x0, x1);
  k.box(x0, -1.5, 5, x1, -0.6, 11, 0x90a4ae, 0.4);
  for (const z of [5, 11]) k.box(x0, 0.6, z - 0.2, x1, 0.9, z + 0.2, 0x78909c, 0.2);
  return g;
}

// Oncoming car for the westbound lane: occupies cells x −2…1, z −1…0, nose towards −x.
export const trafficCarModel = (color) => carModel(color);

// A walker standing on the cell at the origin.
export function personModel(shirt, skin) {
  const g = new THREE.Group();
  const k = kit(g);
  k.capsule(0.38, 0.5, shirt, 0, 1.2, 0);
  k.ball(0.38, skin, 0, 2.1, 0);
  return g;
}

// ---------- sky ----------

const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xa0a0a0, transparent: true, opacity: 0.92 });

// A few overlapping puffs with a flattish underside, centred on the origin.
export function cloudModel(r) {
  const g = new THREE.Group();
  const puffs = 3 + Math.floor(r() * 3);
  for (let i = 0; i < puffs; i++) {
    const R = 2 + r() * 1.6;
    const m = new THREE.Mesh(geo(`ball${R}`, () => new THREE.SphereGeometry(R, 20, 14)), cloudMat);
    m.position.set((i - (puffs - 1) / 2) * 3 + (r() - 0.5) * 2, R * 0.35, (r() - 0.5) * 3);
    m.scale.y = 0.65;
    g.add(m);
  }
  return g;
}

// A bird: two wings in a shallow V (main.js flaps it by squashing scale.y).
export function birdModel() {
  const g = new THREE.Group();
  const k = kit(g);
  for (const side of [-1, 1]) k.block(1.4, 0.25, 0.6, 0x37474f, 0.12, side * 0.6, 0.35, 0).rotation.z = side * 0.5;
  k.ball(0.3, 0x455a64, 0, 0.05, 0);
  return g;
}

// ---------- the "off the clock" island (about page) ----------
// Same layout as world.js generateAbout(): mountain (back-left), home and pool (back-right),
// beach (front-left), BBQ (front-right) around a crossroads, and the taco island to the
// east. Props keep the names about.js animates; their `at` is where each one starts.

// Striped canopy (beach and pool umbrellas): a shallow cone with alternating panels.
function canopy(k, radius, a, b, x, y, z) {
  const g = geo(`canopy${radius}`, () => {
    const c = new THREE.ConeGeometry(radius, radius * 0.35, 12, 1, true).toNonIndexed();
    const pos = c.attributes.position, col = [];
    const ca = new THREE.Color(a), cb = new THREE.Color(b);
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const panel = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 12);
      const cc = panel % 2 ? ca : cb;
      for (let v = 0; v < 3; v++) col.push(cc.r, cc.g, cc.b);
    }
    c.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return c;
  });
  return k.mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), x, y, z);
}

// Tiered pine with a snowy tip, standing on the surface at y0.
function pine(k, x, z, y0) {
  k.cyl(0.22, 1, C.trunk, x, y0 + 0.5, z);
  k.cone(1.5, 1.8, 0x2e6b3f, x, y0 + 0.8, z);
  k.cone(1.1, 1.6, 0x357a48, x, y0 + 1.9, z);
  k.cone(0.7, 1.3, 0x2e6b3f, x, y0 + 2.9, z);
  k.cone(0.35, 0.6, C.snow, x, y0 + 3.65, z);
}

// Palm: a trunk leaning towards +x, drooping fronds and two coconuts.
function palm(k, x, z, r) {
  const top = [x + 2, 8, z];
  for (let i = 0; i < 4; i++) {
    const a = [x + (2 * i) / 4, 0.5 + (7.5 * i) / 4, z], b = [x + (2 * (i + 1)) / 4, 0.5 + (7.5 * (i + 1)) / 4, z];
    k.rod(a, b, 0.32 - i * 0.03, shade(0x9c7a54, r, 0.1));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.4;
    const leaf = k.block(3, 0.15, 0.8, shade(0x4caf50, r, 0.12), 0.07, top[0] + Math.cos(a) * 1.3, top[1] - 0.3, top[2] + Math.sin(a) * 1.3);
    leaf.rotation.set(0, -a, -0.4);
  }
  k.ball(0.28, 0x6d4c41, top[0] + 0.3, top[1] - 0.45, top[2] + 0.2);
  k.ball(0.28, 0x6d4c41, top[0] - 0.2, top[1] - 0.5, top[2] - 0.25);
}

// A screen that glows: its own unlit material, so about.js can animate its colour.
function screen(w, h, map) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xffffff, map }));
}

function canvasTexture(w, h, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(canvas.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Flag on a 9×6 cloth, hinged at its left edge (the pole side) so it can wave.
function flagModel(draw) {
  const g = new THREE.PlaneGeometry(9, 6);
  g.translate(4, 2.5, 0);
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: canvasTexture(180, 120, draw), side: THREE.DoubleSide }));
}
const MEXICO = (g, w, h) => {
  [['#006847', 0], ['#ffffff', 1], ['#ce1126', 2]].forEach(([c, i]) => {
    g.fillStyle = c;
    g.fillRect((i * w) / 3, 0, w / 3 + 1, h);
  });
  g.fillStyle = '#8d6e63';
  g.beginPath();
  g.arc(w / 2, h / 2, h * 0.13, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#558b2f';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(w / 2, h / 2, h * 0.2, 0.3, Math.PI - 0.3);
  g.stroke();
};
const CANADA = (g, w, h) => {
  g.fillStyle = '#d52b1e';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffffff';
  g.fillRect(w / 4, 0, w / 2, h);
  g.fillStyle = '#d52b1e';
  const leaf = [[0, -1], [0.2, -0.6], [0.5, -0.75], [0.4, -0.3], [0.8, -0.35], [0.55, 0.05], [0.7, 0.2], [0.1, 0.2], [0.1, 0.6], [-0.1, 0.6], [-0.1, 0.2], [-0.7, 0.2], [-0.55, 0.05], [-0.8, -0.35], [-0.4, -0.3], [-0.5, -0.75], [-0.2, -0.6]];
  g.beginPath();
  leaf.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](w / 2 + x * h * 0.38, h / 2 + y * h * 0.38));
  g.fill();
};

// The snowy mountain: a smooth, slightly lumpy dome-topped peak over an ellipse, coloured
// grass → rock → snow with height. `surface(x, z)` gives its height for riders and trees.
function mountain(k, MX, MZ, RX, RZ, PEAK, r) {
  const bumps = Array.from({ length: 4 }, () => [r() * Math.PI * 2, 2 + Math.floor(r() * 3), 0.03 + r() * 0.04]);
  const wobble = (a) => 1 + bumps.reduce((sum, [ph, f, amp]) => sum + Math.sin(a * f + ph) * amp, 0);
  const H = (t) => (t >= 1 ? 0 : PEAK * (1 - t) ** 2 * (1 + 2 * t)); // round top, gentle foot
  const surface = (x, z) => {
    const dx = (x - MX) / RX, dz = (z - MZ) / RZ;
    return 0.5 + H(Math.hypot(dx, dz) / wobble(Math.atan2(dz, dx)));
  };
  const RINGS = 30, SEG = 64, pos = [], col = [], idx = [];
  const c = new THREE.Color(), snow = new THREE.Color(C.snow), rock = new THREE.Color(0x8f8a96), grass = new THREE.Color(C.grass);
  for (let i = 0; i <= RINGS; i++)
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2, t = (i / RINGS) * wobble(a);
      const x = MX + Math.cos(a) * RX * t, z = MZ + Math.sin(a) * RZ * t;
      const y = 0.5 + H(i / RINGS);
      const n = Math.sin(a * 7 + i) * 0.8 + (r() - 0.5);
      c.copy(y > 9.5 + n ? snow : y > 4.5 + n ? (r() < 0.25 ? snow : rock) : grass);
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
    }
  for (let i = 0; i < RINGS; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * SEG + j, b = i * SEG + ((j + 1) % SEG), d = a + SEG, e = b + SEG;
      idx.push(a, b, d, b, e, d); // counter-clockwise seen from outside, so normals face out
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0);
  return surface;
}

export function aboutModel() {
  const r = mulberry32(hashString('off the clock'));
  const base = new THREE.Group(), s = new THREE.Group();
  const b = kit(base), k = kit(s);
  const props = [];
  const prop = (name, mesh, at, extra) => props.push({ name, mesh, at, ...extra });

  // island: grass everywhere except the sea strip in front of the beach
  const x0 = ABOUT_CX - ABOUT_W / 2, x1 = ABOUT_CX + ABOUT_W / 2 - 1, z0 = -ABOUT_D / 2, z1 = ABOUT_D / 2 - 1;
  island(b, ABOUT_W, ABOUT_D, { ox: ABOUT_CX, grass: false });
  b.box(x0, -0.5, z0, x1, 0, 17, C.grass, 0.6);
  b.box(-3, -0.5, 18, x1, 0, z1, C.grass, 0.6);
  b.block(-3 - x0, 0.5, z1 - 17, 0x4fb3d9, 0.25, (x0 - 4) / 2, -0.15, (18 + z1) / 2);
  b.block(-3 - x0, 0.52, 1, 0x7fd6e8, 0.2, (x0 - 4) / 2, -0.13, 18);

  // crossroads
  pad(b, x0, -2, x1, 1, C.sidewalk, 0.15);
  pad(b, -2, z0, 1, z1, C.sidewalk, 0.15);

  // ---- mountain (snowboard + ski)
  const MX = -16, MZ = -13;
  const surface = mountain(k, MX, MZ, 12.5, 9.5, 16, r);
  for (let i = 0; i < 70; i++) {
    const x = -29 + r() * 26, z = -23 + r() * 20, y = surface(x, z);
    if (y >= 1.5 && y <= 5 && r() < 0.5) pine(k, x, z, y - 0.1);
  }
  // two riders carving down the camera-facing slope, in a zigzag
  const slope = (amp, turns) =>
    Array.from({ length: 80 }, (_, i) => {
      const t = i / 79, along = 1.5 + t * 11, side = Math.sin(t * Math.PI * turns) * amp;
      const x = MX + along * 0.71 + side * 0.71, z = MZ + along * 0.71 - side * 0.71;
      return [x, surface(x, z), z];
    });
  const rider = (board, jacket) => {
    const g = new THREE.Group();
    const rk = kit(g);
    if (board === 'snowboard') rk.block(2.4, 0.15, 0.6, 0x263238, 0.07, 0, 0.1, 0);
    else for (const z of [-0.25, 0.25]) rk.block(2.4, 0.1, 0.2, 0xfdd835, 0.05, 0, 0.08, z);
    rk.capsule(0.35, 0.5, jacket, 0, 0.85, 0);
    rk.ball(0.33, 0xf1c27d, 0, 1.6, 0);
    rk.ball(0.34, board === 'snowboard' ? 0x37474f : 0xe53935, 0, 1.75, 0).scale.y = 0.7;
    return g;
  };
  prop('rider', rider('snowboard', 0xff5a36), [0, 0, 0], { path: slope(3, 5), phase: 0 });
  prop('rider', rider('ski', 0x4fc3f7), [0, 0, 0], { path: slope(2, 7), phase: 0.5 });
  // chairlift up the front-left face: posts, a cable, and chairs riding it
  const lift = [[-25, -6], [-18, -12]].map(([x, z]) => [x, surface(x, z) + 6.5, z]);
  for (const [x, y, z] of lift) {
    const foot = surface(x, z);
    k.cyl(0.2, y - foot, 0x546e7a, x, (y + foot) / 2, z);
    k.block(1.4, 0.25, 0.3, 0x546e7a, 0.1, x, y, z);
  }
  k.rod(lift[0], lift[1], 0.06, 0x37474f);
  [0xffca28, 0x4fc3f7, 0xff5a36].forEach((c, i) => {
    const g = new THREE.Group();
    const ck = kit(g);
    ck.cyl(0.05, 1.4, 0x37474f, 0, -0.7, 0);
    ck.block(1.6, 0.25, 0.8, c, 0.1, 0, -1.5, 0);
    ck.block(1.6, 0.8, 0.2, c, 0.1, 0, -1.1, -0.35);
    prop('chair', g, lift[0], { path: lift, phase: i / 3 });
  });

  // ---- home (games + code): a cutaway dollhouse, open toward the camera
  const WALL = 0xefe4d3;
  tiles(b, 4, -22, 28, -4, 0xc8a27a, 0xbd976f, { pattern: (x) => x });
  k.box(4, 1, -22, 28, 7, -22, WALL, 0.3);
  k.box(4, 1, -21, 4, 7, -4, WALL, 0.3);
  k.block(5, 3, 0.12, 0x9fd3f0, 0.05, 19, 4, -21.45);
  k.block(0.12, 3, 4, 0x9fd3f0, 0.05, 4.55, 4, -8.5);
  // rug, TV wall, console, couch
  tiles(b, 9, -17, 15, -11, 0x7e57c2, 0x8e6fd8, { y: 0.7, h: 0.1 });
  k.block(8, 5, 0.3, 0x212121, 0.15, 11.5, 4, -21.2);
  const tv = screen(5.6, 2.8);
  prop('tv', tv, [11.5, 4, -20.95]);
  k.block(6, 0.9, 1.6, 0x5d4037, 0.2, 11.5, 0.95, -20.4);
  k.block(0.8, 0.3, 0.6, C.white, 0.1, 11, 1.55, -20);
  k.block(0.8, 0.3, 0.6, 0x37474f, 0.1, 12.2, 1.55, -20);
  k.box(9, 0.6, -13, 14, 1, -13, 0x5c6bc0, 0.35);
  k.box(9, 0.6, -12, 14, 2.2, -12, 0x3f51b5, 0.4);
  for (const x of [8, 15]) k.box(x, 0.6, -13, x, 1.8, -12, 0x3f51b5, 0.4);
  person(k, 10, -13, r, 0x26a69a, 2);
  person(k, 13, -13, r, 0xffca28, 2);
  // the cat, curled on the couch
  k.ball(0.45, 0xff9800, 12, 1.85, -13).scale.set(1.2, 0.8, 1);
  k.ball(0.3, 0xff9800, 12.45, 2.3, -13);
  for (const z of [-13.15, -12.85]) k.cone(0.1, 0.22, 0xff9800, 12.5, 2.5, z, 4);
  // coding desk on the left wall: monitor faces into the room
  k.box(5, 1.6, -19, 7, 2, -15, 0x6d4c41, 0.15);
  for (const z of [-19, -15]) k.cyl(0.12, 1.2, 0x4e342e, 7, 1.1, z);
  k.block(0.3, 1.7, 3.2, 0x212121, 0.15, 5.3, 3.4, -17);
  const code = screen(2.8, 1.4, canvasTexture(84, 42, (g) => {
    g.fillStyle = '#1e2430';
    g.fillRect(0, 0, 84, 42);
    ['#80cbc4', '#ffcc80', '#ce93d8', '#90caf9'].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(6 + (i % 2) * 8, 6 + i * 8, 30 + ((i * 17) % 34), 4);
    });
  }));
  code.rotation.y = Math.PI / 2;
  prop('code', code, [5.5, 3.4, -17]);
  k.block(1, 0.25, 1, 0x455a64, 0.1, 9, 1.4, -17);
  k.block(0.25, 1.6, 1, 0x455a64, 0.1, 9.6, 2.1, -17);
  person(k, 9, -17, r, 0x5c6bc0, 2);
  // arcade cabinet in the corner, someone mid-game, and a bean bag
  k.box(24, 0.6, -21, 25, 5, -20, 0x5e35b1, 0.3);
  k.box(24, 0.6, -19, 25, 2, -19, 0x5e35b1, 0.25);
  k.box(24, 2.6, -19, 25, 3, -19, 0x212121, 0.15);
  k.ball(0.18, 0xe53935, 24, 3.15, -18.8);
  k.ball(0.18, 0x1e88e5, 25, 3.15, -18.8);
  k.box(24, 5.6, -21, 25, 6.3, -19, 0xfdd835, 0.25);
  prop('arcade', screen(1.6, 1.4), [24.5, 4.4, -19.45]);
  person(k, 24, -16, r, 0xef5350);
  k.ball(1.3, 0xc62828, 20, 1.2, -13).scale.set(1, 0.6, 1);
  // bookshelf, plant, lamp
  k.box(5, 0.6, -8, 5, 5.5, -5, 0x6d4c41, 0.15);
  [1.4, 2.6, 3.8, 5].forEach((y, i) => {
    for (let z = -8; z <= -5; z++) k.block(0.3, 0.8, 0.8, [0xe57373, 0x64b5f6, 0xffd54f, 0x81c784][(z + i + 9) % 4], 0.08, 5.6, y, z);
  });
  k.cyl(0.4, 0.8, 0x8d6e63, 27, 1, -21);
  k.ball(0.75, C.leaf, 27, 2.1, -21);
  k.cyl(0.08, 4, 0x424242, 26, 2.5, -6);
  k.glow(0.4, 0xffe08a, 26, 4.8, -6);

  // ---- the pool at home: deck, diving board, loungers, a swimmer
  const DECK = [0xeceff1, 0xdfe3e6], deck = { y: 0.6, h: 0.3 };
  tiles(b, 30, -24, 41, -22, ...DECK, deck);
  tiles(b, 30, -9, 41, -6, ...DECK, deck);
  tiles(b, 30, -21, 31, -10, ...DECK, deck);
  tiles(b, 40, -21, 41, -10, ...DECK, deck);
  b.block(8, 0.3, 12, C.water, 0.1, 35.5, 0.5, -15.5);
  k.box(35, 0.8, -23, 36, 1, -21, C.white, 0.12);
  k.box(35, 0.8, -24, 36, 1.2, -24, 0x90a4ae, 0.15);
  for (const z of [-10.4, -9.6]) k.cyl(0.08, 1.4, 0xb0bec5, 39.6, 1.3, z);
  for (const x of [32, 35, 38]) {
    k.box(x, 0.8, -8, x + 1, 1.1, -8, C.white, 0.15);
    k.block(0.9, 0.9, 0.9, 0x4fc3f7, 0.15, x + 1.2, 1.5, -8).rotation.z = 0.5;
  }
  k.cyl(0.1, 4.4, C.white, 41, 2.9, -7);
  canopy(k, 2.2, 0x4fc3f7, C.white, 41, 5.1, -7);
  person(k, 36, -8, r, 0xffca28, 2);
  const swimmer = new THREE.Group();
  const sk = kit(swimmer);
  sk.ball(0.35, 0xf1c27d, 0, 0.2, 0);
  sk.capsule(0.3, 0.6, 0xef5350, 0, -0.1, -0.6).rotation.x = Math.PI / 2;
  prop('swimmer', swimmer, [34, 0.55, -15]);
  const ring = new THREE.Group();
  kit(ring).mesh(geo('ring', () => new THREE.TorusGeometry(0.8, 0.3, 10, 20)), mat(0xf06292), 0, 0, 0).rotation.x = Math.PI / 2;
  prop('float', ring, [37, 0.7, -13]);

  // ---- beach
  pad(b, x0 + 1, 3, -4, 17, 0xe9d6a4, 0.3);
  palm(k, -25, 6, r);
  palm(k, -9, 7, r);
  palm(k, -21, 13, r);
  k.cyl(0.12, 5, C.white, -14, 3, 10);
  canopy(k, 3.3, 0xff7043, C.white, -14, 5.9, 10);
  for (let z = 11; z <= 14; z++) {
    k.block(1, 0.08, 1, z % 2 ? 0x42a5f5 : C.white, 0.03, -17, 0.7, z);
    k.block(1, 0.08, 1, z % 2 ? 0xffca28 : 0xff7043, 0.03, -12, 0.7, z);
  }
  k.capsule(0.35, 0.8, 0xef5350, -12, 1.05, 12).rotation.x = Math.PI / 2; // someone sunbathing
  k.ball(0.35, 0xf1c27d, -12, 1.05, 13.2);
  k.box(-7, 0.6, 13, -6, 1.4, 14, 0xd9c28c, 0.2); // sandcastle
  k.cyl(0.4, 1.2, 0xd9c28c, -7, 2, 13);
  k.cone(0.45, 0.6, 0xe53935, -7, 2.6, 13);
  k.capsule(0.45, 3.6, 0xffb74d, -21.9, 3, 7).rotation.z = -0.35; // surfboard leaning on a palm
  const ball = new THREE.Group();
  const bk = kit(ball);
  bk.ball(0.9, C.white, 0, 0, 0);
  bk.mesh(geo('ballband', () => new THREE.SphereGeometry(0.92, 20, 6, 0, Math.PI * 2, Math.PI * 0.38, Math.PI * 0.24)), mat(0xe53935), 0, 0, 0);
  prop('ball', ball, [-10, 1.6, 9]);
  const foam = new THREE.Group();
  const fk = kit(foam);
  for (let x = 0; x <= 25; x++) if (r() < 0.5) fk.ball(0.35 + r() * 0.2, 0xf5fbff, x, 0, r() * 1.2).scale.y = 0.35;
  prop('wave', foam, [-29, 0.15, 18.3]);
  const crab = new THREE.Group();
  const crk = kit(crab);
  crk.ball(0.4, 0xe64a19, 0, 0.1, 0).scale.set(1.2, 0.6, 1);
  for (const x of [-0.5, 0.5]) crk.ball(0.18, 0xe64a19, x, 0.2, 0.4);
  prop('crab', crab, [-20, 0.85, 16]);

  // ---- BBQ with friends & family
  tiles(b, 10, 8, 22, 16, 0xd7ccc8, 0xcfc4bf);
  for (const x of [6.2, 7.8]) k.cyl(0.08, 1.3, 0x37474f, x, 1.15, 8.5);
  k.block(3, 0.9, 2, 0x263238, 0.35, 7, 2.1, 8.5);
  k.glow(0.3, 0xff7043, 6.4, 2.6, 8.8);
  k.glow(0.25, 0xffab40, 7.4, 2.6, 9);
  k.block(3, 0.2, 1.6, 0x263238, 0.08, 7, 3.1, 7.7).rotation.x = -0.9; // lid, propped open
  prop('smoke', null, [7, 3.5, 9]);
  person(k, 9, 10, r, C.white);
  // picnic table + benches, food, family
  tiles(k, 13, 11, 18, 12, 0xe53935, 0xffffff, { y: 2, h: 0.25 });
  for (const x of [13, 18]) k.box(x, 0.6, 11.3, x, 1.8, 11.7, 0x8d6e63, 0.1);
  for (const z of [10, 13]) k.box(13, 1, z, 18, 1.3, z, 0x8d6e63, 0.12);
  [[14, 11, 0xffffff], [15, 12, 0xe53935], [16, 11, 0x7cb342], [17, 12, 0xfdd835]].forEach(([x, z, c]) => k.ball(0.3, c, x, 2.35, z));
  person(k, 14, 10, r, 0xab47bc, 1.8);
  person(k, 17, 10, r, 0x42a5f5, 1.8);
  person(k, 15, 13, r, 0xef5350, 1.8);
  person(k, 18, 13, r, 0x26a69a, 1.8);
  k.capsule(0.3, 0.35, 0xffca28, 21, 1.1, 15); // a kid
  k.ball(0.3, 0xf1c27d, 21, 1.8, 15);
  // string lights: four posts, sagging wires with bulbs along them
  const BULBS = [0xffe08a, 0xff8a65, 0x81d4fa, 0xa5d6a7];
  for (const [x, z] of [[10, 8], [22, 8], [10, 16], [22, 16]]) {
    k.cyl(0.15, 6.5, 0x8d6e63, x, 3.75, z);
    k.glow(0.25, BULBS[(x + z) % 4], x, 7.1, z);
  }
  const strand = (from, to, n) => {
    const at = (t) => from.map((v, i) => v + (to[i] - v) * t - (i === 1 ? Math.sin(t * Math.PI) * 1.4 : 0));
    for (let i = 0; i < 8; i++) k.rod(at(i / 8), at((i + 1) / 8), 0.03, 0x37474f);
    for (let i = 1; i < n; i++) k.glow(0.2, BULBS[i % 4], ...at(i / n).map((v, j) => v - (j === 1 ? 0.2 : 0)));
  };
  strand([10, 6.8, 8], [22, 6.8, 8], 6);
  strand([10, 6.8, 16], [22, 6.8, 16], 6);
  strand([22, 6.8, 8], [22, 6.8, 16], 4);
  k.box(24, 0.6, 11, 25, 1.7, 12, 0x1e88e5, 0.25); // cooler
  k.box(24, 1.7, 11, 25, 2, 12, C.white, 0.2);
  for (const [x, z] of [[26, 5], [37, 8], [35, 21], [27, 20], [5, 21]]) tree(k, x, z, r);
  for (let x = 30; x <= 40; x += 2) bush(k, x, 24, r);
  for (const [x, z] of [[24, 18], [12, 20], [19, 21]]) bush(k, x, z, r);
  const dog = new THREE.Group();
  const dk = kit(dog);
  dk.capsule(0.32, 0.8, 0x8d6e63, 0, 0.3, 0).rotation.z = Math.PI / 2;
  dk.ball(0.32, 0x8d6e63, 0.75, 0.7, 0);
  dk.ball(0.12, 0x3e2723, 1.05, 0.65, 0);
  dk.cyl(0.07, 0.5, 0x6d4c41, -0.75, 0.6, 0).rotation.z = 0.6;
  prop('dog', dog, [16, 0.75, 18]);

  // ---- tacos, Mexico & Canada: its own island off the east path, joined by a bridge
  const FX = 59, FZ = 0;
  island(b, 28, 24, { ox: FX, oz: FZ });
  b.block(3, 0.4, 4, 0xa1887f, 0.1, 43, 0.3, -0.5);
  for (const z of [-2, 1]) k.box(42, 0.6, z, 44, 1.2, z, 0x8d6e63, 0.15);
  tiles(b, 45, -2, FX + 6, 1, 0xe8c9a0, 0xdcb78a);
  // taco truck at the back: yellow body, serving window facing the plaza, striped awning
  const TX = FX - 6, TZ = -10;
  k.box(TX, 1, TZ, TX + 5, 5, TZ + 3, 0xffb300, 0.6);
  k.box(TX + 6, 1, TZ, TX + 8, 4, TZ + 3, 0xffb300, 0.6);
  k.block(0.15, 1.2, 3, 0x9fd3f0, 0.08, TX + 8.55, 3.2, TZ + 1.5);
  k.block(4, 1.8, 0.15, 0x3e2723, 0.1, TX + 2.5, 3.5, TZ + 3.55);
  k.block(4, 0.3, 0.8, 0xbcaaa4, 0.1, TX + 2.5, 2.6, TZ + 4);
  for (let x = TX; x <= TX + 5; x++) k.block(1, 0.2, 1.6, x % 2 ? 0xe53935 : C.white, 0.08, x, 5.2, TZ + 4.1).rotation.x = 0.4;
  for (const x of [TX + 1, TX + 6]) for (const z of [TZ - 0.3, TZ + 3.3]) k.cyl(0.7, 0.4, C.tyre, x, 1, z, 'z');
  k.ball(0.3, 0xf6c453, TX + 2, 2.9, TZ + 4).scale.y = 0.6;
  person(k, TX + 3, TZ + 6, r, 0x42a5f5);
  person(k, TX + 1, TZ + 7, r, 0xab47bc);
  // the giant taco on the roof: a half-disc of tortilla with the fillings piled on top
  const taco = new THREE.Group();
  const tk = kit(taco);
  const shell = geo('taco', () => new THREE.CylinderGeometry(2, 2, 1.4, 24, 1, false, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2));
  tk.mesh(shell, mat(0xf6c453), 0, 2, 0);
  for (let x = -1.5; x <= 1.5; x += 0.5) {
    tk.ball(0.35, 0x7cb342, x, 2.15, -0.3);
    tk.ball(0.3, 0x795548, x + 0.2, 2.1, 0.2);
  }
  for (const x of [-1, 0, 1]) tk.ball(0.22, 0xe53935, x, 2.35, 0);
  prop('taco', taco, [TX + 3, 6.2, TZ + 1.5]);
  k.cyl(0.15, 1.2, 0x6d4c41, TX + 3, 6, TZ + 1.5);
  // papel picado strung behind the truck
  const PAPEL = [0xec407a, 0xffa726, 0xffee58, 0x66bb6a, 0x42a5f5, 0xab47bc];
  const [pa, pb, pz] = [FX - 12, FX + 6, FZ - 11];
  for (const x of [pa, pb]) k.cyl(0.15, 8, 0x8d6e63, x, 4.5, pz);
  const wire = (x) => 8.3 - Math.sin(((x - pa) / (pb - pa)) * Math.PI) * 1.2;
  for (let x = pa; x < pb; x++) k.rod([x, wire(x), pz], [x + 1, wire(x + 1), pz], 0.03, 0x5d4037);
  for (let x = pa + 1; x < pb; x++) k.block(0.7, 0.8, 0.06, PAPEL[(x - pa) % PAPEL.length], 0.03, x, wire(x) - 0.45, pz);
  // flags, apart: Mexico at the front-left corner, Canada at the back-right
  [[FX - 13, FZ + 9, MEXICO], [FX + 3, FZ - 11, CANADA]].forEach(([x, z, draw]) => {
    k.cyl(0.15, 12, C.metal, x, 6.5, z);
    k.ball(0.25, 0xfdd835, x, 12.6, z);
    prop('flag', flagModel(draw), [x + 0.2, 7, z]);
  });
  // cactus by Mexico's flag, a red maple by Canada's
  const CACTUS = 0x2e7d32, [cx, cz] = [FX - 9, FZ + 7];
  k.capsule(0.45, 4, CACTUS, cx, 3.1, cz);
  k.capsule(0.3, 1, CACTUS, cx - 0.9, 4, cz);
  k.capsule(0.3, 0.8, CACTUS, cx + 0.9, 3, cz);
  k.rod([cx - 0.9, 3.3, cz], [cx, 3.3, cz], 0.3, CACTUS);
  k.rod([cx + 0.9, 2.4, cz], [cx, 2.4, cz], 0.3, CACTUS);
  k.ball(0.3, 0xec407a, cx, 5.8, cz);
  const [mx, mz] = [FX + 10, FZ - 6];
  k.cyl(0.3, 3.4, C.trunk, mx, 2.2, mz);
  for (const [dx, dy, dz, rr] of [[0, 5, 0, 1.8], [1, 5.6, 0.6, 1.2], [-1, 5.4, -0.5, 1.2], [0.3, 6.4, -0.3, 1]]) k.ball(rr, shade(0xd84315, r, 0.1), mx + dx, dy, mz + dz);
  // the plaza: three tables with friends eating tacos
  for (const [tx, tz] of [[FX - 3, FZ + 5], [FX + 3, FZ + 7], [FX + 8, FZ + 3]]) {
    tiles(k, tx, tz, tx + 1, tz + 1, 0xec407a, 0xffee58, { y: 2, h: 0.2 });
    k.cyl(0.15, 1.4, 0x8d6e63, tx + 0.5, 1.2, tz + 0.5);
    k.ball(0.3, 0xf6c453, tx + 0.5, 2.3, tz + 0.5).scale.y = 0.6;
    person(k, tx - 1, tz, r);
    person(k, tx + 2, tz + 1, r);
  }

  // ---- your car, parked at the crossroads, snowboard on the roof
  const car = heroCarModel();
  const ck = kit(car);
  ck.block(3.6, 0.15, 0.8, 0x263238, 0.07, -0.9, 3.2, 0);
  ck.block(1, 0.17, 0.82, 0x4fc3f7, 0.07, -0.9, 3.2, 0);
  prop('car', car, [-1, 0, 0]);

  s.userData.anim = assembly(s, r);
  return { base, s, props, anim: s.userData.anim };
}
