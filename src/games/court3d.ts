// The 3D half court for the basketball game, seen from a fixed TV-style camera on the
// sideline. The game runs the rules and physics; this draws its state each frame.

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { ToyId } from "../toyInfo";
import { BOARD, CORNER_THREE_LENGTH, CORNER_THREE_Z, COURT, HOOP, THREE_POINT_DISTANCE } from "./hoops";
import { OVERLAY_HEIGHT, OVERLAY_WIDTH } from "./overlay";
import type { Ball, Vec3 } from "./physics";
import { buildPlayer, posePlayer, type Player3D, type Pose } from "./players3d";

const NET_STRANDS = 12;
const NET_LENGTH = 0.75;
/** The painted lane in front of the hoop. */
const KEY = { length: 4.6, halfWidth: 1.6 };

export interface CourtColors {
  wall: string;
  floor: string;
  line: string;
  muted: string;
  accent: string;
}

export interface CourtState {
  colors: CourtColors;
  playerToy: ToyId;
  defenderToy: ToyId;
  playerPose: Pose;
  defenderPose: Pose;
  ball: Ball;
  /** The other player's ball in a live match, or null when playing alone. */
  otherBall?: Ball | null;
  ballSquash: number;
  netSwish: number;
  netWobble: number;
  time: number;
}

export interface Court3D {
  canvas: HTMLCanvasElement;
  render(state: CourtState, seconds: number): void;
  /** Where a point on the court shows up on screen, in the overlay's units. */
  toScreen(point: Vec3): { x: number; y: number };
}

/** A soft round shadow texture, shared by everything that casts one. */
function shadowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(15, 23, 42, 0.32)");
  gradient.addColorStop(1, "rgba(15, 23, 42, 0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/** An orange ball with dark seams, painted onto a texture that wraps around a sphere. */
function ballTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#f59e42";
  c.fillRect(0, 0, 256, 128);
  c.strokeStyle = "#7c3a12";
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(0, 64);
  c.lineTo(256, 64);
  for (const x of [0, 64, 128, 192, 256]) {
    c.moveTo(x, 0);
    c.lineTo(x, 128);
  }
  c.stroke();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The floor picture covers the court plus a margin of out-of-bounds floor around it. */
const FLOOR = {
  x0: COURT.halfCourt - 1.2,
  x1: COURT.baseline + 2.4,
  halfDepth: COURT.sideline + 1.6,
  pixelsPerMeter: 110,
};
const FLOOR_WIDTH = FLOOR.x1 - FLOOR.x0;
const FLOOR_DEPTH = FLOOR.halfDepth * 2;

/** A little deterministic "randomness" so every plank looks a bit different, but the same every time. */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Paints the whole floor: wood planks with the court's lines and painted lane on top. The paint
 * uses the chosen court color (`accent`), so the wood stays natural while the court is yours.
 */
function paintFloor(canvas: HTMLCanvasElement, accent: string): void {
  const c = canvas.getContext("2d")!;
  const per = FLOOR.pixelsPerMeter;
  const px = (x: number) => (x - FLOOR.x0) * per;
  const pz = (z: number) => (z + FLOOR.halfDepth) * per;

  // Planks run along the court. The playing area is a lighter wood than the border around it.
  const plankDepth = 0.3;
  const planks = Math.ceil(FLOOR_DEPTH / plankDepth);
  for (let i = 0; i < planks; i++) {
    const top = pz(-FLOOR.halfDepth + i * plankDepth);
    const tone = noise(i) * 14 - 7;
    c.fillStyle = `hsl(31, 52%, ${60 + tone * 0.5}%)`;
    c.fillRect(0, top, canvas.width, plankDepth * per + 1);
    // Short boards: end joints, staggered from row to row.
    let x = FLOOR.x0 + noise(i + 90) * 2;
    while (x < FLOOR.x1) {
      c.fillStyle = "rgba(90, 52, 20, 0.22)";
      c.fillRect(px(x), top, 1.5, plankDepth * per);
      x += 1.8 + noise(i * 7 + x) * 1.6;
    }
    c.fillStyle = "rgba(90, 52, 20, 0.28)";
    c.fillRect(0, top, canvas.width, 1.5);
  }
  // Out of bounds is a shade darker.
  c.fillStyle = "rgba(60, 30, 10, 0.2)";
  c.fillRect(0, 0, canvas.width, pz(-COURT.sideline));
  c.fillRect(0, pz(COURT.sideline), canvas.width, canvas.height - pz(COURT.sideline));
  c.fillRect(0, pz(-COURT.sideline), px(COURT.halfCourt), pz(COURT.sideline) - pz(-COURT.sideline));
  c.fillRect(px(COURT.baseline), pz(-COURT.sideline), canvas.width - px(COURT.baseline), pz(COURT.sideline) - pz(-COURT.sideline));

  // The painted lane, in the court's color.
  const laneFront = COURT.baseline - KEY.length;
  c.globalAlpha = 0.9;
  c.fillStyle = accent;
  c.fillRect(px(laneFront), pz(-KEY.halfWidth), (COURT.baseline - laneFront) * per, KEY.halfWidth * 2 * per);
  c.globalAlpha = 1;

  // White lines.
  c.strokeStyle = "#fffaf0";
  c.lineWidth = 0.08 * per;
  c.lineCap = "butt";
  c.lineJoin = "miter";
  c.strokeRect(px(COURT.halfCourt), pz(-COURT.sideline), (COURT.baseline - COURT.halfCourt) * per, COURT.sideline * 2 * per);
  c.strokeRect(px(laneFront), pz(-KEY.halfWidth), (COURT.baseline - laneFront) * per, KEY.halfWidth * 2 * per);
  const arc = (cx: number, cz: number, radius: number, from: number, to: number) => {
    c.beginPath();
    c.arc(px(cx), pz(cz), radius * per, from, to);
    c.stroke();
  };
  // Free-throw circle: solid on the court side, dashed inside the lane.
  arc(laneFront, 0, 1.8, Math.PI / 2, Math.PI * 1.5);
  c.setLineDash([0.28 * per, 0.28 * per]);
  arc(laneFront, 0, 1.8, -Math.PI / 2, Math.PI / 2);
  c.setLineDash([]);
  // Center circle at the half-court line (only its half on the court shows).
  arc(COURT.halfCourt, 0, 1.8, -Math.PI / 2, Math.PI / 2);
  // The small arc under the hoop.
  arc(HOOP.center.x, HOOP.center.z, 1.25, Math.PI / 2, Math.PI * 1.5);
  // Three-point line: an arc around the hoop, and straight lines in the corners.
  const spread = Math.asin(CORNER_THREE_Z / THREE_POINT_DISTANCE);
  arc(HOOP.center.x, HOOP.center.z, THREE_POINT_DISTANCE, Math.PI - spread, Math.PI + spread);
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(px(HOOP.center.x - CORNER_THREE_LENGTH), pz(HOOP.center.z + side * CORNER_THREE_Z));
    c.lineTo(px(COURT.baseline), pz(HOOP.center.z + side * CORNER_THREE_Z));
    c.stroke();
  }
}

/** Mixes two colors: `amount` 0 is all `a`, 1 is all `b`. */
function mix(a: string, b: string, amount: number): Color {
  return new Color(a).lerp(new Color(b), amount);
}

/**
 * Sets up the 3D court in a canvas and returns a way to draw each frame.
 * Throws if the browser can't do WebGL.
 */
export function createCourt3D(): Court3D {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setSize(OVERLAY_WIDTH, OVERLAY_HEIGHT, false);
  renderer.domElement.className = "game-canvas-3d";

  const scene = new Scene();
  // On the near sideline, up in the stands, like a TV broadcast.
  const camera = new PerspectiveCamera(42, OVERLAY_WIDTH / OVERLAY_HEIGHT, 0.1, 100);
  camera.position.set(-0.4, 9.6, 15.2);
  camera.lookAt(-0.4, 0.5, 0.2);

  // Warm light from above, like a gym, with a cool fill from the side.
  scene.add(new HemisphereLight(0xfff6e8, 0x8a6a4a, 1.5));
  const keyLight = new DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(3, 8, 6);
  const fillLight = new DirectionalLight(0x9db8ff, 0.35);
  fillLight.position.set(-5, 3, -4);
  scene.add(keyLight, fillLight);

  // The wood floor, with the lines painted on it.
  const floorCanvas = document.createElement("canvas");
  floorCanvas.width = Math.round(FLOOR_WIDTH * FLOOR.pixelsPerMeter);
  floorCanvas.height = Math.round(FLOOR_DEPTH * FLOOR.pixelsPerMeter);
  const floorTexture = new CanvasTexture(floorCanvas);
  floorTexture.colorSpace = SRGBColorSpace;
  floorTexture.anisotropy = 8;
  const floor = new Mesh(new PlaneGeometry(FLOOR_WIDTH, FLOOR_DEPTH), new MeshStandardMaterial({ map: floorTexture, roughness: 0.45, metalness: 0.02 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((FLOOR.x0 + FLOOR.x1) / 2, 0, 0);
  scene.add(floor);

  // Dark floor around the court, and a wall behind it with a padded stripe along the bottom.
  const surroundMaterial = new MeshStandardMaterial({ roughness: 0.9 });
  const surround = new Mesh(new PlaneGeometry(120, 80), surroundMaterial);
  surround.rotation.x = -Math.PI / 2;
  surround.position.set(0, -0.02, -20);
  scene.add(surround);
  const wallMaterial = new MeshStandardMaterial({ roughness: 0.95 });
  const wall = new Mesh(new PlaneGeometry(120, 14), wallMaterial);
  wall.position.set(0, 7, -13);
  scene.add(wall);
  const padMaterial = new MeshStandardMaterial({ roughness: 0.8 });
  const pad = new Mesh(new BoxGeometry(120, 1.6, 0.3), padMaterial);
  pad.position.set(0, 0.8, -12.85);
  scene.add(pad);

  // The hoop, like a real one: a padded base on the floor behind the baseline, a pole, a boom
  // arm out to a white backboard with an orange square, and an orange rim.
  const hoop = HOOP.center;
  const metal = new MeshStandardMaterial({ color: 0x8b929c, roughness: 0.4, metalness: 0.6 });
  const baseMaterial = new MeshStandardMaterial({ roughness: 0.8 });
  const poleX = COURT.baseline + 1;
  const topY = BOARD.center.y + 0.7;
  const base = new Mesh(new BoxGeometry(0.7, 1.8, 1.1), baseMaterial);
  base.position.set(poleX, 0.9, 0);
  const pole = new Mesh(new CylinderGeometry(0.11, 0.11, topY - 1.8, 16), metal);
  pole.position.set(poleX, 1.8 + (topY - 1.8) / 2, 0);
  const armLength = poleX - (BOARD.center.x + 0.1);
  const arm = new Mesh(new BoxGeometry(armLength, 0.14, 0.14), metal);
  arm.position.set(BOARD.center.x + 0.1 + armLength / 2, topY, 0);
  const boardMaterial = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const board = new Mesh(new BoxGeometry(0.1, BOARD.height, BOARD.width), boardMaterial);
  board.position.set(BOARD.center.x + 0.05, BOARD.center.y, BOARD.center.z);
  scene.add(base, pole, arm, board);
  // The orange square on the board, as four thin bars.
  const orangeMaterial = new MeshStandardMaterial({ color: 0xf36d21, roughness: 0.5 });
  const squareX = BOARD.center.x - 0.015;
  const square = (y: number, z: number, height: number, depth: number) => {
    const bar = new Mesh(new BoxGeometry(0.03, height, depth), orangeMaterial);
    bar.position.set(squareX, hoop.y + y, z);
    scene.add(bar);
  };
  square(0.08, 0, 0.04, 0.64);
  square(0.55, 0, 0.04, 0.64);
  square(0.315, -0.3, 0.51, 0.04);
  square(0.315, 0.3, 0.51, 0.04);
  const bracket = new Mesh(new BoxGeometry(BOARD.center.x - (hoop.x + HOOP.radius), 0.06, 0.1), orangeMaterial);
  bracket.position.set((BOARD.center.x + hoop.x + HOOP.radius) / 2, hoop.y, hoop.z);
  const rim = new Mesh(new TorusGeometry(HOOP.radius, HOOP.tube * 1.4, 12, 48), orangeMaterial);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(hoop.x, hoop.y, hoop.z);
  scene.add(bracket, rim);

  const netPositions = new Float32Array(NET_STRANDS * 6 * 3);
  const netGeometry = new BufferGeometry();
  netGeometry.setAttribute("position", new BufferAttribute(netPositions, 3));
  const netMaterial = new LineBasicMaterial({ color: 0xf5f5f5, transparent: true, opacity: 0.9 });
  const net = new LineSegments(netGeometry, netMaterial);
  net.position.set(hoop.x, hoop.y, hoop.z);
  scene.add(net);

  // Ball and soft shadows.
  // A basketball: orange leather with dark seams.
  const ballMesh = new Mesh(new SphereGeometry(1, 32, 24), new MeshStandardMaterial({ map: ballTexture(), roughness: 0.7 }));
  scene.add(ballMesh);
  // The other player's ball in a live match: a bit paler so the two are easy to tell apart.
  const otherBallMesh = new Mesh(ballMesh.geometry, new MeshStandardMaterial({ map: ballTexture(), color: 0xc9d6ff, roughness: 0.7 }));
  otherBallMesh.visible = false;
  scene.add(otherBallMesh);
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
  const makeShadow = () => {
    const shadow = new Mesh(new PlaneGeometry(1, 1), shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    scene.add(shadow);
    return shadow;
  };
  const shadows = { player: makeShadow(), defender: makeShadow(), ball: makeShadow(), otherBall: makeShadow() };

  let player: { toy: ToyId; model: Player3D } | null = null;
  let defender: { toy: ToyId; model: Player3D } | null = null;
  let lastColors = "";
  const spinAxis = new Vector3(0, 0, 1);

  /** Swaps in a new 3D character when the picker changes. */
  function cast(current: typeof player, toy: ToyId): NonNullable<typeof player> {
    if (current?.toy === toy) return current;
    if (current) scene.remove(current.model.group);
    const model = buildPlayer(toy);
    scene.add(model.group);
    return { toy, model };
  }

  function placeShadow(shadow: Mesh, at: Vec3, height: number, size: number): void {
    const scale = size * Math.max(0.4, 1 - height / 4);
    shadow.position.x = at.x;
    shadow.position.z = at.z;
    shadow.scale.set(scale, scale, 1);
  }

  /** Strands from the rim down to a narrower bottom, stretching after a swish and swaying after a rim hit. */
  function shapeNet(swish: number, wobble: number, time: number): void {
    const length = NET_LENGTH + swish * 0.25;
    const sway = Math.sin(time * 22) * (wobble * 0.08 + swish * 0.06);
    const bottomRadius = 0.3 * (1 - swish * 0.2);
    const middleRadius = (HOOP.radius + bottomRadius) / 2;
    let i = 0;
    const point = (angle: number, radius: number, y: number) => {
      netPositions[i++] = Math.cos(angle) * radius + sway * (-y / length);
      netPositions[i++] = y;
      netPositions[i++] = Math.sin(angle) * radius;
    };
    for (let strand = 0; strand < NET_STRANDS; strand++) {
      const angle = (strand / NET_STRANDS) * Math.PI * 2;
      const next = ((strand + 1) / NET_STRANDS) * Math.PI * 2;
      // Crossing strings from the rim to halfway down and on to the bottom make the diamond pattern.
      point(angle, HOOP.radius - 0.01, 0);
      point(angle + 0.25, middleRadius, -length / 2);
      point(angle + 0.25, middleRadius, -length / 2);
      point(next, bottomRadius, -length);
      point(next, HOOP.radius - 0.01, 0);
      point(angle + 0.25, middleRadius, -length / 2);
    }
    netGeometry.attributes.position.needsUpdate = true;
  }

  return {
    canvas: renderer.domElement,
    render(state, seconds) {
      const colorKey = JSON.stringify(state.colors);
      if (colorKey !== lastColors) {
        lastColors = colorKey;
        const { wall: wallColor, floor: floorColor, accent } = state.colors;
        // The paint on the wood is the court color; the room around it is tinted to match.
        paintFloor(floorCanvas, accent);
        floorTexture.needsUpdate = true;
        const room = mix(wallColor, "#3a3f47", 0.55);
        renderer.setClearColor(room);
        scene.fog = new Fog(room, 24, 60);
        surroundMaterial.color.copy(mix(floorColor, "#2a2d33", 0.7));
        wallMaterial.color.copy(room);
        padMaterial.color.copy(mix(accent, "#1a1a22", 0.45));
        baseMaterial.color.copy(mix(accent, "#1a1a22", 0.35));
      }

      player = cast(player, state.playerToy);
      defender = cast(defender, state.defenderToy);
      posePlayer(player.model, state.playerPose);
      posePlayer(defender.model, state.defenderPose);
      placeShadow(shadows.player, state.playerPose.position, state.playerPose.position.y, 1.5);
      placeShadow(shadows.defender, state.defenderPose.position, state.defenderPose.position.y, 1.5);

      // The ball rolls the way it's moving, and squashes when it lands.
      const { ball } = state;
      const speed = Math.hypot(ball.vx, ball.vz);
      if (speed > 0.05) {
        spinAxis.set(ball.vz, 0, -ball.vx).normalize();
        ballMesh.rotateOnWorldAxis(spinAxis, (speed / ball.r) * seconds);
      }
      ballMesh.position.set(ball.x, ball.y, ball.z);
      ballMesh.scale.set(ball.r * (1 + 0.28 * state.ballSquash), ball.r * (1 - 0.25 * state.ballSquash), ball.r * (1 + 0.28 * state.ballSquash));
      placeShadow(shadows.ball, ball, ball.y, 0.7);

      const other = state.otherBall ?? null;
      otherBallMesh.visible = other !== null;
      shadows.otherBall.visible = other !== null;
      if (other) {
        otherBallMesh.position.set(other.x, other.y, other.z);
        otherBallMesh.scale.setScalar(other.r);
        placeShadow(shadows.otherBall, other, other.y, 0.7);
      }

      shapeNet(state.netSwish, state.netWobble, state.time);
      renderer.render(scene, camera);
    },
    toScreen(point) {
      const projected = new Vector3(point.x, point.y, point.z).project(camera);
      return { x: ((projected.x + 1) / 2) * OVERLAY_WIDTH, y: ((1 - projected.y) / 2) * OVERLAY_HEIGHT };
    },
  };
}
