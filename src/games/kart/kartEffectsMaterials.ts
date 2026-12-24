// The small shaders behind the effects: point particles read straight from a ParticlePool, a see-through
// shield bubble that glows at its edge, and the rush of speed lines at the edges of the screen.

import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, FrontSide, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial } from "three";
import type { ParticlePool } from "./kartEffectsPool";

/**
 * Makes a fragment shader end the way the built-in materials do: tone mapping and the output color space are applied
 * when drawing straight to the screen, and left for the final pass when the glow effect is on. Either way the picture matches.
 */
export function finishFragment(source: string): string {
  const end = source.lastIndexOf("}");
  return `#include <common>\n#include <tonemapping_pars_fragment>\n${source.slice(0, end)}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`;
}

export type ParticleShape = "soft" | "square" | "spark";

const SHAPE_CODE: Record<ParticleShape, number> = { soft: 0, square: 1, spark: 2 };

/** Draws a pool as glowing dots (or squares or sparkles); `scale` converts world size to pixels and is kept up to date by the caller. */
export interface ParticleLayer {
  points: Points;
  /** Uploads the pool's latest positions, sizes, and colors to the graphics card. */
  refresh(): void;
  /** Sets how many pixels a world unit one unit away covers (the screen height over twice the tangent of half the field of view). */
  setScale(pixelsPerUnit: number): void;
}

export function createParticleLayer(pool: ParticlePool, shape: ParticleShape, additive: boolean): ParticleLayer {
  const geometry = new BufferGeometry();
  // The attributes share the pool's own arrays, so the pool's updates are what get uploaded.
  const position = new BufferAttribute(pool.positions, 3).setUsage(DynamicDrawUsage);
  const color = new BufferAttribute(pool.colors, 4).setUsage(DynamicDrawUsage);
  const size = new BufferAttribute(pool.sizes, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("aColor", color);
  geometry.setAttribute("aSize", size);
  const material = new ShaderMaterial({
    uniforms: { uScale: { value: 400 }, uShape: { value: SHAPE_CODE[shape] } },
    vertexShader: `
      attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vColor;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(aSize * uScale / max(0.1, -view.z), 0.0, 200.0);
        vColor = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a);
      }`,
    fragmentShader: finishFragment(`
      uniform float uShape; varying vec4 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        float a;
        if (uShape < 0.5) a = smoothstep(1.0, 0.1, d);
        else if (uShape < 1.5) a = 1.0;
        else a = exp(-d * d * 7.0) + 0.7 * smoothstep(0.06, 0.0, min(abs(p.x), abs(p.y))) * smoothstep(1.0, 0.0, d);
        a *= vColor.a;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb * 1.4, min(1.0, a));
      }`),
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = additive ? 5 : 4;
  return {
    points,
    refresh() {
      position.needsUpdate = true;
      color.needsUpdate = true;
      size.needsUpdate = true;
    },
    setScale(pixelsPerUnit) {
      material.uniforms.uScale.value = pixelsPerUnit;
    },
  };
}

/** A glowing soap-bubble look for the shield: nearly clear in the middle, bright at the edge, shifting color. */
export function createBubbleMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uHue: { value: new Color(0x7dd3fc) }, uBoost: { value: 1 } },
    vertexShader: `
      varying vec3 vNormal; varying vec3 vView; varying vec3 vObject;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-view.xyz);
        vObject = position;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: finishFragment(`
      uniform float uTime; uniform vec3 uHue; uniform float uBoost;
      varying vec3 vNormal; varying vec3 vView; varying vec3 vObject;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.4);
        float swirl = 0.5 + 0.5 * sin(vObject.y * 0.18 + vObject.x * 0.12 + uTime * 2.5);
        vec3 tint = mix(uHue, vec3(1.0, 0.6, 0.95), swirl * 0.5);
        float a = (0.07 + rim * 0.75) * uBoost;
        gl_FragColor = vec4(tint * (0.9 + rim * 1.6), a);
      }`),
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    blending: AdditiveBlending,
  });
}

/** A see-through shell that wraps a kart in a shimmering rainbow while it has a star. */
export function createAuraMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmount: { value: 1 } },
    vertexShader: `
      varying vec3 vNormal; varying vec3 vView; varying vec3 vObject;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-view.xyz);
        vObject = position;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: finishFragment(`
      uniform float uTime; uniform float uAmount;
      varying vec3 vNormal; varying vec3 vView; varying vec3 vObject;
      vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.6);
        float h = fract(vObject.z * 0.02 + vObject.y * 0.015 + uTime * 0.9);
        float sparkle = 0.75 + 0.25 * sin(uTime * 14.0 + vObject.x * 0.5 + vObject.z * 0.4);
        gl_FragColor = vec4(hue(h) * (1.3 + rim * 2.0) * sparkle, (0.18 + rim * 0.7) * uAmount);
      }`),
    transparent: true,
    depthWrite: false,
    side: BackSide,
    blending: AdditiveBlending,
  });
}

/** White streaks racing out from the middle of the screen, for the feeling of speed. Strength 0 to 1 sets how many and how bright. */
export function createSpeedLines(): { mesh: Mesh; set(strength: number, time: number, aspect: number): void } {
  const material = new ShaderMaterial({
    uniforms: { uStrength: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1.6 } },
    vertexShader: `
      varying vec2 vPosition;
      void main() {
        vPosition = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: finishFragment(`
      uniform float uStrength; uniform float uTime; uniform float uAspect; varying vec2 vPosition;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        vec2 p = vec2(vPosition.x * uAspect, vPosition.y);
        float r = length(p);
        float angle = atan(p.y, p.x);
        float slice = floor(angle * 26.0);
        float flicker = floor(uTime * 24.0);
        float on = step(0.45, hash(slice + flicker * 3.7));
        float width = 1.0 - abs(fract(angle * 26.0) - 0.5) * 2.0;
        float streak = on * smoothstep(0.15, 0.7, width);
        float fromEdge = smoothstep(0.7 - uStrength * 0.15, 1.5, r);
        float a = streak * fromEdge * uStrength * 0.3;
        if (a < 0.005) discard;
        gl_FragColor = vec4(1.0, 1.0, 1.0, a);
      }`),
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;
  mesh.visible = false;
  return {
    mesh,
    set(strength, time, aspect) {
      mesh.visible = strength > 0.01;
      material.uniforms.uStrength.value = strength;
      material.uniforms.uTime.value = time;
      material.uniforms.uAspect.value = aspect;
    },
  };
}
