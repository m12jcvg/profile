// "Off the clock": one island about life outside work, split into four zones.
import * as THREE from 'three';
import { profile, about } from './jobs.js';
import { generateAbout, cloud, mulberry32 } from './world.js';
import { configureVoxels, toMesh, startAssembly, clock } from './voxels.js';
import { createStage } from './stage.js';
import { play, honk, blip, bindMuteButton } from './sound.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches;

configureVoxels({ snowy: false, reduceMotion }); // only the mountain is snowy, and it's built that way
const canvas = document.getElementById('scene');
const { scene, camera, sun, drawSky, setSize, render } = createStage(canvas, { small });
drawSky(0.2);
sun.color.set(0xfff0d6);
Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85 }); // both islands
sun.shadow.camera.updateProjectionMatrix();

// Where the camera goes for each zone, and where each zone's label floats.
const ZONES = {
  all: { focus: [21, 4, 0], zoom: 0.72 },
  mountain: { focus: [-14, 8, -11], zoom: 2.1, label: [-16, 20, -13] },
  home: { focus: [27, 3, -16], zoom: 1.55, label: [16, 11, -13] },
  beach: { focus: [-15, 2, 12], zoom: 2.4, label: [-16, 11, 12] },
  bbq: { focus: [16, 3, 12], zoom: 2.4, label: [16, 10, 12] },
  food: { focus: [62, 4, 1], zoom: 1.9, label: [59, 16, -8] },
};

// ---------- world ----------

const world = generateAbout();
const solid = (x, y, z) => world.base.has(x, y, z) || world.s.has(x, y, z);
const baseMesh = toMesh(world.base, { solid });
const sMesh = toMesh(world.s, { solid, animate: true });
scene.add(baseMesh, sMesh);
startAssembly(sMesh.userData.anim, performance.now());

// Screens glow: unlit materials whose colour we animate.
const glow = () => new THREE.MeshBasicMaterial({ vertexColors: true });
const props = world.props.map((p) => {
  const lit = ['tv', 'code', 'arcade'].includes(p.name);
  const mesh = p.grid ? toMesh(p.grid, { material: lit ? glow() : undefined }) : new THREE.Object3D();
  mesh.position.set(...p.at);
  Object.assign(mesh.userData, p, { home: mesh.position.clone(), pokeAt: -1e9, size: p.name === 'rider' ? 1.3 : 1 });
  scene.add(mesh);
  return mesh;
});
const prop = (name) => props.filter((m) => m.userData.name === name);
const [car] = prop('car');
const [tv] = prop('tv');
const [grill] = prop('smoke');
let channel = 0;
const tvLight = new THREE.PointLight(0xffffff, 14, 14, 1);
tvLight.position.set(11.5, 4, -18);
const lampLight = new THREE.PointLight(0xffb36b, 8, 10, 1);
lampLight.position.set(26, 5.5, -6);
scene.add(tvLight, lampLight);
const setChannel = () => {
  const c = tv.material.color.setHSL((performance.now() / 4000 + channel) % 1, 0.65, 0.62);
  tvLight.color.copy(c);
};

// Smoke from the grill (and a big burst when you click it).
const puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
const puffs = Array.from({ length: 24 }, () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), puffMat.clone());
  m.visible = false;
  scene.add(m);
  return m;
});
let nextPuff = 0;
function puff(now, spread = 0.4) {
  const m = puffs[nextPuff++ % puffs.length];
  m.position.copy(grill.userData.home).add(new THREE.Vector3((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread));
  m.userData.born = now;
  m.visible = true;
}

// Snow falling over the mountain only: winter and summer on one island.
const snow = !reduceMotion && (() => {
  const count = 260;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) pos.set([-29 + Math.random() * 26, Math.random() * 30, -23 + Math.random() * 20], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 3 * Math.min(devicePixelRatio, 2), sizeAttenuation: false, transparent: true, opacity: 0.9 }));
  pts.frustumCulled = false;
  pts.visible = false; // shown once the island has built
  scene.add(pts);
  return pts;
})();

const cloudRng = mulberry32(7);
const cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
const clouds = Array.from({ length: 5 }, () => {
  const m = toMesh(cloud(cloudRng), { shadows: false, material: cloudMat, solid: () => false });
  m.position.set(-80 + cloudRng() * 160, 26 + cloudRng() * 6, -70 + cloudRng() * 20);
  scene.add(m);
  return m;
});

// ---------- UI ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
document.getElementById('name').textContent = profile.name;
bindMuteButton(document.getElementById('mute'));

const card = document.getElementById('card');
const live = document.getElementById('live');
const chips = document.getElementById('zones');
chips.innerHTML =
  about.zones.map((z) => `<button class="chip" data-zone="${z.id}"><span aria-hidden="true">${z.icon}</span> ${esc(z.label)}</button>`).join('') +
  `<button class="chip" data-zone="all"><span aria-hidden="true">✦</span> Everything</button>`;
chips.addEventListener('click', (e) => {
  const b = e.target.closest('[data-zone]');
  if (b) select(b.dataset.zone);
});

const labelsEl = document.getElementById('labels');
const labels = about.zones.map((z) => {
  const el = document.createElement('button');
  el.className = 'label';
  el.textContent = `${z.icon} ${z.label}`;
  el.addEventListener('click', () => select(z.id));
  labelsEl.append(el);
  return { el, anchor: new THREE.Vector3(...ZONES[z.id].label), id: z.id };
});

let current = 'all';
function select(id) {
  current = id;
  const z = about.zones.find((x) => x.id === id);
  card.innerHTML = z
    ? `<div class="card-top"><span class="badge tag">${z.icon} ${esc(z.label)}</span></div><h2>${esc(z.title)}</h2><p class="summary">${esc(z.text)}</p>
       ${(z.links ?? []).map((l) => `<a class="more" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} →</a>`).join('')}`
    : `<div class="card-top"><span class="badge tag">✦ Everything</span></div><h2>${esc(about.title)}</h2><p class="summary">${esc(about.intro)}</p>
       <ul>${about.zones.map((x) => `<li>${x.icon} ${esc(x.title)}</li>`).join('')}</ul>`;
  card.classList.remove('swap');
  void card.offsetWidth;
  card.classList.add('swap');
  chips.querySelectorAll('[data-zone]').forEach((b) => b.classList.toggle('active', b.dataset.zone === id));
  live.textContent = z ? `${z.title}. ${z.text}` : about.title;
  history.replaceState(null, '', id === 'all' ? location.pathname : `#${id}`); // shareable: about.html#beach
}
addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.key === 'Escape') select('all');
  const order = ['all', ...about.zones.map((z) => z.id)];
  const i = order.indexOf(current);
  if (e.key === 'ArrowRight') select(order[(i + 1) % order.length]);
  if (e.key === 'ArrowLeft') select(order[(i + order.length - 1) % order.length]);
});

// ---------- clicking things ----------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pickables = [baseMesh, sMesh, ...props.filter((m) => m.isMesh)];
function pick(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(pickables, false)[0];
}
const zoneAt = ({ x, z }) => (x > 43 ? 'food' : x < -2 ? (z < -2 ? 'mountain' : z > 1 ? 'beach' : null) : x > 1 ? (z < -2 ? 'home' : z > 1 ? 'bbq' : null) : null);

canvas.addEventListener('click', (e) => {
  const hit = pick(e);
  if (!hit) return;
  const now = performance.now();
  const name = hit.object.userData.name;
  if (name) hit.object.userData.pokeAt = now;
  if (name === 'car') honk();
  else if (name === 'tv') {
    channel += 0.23; // channel surfing
    setChannel();
    blip();
  } else if (name === 'dog') play([[300, 0, 0.07], [300, 0.12, 0.07]], 'square', 0.06);
  else if (name === 'ball') play([[220, 0, 0.06]], 'sine', 0.1);
  else if (name === 'rider') play([[520, 0, 0.08], [780, 0.08, 0.12]], 'triangle', 0.06);
  else if (name === 'taco') play([[180, 0, 0.05], [160, 0.09, 0.05], [200, 0.18, 0.08]], 'square', 0.07); // chomp chomp
  else if (name === 'flag') play([[392, 0, 0.12], [523, 0.12, 0.2]], 'triangle', 0.05);
  else if (name === 'swimmer' || name === 'float') play([[300, 0, 0.05], [600, 0.04, 0.12]], 'sine', 0.08); // splash
  else if (name === 'arcade') {
    play([[523, 0, 0.06], [659, 0.06, 0.06], [784, 0.12, 0.06], [1047, 0.18, 0.12]], 'square', 0.05); // level up!
    const game = about.zones.find((z) => z.id === 'home').links?.[0];
    if (game) open(game.href, '_blank', 'noopener'); // right away, so popup blockers see the click
  }
  else if (name === 'crab') play([[1200, 0, 0.03], [1400, 0.05, 0.03], [1200, 0.1, 0.03]], 'square', 0.03);
  const zone = zoneAt(hit.point);
  // the grill: sizzle and a burst of smoke
  if (hit.point.distanceTo(grill.userData.home) < 3) {
    play(Array.from({ length: 8 }, (_, i) => [2000 + Math.random() * 2000, i * 0.03, 0.03]), 'sawtooth', 0.015);
    for (let i = 0; i < 10; i++) puff(now - i * 40, 1.6);
  }
  if (zone && zone !== current) select(zone);
});
let hover = null; // resolved once per frame
canvas.addEventListener('pointermove', (e) => (hover = e));

// ---------- layout ----------

function resize() {
  const w = innerWidth, h = innerHeight, aspect = w / h;
  setSize(w, h);
  const viewH = Math.max(70, 86 / aspect);
  const viewW = viewH * aspect;
  const by = aspect < 0.8 ? 0.08 : 0;
  const bx = aspect > 1.2 ? 0.08 : 0;
  camera.left = -viewW * (0.5 + bx);
  camera.right = viewW * (0.5 - bx);
  camera.top = viewH * (0.5 - by);
  camera.bottom = -viewH * (0.5 + by);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- loop ----------

const focus = new THREE.Vector3(...ZONES.all.focus);
const goal = new THREE.Vector3();
const projected = new THREE.Vector3();
let last = performance.now();
const ease = (t) => 1 - (1 - t) ** 3;
const bump = (now, at, ms, height) => Math.max(0, Math.sin(Math.min((now - at) / ms, 1) * Math.PI)) * height;

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock.value = now;

  const zone = ZONES[current];
  goal.set(...zone.focus);
  const k = 1 - Math.exp(-dt * 4);
  focus.lerp(goal, k);
  camera.zoom += (zone.zoom - camera.zoom) * k;
  camera.updateProjectionMatrix();

  if (hover) {
    canvas.style.cursor = pick(hover) ? 'pointer' : '';
    hover = null;
  }

  const builtFor = now - sMesh.userData.anim.firstStart - sMesh.userData.anim.duration;
  const built = builtFor > 0;
  const grow = reduceMotion ? 1 : ease(Math.min(Math.max(builtFor / 400, 0), 1)); // props pop in gently
  if (snow) snow.visible = built;
  if (built) setChannel();
  for (const m of props) {
    const d = m.userData;
    m.visible = built || d.name === 'smoke';
    if (!built) continue;
    if (m.isMesh) m.scale.setScalar(d.size * Math.max(grow, 0.001));
    if (reduceMotion) continue;
    const t = now / 1000;
    switch (d.name) {
      case 'rider': {
        // carve down the slope in a zigzag, then start again at the top
        const u = (t / 9 + d.phase) % 1;
        const f = u * (d.path.length - 1), i = Math.floor(f), a = d.path[i], b = d.path[Math.min(i + 1, d.path.length - 1)];
        m.position.set(a[0] + (b[0] - a[0]) * (f - i), a[1] + (b[1] - a[1]) * (f - i) + bump(now, d.pokeAt, 500, 2.5), a[2] + (b[2] - a[2]) * (f - i));
        m.rotation.y = Math.atan2(-(b[2] - a[2]), b[0] - a[0]) + (now - d.pokeAt < 500 ? ease((now - d.pokeAt) / 500) * Math.PI * 2 : 0);
        break;
      }
      case 'taco':
        m.rotation.y = t * 1.2 + (now - d.pokeAt < 600 ? ease((now - d.pokeAt) / 600) * Math.PI * 4 : 0);
        m.position.y = d.home.y + Math.sin(t * 2) * 0.3 + bump(now, d.pokeAt, 600, 2);
        break;
      case 'flag':
        m.rotation.y = Math.sin(t * 2 + d.home.x) * (now - d.pokeAt < 1500 ? 0.5 : 0.15);
        break;
      case 'swimmer':
        // lazy laps across the pool
        m.position.x = d.home.x + (Math.sin(t * 0.5) + 1) * 2.5;
        m.position.y = d.home.y + Math.sin(t * 4) * 0.15 + bump(now, d.pokeAt, 500, 1.5);
        break;
      case 'float':
        m.position.x = d.home.x + Math.sin(t * 0.3) * 1.5;
        m.position.z = d.home.z + Math.cos(t * 0.23) * 2;
        m.position.y = d.home.y + Math.sin(t * 1.7) * 0.12;
        m.rotation.y = t * 0.2;
        break;
      case 'chair': {
        // ride up the cable, then loop back to the bottom
        const u = (t / 14 + d.phase) % 1;
        const [a, b] = d.path;
        m.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
        break;
      }
      case 'arcade':
        // flashy attract mode: hard colour steps
        m.material.color.setHSL(Math.floor(t * 3) / 7 % 1, 0.8, 0.6);
        break;
      case 'code':
        m.material.color.setScalar(0.85 + Math.sin(t * 3) * 0.15);
        break;
      case 'wave':
        m.position.z = d.home.z + Math.sin(t * 1.4) * 0.9;
        break;
      case 'ball':
        m.position.y = d.home.y + Math.abs(Math.sin(t * 2.6)) * 1.2 + bump(now, d.pokeAt, 900, 6);
        m.position.x = d.home.x + Math.sin(t * 0.4) * 2;
        break;
      case 'crab': {
        const panic = now - d.pokeAt < 2000; // clicked: scuttle fast, but stay on the sand
        m.position.x = d.home.x + Math.sin(t * (panic ? 7 : 1.2)) * (panic ? 2.5 : 3);
        break;
      }
      case 'dog': {
        // laps around the patio, wide enough to clear the light posts, grill and cooler
        const a = t * 1.1;
        m.position.set(17 + Math.cos(a) * 9, d.home.y + Math.abs(Math.sin(t * 9)) * 0.25 + bump(now, d.pokeAt, 400, 1.5), 12 + Math.sin(a) * 7);
        m.rotation.y = -a - Math.PI / 2;
        break;
      }
      case 'car':
        m.position.y = bump(now, d.pokeAt, 350, 1.6);
        break;
    }
  }

  // grill smoke
  if (built && !reduceMotion && Math.random() < dt * 6) puff(now);
  for (const m of puffs) {
    if (!m.visible) continue;
    const age = (now - m.userData.born) / 1600;
    if (age >= 1) {
      m.visible = false;
      continue;
    }
    m.position.y += dt * 2.4;
    m.position.x += dt * 0.6;
    m.scale.setScalar(0.5 + age * 1.6);
    m.material.opacity = 0.7 * (1 - age);
  }

  if (snow) {
    const a = snow.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      let y = a.getY(i) - dt * 3.5;
      if (y < 0) y += 30;
      a.setY(i, y);
    }
    a.needsUpdate = true;
  }
  for (const c of clouds) {
    if (reduceMotion) break;
    c.position.x += dt * 0.8;
    if (c.position.x > 90) c.position.x = -90;
  }

  // Labels: all four in the overview, only the selected zone's when zoomed in.
  camera.position.copy(focus).add(new THREE.Vector3(100, 100, 100));
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  for (const l of labels) {
    projected.copy(l.anchor).project(camera);
    const show = built && (current === 'all' || current === l.id) && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
    l.el.classList.toggle('show', show);
    if (show) l.el.style.transform = `translate(${((projected.x + 1) / 2) * innerWidth}px, ${((1 - projected.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
  }

  render(focus);
  requestAnimationFrame(frame);
}

const fromHash = () => (location.hash.slice(1) in ZONES ? location.hash.slice(1) : 'all');
addEventListener('hashchange', () => select(fromHash()));
select(fromHash());
requestAnimationFrame(frame);
