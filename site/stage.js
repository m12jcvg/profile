// Renderer, sky, camera, lights and tilt-shift. Shared by both pages.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';

const TILT_BLUR = 1.2; // light: the cartoon look wants crisp edges more than a strong miniature effect
export const SUN = 3.6;
// Cartoon-kitchen camera: tilted down steeply (pitch) and turned to the corner (yaw)
// so building fronts and sides both show, with a long lens (fov) for a touch of perspective.
// `scale` widens (>1) or tightens (<1) every page's framing. ?cam shows sliders for all four.
export const VIEW = { pitch: 35, yaw: 45, fov: 38, scale: 1 };

const mix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

export function createStage(canvas, { small }) {
  // No antialias here: the composer renders into its own multisampled target.
  const renderer = new THREE.WebGLRenderer({ canvas });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // crisp cartoon shadows, slightly softened by radius
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();

  // Sky: a soft vertical gradient; t moves it from morning (0) to golden hour (1).
  const skyCanvas = Object.assign(document.createElement('canvas'), { width: 2, height: 256 });
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTexture;
  function drawSky(t) {
    const g = skyCanvas.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, mix('#8fd0f2', '#93b8ea', t));
    grad.addColorStop(0.8, mix('#eef3ee', '#f6e6d6', t));
    grad.addColorStop(1, mix('#eef3ee', '#f8ece0', t));
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 256);
    skyTexture.needsUpdate = true;
  }
  drawSky(0);

  const view = { ...VIEW };
  const viewDir = new THREE.Vector3();
  const camera = new THREE.PerspectiveCamera(view.fov, 1, 1, 2000);
  let distance = 100;

  // Warm sun, cool sky fill: shadows read slightly blue, lit faces slightly golden.
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x9c8270, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, SUN);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 300 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(40, 80, 25);

  // Tilt-shift: blurring above and below the focus line makes the world read as a tiny model.
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const tiltH = new ShaderPass(HorizontalTiltShiftShader);
  const tiltV = new ShaderPass(VerticalTiltShiftShader);
  composer.addPass(tiltH);
  composer.addPass(tiltV);
  composer.addPass(new OutputPass());

  // Show `viewH` world units top to bottom at the focus point, with the focus nudged
  // off centre by (bx, by) of the screen to leave room for UI panels.
  let size = [1, 1], framing = [70, 0, 0];
  function frame(viewH = framing[0], bx = framing[1], by = framing[2]) {
    framing = [viewH, bx, by];
    const [w, h] = size;
    const pitch = THREE.MathUtils.degToRad(view.pitch), yaw = THREE.MathUtils.degToRad(view.yaw);
    viewDir.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw));
    distance = (viewH * view.scale) / 2 / Math.tan(THREE.MathUtils.degToRad(view.fov / 2));
    camera.fov = view.fov;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, -bx * w, by * h, w, h);
    camera.updateProjectionMatrix();
  }

  function setSize(w, h) {
    size = [w, h];
    frame();
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    tiltH.enabled = tiltV.enabled = w > 760; // phones skip the blur
    tiltH.uniforms.h.value = TILT_BLUR / w;
    tiltV.uniforms.v.value = TILT_BLUR / h;
  }

  function aim(focus) {
    camera.position.copy(focus).addScaledVector(viewDir, distance);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
  }

  // Point the camera (and the sun, and the sharp tilt-shift band) at `focus`, then draw.
  const projected = new THREE.Vector3();
  function render(focus) {
    aim(focus);
    sun.position.copy(focus).add(sunOffset);
    sun.target.position.copy(focus);
    projected.copy(focus).project(camera);
    tiltH.uniforms.r.value = tiltV.uniforms.r.value = (projected.y + 1) / 2;
    composer.render();
  }

  function setView(v) {
    Object.assign(view, v);
    frame();
  }

  const stage = { renderer, scene, camera, hemi, sun, sunOffset, composer, tiltH, tiltV, drawSky, setSize, frame, aim, render, view, setView };
  if (new URLSearchParams(location.search).has('cam')) import('./camtune.js').then((m) => m.mountCameraTuner(stage));
  return stage;
}
