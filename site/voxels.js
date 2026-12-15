// Turns VoxelGrids into meshes. Shared by the career page and the about page.
import * as THREE from 'three';
import { mulberry32 } from './world.js';

// Page-level switches: snow caps on sky-facing faces, and reduced motion.
const opts = { snowy: false, reduceMotion: false };
export function configureVoxels(o) {
  Object.assign(opts, o);
}
const SNOW = new THREE.Color(0xf3f7fb);
// Cartoon look: colours a notch more saturated than the palette, lighter AO, and a bright
// rim on every outer edge so blocks read as rounded toy pieces rather than sharp cubes.
const SATURATION = 1.3;

// Each grid becomes one merged mesh holding only the faces you can see. Every face
// corner gets baked ambient occlusion (darker where blocks meet, like Minecraft's
// smooth lighting), and the build-up animation runs in the vertex shader.

// For each face: normal axis, sign, and the two in-plane axes (u × v = normal).
const FACES = [
  [0, 1, 1, 2], [0, -1, 1, 2],
  [1, 1, 2, 0], [1, -1, 2, 0],
  [2, 1, 0, 1], [2, -1, 0, 1],
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const AO = [0.55, 0.72, 0.87, 1]; // brightness by number of open neighbours
const color = new THREE.Color();
const snowCap = new THREE.Color();
const hsl = {};

// `solid` answers occupancy for AO, so blocks from other grids (e.g. a building
// standing on its island) still darken the corners they touch.
export function buildGeometry(grid, solid = (x, y, z) => grid.has(x, y, z), delays) {
  const pos = [], nrm = [], col = [], ctr = [], dly = [], uvs = [], edg = [], idx = [];
  const p = [0, 0, 0], q = [0, 0, 0];
  grid.visible().forEach((v, vi) => {
    const c = [v.x, v.y, v.z];
    const delay = delays ? delays(v, vi) : 0; // one delay per voxel, so it falls as a solid block
    color.setHex(v.color).getHSL(hsl);
    color.setHSL(hsl.h, Math.min(1, hsl.s * SATURATION), hsl.l);
    for (const [axis, sign, ua, va] of FACES) {
      p[0] = v.x; p[1] = v.y; p[2] = v.z;
      p[axis] += sign;
      if (grid.has(p[0], p[1], p[2])) continue; // face hidden by a neighbour
      const base = pos.length / 3;
      const ao = CORNERS.map(([du, dv]) => {
        q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
        q[ua] += du;
        const s1 = solid(q[0], q[1], q[2]);
        q[va] += dv;
        const corner = solid(q[0], q[1], q[2]);
        q[ua] -= du;
        const s2 = solid(q[0], q[1], q[2]);
        return s1 && s2 ? 0 : 3 - (s1 + s2 + corner);
      });
      // Rim flags for the -u, +u, -v, +v edges: an edge is convex when nothing continues
      // the face in that direction, neither level with it nor stepping up over it.
      const rim = [[ua, -1], [ua, 1], [va, -1], [va, 1]].map(([a, d]) => {
        q[0] = v.x; q[1] = v.y; q[2] = v.z;
        q[a] += d;
        if (solid(q[0], q[1], q[2])) return 0;
        q[axis] += sign;
        return solid(q[0], q[1], q[2]) ? 0 : 1;
      });
      CORNERS.forEach(([du, dv], k) => {
        const vert = [...c];
        vert[axis] += sign * 0.5;
        vert[ua] += du * 0.5;
        vert[va] += dv * 0.5;
        pos.push(...vert);
        const n = [0, 0, 0];
        n[axis] = sign;
        nrm.push(...n);
        const f = AO[ao[k]];
        // Winter: anything facing the sky gets a snow cap (roads and water are kept clear).
        const tint = opts.snowy && axis === 1 && sign > 0 && !v.noSnow ? snowCap.copy(color).lerp(SNOW, 0.88) : color;
        col.push(tint.r * f, tint.g * f, tint.b * f);
        ctr.push(...c);
        dly.push(delay);
        uvs.push((du + 1) / 2, (dv + 1) / 2);
        edg.push(...rim);
      });
      // Split the quad along the brighter diagonal so AO interpolates smoothly.
      const tri = ao[0] + ao[2] >= ao[1] + ao[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
      const t = sign > 0 ? tri : [tri[0], tri[2], tri[1], tri[3], tri[5], tri[4]];
      idx.push(...t.map((k) => base + k));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aCenter', new THREE.Float32BufferAttribute(ctr, 3));
  g.setAttribute('aDelay', new THREE.Float32BufferAttribute(dly, 1));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aRim', new THREE.Float32BufferAttribute(edg, 4));
  g.setIndex(idx);
  return g;
}

// Voxels drop into place: hidden until their delay, then fall 12 units and settle.
export const clock = { value: 0 };
const ANIM_GLSL = `
  #ifdef VOXEL_ANIM
    float t = clamp((uTime - uStart - aDelay) / 500.0, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - t, 3.0);
    transformed = t <= 0.0 ? aCenter : transformed + vec3(0.0, (1.0 - e) * 12.0, 0.0);
  #endif`;
function injectAnim(shader, uniforms) {
  shader.uniforms.uTime = clock;
  shader.uniforms.uStart = uniforms.uStart;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aCenter;\nattribute float aDelay;\nuniform float uTime;\nuniform float uStart;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>${ANIM_GLSL}`);
}

// Lights up a thin band along each convex edge, like light catching a rounded corner.
function injectRim(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nattribute vec4 aRim;\nvarying vec2 vFace;\nvarying vec4 vRim;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;\nvRim = aRim;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vFace;\nvarying vec4 vRim;')
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec4 dist = mix(vec4(1.0), vec4(vFace.x, 1.0 - vFace.x, vFace.y, 1.0 - vFace.y), vRim);
      float rim = 1.0 - smoothstep(0.03, 0.2, min(min(dist.x, dist.y), min(dist.z, dist.w)));
      diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.35 + 0.08, 1.0), rim * 0.7);`,
    );
}

export const staticMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
staticMaterial.onBeforeCompile = injectRim;

export function toMesh(grid, { shadows = true, solid, animate = false, material = staticMaterial } = {}) {
  const r = mulberry32(grid.cells.size);
  let maxDelay = 0;
  const delays = animate
    ? (v) => {
        const d = v.y * 28 + r() * 350; // bottom rows first, with a little scatter
        maxDelay = Math.max(maxDelay, d);
        return d;
      }
    : null;
  const geometry = buildGeometry(grid, solid, delays);
  // builtAt: when it first finished building (people only appear after that)
  const anim = { start: null, firstStart: null, duration: maxDelay + 500, uStart: { value: opts.reduceMotion ? -1e9 : 1e9 } };
  const mesh = new THREE.Mesh(geometry, material);
  if (animate) {
    // Each animated mesh gets its own materials so it can have its own start time;
    // the depth material repeats the animation so shadows follow the falling blocks.
    const animated = (m, key, rim) => {
      m.defines = { VOXEL_ANIM: '' };
      m.onBeforeCompile = (sh) => {
        injectAnim(sh, anim);
        if (rim) injectRim(sh);
      };
      m.customProgramCacheKey = () => key;
      return m;
    };
    mesh.material = animated(new THREE.MeshLambertMaterial({ vertexColors: true }), 'voxel-anim', true);
    mesh.customDepthMaterial = animated(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'voxel-anim-depth');
  }
  mesh.castShadow = mesh.receiveShadow = shadows;
  mesh.userData.anim = anim;
  return mesh;
}

// Start a mesh's build-up animation (once).
export function startAssembly(anim, now) {
  if (anim.start !== null) return;
  anim.start = anim.firstStart = now;
  if (!opts.reduceMotion) anim.uStart.value = now;
}
