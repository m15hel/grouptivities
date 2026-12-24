// The sea: its color shows how deep it is, with drifting ripples, glints of sun and foam along the shore.

import { Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, type Vector3 } from "three";

/** Smooth random hills and their slopes ("gradient noise"), which unlike added-up waves never repeat in view. */
const NOISE = `
  vec2 scramble(vec2 corner) {
    vec3 mixed = fract(vec3(corner.xyx) * vec3(0.1031, 0.1030, 0.0973));
    mixed += dot(mixed, mixed.yzx + 33.33);
    return fract((mixed.xx + mixed.yz) * mixed.zy) * 2.0 - 1.0;
  }
  // x is the height of the noise; y and z are how steeply it climbs along each direction.
  vec3 noised(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    vec2 ga = scramble(cell);
    vec2 gb = scramble(cell + vec2(1.0, 0.0));
    vec2 gc = scramble(cell + vec2(0.0, 1.0));
    vec2 gd = scramble(cell + vec2(1.0, 1.0));
    float va = dot(ga, f);
    float vb = dot(gb, f - vec2(1.0, 0.0));
    float vc = dot(gc, f - vec2(0.0, 1.0));
    float vd = dot(gd, f - vec2(1.0, 1.0));
    float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd);
    vec2 climb = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
      + du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va);
    return vec3(value, climb);
  }
  // The slope of one size of ripple, on a lattice turned by \`angle\` and drifting over time.
  vec2 ripple(vec2 p, float angle, float fineness, vec2 drift) {
    mat2 turned = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
    vec2 slope = noised(turned * p * fineness + drift * uTime).yz;
    return slope * turned;
  }`;

export function createWaterMaterial(sunDirection: Vector3): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uTime: { value: 0 },
        uLevel: { value: 0 },
        shallow: { value: new Color(0x35e0cf) },
        mid: { value: new Color(0x12a9cc) },
        deep: { value: new Color(0x0b579f) },
        skyTint: { value: new Color(0xbfe9fa) },
        sunDirection: { value: sunDirection.clone() },
      },
    ]),
    // Each vertex knows the ground height under it, so the shader knows how deep the water is there.
    vertexShader: `
      attribute float aGround;
      uniform float uTime;
      uniform float uLevel;
      varying float vDepth;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vDepth = uLevel - aGround;
        float swell = sin(world.x * 0.55 + uTime * 1.3) + sin(world.z * 0.43 - uTime * 1.05)
          + sin((world.x + world.z) * 0.27 + uTime * 0.7);
        world.y += swell * 0.045 * smoothstep(0.0, 1.2, vDepth);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 shallow;
      uniform vec3 mid;
      uniform vec3 deep;
      uniform vec3 skyTint;
      uniform vec3 sunDirection;
      varying float vDepth;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      ${NOISE}
      void main() {
        if (vDepth < 0.0) discard;
        vec2 p = vWorld.xz;
        float away = distance(cameraPosition, vWorld);
        // Three sizes of ripple, each turned a different way and drifting its own way, so nothing lines up into a
        // pattern. The small ones fade out with distance, before they get too fine for the screen to draw.
        vec2 slope = ripple(p, 0.0, 0.43, vec2(0.21, 0.13)) * 0.06 * (1.0 - 0.55 * smoothstep(35.0, 110.0, away))
          + ripple(p, 2.2, 1.07, vec2(-0.27, 0.31)) * 0.042 * (1.0 - smoothstep(14.0, 48.0, away))
          + ripple(p, 4.1, 2.31, vec2(0.35, -0.52)) * 0.024 * (1.0 - smoothstep(6.0, 24.0, away));
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 toEye = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - clamp(abs(dot(normal, toEye)), 0.0, 1.0), 4.0);
        vec3 color = mix(shallow, mid, smoothstep(0.3, 4.5, vDepth));
        color = mix(color, deep, smoothstep(4.0, 18.0, vDepth));
        color *= 0.97 + 0.5 * (slope.x + slope.y) * 0.5;
        color = mix(color, skyTint, fresnel * 0.55);
        float glint = pow(max(dot(reflect(-sunDirection, normal), toEye), 0.0), 140.0);
        color += vec3(1.0, 0.95, 0.8) * glint * 0.8;
        float alpha = mix(0.38, 0.9, smoothstep(0.0, 6.0, vDepth));
        alpha = max(alpha, fresnel * 0.9);
        // White foam where the water meets the ground, plus broken surf rolling in, in patches of every size.
        float wobble = noised(p * 0.9 + vec2(uTime * 0.22, -uTime * 0.17)).x;
        float patches = noised(p * 0.43 - vec2(uTime * 0.11, uTime * 0.08) + 19.3).x;
        float edge = 1.0 - smoothstep(0.05, 0.18 + 0.14 * max(wobble, -0.6), vDepth);
        float band = fract(vDepth * 1.6 + uTime * 0.28 + patches * 0.7 + wobble * 0.3);
        float roll = smoothstep(0.72, 0.92, band) * (1.0 - smoothstep(0.35, 0.95, vDepth))
          * smoothstep(-0.12, 0.35, wobble + patches * 0.5);
        float foam = clamp(max(edge, roll * 0.7), 0.0, 1.0);
        color = mix(color, vec3(0.97, 1.0, 1.0), foam);
        alpha = mix(alpha, 0.95, foam);
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
}
