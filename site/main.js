import * as THREE from 'three';
import { profile, jobs, side } from './jobs.js';
import { generateJob, bridge, car, cloud, heroCar, VoxelGrid, mulberry32, LANE_Z } from './world.js';
import { honk, blip, bindMuteButton } from './sound.js';
import { configureVoxels, toMesh, startAssembly, clock } from './voxels.js';
import { createStage, ISO_OFFSET } from './stage.js';

const SPACING = 44; // world units between island centres
const FOCUS_Y = 9;
const N = jobs.length;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 760px)').matches; // phones: lighter rendering
history.scrollRestoration = 'manual'; // deep links and the camera decide where we start
const season = new URLSearchParams(location.search).get('season');
const snowy = season ? season === 'winter' : [11, 0, 1].includes(new Date().getMonth()); // Dec–Feb in Ottawa

// ---------- stage ----------

configureVoxels({ snowy, reduceMotion });
const canvas = document.getElementById('scene');
const { renderer, scene, camera, hemi, sun, sunOffset: SUN_OFFSET, composer, tiltH, tiltV, drawSky, setSize, render } = createStage(canvas, { small });

// ---------- world ----------

const labelsEl = document.getElementById('labels');

const stops = jobs.map((job, i) => {
  const { base, s, W, labelY, props } = generateJob(job);
  const x = i * SPACING;
  const solid = (x, y, z) => base.has(x, y, z) || s.has(x, y, z);
  const baseMesh = toMesh(base, { solid });
  const sMesh = toMesh(s, { solid, animate: true });
  baseMesh.position.x = sMesh.position.x = x;
  baseMesh.userData.job = sMesh.userData.job = i;
  scene.add(baseMesh, sMesh);

  const label = document.createElement('button');
  label.className = 'label';
  label.textContent = job.company;
  label.addEventListener('click', () => scrollToJob(i));
  labelsEl.append(label);

  // Moving parts (barrier arm, crane trolley, parcels) live in their own small meshes.
  const parts = props.map(({ name, grid, at }) => {
    const mesh = toMesh(grid);
    mesh.position.set(x + at[0], at[1], at[2]);
    mesh.userData.home = mesh.position.clone();
    mesh.userData.name = name;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });

  return { job, x, W, labelY, baseMesh, sMesh, label, parts, anim: sMesh.userData.anim };
});

// The side-work island floats behind the road, next to the stop it's `near`.
const sideNear = Math.max(0, jobs.findIndex((j) => j.company === side?.near));
const sideStop = side && (() => {
  const { base, s, labelY } = generateJob(side, { withRoad: false });
  const pos = new THREE.Vector3(sideNear * SPACING - 14, 4, -33);
  const solid = (x, y, z) => base.has(x, y, z) || s.has(x, y, z);
  const baseMesh = toMesh(base, { solid });
  const sMesh = toMesh(s, { solid, animate: true });
  baseMesh.position.copy(pos);
  sMesh.position.copy(pos);
  baseMesh.userData.job = sMesh.userData.job = 'side';
  scene.add(baseMesh, sMesh);

  const label = document.createElement('button');
  label.className = 'label side';
  label.textContent = side.title;
  label.addEventListener('click', () => openSide());
  labelsEl.append(label);

  return { pos, labelY, baseMesh, sMesh, label, anim: sMesh.userData.anim };
})();

const pickables = [...stops, ...(sideStop ? [sideStop] : [])].flatMap((s) => [s.baseMesh, s.sMesh]);
// (the player car is added to pickables once it exists, so clicking it honks)

// Bridges between islands, plus a short road in and out.
const roads = new VoxelGrid(mulberry32(7));
for (let i = 0; i < N - 1; i++) bridge(roads, stops[i].x + stops[i].W / 2, stops[i + 1].x - stops[i + 1].W / 2 - 1);
bridge(roads, stops[0].x - stops[0].W / 2 - 8, stops[0].x - stops[0].W / 2 - 1);
bridge(roads, stops[N - 1].x + stops[N - 1].W / 2, stops[N - 1].x + stops[N - 1].W / 2 + 7);
scene.add(toMesh(roads));

// The player car: you, driving through your career.
const carGrid = heroCar(new VoxelGrid(mulberry32(1)));
const playerCar = toMesh(carGrid);
playerCar.position.set(0, 0, LANE_Z);
scene.add(playerCar);
playerCar.userData.job = 'car';
pickables.push(playerCar);

// Clouds drifting across. A cool emissive keeps them white instead of sun-tinted.
const cloudMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
const cloudRng = mulberry32(42);
const worldMin = -60, worldMax = (N - 1) * SPACING + 60;
const clouds = Array.from({ length: Math.ceil(N * 1.6) }, () => {
  const mesh = toMesh(cloud(cloudRng), { shadows: false, material: cloudMaterial, solid: () => false });
  mesh.position.set(
    worldMin + cloudRng() * (worldMax - worldMin),
    20 + Math.floor(cloudRng() * 6),
    -60 + cloudRng() * 20,
  );
  mesh.userData.speed = 0.6 + cloudRng() * 0.8;
  scene.add(mesh);
  return mesh;
});

// ---------- ambient life ----------
// Oncoming traffic, people strolling the sidewalks and a flock of birds.

const lifeRng = mulberry32(99);
const pickOne = (arr) => arr[Math.floor(lifeRng() * arr.length)];
const SHIRTS = [0xef5350, 0x42a5f5, 0xffca28, 0x26a69a, 0xab47bc, 0xff7043, 0x5c6bc0];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];

// Cars in the westbound lane (z 6–7), looping along the stretch of road that exists.
const roadMin = stops[0].x - stops[0].W / 2 - 6, roadMax = stops[N - 1].x + stops[N - 1].W / 2 + 5;
const traffic = Array.from({ length: Math.ceil(N * 1.3) }, () => {
  const g = new VoxelGrid(lifeRng);
  car(g, -2, -1, pickOne([0x1e88e5, 0xfdd835, 0xeeeeee, 0x43a047, 0x8e24aa, 0x26c6da]), 'x', 4);
  g.set(-2, 1, -1, 0xfff59d);
  g.set(-2, 1, 0, 0xfff59d);
  const m = toMesh(g);
  m.position.set(roadMin + lifeRng() * (roadMax - roadMin), 0, 7);
  m.userData.speed = 7 + lifeRng() * 4;
  scene.add(m);
  return m;
});

// Two people per island, pacing the sidewalks once the island has built.
const walkers = stops.flatMap((stop) =>
  [5, 11].map((z) => {
    const g = new VoxelGrid(lifeRng);
    g.set(0, 1, 0, pickOne(SHIRTS));
    g.set(0, 2, 0, pickOne(SKIN));
    const m = toMesh(g);
    const half = stop.W / 2 - 2;
    m.position.set(stop.x + (lifeRng() - 0.5) * half, 0, z);
    Object.assign(m.userData, { stop, min: stop.x - half, max: stop.x + half, dir: lifeRng() < 0.5 ? 1 : -1, speed: 1.2 + lifeRng(), phase: lifeRng() * 10, jumpAt: -1e9 });
    m.visible = false;
    scene.add(m);
    return m;
  }),
);

// Birds: a loose V that flaps (squashes) as it crosses the sky.
const birdGrid = new VoxelGrid(lifeRng);
birdGrid.set(0, 0, 0, 0x37474f);
birdGrid.set(-1, 1, 0, 0x455a64);
birdGrid.set(1, 1, 0, 0x455a64);
const birds = Array.from({ length: 5 }, (_, i) => {
  const m = toMesh(birdGrid, { shadows: false });
  m.scale.setScalar(0.45);
  m.userData.offset = new THREE.Vector3(-i * 2.2, (i % 2) * 0.8, (i % 2 ? 1 : -1) * i * 1.4);
  m.userData.phase = i * 0.7;
  scene.add(m);
  return m;
});
const flock = new THREE.Vector3(worldMin, 24, -14);

bindMuteButton(document.getElementById('mute'));

let hopAt = -1e9;
function honkAndHop(now) {
  honk();
  hopAt = now;
  for (const w of walkers) if (Math.abs(w.position.x - playerCar.position.x) < 18) w.userData.jumpAt = now + Math.random() * 150;
}

// Career as a day: fresh morning at the first job, golden hour at "Now".
const MORNING = { sun: new THREE.Color(0xfff1d6), sky: new THREE.Color(0xd8ecff) };
// Kept gentle: a strong low orange sun washes out snow and white walls.
const GOLDEN = { sun: new THREE.Color(snowy ? 0xffe0bd : 0xffcf9c), sky: new THREE.Color(0xdfe4f5) };
const SUN_MORNING = new THREE.Vector3(40, 80, 25), SUN_GOLDEN = new THREE.Vector3(62, 58, 12);
let dayT = -1;
function setTimeOfDay(t) {
  if (Math.abs(t - dayT) < 0.004) return;
  dayT = t;
  sun.color.copy(MORNING.sun).lerp(GOLDEN.sun, t);
  sun.intensity = 3.2 - t * 0.2;
  SUN_OFFSET.lerpVectors(SUN_MORNING, SUN_GOLDEN, t); // shadows lengthen over the career
  hemi.color.copy(MORNING.sky).lerp(GOLDEN.sky, t);
  drawSky(t);
}

// Exhaust: little puffs behind the car while it drives.
const puffMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
const puffs = Array.from({ length: 12 }, () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), puffMaterial.clone());
  m.visible = false;
  m.userData.born = -1e9;
  scene.add(m);
  return m;
});
let nextPuff = 0, lastPuffAt = 0;
function emitPuff(now) {
  const m = puffs[nextPuff++ % puffs.length];
  m.position.set(playerCar.position.x - playerCar.scale.x * 3.8, 1.6, LANE_Z + (Math.random() - 0.5));
  m.userData.born = now;
  m.visible = true;
}
function updatePuffs(now, dt) {
  for (const m of puffs) {
    if (!m.visible) continue;
    const age = (now - m.userData.born) / 900;
    if (age >= 1) { m.visible = false; continue; }
    m.position.y += dt * 2.2;
    m.scale.setScalar(0.6 + age * 1.2);
    m.material.opacity = 0.75 * (1 - age);
  }
}

// Easter egg: type "vroom" and the car does a spin.
let typed = '', spinAt = -1e9;
addEventListener('keydown', (e) => {
  if (e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-5);
  if (typed === 'vroom') {
    spinAt = performance.now();
    honkAndHop(spinAt);
  }
});

// ---------- layout ----------

function resize() {
  const w = innerWidth, h = innerHeight, aspect = w / h;
  setSize(w, h);
  const viewH = Math.max(74, 66 / aspect);
  const viewW = viewH * aspect;
  // Leave room for the job card: push the scene up on portrait, right on wide screens.
  const by = aspect < 0.8 ? 0.17 : 0;
  const bx = aspect > 1.2 ? 0.1 : 0;
  camera.left = -viewW * (0.5 + bx);
  camera.right = viewW * (0.5 - bx);
  camera.top = viewH * (0.5 - by);
  camera.bottom = -viewH * (0.5 + by);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- scroll → journey ----------

document.getElementById('scroll-space').style.height = `${N * 100}vh`;

const maxScroll = () => document.documentElement.scrollHeight - innerHeight;
const smoothstep = (t) => t * t * (3 - 2 * t);

// Raw scroll maps linearly to stops; reshape it so the camera dwells at each one.
function journey() {
  const max = maxScroll();
  const raw = max > 0 ? (scrollY / max) * (N - 1) : 0;
  const i = Math.floor(raw);
  const f = Math.min(Math.max((raw - i - 0.3) / 0.4, 0), 1);
  return Math.min(i + smoothstep(f), N - 1);
}

// Keyboard/stepper: repeated presses during a smooth scroll build on the pending target.
let heading = null, headingAt = 0;
function step(d) {
  const from = heading !== null && performance.now() - headingAt < 1200 ? heading : Math.round(journey());
  scrollToJob(Math.min(Math.max(from + d, 0), N - 1));
}

function scrollToJob(i, smooth = !reduceMotion) {
  heading = i;
  headingAt = performance.now();
  scrollTo({ top: (i / (N - 1)) * maxScroll(), behavior: smooth ? 'smooth' : 'auto' });
}

// Deep links: /#stripe jumps straight to that stop.
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Without a deep link, open on the current job: visitors scroll up to go back in time.
const jumpToHash = (smooth) => {
  const i = jobs.findIndex((j) => slug(j.company) === location.hash.slice(1));
  scrollToJob(i >= 0 ? i : N - 1, smooth);
};
jumpToHash(false);
const startScroll = scrollY; // the hint fades once the visitor moves from here
// Opened mid-career via a deep link: time runs both ways from here.
if (heading !== N - 1) {
  const arrow = document.querySelector('#hint span');
  arrow.textContent = '↕';
  arrow.nextSibling.textContent = ' Scroll through time · ';
}
addEventListener('hashchange', () => jumpToHash(!reduceMotion));

// ---------- UI ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

document.getElementById('name').textContent = profile.name;
document.getElementById('title').textContent = [profile.title, profile.location].filter(Boolean).join(' · ');
document.getElementById('links').innerHTML = profile.links
  .map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`)
  .join('');

const timeline = document.getElementById('timeline');
timeline.innerHTML = jobs
  .map((j, i) => `<li><button data-i="${i}" style="--accent:${hex(j.accent)}"><span class="dot"></span><span class="t-name">${esc(j.company)}</span><span class="t-years">${esc(j.years)}${j.tag ? ` · ${esc(j.tag.toLowerCase())}` : ''}</span></button></li>`)
  .join('');
if (side)
  timeline.insertAdjacentHTML('beforeend', `<li class="t-side"><button data-side style="--accent:${hex(side.accent)}"><span class="dot"></span><span class="t-name">${esc(side.title)}</span><span class="t-years">${esc(side.tag.toLowerCase())}</span></button></li>`);
timeline.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.side !== undefined) openSide();
  else scrollToJob(+b.dataset.i);
});

const card = document.getElementById('card');
const SHOWN = 3; // bullets visible before "Show all" — keeps the card skimmable

// Screen readers hear the stop once the visitor settles on it, not every stop scrolled past.
const live = document.getElementById('live');
let announceTimer;
function announce(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => (live.textContent = text), 700);
}
function renderCard(i) {
  const j = jobs[i];
  card.style.setProperty('--accent', hex(j.accent));
  card.innerHTML = `
    <div class="card-top"><span class="years">${esc(j.years)}</span>${j.current ? '<span class="badge">Now</span>' : ''}${j.tag ? `<span class="badge tag">${esc(j.tag)}</span>` : ''}<span class="count">${i + 1} / ${N}</span><span class="stepper"><button class="ghost" data-step="-1" aria-label="Previous stop">←</button><button class="ghost" data-step="1" aria-label="Next stop">→</button></span></div>
    <h2>${esc(j.company)}</h2>
    <p class="role">${esc(j.role)}</p>
    <p class="summary">${esc(j.summary)}</p>
    <ul>${j.highlights.map((h, k) => `<li${k >= SHOWN ? ' class="extra"' : ''}>${esc(h)}</li>`).join('')}</ul>
    ${j.highlights.length > SHOWN ? `<button class="ghost more-toggle" aria-expanded="false">Show all ${j.highlights.length}</button>` : ''}
    ${j.stack?.length ? `<div class="chips">${j.stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}`;
  card.querySelector('.more-toggle')?.addEventListener('click', (e) => {
    const open = card.classList.toggle('expanded');
    refreshPanels();
    e.target.setAttribute('aria-expanded', open);
    e.target.textContent = open ? 'Show less' : `Show all ${j.highlights.length}`;
  });
  card.classList.remove('expanded');
  announce(`${j.company}, ${j.role}, ${j.years}`);
  card.classList.remove('swap');
  void card.offsetWidth;
  card.classList.add('swap');
  timeline.querySelectorAll('button').forEach((b, k) => b.classList.toggle('active', k === i));
}

// Side island: opening it parks the camera over it until the visitor scrolls again.
let sideOpen = false, sideOpenedAt = 0;
function renderSide() {
  card.style.setProperty('--accent', hex(side.accent));
  card.innerHTML = `
    <div class="card-top"><span class="badge tag">${esc(side.tag)}</span><button class="ghost back">Back to the road</button></div>
    <h2>${esc(side.title)}</h2>
    <p class="summary">${esc(side.summary)}</p>
    ${side.sections.map((sec) => `
      <h3>${esc(sec.heading)}</h3>
      <ul>${sec.items.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
      ${sec.stack?.length ? `<div class="chips">${sec.stack.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${(sec.links ?? []).map((l) => `<a class="more" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} →</a>`).join('')}`).join('')}`;
  card.querySelector('.back').addEventListener('click', closeSide);
  card.classList.remove('swap');
  void card.offsetWidth;
  card.classList.add('swap');
  timeline.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.side !== undefined));
}
function openSide() {
  if (!sideStop) return;
  scrollToJob(sideNear, false);
  sideOpen = true;
  sideOpenedAt = scrollY;
  startAssembly(sideStop.anim, performance.now());
  renderSide();
}
function closeSide() {
  sideOpen = false;
  renderCard(active);
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sideOpen) closeSide();
  if (e.target.closest?.('dialog')) return;
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'h' || e.key === 'H') honkAndHop(performance.now());
});

card.addEventListener('click', (e) => {
  const b = e.target.closest('[data-step]');
  if (b) step(+b.dataset.step);
});

// Plain-text CV for recruiters, screen readers and anyone in a hurry.
const textCv = document.getElementById('text-cv');
textCv.querySelector('.text-body').innerHTML = `
  <h1>${esc(profile.name)}</h1><p>${esc(profile.title)}${profile.location ? ` · ${esc(profile.location)}` : ''}</p>
  ${[...jobs].reverse().map((j) => `
    <section><h2>${esc(j.company)} <small>${esc(j.years)}${j.tag ? ` · ${esc(j.tag.toLowerCase())}` : ''}</small></h2><p class="role">${esc(j.role)}</p>
    <ul>${j.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></section>`).join('')}
  ${side ? `<section><h2>${esc(side.title)}</h2>${side.sections.map((sec) => `
    <p class="role">${esc(sec.heading)}</p><ul>${sec.items.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>`).join('')}</section>` : ''}`;
document.getElementById('open-text').addEventListener('click', () => textCv.showModal());
textCv.querySelector('.close').addEventListener('click', () => textCv.close());

// Click/hover on islands.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function pick(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(pickables, false).find((h) => !h.object.userData.anim || h.object.userData.anim.start !== null || !h.object.material.defines);
  return hit?.object.userData.job;
}
canvas.addEventListener('click', (e) => {
  const i = pick(e);
  const now = performance.now();
  if (i === 'car') honkAndHop(now);
  else if (i === 'side') openSide();
  else if (i === active && !reduceMotion && now - stops[i].anim.start > stops[i].anim.duration) {
    // Already here: the buildings blink out and rebuild block by block.
    stops[i].anim.start = now;
    stops[i].anim.uStart.value = now;
    blip();
  } else if (i !== undefined) scrollToJob(i);
});
// Hover is resolved once per frame (not per mouse event); hovering the current
// stop's buildings makes them wobble, hinting that they can be clicked.
let hoverEvent = null;
canvas.addEventListener('pointermove', (e) => (hoverEvent = e));
function updateHover(now) {
  if (!hoverEvent) return;
  const i = pick(hoverEvent);
  hoverEvent = null;
  canvas.style.cursor = i !== undefined ? 'pointer' : '';
  const stop = stops[i];
  if (stop && i === active && !stop.hovered && !reduceMotion) stop.pokeAt = now;
  stops.forEach((s, k) => (s.hovered = k === i));
}

// ---------- loop ----------

// Position a building label at `projected`, hiding it if it would sit under a UI panel.
let panels = [];
function refreshPanels() {
  panels = [...document.querySelectorAll('.hud, #card, #timeline')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
}
new ResizeObserver(refreshPanels).observe(document.body);
for (const el of document.querySelectorAll('.hud, #card, #timeline')) new ResizeObserver(refreshPanels).observe(el);
function placeLabel(label, visible) {
  const x = ((projected.x + 1) / 2) * innerWidth, y = ((1 - projected.y) / 2) * innerHeight;
  const half = (label.halfWidth ||= label.offsetWidth / 2 || 60);
  if (visible) visible = !panels.some((p) => x + half > p.left && x - half < p.right && y > p.top && y - 30 < p.bottom);
  label.classList.toggle('show', visible);
  if (visible) label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
}

const hint = document.getElementById('hint');
const projected = new THREE.Vector3();
let focusX = journey() * SPACING, carX = focusX, active = -1, last = performance.now();
const focus = new THREE.Vector3(focusX, FOCUS_Y, 0);
const focusGoal = new THREE.Vector3();

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  clock.value = now;
  last = now;

  const p = journey();
  const goal = p * SPACING;
  focusX += (goal - focusX) * (1 - Math.exp(-dt * 5));
  const prevCarX = carX;
  carX += (goal - carX) * (1 - Math.exp(-dt * 4));

  if (sideOpen && Math.abs(scrollY - sideOpenedAt) > 40) closeSide();
  const idx = Math.round(p);
  if (idx !== active) {
    active = idx;
    if (!sideOpen) renderCard(idx);
  }
  hint.classList.toggle('hidden', Math.abs(scrollY - startScroll) > 40);

  stops.forEach((stop, i) => {
    if (Math.abs(p - i) < 1.4) startAssembly(stop.anim, now);
  });
  if (sideStop) {
    if (Math.abs(p - sideNear) < 1.2) startAssembly(sideStop.anim, now);
  }

  // camera + sun follow the focus point
  if (sideOpen) focusGoal.copy(sideStop.pos).add(new THREE.Vector3(0, FOCUS_Y - 2, 0));
  else focusGoal.set(focusX, FOCUS_Y, 0);
  focus.lerp(focusGoal, 1 - Math.exp(-dt * 5));
  camera.position.copy(focus).add(ISO_OFFSET); // labels below project with this frame's camera
  camera.lookAt(focus);

  // car: face the way it's driving, bounce a little while moving
  const v = (carX - prevCarX) / Math.max(dt, 1e-3);
  if (Math.abs(v) > 0.5) playerCar.scale.x = Math.sign(v);
  playerCar.position.x = carX;
  setTimeOfDay(Math.min(Math.max(p / (N - 1), 0), 1));
  if (Math.abs(v) > 2 && now - lastPuffAt > 90 && !reduceMotion) {
    emitPuff(now);
    lastPuffAt = now;
  }
  updatePuffs(now, dt);
  updateHover(now);
  for (const stop of stops) {
    // hover wobble
    const t = (now - (stop.pokeAt ?? -1e9)) / 1000;
    stop.sMesh.scale.y = t < 1 ? 1 + 0.06 * Math.exp(-t * 5) * Math.sin(t * 40) : 1;
    updateParts(stop, now);
  }
  if (reduceMotion) {
    finishFrame(now);
    return;
  }
  const spin = Math.min((now - spinAt) / 700, 1);
  playerCar.rotation.y = spin < 1 ? (1 - (1 - spin) ** 3) * Math.PI * 2 : 0;
  const hop = Math.max(0, Math.sin(Math.min((now - hopAt) / 350, 1) * Math.PI)) * 1.6;
  playerCar.position.y = hop + (Math.abs(v) > 0.5 ? Math.abs(Math.sin(now / 70)) * 0.15 : 0);

  for (const c of traffic) {
    c.position.x -= c.userData.speed * dt;
    if (c.position.x < roadMin) c.position.x = roadMax;
  }
  for (const w of walkers) {
    const d = w.userData;
    w.visible = d.stop.anim.firstStart !== null && now - d.stop.anim.firstStart > d.stop.anim.duration;
    if (!w.visible) continue;
    w.position.x += d.dir * d.speed * dt;
    if (w.position.x > d.max || w.position.x < d.min) d.dir *= -1;
    const jump = Math.max(0, Math.sin(Math.min((now - d.jumpAt) / 300, 1) * Math.PI)) * 1.2;
    w.position.y = jump + Math.abs(Math.sin(now / 160 + d.phase)) * 0.15;
  }
  flock.x += 5 * dt;
  if (flock.x > worldMax) flock.x = worldMin;
  for (const b of birds) {
    b.position.copy(flock).add(b.userData.offset);
    b.position.y += Math.sin(now / 900 + b.userData.phase) * 0.6;
    b.scale.y = 0.45 * (0.55 + 0.45 * Math.abs(Math.sin(now / 110 + b.userData.phase)));
  }

  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > worldMax) c.position.x = worldMin;
  }
  updateSnow(dt);
  finishFrame(now);
}

// Labels, tilt-shift focus and the actual render; shared by the reduced-motion path.
function finishFrame() {
  // HTML labels track their building tops
  for (const stop of stops) {
    projected.set(stop.x, stop.labelY, -4).project(camera);
    placeLabel(stop.label, stop.anim.start !== null && Math.abs(projected.x) < 1.1 && projected.y < 1);
  }

  if (sideStop) {
    projected.copy(sideStop.pos).add(new THREE.Vector3(0, sideStop.labelY, -4)).project(camera);
    placeLabel(sideStop.label, sideStop.anim.start !== null && Math.abs(projected.x) < 1.1 && projected.y < 1 && projected.y > -1);
  }

  render(focus);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Each island's signature moving part, tied to the job.
function updateParts(stop, now) {
  const built = stop.anim.firstStart !== null && now - stop.anim.firstStart > stop.anim.duration;
  for (const m of stop.parts) {
    m.visible = built;
    if (!built) continue;
    const home = m.userData.home;
    if (m.userData.name === 'barrier') {
      // ASCOMSA: the Raspberry Pi parking gate lifts as your car pulls up
      const near = Math.abs(playerCar.position.x - stop.x) < 14;
      const target = near ? -Math.PI / 2.4 : 0;
      m.rotation.z += (target - m.rotation.z) * 0.08;
    } else if (m.userData.name === 'trolley') {
      // Flexport: the crane trolley shuttles a container from ship to quay
      const t = (Math.sin(now / 1800) + 1) / 2;
      m.position.z = home.z + t * 11;
    } else if (m.userData.name === 'parcel') {
      // Parsel: parcels ride the conveyor out of the hub
      const k = (home.z + 1) / 2; // parcels start 2 apart: k = 0, 1, 2
      m.position.z = -1 + ((now / 900 + k) % 3) * (4 / 3); // loop along the belt, z −1 → 3
    }
  }
}

// Winter: light snowfall around the camera (Dec–Feb, or ?season=winter).
const snow = snowy && !reduceMotion && (() => {
  const count = small ? 250 : 500;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 120;
    pos[i * 3 + 1] = Math.random() * 60 - 10;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: small ? 2.5 : 3, sizeAttenuation: false, transparent: true, opacity: 0.85 }));
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
})();
function updateSnow(dt) {
  if (!snow) return;
  snow.position.set(focus.x, 0, focus.z);
  const a = snow.geometry.attributes.position;
  for (let i = 0; i < a.count; i++) {
    let y = a.getY(i) - dt * 4;
    if (y < -10) y += 60;
    a.setY(i, y);
    a.setX(i, a.getX(i) + Math.sin((y + i) * 0.3) * dt * 0.6);
  }
  a.needsUpdate = true;
}

// ?debug exposes internals for profiling from the console.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { cv: { renderer, composer, scene, sun, tiltH, tiltV } });
