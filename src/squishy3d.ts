// The 3D version of the Squish figure, drawn with three.js. Loaded only when the
// Squish tab is opened, so the rest of the app doesn't pay for it.

import type { ToyId } from "./toyInfo";
import { buildToy, type BuiltToy } from "./toys3d";
import {
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
} from "three";

export interface Spring {
  value: number;
  velocity: number;
}

/**
 * Moves a spring one time step toward `target`. Low damping lets it overshoot
 * and wobble before settling, which is what makes the squish feel like jelly.
 */
export function stepSpring(spring: Spring, target: number, seconds: number, stiffness = 260, damping = 9): Spring {
  const acceleration = -stiffness * (spring.value - target) - damping * spring.velocity;
  const velocity = spring.velocity + acceleration * seconds;
  return { value: spring.value + velocity * seconds, velocity };
}

export interface FigureControls {
  squish(): void;
  release(): void;
  setGlow(glowing: boolean): void;
  setToy(toy: ToyId): void;
}

const SQUISHED_HEIGHT = 0.72;

/** A soft round shadow under the figure, so it looks like it's sitting on something. */
function buildShadow(): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(30, 27, 75, 0.35)");
  gradient.addColorStop(1, "rgba(30, 27, 75, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(
    new PlaneGeometry(2.6, 2.6),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  return shadow;
}

/**
 * Draws the 3D figure into `container` and starts animating it.
 * Throws if the browser can't do WebGL, so the caller can keep the flat version.
 */
export function mountFigure(container: HTMLElement, startingToy: ToyId): FigureControls {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  const size = Math.min(460, Math.max(240, window.innerWidth * 0.4));
  renderer.setSize(size, size);
  renderer.domElement.className = "squishy-canvas";

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  // Framed with headroom so the tallest toy's bounce after a squish stays in view.
  camera.position.set(0, 1.5, 7.1);
  camera.lookAt(0, 1.3, 0);

  const hemisphere = new HemisphereLight(0xffffff, 0xe9fbd7, 1.6);
  const keyLight = new DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(2.5, 4, 5);
  const rimLight = new DirectionalLight(0xf9a8d4, 0.9);
  rimLight.position.set(-3, 2, -3);
  scene.add(hemisphere, keyLight, rimLight);

  const shadow = buildShadow();
  scene.add(shadow);
  let toy: BuiltToy = buildToy(startingToy);
  scene.add(toy.group);

  container.replaceChildren(renderer.domElement);

  // Turn the head a little toward the mouse.
  const pointer = { x: 0, y: 0 };
  window.addEventListener("pointermove", (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / 400));
    pointer.y = Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / 400));
  });

  let pressed = false;
  let glowing = false;
  let height: Spring = { value: 1, velocity: 0 };
  let lastTime = performance.now();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function applyGlow(): void {
    for (const material of toy.bodyMaterials) {
      material.emissive.setHex(glowing ? toy.glowColor : 0x000000);
      material.emissiveIntensity = glowing ? 0.85 : 0;
    }
    hemisphere.intensity = glowing ? 0.5 : 1.6;
    keyLight.intensity = glowing ? 0.4 : 1.8;
  }

  const animate = (time: number) => {
    requestAnimationFrame(animate);
    // Skip drawing while the Squish tab isn't on screen.
    if (!renderer.domElement.isConnected) {
      lastTime = time;
      return;
    }
    const seconds = Math.min((time - lastTime) / 1000, 1 / 30);
    lastTime = time;

    const target = pressed ? SQUISHED_HEIGHT : 1;
    height = reduceMotion ? { value: target, velocity: 0 } : stepSpring(height, target, seconds);
    // Squashing down makes it wider, keeping the same amount of "squish".
    const width = 1 / Math.sqrt(Math.max(height.value, 0.4));
    const figure = toy.group;
    figure.scale.set(width, height.value, width);
    shadow.scale.setScalar(width);

    const sway = reduceMotion ? 0 : Math.sin(time / 1400) * 0.12;
    figure.rotation.y += (sway + pointer.x * 0.35 - figure.rotation.y) * 0.08;
    toy.head.rotation.y += (pointer.x * 0.4 - toy.head.rotation.y) * 0.1;
    toy.head.rotation.x += (pointer.y * 0.25 - toy.head.rotation.x) * 0.1;

    renderer.render(scene, camera);
  };
  requestAnimationFrame(animate);

  return {
    squish: () => {
      pressed = true;
    },
    release: () => {
      pressed = false;
    },
    setGlow: (glow) => {
      glowing = glow;
      applyGlow();
    },
    setToy: (id) => {
      const rotation = toy.group.rotation.y;
      scene.remove(toy.group);
      toy = buildToy(id);
      toy.group.rotation.y = rotation;
      scene.add(toy.group);
      applyGlow();
      // A little bounce to say hello.
      height = { value: SQUISHED_HEIGHT, velocity: 0 };
    },
  };
}
