// The 3D race: a textured road with curbs and barriers, themed ground, scenery and sky, a sun that casts
// shadows, and shiny karts with plush animals driving them, seen from a camera that follows behind your kart.
// The race itself is flat (x and y on the ground); this just draws it, with the ground's y as 3D "z".

import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  HemisphereLight,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SpotLight,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
  BufferGeometry,
  Float32BufferAttribute,
} from "three";
import { easeToward } from "../hoops";
import { posePlayer } from "../players3d";
import { wrapAngle } from "./ai";
import { createEffects, newKartFxState, type KartFrame, type KartFxState } from "./kartEffects";
import { buildTrackside } from "./kartEffectsTrackside";
import { ribbonData, rgb, wallData, type MeshData } from "./kartGeometry";
import { VIEW_HEIGHT, VIEW_WIDTH } from "./kartHud";
import { MEADOW_THEME, bandTint, cssToHex, lightLevels, mixHex } from "./kartLooks";
import { buildKart, type KartModel } from "./kartModel";
import { forwardSpeed, speedOf } from "./kartPhysics";
import { createPost } from "./kartPost";
import { buildClouds, buildScenery } from "./kartScenery";
import { buildMountains, buildSky, skyColors } from "./kartSky";
import { asphaltBump, asphaltTexture, cloudTexture, groundTexture } from "./kartTextures";
import { onRoad, type Track } from "./track";
import type { Race, Racer } from "./race";
import type { TrackTheme } from "./kartTypes";

export interface KartScene {
  canvas: HTMLCanvasElement;
  /** Builds the karts for a race (call it again for a new race or a new driver). */
  setRace(race: Race): void;
  /** Draws one frame. `seconds` is how long since the last one; `time` is seconds since the page loaded. */
  render(race: Race, seconds: number, time: number): void;
  /** Frees the graphics memory. Call it before building another scene for a different track. */
  dispose(): void;
}

/** Camera: how far behind and above the kart it sits, and how far ahead it looks. */
const CAMERA = { behind: 100, height: 64, lookAhead: 80, fov: 62, boostFov: 78, speedFov: 6 };
const SHADOW_REACH = 430;
/** How many karts get real headlights at night: the player's and the nearest rivals'. */
const HEADLIGHTS = 3;

function toGeometry(data: MeshData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(data.uvs, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(data.colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface KartState {
  racer: Racer;
  model: KartModel;
  fx: KartFxState;
  /** The heading last frame, for how fast it's turning. */
  heading: number;
  speed: number;
  roll: number;
  pitch: number;
  steer: number;
  spin: number[];
  /** Suspension: how far the body is bounced up from rest, and how fast it's moving. */
  bounce: number;
  bounceSpeed: number;
  wasBoosting: boolean;
  braking: boolean;
  headTurn: number;
  /** Seconds until the next jolt from rough ground. */
  joltIn: number;
}

/** Frees the graphics memory of everything under an object: shapes, materials, and the pictures on them. */
function release(root: Object3D): void {
  const textures = new Set<Texture>();
  const materials = new Set<Material>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (material) for (const each of Array.isArray(material) ? material : [material]) materials.add(each);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    if (material instanceof ShaderMaterial) for (const uniform of Object.values(material.uniforms)) if (uniform.value instanceof Texture) textures.add(uniform.value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

/** How many racers are ahead of this one: 0 for first. */
function rankOf(race: Race, racer: Racer): number {
  let ahead = 0;
  for (const other of race.racers) {
    if (other === racer) continue;
    if (other.finishedAt !== null) {
      if (racer.finishedAt === null || other.finishedAt < racer.finishedAt) ahead++;
    } else if (racer.finishedAt === null && other.progress > racer.progress) {
      ahead++;
    }
  }
  return ahead;
}

/** Sets up the 3D race in a canvas. Throws if the browser can't do WebGL. */
export function createKartScene(track: Track, theme: TrackTheme = MEADOW_THEME): KartScene {
  const levels = lightLevels(theme.night);
  const night = theme.night;
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = levels.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.setSize(VIEW_WIDTH, VIEW_HEIGHT, false);
  renderer.domElement.className = "game-canvas-3d";

  const scene = new Scene();
  const fogColor = mixHex(cssToHex(theme.fog), 0x070a1f, levels.skyDarkening);
  scene.background = new Color(fogColor);
  scene.fog = new Fog(fogColor, 900 - night * 350, 4200 - night * 1400);
  const camera = new PerspectiveCamera(CAMERA.fov, VIEW_WIDTH / VIEW_HEIGHT, 2, 12000);

  // Light: the sky above, bounce from the ground, and a sun (a dim bluish moon at night) that casts shadows around the player.
  const sky = skyColors(theme);
  scene.add(new HemisphereLight(mixHex(sky.middle, 0xffffff, 0.45), mixHex(cssToHex(theme.grass.dark), 0x202030, night * 0.5), 1.15 * levels.sky));
  const sun = new DirectionalLight(mixHex(cssToHex(theme.sun.color), 0x8fa6ff, night * 0.6), theme.sun.intensity * levels.sun);
  const sunOffset = new Vector3(...theme.sun.offset);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -SHADOW_REACH;
  sun.shadow.camera.right = SHADOW_REACH;
  sun.shadow.camera.top = SHADOW_REACH;
  sun.shadow.camera.bottom = -SHADOW_REACH;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 1800;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  // Headlights: a few spotlights, handed to the player and the nearest karts. Only built when it is dark enough to matter.
  const headlights: SpotLight[] = [];
  if (night >= 0.25) {
    for (let i = 0; i < HEADLIGHTS; i++) {
      const light = new SpotLight(0xfff0cf, 900, 650, 0.55, 0.7, 1);
      scene.add(light, light.target);
      headlights.push(light);
    }
  }

  // The sky and the far hills stay around the camera.
  const skyBox = buildSky(theme);
  const mountains = buildMountains(theme);
  const clouds = buildClouds(cloudTexture(), theme);
  scene.add(skyBox.group, mountains, clouds.group);

  // The ground, with a picture of grass, sand, or snow repeated over it.
  const groundLight = cssToHex(theme.grass.light);
  const grass = groundTexture(theme.scenery, mixHex(groundLight, 0x101828, night * 0.55));
  const groundMap = grass.clone();
  groundMap.needsUpdate = true;
  groundMap.repeat.set(260, 260);
  const ground = new Mesh(new PlaneGeometry(26000, 26000), new MeshStandardMaterial({ map: groundMap, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.5;
  ground.receiveShadow = true;
  scene.add(ground);

  const surface = (data: MeshData, material: MeshStandardMaterial, { shadow = true, cast = false } = {}) => {
    const mesh = new Mesh(toGeometry(data), material);
    mesh.receiveShadow = shadow;
    mesh.castShadow = cast;
    scene.add(mesh);
  };
  const edge = track.width / 2;
  const [curbA, curbB] = theme.curbs.map((css) => rgb(cssToHex(css)));
  const stripe = (i: number) => (Math.floor(i / 2) % 2 === 0 ? curbA : curbB);

  // Mown strips of ground on both sides of the road, light and dark in bands.
  const darkBand = bandTint(groundLight, cssToHex(theme.grass.dark));
  const mown = (i: number) => (Math.floor(i / 4) % 2 === 0 ? rgb(0xffffff) : darkBand);
  const stripMaterial = new MeshStandardMaterial({ map: grass, vertexColors: true, roughness: 1, side: DoubleSide });
  surface(ribbonData(track, -edge - track.grass, -edge, 0.1, { color: mown, tile: 90 }), stripMaterial);
  surface(ribbonData(track, edge, edge + track.grass, 0.1, { color: mown, tile: 90 }), stripMaterial);

  // The road: gritty asphalt, with lines along the edges and a dashed one down the middle.
  const road = new MeshStandardMaterial({ map: asphaltTexture(cssToHex(theme.road)), bumpMap: asphaltBump(), bumpScale: 1.4, vertexColors: true, roughness: 0.93, side: DoubleSide });
  surface(ribbonData(track, -edge, edge, 0.3, { tile: track.width }), road);
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
  surface(ribbonData(track, -edge + 7, -edge + 11, 0.5, { color: () => rgb(0xf4f5f8) }), paint);
  surface(ribbonData(track, edge - 11, edge - 7, 0.5, { color: () => rgb(0xf4f5f8) }), paint);
  surface(ribbonData(track, -2.4, 2.4, 0.55, { color: () => rgb(0xf4f5f8), include: (i) => Math.floor(i / 2) % 2 === 0 }), paint);

  // Raised curbs, and barriers with a painted top at the edge of the ground.
  const curb = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide });
  for (const side of [-1, 1]) {
    const from = side < 0 ? -edge - 10 : edge;
    surface(ribbonData(track, from, from + 10, 2.3, { color: stripe }), curb, { cast: true });
    surface(wallData(track, side < 0 ? -edge : edge, 0.3, 2.3, stripe), curb);
  }
  const concrete = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide });
  const [barrierA, barrierB] = theme.barrier.map((css) => rgb(cssToHex(css)));
  const barrierColor = (i: number) => (Math.floor(i / 3) % 2 === 0 ? barrierA : barrierB);
  const outer = edge + track.grass;
  for (const side of [-1, 1]) {
    surface(wallData(track, side * outer, 0.1, 20, barrierColor), concrete, { cast: true });
    surface(ribbonData(track, side * outer - 3.5, side * outer + 3.5, 20.1, { color: () => rgb(0xffffff) }), concrete, { cast: true });
  }

  const trackside = buildTrackside(track, theme);
  const scenery = buildScenery(track, theme);
  const effects = createEffects(track, theme);
  scene.add(trackside.group, scenery.group, effects.group);
  const sceneryLayers = scenery.layers;

  const post = createPost(renderer, scene, camera, VIEW_WIDTH, VIEW_HEIGHT);

  let karts: KartState[] = [];
  let cameraHeading = 0;
  let fov: number = CAMERA.fov;
  let speedStrength = 0;
  let ready = false;
  let disposed = false;
  const taken: KartState[] = [];
  const frame: KartFrame = { x: 0, z: 0, heading: 0, speed: 0, slide: 0, drifting: false, driftCharge: 0, onRoad: true, onGrass: false, boost: 0, boostPower: 1, star: 0, braking: false };
  const rainbow = new Color();

  function discardKarts(): void {
    for (const { model } of karts) {
      scene.remove(model.group);
      release(model.group);
    }
  }

  return {
    canvas: renderer.domElement,

    dispose() {
      if (disposed) return;
      disposed = true;
      ready = false;
      discardKarts();
      karts = [];
      post?.dispose();
      release(scene);
      for (const texture of [grass, groundMap]) texture.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },

    setRace(race) {
      discardKarts();
      effects.reset();
      karts = race.racers.map((racer, i) => {
        const model = buildKart(racer, i + 1);
        scene.add(model.group);
        return {
          racer,
          model,
          fx: newKartFxState(),
          heading: racer.kart.heading,
          speed: 0,
          roll: 0,
          pitch: 0,
          steer: 0,
          spin: model.wheels.map(() => 0),
          bounce: 0,
          bounceSpeed: 0,
          wasBoosting: false,
          braking: false,
          headTurn: 0,
          joltIn: 0,
        };
      });
      cameraHeading = race.racers.find((racer) => racer.isPlayer)!.kart.heading;
      ready = true;
    },

    render(race, seconds, time) {
      if (!ready || disposed) return;
      const dt = Math.min(seconds, 0.1);
      const me = race.racers.find((racer) => racer.isPlayer)!;
      const racing = race.phase !== "countdown";

      for (const state of karts) {
        const { racer, model } = state;
        const { kart } = racer;
        const star = (kart as { star?: number }).star ?? 0;
        const speed = speedOf(kart);
        const yawRate = dt > 0 ? wrapAngle(kart.heading - state.heading) / dt : 0;
        const accel = dt > 0 ? (speed - state.speed) / dt : 0;
        state.heading = kart.heading;
        state.speed = speed;
        state.braking = accel < -140 && speed > 25;

        // Suspension: a spring that jolts on rough ground, when a boost kicks in, and when the kart is bumped.
        const onGrass = !onRoad(track, racer.here.offset);
        state.joltIn -= dt;
        if (state.joltIn <= 0 && speed > 40) {
          state.joltIn = 0.05;
          state.bounceSpeed += (Math.random() - 0.5) * speed * (onGrass ? 0.16 : 0.025);
        }
        if (kart.boost > 0 && !state.wasBoosting) state.bounceSpeed -= 40;
        state.wasBoosting = kart.boost > 0;
        state.bounceSpeed += (-220 * state.bounce - 13 * state.bounceSpeed) * dt;
        state.bounce = Math.max(-2.2, Math.min(2.6, state.bounce + state.bounceSpeed * dt));

        model.group.position.set(kart.x, kart.spin > 0 ? Math.abs(Math.sin(kart.spin * 9)) * 5 : 0, kart.y);
        // The model faces +z; the race's heading is measured from +x toward +y (the 3D z).
        model.group.rotation.y = Math.PI / 2 - kart.heading;

        // The body leans out of turns and rocks back when it speeds up; the front wheels steer; all four roll.
        const spinning = kart.spin > 0;
        const rollGoal = spinning ? 0 : Math.max(-0.14, Math.min(0.14, -yawRate * speed * 0.00014)) - kart.driftSide * 0.05;
        const pitchGoal = Math.max(-0.07, Math.min(0.07, -accel * 0.00028));
        state.roll = easeToward(state.roll, rollGoal, dt, 8);
        state.pitch = easeToward(state.pitch, pitchGoal, dt, 7);
        state.steer = easeToward(state.steer, spinning ? 0 : Math.max(-0.5, Math.min(0.5, -yawRate * 0.13)), dt, 14);
        model.body.rotation.z = state.roll;
        model.body.rotation.x = state.pitch;
        model.body.position.y = state.bounce;
        model.frontPivots.forEach((pivot) => (pivot.rotation.y = state.steer));
        model.steeringWheel.rotation.z = state.steer * 3.2;

        // The driver breathes, blinks, leans with the kart, looks into corners, and cheers (first place) or slumps.
        const rank = rankOf(race, racer);
        const finished = racer.finishedAt !== null;
        const winning = finished ? rank === 0 : racing && rank === 0;
        const cheering = finished && rank === 0;
        const slumped = finished && rank >= 2;
        state.headTurn = easeToward(state.headTurn, state.steer * 1.4, dt, 10);
        posePlayer(model.driver, {
          position: { x: 0, y: 0, z: 0 },
          heading: 0,
          squash: 0,
          runPhase: 0,
          running: false,
          blinking: Math.sin(time * 1.3 + state.spin.length) > 0.985,
          lean: (slumped ? -0.12 : 0.05) + state.pitch * 0.8,
          stretch: cheering ? 0.35 + 0.25 * Math.abs(Math.sin(time * 7)) : kart.boost > 0 ? 0.4 : winning ? 0.1 : 0,
          time: cheering ? time * 2.5 : time,
          frontHand: cheering ? { forward: 20, up: 70 } : { forward: 30 + state.steer * 5, up: 40 },
          backHand: cheering ? { forward: 20, up: 70 } : { forward: 30 - state.steer * 5, up: 40 },
        });
        model.driver.head.rotation.y = state.headTurn;
        model.driver.group.rotation.z = -state.roll * 0.6;
        const roll = forwardSpeed(kart) * dt;
        model.wheels.forEach((wheel, i) => {
          state.spin[i] += roll / model.wheelRadius[i];
          wheel.rotation.x = state.spin[i];
        });

        // Boost flames, brake lights, headlights.
        for (let i = 0; i < model.flames.length; i++) {
          const burning = kart.boost > 0;
          model.flames[i].visible = model.flameCores[i].visible = burning;
          if (!burning) continue;
          const flicker = 0.7 + Math.random() * 0.6;
          model.flames[i].scale.set(1, flicker, 1);
          model.flameCores[i].scale.set(1, 0.7 + Math.random() * 0.6, 1);
          (model.flames[i].material as Material & { color: Color }).color.set(kart.boostPower > 1 ? 0xa78bfa : 0xffb347);
        }
        model.tailLight.emissiveIntensity = (state.braking ? 3.4 : 1.1) + night * 0.9;
        model.headLight.emissiveIntensity = 0.6 + night * 3.2;
        model.beam.visible = night > 0.2;
        (model.beam.material as Material & { opacity: number }).opacity = night * 0.5;
        model.underglow.visible = night > 0.2;
        (model.underglow.material as Material & { opacity: number }).opacity = night * 0.35;

        // Shield bubble and star power.
        model.shield.visible = kart.shield > 0;
        if (kart.shield > 0) {
          const bubble = model.shield.material as ShaderMaterial;
          bubble.uniforms.uTime.value = time;
          bubble.uniforms.uBoost.value = kart.shield < 1.5 ? 0.55 + 0.45 * Math.sin(time * 22) : 1;
        }
        model.aura.visible = star > 0;
        if (star > 0) {
          const aura = model.aura.material as ShaderMaterial;
          aura.uniforms.uTime.value = time;
          aura.uniforms.uAmount.value = star < 1.5 ? 0.5 + 0.5 * Math.sin(time * 24) : 1;
          model.paint.emissive.copy(rainbow.setHSL((time * 0.9) % 1, 0.9, 0.5));
          model.paint.emissiveIntensity = 0.45;
        } else {
          // At night the paint glows faintly in its own color, so the karts don't vanish into the dark.
          model.paint.emissive.copy(model.paint.color);
          model.paint.emissiveIntensity = night * 0.22;
        }
        const drifting = kart.driftSide !== 0;
        for (const spark of model.sparks) spark.visible = false;

        frame.x = kart.x;
        frame.z = kart.y;
        frame.heading = kart.heading;
        frame.speed = speed;
        frame.slide = Math.abs(yawRate) * speed;
        frame.drifting = drifting;
        frame.driftCharge = kart.driftCharge;
        frame.onRoad = !onGrass;
        frame.onGrass = onGrass;
        frame.boost = kart.boost;
        frame.boostPower = kart.boostPower;
        frame.star = star;
        frame.braking = state.braking;
        effects.emitKart(state.fx, frame, dt);
      }

      clouds.drift(dt);
      skyBox.update(time);
      trackside.update(race, time, me.kart.x, me.kart.y);

      // The sun and its shadows follow the player; the sky stays around the camera.
      sun.position.set(me.kart.x + sunOffset.x, sunOffset.y, me.kart.y + sunOffset.z);
      sun.target.position.set(me.kart.x, 0, me.kart.y);
      sun.target.updateMatrixWorld();

      // Headlights go to the player and then the nearest karts.
      if (headlights.length > 0) {
        taken.length = 0;
        headlights.forEach((light, slot) => {
          let pick: KartState | null = null;
          let best = Infinity;
          for (const state of karts) {
            if (taken.includes(state)) continue;
            const distance = slot === 0 ? (state.racer === me ? -1 : Infinity) : Math.hypot(state.racer.kart.x - me.kart.x, state.racer.kart.y - me.kart.y);
            if (distance < best) {
              best = distance;
              pick = state;
            }
          }
          // Switching a light on or off would rebuild every shader, so an unused one just goes dark.
          light.intensity = pick ? 900 : 0;
          if (!pick) return;
          taken.push(pick);
          const k = pick.racer.kart;
          const c = Math.cos(k.heading);
          const s = Math.sin(k.heading);
          light.position.set(k.x + c * 38, 16, k.y + s * 38);
          light.target.position.set(k.x + c * 260, 0, k.y + s * 260);
          light.target.updateMatrixWorld();
        });
      }

      // The camera trails your kart, turning a little behind it, which makes turns and drifts feel like something.
      const lag = 1 - Math.exp(-5 * dt);
      cameraHeading += wrapAngle(me.kart.heading - cameraHeading) * lag;
      const dirX = Math.cos(cameraHeading);
      const dirZ = Math.sin(cameraHeading);
      const mySpeed = speedOf(me.kart);
      const boosting = me.kart.boost > 0;
      const shake = boosting ? 0.9 : Math.min(0.5, mySpeed / 900);
      camera.position.set(me.kart.x - dirX * CAMERA.behind + (Math.random() - 0.5) * shake, CAMERA.height + (Math.random() - 0.5) * shake, me.kart.y - dirZ * CAMERA.behind + (Math.random() - 0.5) * shake);
      camera.lookAt(me.kart.x + dirX * CAMERA.lookAhead, 10, me.kart.y + dirZ * CAMERA.lookAhead);
      // Speed and boosting stretch the view, so it feels fast.
      const fovGoal = boosting ? CAMERA.boostFov : CAMERA.fov + Math.min(1, mySpeed / 330) * CAMERA.speedFov;
      fov = easeToward(fov, fovGoal, dt, boosting ? 9 : 5);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      skyBox.group.position.copy(camera.position);
      mountains.position.set(camera.position.x, 0, camera.position.z);

      speedStrength = easeToward(speedStrength, Math.max(0, Math.min(1, (mySpeed - 230) / 130)) * 0.45 + (boosting ? 0.55 : 0), dt, 6);
      effects.update(race, dt, time, camera, renderer.domElement.height, speedStrength);
      scenery.update(time, camera.position);
      const pixelsPerUnit = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (const layer of sceneryLayers) layer.setScale(pixelsPerUnit);

      // Draw with glow if it works and the device keeps up, otherwise plainly.
      if (post) post.setGlow(0.18 + night * 0.45 + (boosting ? 0.25 : 0), 1.15 - night * 0.15);
      if (!post?.render(seconds)) renderer.render(scene, camera);
    },
  };
}
