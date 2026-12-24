// 3D ball physics for the basketball game. Units are roughly meters; y points up.

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Ball extends Vec3 {
  vx: number;
  vy: number;
  vz: number;
  r: number;
}

export const GRAVITY = 19.6;

/** The hoop: a horizontal ring around `center`. */
export interface Hoop {
  center: Vec3;
  radius: number;
  /** How thick the rim's metal is. */
  tube: number;
}

/** The backboard: a flat board facing the court (toward -x), with its front face at `center`. */
export interface Board {
  center: Vec3;
  height: number;
  width: number;
}

/** Moves the ball for one time step under gravity. */
export function moveBall(ball: Ball, seconds: number): void {
  ball.vy -= GRAVITY * seconds;
  ball.x += ball.vx * seconds;
  ball.y += ball.vy * seconds;
  ball.z += ball.vz * seconds;
}

/** Reflects the ball's velocity off a surface facing `normal`, if it's moving into it. */
function bounceOffNormal(ball: Ball, normal: Vec3, bounciness: number): void {
  const into = ball.vx * normal.x + ball.vy * normal.y + ball.vz * normal.z;
  if (into >= 0) return;
  ball.vx -= (1 + bounciness) * into * normal.x;
  ball.vy -= (1 + bounciness) * into * normal.y;
  ball.vz -= (1 + bounciness) * into * normal.z;
}

/** The point on the rim's ring nearest the ball. */
function nearestRimPoint(ball: Ball, hoop: Hoop): Vec3 {
  const dx = ball.x - hoop.center.x;
  const dz = ball.z - hoop.center.z;
  const across = Math.hypot(dx, dz) || 1;
  return { x: hoop.center.x + (dx / across) * hoop.radius, y: hoop.center.y, z: hoop.center.z + (dz / across) * hoop.radius };
}

/**
 * Bounces the ball off the rim if it's touching it. A ball resting on top of the rim
 * gets a small push off to the side it leans, so it can't balance there forever.
 * Returns true if it hit.
 */
export function bounceOffRim(ball: Ball, hoop: Hoop, bounciness: number, minimumRollSpeed: number): boolean {
  const point = nearestRimPoint(ball, hoop);
  const offset = { x: ball.x - point.x, y: ball.y - point.y, z: ball.z - point.z };
  const distance = Math.hypot(offset.x, offset.y, offset.z);
  const reach = ball.r + hoop.tube;
  if (distance >= reach || distance === 0) return false;
  const normal = { x: offset.x / distance, y: offset.y / distance, z: offset.z / distance };
  bounceOffNormal(ball, normal, bounciness);
  ball.x = point.x + normal.x * reach;
  ball.y = point.y + normal.y * reach;
  ball.z = point.z + normal.z * reach;

  const sideways = Math.hypot(offset.x, offset.z);
  if (offset.y > 0 && Math.hypot(ball.vx, ball.vz) < minimumRollSpeed) {
    // Lean toward whichever side of the rim the ball sits on (outward if it's dead center).
    const lean = sideways > 0 ? { x: offset.x / sideways, z: offset.z / sideways } : { x: -1, z: 0 };
    ball.vx = lean.x * minimumRollSpeed;
    ball.vz = lean.z * minimumRollSpeed;
  }
  return true;
}

/** Bounces the ball off the front of the backboard. Returns true if it hit. */
export function bounceOffBoard(ball: Ball, board: Board, bounciness: number): boolean {
  const front = board.center.x;
  const withinBoard = Math.abs(ball.y - board.center.y) < board.height / 2 && Math.abs(ball.z - board.center.z) < board.width / 2;
  if (!withinBoard || ball.vx <= 0 || ball.x + ball.r < front || ball.x > front + 0.3) return false;
  ball.x = front - ball.r;
  ball.vx = -ball.vx * bounciness;
  return true;
}

/** Bounces the ball on the floor, losing some speed. Returns how hard it landed (its downward speed), or 0. */
export function bounceOffFloor(ball: Ball, bounciness: number, friction: number): number {
  if (ball.y - ball.r > 0 || ball.vy >= 0) return 0;
  const impact = -ball.vy;
  ball.y = ball.r;
  ball.vy = impact * bounciness;
  ball.vx *= friction;
  ball.vz *= friction;
  return impact;
}

/** A basket: the ball's center drops down through the ring, not just past its edge. */
export function passesThroughHoop(previousY: number, ball: Ball, hoop: Hoop): boolean {
  const across = Math.hypot(ball.x - hoop.center.x, ball.z - hoop.center.z);
  return ball.vy < 0 && previousY >= hoop.center.y && ball.y < hoop.center.y && across < hoop.radius - ball.r * 0.4;
}

/** How far apart two points are along the floor, ignoring height. */
export function floorDistance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
