// Gentle finishing touches for the picture: a glow around bright lights (strong at night and when boosting) and a
// soft darkening at the corners. If the extras can't be set up, or the device turns out to be slow, drawing
// falls back to the plain scene.

import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FrameBudget } from "./kartPostBudget";

export interface Post {
  /** Draws the scene with the extras. Returns false if it can't, so the caller draws the plain scene. */
  render(seconds: number): boolean;
  /** How strong the glow is: more at night and when boosting. */
  setGlow(strength: number, threshold: number): void;
  dispose(): void;
}

const VIGNETTE = {
  uniforms: { tDiffuse: { value: null }, uAmount: { value: 0.32 } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uAmount; varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 centered = vUv - 0.5;
      float dark = smoothstep(0.35, 0.95, length(centered * vec2(1.0, 1.2)));
      gl_FragColor = vec4(color.rgb * (1.0 - dark * uAmount), color.a);
    }`,
};

/** Sets up glow and a vignette. Returns null if the browser can't do it. */
export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, width: number, height: number): Post | null {
  try {
    const target = new WebGLRenderTarget(width * renderer.getPixelRatio(), height * renderer.getPixelRatio(), { type: HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new Vector2(width / 2, height / 2), 0.3, 0.6, 1.1);
    composer.addPass(bloom);
    composer.addPass(new ShaderPass(VIGNETTE));
    composer.addPass(new OutputPass());
    const budget = new FrameBudget();
    let working = true;
    return {
      render(seconds) {
        if (!working) return false;
        if (budget.record(seconds)) {
          working = false;
          return false;
        }
        try {
          composer.render();
          return true;
        } catch {
          working = false;
          return false;
        }
      },
      setGlow(strength, threshold) {
        bloom.strength = strength;
        bloom.threshold = threshold;
      },
      dispose() {
        composer.dispose();
        target.dispose();
      },
    };
  } catch {
    return null;
  }
}
