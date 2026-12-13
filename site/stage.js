// Renderer, sky, isometric camera, lights and tilt-shift. Shared by both pages.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';

const TILT_BLUR = 2.2;
// Orthographic camera looking down the (1, 1, 1) diagonal = true isometric.
export const ISO_OFFSET = new THREE.Vector3(100, 100, 100);

const mix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

export function createStage(canvas, { small }) {
  // No antialias here: the composer renders into its own multisampled target.
  const renderer = new THREE.WebGLRenderer({ canvas });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    grad.addColorStop(0, mix('#a9d8f0', '#9fc0e6', t));
    grad.addColorStop(0.8, mix('#eef3ee', '#f6e6d6', t));
    grad.addColorStop(1, mix('#eef3ee', '#f8ece0', t));
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 256);
    skyTexture.needsUpdate = true;
  }
  drawSky(0);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 500);

  // Warm sun, cool sky fill: shadows read slightly blue, lit faces slightly golden.
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0xa89580, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 300 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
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

  function setSize(w, h) {
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    tiltH.enabled = tiltV.enabled = w > 760; // phones skip the blur
    tiltH.uniforms.h.value = TILT_BLUR / w;
    tiltV.uniforms.v.value = TILT_BLUR / h;
  }

  // Point the camera (and the sun, and the sharp tilt-shift band) at `focus`, then draw.
  const projected = new THREE.Vector3();
  function render(focus) {
    camera.position.copy(focus).add(ISO_OFFSET);
    camera.lookAt(focus);
    sun.position.copy(focus).add(sunOffset);
    sun.target.position.copy(focus);
    projected.copy(focus).project(camera);
    tiltH.uniforms.r.value = tiltV.uniforms.r.value = (projected.y + 1) / 2;
    composer.render();
  }

  return { renderer, scene, camera, hemi, sun, sunOffset, composer, tiltH, tiltV, drawSky, setSize, render };
}
