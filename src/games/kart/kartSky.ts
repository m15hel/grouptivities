// The sky and the far horizon: a gradient dome, stars and a moon at night, a sun or moon glow, and a ring of
// mountains (or desert mesas) that suits the track's theme.

import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { finishFragment } from "./kartEffectsMaterials";
import { seeded } from "./kartGeometry";
import { cssToHex, lightLevels, mixHex, shadeHex } from "./kartLooks";
import type { TrackTheme } from "./kartTypes";

/** The deep blue the sky is pulled toward at night. */
const NIGHT_BLUE = 0x070a1f;
const css = (hex: number): string => `#${hex.toString(16).padStart(6, "0")}`;

/** The sky colors for a theme, darkened by night. */
export function skyColors(theme: TrackTheme): { top: number; middle: number; horizon: number } {
  const darkening = lightLevels(theme.night).skyDarkening;
  return {
    top: mixHex(cssToHex(theme.sky.top), NIGHT_BLUE, darkening),
    middle: mixHex(cssToHex(theme.sky.middle), NIGHT_BLUE, darkening),
    horizon: mixHex(cssToHex(theme.sky.horizon), NIGHT_BLUE, darkening * 0.6),
  };
}

/** The sky from overhead down to the horizon, painted on a dome around the player. */
export function skyTexture(theme: TrackTheme): CanvasTexture {
  const colors = skyColors(theme);
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 512;
  const context = canvas.getContext("2d")!;
  const gradient = context.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, css(colors.top));
  gradient.addColorStop(0.28, css(mixHex(colors.top, colors.middle, 0.55)));
  gradient.addColorStop(0.46, css(colors.middle));
  gradient.addColorStop(0.5, css(colors.horizon));
  gradient.addColorStop(1, css(colors.horizon));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 8, 512);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface Sky {
  /** The dome, the glow of the sun or moon, and the stars. Keep it centered on the camera. */
  group: Group;
  /** Twinkles the stars. */
  update(time: number): void;
}

/** A soft glowing disc for the sun or moon: a bright core in a wide halo. */
function glowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const halo = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  halo.addColorStop(0, "rgba(255,255,255,1)");
  halo.addColorStop(0.12, "rgba(255,255,255,1)");
  halo.addColorStop(0.2, "rgba(255,255,255,0.4)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = halo;
  context.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The dome, the sun or moon, and (at night) a field of twinkling stars. */
export function buildSky(theme: TrackTheme): Sky {
  const group = new Group();
  const dome = new Mesh(new SphereGeometry(7000, 32, 20), new MeshBasicMaterial({ map: skyTexture(theme), side: BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -2;
  group.add(dome);

  // The sun by day, a pale moon at night, in the direction the light comes from.
  const night = theme.night;
  const [sx, sy, sz] = theme.sun.offset;
  const length = Math.hypot(sx, sy, sz) || 1;
  const body = new Sprite(new SpriteMaterial({ map: glowTexture(), color: night > 0.5 ? 0xdfe8ff : mixHex(cssToHex(theme.sun.color), 0xffffff, 0.4), transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending, opacity: night > 0.5 ? 0.9 : 0.75 }));
  body.scale.setScalar(night > 0.5 ? 650 : 1100);
  body.position.set((sx / length) * 6500, Math.max(1200, (sy / length) * 6500), (sz / length) * 6500);
  body.renderOrder = -1;
  group.add(body);

  let starMaterial: ShaderMaterial | null = null;
  if (night > 0.15) {
    const random = seeded(99);
    const count = 700;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Spread over the sky, a little above the horizon.
      const angle = random() * Math.PI * 2;
      const height = 0.08 + random() * 0.92;
      const ring = Math.sqrt(1 - height * height);
      positions.set([Math.cos(angle) * ring * 6800, height * 6800, Math.sin(angle) * ring * 6800], i * 3);
      phases[i] = random() * 10;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("aPhase", new Float32BufferAttribute(phases, 1));
    starMaterial = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmount: { value: Math.min(1, (night - 0.1) * 1.4) } },
      vertexShader: `
        attribute float aPhase; uniform float uTime; varying float vTwinkle;
        void main() {
          vTwinkle = 0.55 + 0.45 * sin(uTime * 2.0 + aPhase * 6.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 2.0 + 2.2 * fract(aPhase * 7.31);
        }`,
      fragmentShader: finishFragment(`
        uniform float uAmount; varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d) * vTwinkle * uAmount;
          gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * 1.6, a);
        }`),
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    });
    const stars = new Points(geometry, starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = -1;
    group.add(stars);
  }

  return {
    group,
    update(time) {
      if (starMaterial) starMaterial.uniforms.uTime.value = time;
    },
  };
}

/** Paints a shape's vertices from `bottom` (at its lowest point) to `top` (at its highest). */
function gradient(geometry: BufferGeometry, bottom: number, top: number): BufferGeometry {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const low = new Color(bottom);
  const high = new Color(top);
  const mixed = new Color();
  for (let i = 0; i < position.count; i++) {
    mixed.lerpColors(low, high, Math.pow((position.getY(i) - min.y) / (max.y - min.y || 1), 0.8));
    colors.set([mixed.r, mixed.g, mixed.b], i * 3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** A hazy ring of far-off hills for the horizon: blue mountains with snow caps, flat-topped red mesas, white peaks, or night silhouettes. */
export function buildMountains(theme: TrackTheme): Mesh {
  const random = seeded(77);
  const haze = skyColors(theme).horizon;
  const night = theme.night;
  const parts: BufferGeometry[] = [];
  const place = (geometry: BufferGeometry, x: number, y: number, z: number, turn: number): void => {
    geometry.applyMatrix4(new Matrix4().makeRotationY(turn).setPosition(x, y, z));
    parts.push(geometry);
  };
  const base = theme.scenery === "desert" ? 0xc9805a : theme.scenery === "snow" ? 0xc9dcf0 : theme.scenery === "night" ? 0x1a2142 : 0x7e8fb0;
  const far = mixHex(base, haze, 0.45);
  const top = night > 0.5 ? mixHex(base, 0x3a4a85, 0.4) : shadeHex(base, 1.08);

  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + random() * 0.15;
    const distance = 4400 + random() * 900;
    const turn = random() * 3;
    const at = (height: number): [number, number, number] => [Math.cos(angle) * distance, height / 2 - 40, Math.sin(angle) * distance];
    if (theme.scenery === "desert") {
      // Mesas: broad, flat-topped, banded in layers of rock.
      const height = 320 + random() * 520;
      const radius = 360 + random() * 520;
      const layers = 3;
      for (let layer = 0; layer < layers; layer++) {
        const layerHeight = height / layers;
        const shade = mixHex(shadeHex(base, 0.8 + layer * 0.16), haze, 0.4);
        const lower = radius * (1 - layer * 0.12);
        const mesa = gradient(new CylinderGeometry(lower * 0.93, lower, layerHeight, 9, 1), shadeHex(shade, 0.85), shade);
        const [x, , z] = at(height);
        place(mesa, x, layer * layerHeight + layerHeight / 2 - 40, z, turn);
      }
      continue;
    }
    const height = 500 + random() * 900;
    const radius = 500 + random() * 650;
    const [x, y, z] = at(height);
    place(gradient(new ConeGeometry(radius, height, 7, 1), far, top), x, y, z, turn);
    if (height > 900 || theme.scenery === "snow") {
      const cap = gradient(new ConeGeometry(radius * 0.36, height * 0.34, 7, 1), mixHex(0xe9f0ff, haze, 0.25 + night * 0.6), mixHex(0xffffff, haze, 0.15 + night * 0.7));
      place(cap, x, height * 0.83 - 40, z, turn);
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  const mesh = new Mesh(merged, new MeshBasicMaterial({ vertexColors: true, fog: false }));
  return mesh;
}
