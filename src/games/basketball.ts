// Basketball shootout in 3D: run anywhere on the half court with W/A/S/D, and hold Space to
// shoot past the defender. Shots aim at the hoop by themselves; the power meter decides
// whether they go in. You have 60 seconds; shots from beyond the arc are worth 3.

import type { Unsubscribe } from "firebase/firestore";
import { createMenuGroup } from "./menuGroup";
import { createPicker } from "./basketballPicker";
import { createGameCanvas, loadBest, saveBest } from "./canvas";
import type { Court3D } from "./court3d";
import {
  BALL_RADIUS,
  BOARD,
  COURT,
  HOOP,
  clockText,
  easeToward,
  guardSpot,
  isBlocked,
  keepApart,
  meterAt,
  nextGreenMoment,
  pointsFor,
  shotFromMeter,
} from "./hoops";
import {
  OVERLAY_HEIGHT,
  OVERLAY_WIDTH,
  burstConfetti,
  drawCallout,
  drawConfetti,
  drawMeter,
  drawNameTag,
  loadCalloutFont,
  updateConfetti,
  type CalloutTone,
  type Confetti,
} from "./overlay";
import { bounceOffBoard, bounceOffFloor, bounceOffRim, floorDistance, moveBall, passesThroughHoop, type Ball, type Vec3 } from "./physics";
import type { ScoresApi } from "../leaderboard";
import { REACH_UNITS, headingToward, reachInWorld, turnToward, type Pose, type Reach } from "./players3d";
import type { VersusApi } from "./versus";
import { createLobby } from "./versusLobby";
import { SEND_PER_SECOND, blendPose, fromLiveState, resultHeadline, toLiveState, type MatchInfo, type Opponent } from "./versusSync";

const GAME_SECONDS = 60;
const BEST_KEY = "busy.basketball.bestScore";
const MESSAGE_SECONDS = 1.4;

/** Where players can go: inside the half court's lines. */
const BOUNDS = { minX: COURT.halfCourt + 0.4, maxX: COURT.baseline - 0.5, minZ: -COURT.sideline + 0.3, maxZ: COURT.sideline - 0.3 };
const RUN_SPEED = 5.8;
const JUMP_SPEED = 8;
const CHARACTER_GRAVITY = 30;
const DEFENDER_SPEED = 4.4;
/** How quickly the defender can speed up, slow down, or change direction, so it drifts and overshoots instead of snapping into place. */
const DEFENDER_ACCELERATION = 9;
/** How lazily the defender turns to face you, so it doesn't whip around when you run past it. */
const DEFENDER_TURN_RATE = 6;
/** The defender plays you when you're this close; farther away, it wanders. */
const GUARD_RANGE = 5.5;
/** Players can't get closer than this to each other. */
const PERSONAL_SPACE = 0.85;
const HANDS_RADIUS = 0.32;
/** How long before your release the defender leaves the floor, so its arms are up as the ball leaves your hands. */
const JUMP_LEAD = 0.2;
/** How long the player celebrates a basket, unless it starts running again first. */
const CHEER_SECONDS = 1.3;
/** How long the player's arms stay up after a shot. */
const FOLLOW_THROUGH_SECONDS = 0.4;
/** How many small physics steps the ball takes each frame, so it can't skip through the rim. */
const BALL_STEPS = 4;
/** The "3, 2, 1" before a live match starts. */
const COUNTDOWN_SECONDS = 3;
/** How long to wait for the other player's final score before showing the result without it. */
const RESULT_WAIT_SECONDS = 5;

interface Mover {
  /** Where its feet are. */
  position: Vec3;
  vy: number;
  heading: number;
  squash: number;
  runPhase: number;
  running: boolean;
  lean: number;
}

type Phase = "loading" | "ready" | "countdown" | "playing" | "over" | "unavailable";

/** A live match with someone from the group: who they are and the latest we've heard from them. */
interface LiveMatch {
  id: string;
  opponent: Opponent;
  /** Stops listening to the other player. */
  stop: Unsubscribe;
  /** The other player's body as drawn now, gliding toward `target`. */
  pose: Pose;
  target: Pose | null;
  ball: Ball;
  ballHeld: boolean;
  /** Where their ball is when they're holding it; it eases there between updates. */
  heldAt: Vec3;
  score: number;
  /** Their 60 seconds are up. */
  done: boolean;
  /** Seconds until we next send our own state. */
  sendIn: number;
}
/** The defender's mood: playing defense, celebrating a block, or sulking after you score. */
type Mood = "defend" | "celebrate" | "sulk";
type Control = "left" | "right" | "up" | "down" | "shoot";

/**
 * How the defender is playing you right now. It switches every second or two:
 * guarding up close or a little off to one side, sagging back by the hoop,
 * sliding side to side, or lunging at you like it's going for a steal.
 * When you start a shot, it rushes out to contest it.
 */
interface DefensePlan {
  kind: "guard" | "sag" | "slide" | "lunge" | "contest";
  secondsLeft: number;
  /** How far from you (or, when sagging, from the hoop) it stands. */
  distance: number;
  /** How far off to one side of the straight line between you and the hoop. */
  side: number;
  pace: number;
  /** How quickly it notices where you've moved: lower means slower to react, so fakes work better. */
  reaction: number;
}

/** Rushing out to stand right in front of a shooter, until a moment after the shot. */
const contestPlan = (): DefensePlan => ({ kind: "contest", secondsLeft: Infinity, distance: 1, side: 0, pace: 1.4, reaction: 6 });

/**
 * How likely the defender is to read your shot and time its jump to the meter:
 * sometimes up close, now and then from a few steps away, and never from far off.
 */
function chanceToReadShot(gap: number): number {
  return gap < 1.8 ? 0.4 : gap < 3 ? 0.2 : 0;
}

function pickDefensePlan(): DefensePlan {
  const roll = Math.random();
  if (roll < 0.15) return { kind: "lunge", secondsLeft: 0.45, distance: 0, side: 0, pace: 1.5, reaction: 6 };
  const secondsLeft = 0.9 + Math.random() * 1.3;
  if (roll < 0.5) return { kind: "guard", secondsLeft, distance: 1.2 + Math.random(), side: (Math.random() - 0.5) * 1.6, pace: 1.1, reaction: 3.5 };
  if (roll < 0.75) return { kind: "sag", secondsLeft, distance: 1.8 + Math.random() * 0.8, side: (Math.random() - 0.5) * 1.2, pace: 0.9, reaction: 2 };
  return { kind: "slide", secondsLeft, distance: 1.6, side: 0, pace: 1.2, reaction: 2.5 };
}

/** Which game control each key works. Arrow keys work too, for anyone who prefers them. */
const KEYS: Record<string, Control> = {
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
  w: "up",
  arrowup: "up",
  s: "down",
  arrowdown: "down",
  " ": "shoot",
};

/**
 * The basketball game. Pass `versusApi` to let people in a group play each other live;
 * without it, the game is solo against the computer.
 */
export function createBasketballGame(versusApi?: VersusApi, scores?: ScoresApi): HTMLElement {
  const container = document.createElement("section");
  container.className = "panel game";
  container.innerHTML = `
    <div class="game-header">
      <h2>Basketball</h2>
      <p class="game-stats" aria-live="polite"></p>
    </div>
  `;
  const stats = container.querySelector<HTMLParagraphElement>(".game-stats")!;
  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "game-start";
  // A small play triangle in front of the words, the way "Play with your group" has its icon.
  const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>';
  const setStartLabel = (label: string) => {
    startButton.innerHTML = `${PLAY_ICON}<span></span>`;
    startButton.querySelector("span")!.textContent = label;
  };
  setStartLabel("Loading…");
  startButton.disabled = true;
  const touchControls = document.createElement("div");
  touchControls.className = "touch-controls";
  touchControls.innerHTML = `
    <div class="touch-pad">
      <button type="button" data-control="up" aria-label="Run back">▲</button>
      <button type="button" data-control="left" aria-label="Run left">◀</button>
      <button type="button" data-control="down" aria-label="Run forward">▼</button>
      <button type="button" data-control="right" aria-label="Run right">▶</button>
    </div>
    <button type="button" class="touch-shoot" data-control="shoot">Shoot</button>
  `;
  const status = document.createElement("p");
  status.className = "game-status";
  status.textContent = "Setting up the court…";

  const picker = createPicker();
  // The start screen over the court: pick characters and colors (the court behind updates as
  // you pick), then Play. It comes back after each game with the final score.
  const setup = document.createElement("div");
  setup.className = "game-setup";
  const setupTitle = document.createElement("h3");
  setupTitle.textContent = "Set up your game";
  const setupNote = document.createElement("p");
  setupNote.className = "game-setup-note";
  setupNote.hidden = true;
  // "How to play" is the third closed heading, under Players and Court.
  const howToGroup = createMenuGroup("How to play", [createHowTo()]);
  const helpButton = document.createElement("button");
  helpButton.type = "button";
  helpButton.className = "game-help";
  helpButton.textContent = "?";
  helpButton.setAttribute("aria-label", "How to play");
  helpButton.setAttribute("aria-expanded", "false");
  // The start screen shows one panel at a time: the choices (three closed headings) or the group lobby.
  type SetupPanel = "choices" | "lobby";
  let panel: SetupPanel = "choices";
  const groupButton = document.createElement("button");
  groupButton.type = "button";
  groupButton.className = "game-group-button";
  // A little two-people icon in front of the words, so it reads as "with others".
  groupButton.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><circle cx="17" cy="9" r="2.6" /><path d="M2.5 19c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5z" /><path d="M15.8 13.7c3.2-.4 5.7 1.4 5.7 4.3h-4.1c0-1.6-.6-3.1-1.6-4.3z" /></svg><span>Play with your group</span>';
  groupButton.hidden = !versusApi;
  const lobby = versusApi
    ? createLobby(versusApi, { myToy: () => picker.picks.player, onReady: (found, role) => beginVersus(found, role), onBack: () => showPanel("choices") })
    : null;
  function showPanel(next: SetupPanel): void {
    if (panel === "lobby" && next !== "lobby") lobby?.hide();
    panel = next;
    picker.element.hidden = next !== "choices";
    howToGroup.element.hidden = next !== "choices";
    startButton.hidden = next === "lobby";
    groupButton.hidden = !versusApi || next === "lobby";
    if (next === "lobby") lobby?.show();
  }
  const showHowTo = (open: boolean) => {
    showPanel("choices");
    howToGroup.setOpen(open);
  };
  // The "?" opens the How to play heading, and closes it when pressed again.
  helpButton.addEventListener("click", () => showHowTo(!howToGroup.element.open));
  howToGroup.element.addEventListener("toggle", () => helpButton.setAttribute("aria-expanded", String(howToGroup.element.open)));
  groupButton.addEventListener("click", () => showPanel("lobby"));
  setup.append(helpButton, setupTitle, setupNote, picker.element, howToGroup.element, ...(lobby ? [lobby.element] : []), startButton, groupButton);
  loadCalloutFont();
  const pressed: Record<Control, boolean> = { left: false, right: false, up: false, down: false, shoot: false };
  let phase: Phase = "loading";
  let timeLeft = GAME_SECONDS;
  let score = 0;
  let best = loadBest(BEST_KEY, 0);
  // The live match with someone from the group, or null when playing alone.
  let live: LiveMatch | null = null;
  let countdown = 0;

  const player = newMover({ x: -1.5, y: 0, z: 1.5 }, 0.9);
  const defender = newMover({ x: 2.2, y: 0, z: 0.5 }, -0.9);
  // When you're far away the defender wanders: it picks a spot, walks there at its own pace, waits, and picks again.
  let wanderTarget: Vec3 = { x: 2, y: 0, z: 0 };
  let wanderPace = 1;
  let wanderWait = 0;
  let hopIn = 3;
  let jumpIn = -1;
  let mood: Mood = "defend";
  let moodTime = 0;
  // Where the defender thinks you are: it catches up a moment late, so a quick fake can shake it.
  const defenderSees: Vec3 = { ...player.position };
  const defenderVelocity = { x: 0, z: 0 };
  // The spot it's heading for glides toward each plan's spot, so a new plan doesn't make it dart sideways.
  const defenderGoal: Vec3 = { ...defender.position };
  let guarding = false;
  /** Whether last frame it was following a defense plan, so it starts gliding from where it stands. */
  let planning = false;
  let plan = pickDefensePlan();
  // Whether the defender has read this shot and will time its jump to your meter.
  let readsShot = false;

  const ball: Ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: BALL_RADIUS };
  let hasBall = true;
  let charging = false;
  let chargeSeconds = 0;
  let flightSeconds = 0;
  let followThrough = 0;
  let cheerTime = 0;
  let shotPoints = 2;
  let scoredThisShot = false;
  let blockedThisShot = false;

  let message = "";
  let messageTone: CalloutTone = "info";
  let messageTime = 0;
  let ballSquash = 0;
  const confetti: Confetti[] = [];
  let netSwish = 0;
  let netWobble = 0;
  let shake = 0;
  let clankCooldown = 0;
  let clock = 0;
  let palette = picker.palette();
  let paletteAge = 0;

  const showStats = () => {
    stats.textContent = live
      ? `You ${score} · ${live.opponent.name} ${live.score} · ${clockText(timeLeft)}`
      : `Score ${score} · ${clockText(timeLeft)} · Best ${best}`;
  };
  showStats();

  const say = (text: string, tone: CalloutTone = "info") => {
    message = text;
    messageTone = tone;
    messageTime = MESSAGE_SECONDS;
  };
  const setMood = (next: Mood, seconds: number) => {
    mood = next;
    moodTime = seconds;
  };
  const isAirborne = (mover: Mover) => mover.position.y > 0.4;

  /** Where the ball is while the player has it: held in front, dribbled while running, or raised to shoot. */
  const holdReach = (): Reach => {
    if (charging) return { forward: 26, up: 80 };
    if (player.running) {
      const bounce = Math.abs(Math.cos(player.runPhase * 0.5));
      return { forward: 25, up: BALL_RADIUS * REACH_UNITS + bounce * 22 };
    }
    return { forward: 26, up: 26 };
  };
  const holdPoint = (): Vec3 => reachInWorld(player.position, player.heading, holdReach());
  /** The defender's raised hands, which can block a shot while it's jumping. */
  const defenderHands = (): Vec3 => reachInWorld(defender.position, defender.heading, { forward: 30, up: 68 });

  /** Starts a live match: you and the other player on the court, a countdown, then 60 seconds. */
  function beginVersus(found: MatchInfo, role: "host" | "guest"): void {
    if (!versusApi || !versusApi.user()) return;
    const opponent: Opponent =
      role === "host"
        ? { uid: found.guestUid, name: found.guestName, toy: found.guestToy }
        : { uid: found.hostUid, name: found.hostName, toy: found.hostToy };
    showPanel("choices");
    setup.hidden = true;
    // The host starts on the near side and the guest on the far side, so they're apart.
    const mine = { x: -1.5, y: 0, z: role === "host" ? 1.8 : -1.8 };
    const theirs = { x: -1.5, y: 0, z: -mine.z };
    Object.assign(player, newMover(mine, 0.9));
    Object.assign(defender, newMover(theirs, 0.9));
    const pose = poseOf(defender, false, clock, { forward: 14, up: 20 }, { forward: -12, up: 22 });
    live = {
      id: found.id,
      opponent,
      stop: () => undefined,
      pose,
      target: null,
      ball: { x: theirs.x, y: 1, z: theirs.z, vx: 0, vy: 0, vz: 0, r: BALL_RADIUS },
      ballHeld: true,
      heldAt: { ...theirs },
      score: 0,
      done: false,
      sendIn: 0,
    };
    live.stop = versusApi.watchLive(found.id, opponent.uid, receive, () => say(`Lost touch with ${opponent.name}`));
    score = 0;
    timeLeft = GAME_SECONDS;
    hasBall = true;
    charging = false;
    phase = "countdown";
    countdown = COUNTDOWN_SECONDS;
    say(String(COUNTDOWN_SECONDS));
    showStats();
  }

  /** The other player sent their latest position, ball, and score. */
  function receive(raw: unknown): void {
    const match = live;
    const state = fromLiveState(raw, clock);
    if (!match || !state) return;
    match.target = state.pose;
    match.ballHeld = state.ballHeld;
    if (state.ballHeld) match.heldAt = { x: state.ball.x, y: state.ball.y, z: state.ball.z };
    else Object.assign(match.ball, { ...state.ball, r: BALL_RADIUS });
    if (state.score > match.score) {
      // They scored: the net swishes and confetti flies, as it would for your own basket.
      netSwish = 1;
      if (court3d) {
        const burstAt = court3d.toScreen({ ...HOOP.center, y: HOOP.center.y - 0.4 });
        burstConfetti(confetti, burstAt.x, burstAt.y);
      }
    }
    match.score = state.score;
    match.done = state.done;
    showStats();
  }

  /** Glides the other player's character and ball toward what they last sent. */
  function updateRemote(seconds: number): void {
    const match = live;
    if (!match) return;
    if (match.target) match.pose = blendPose(match.pose, match.target, seconds);
    const { pose } = match;
    Object.assign(defender, {
      position: { ...pose.position },
      vy: 0,
      heading: pose.heading,
      squash: pose.squash,
      runPhase: pose.runPhase,
      running: pose.running,
      lean: pose.lean,
    });
    if (match.ballHeld) {
      const amount = Math.min(1, seconds * 14);
      match.ball.x += (match.heldAt.x - match.ball.x) * amount;
      match.ball.y += (match.heldAt.y - match.ball.y) * amount;
      match.ball.z += (match.heldAt.z - match.ball.z) * amount;
      match.ball.vx = match.ball.vy = match.ball.vz = 0;
    } else {
      // Between updates, let their ball keep flying and bouncing.
      moveBall(match.ball, seconds);
      bounceOffFloor(match.ball, 0.55, 0.8);
    }
  }

  /** Sends our position, ball, and score to the other player. */
  function sendState(): void {
    if (!live || !versusApi) return;
    versusApi.publish(live.id, toLiveState(playerPose(), ball, hasBall, score, phase === "over"));
  }

  /** Our 60 seconds are up: tell them, wait a moment for their final score, then show who won. */
  function endVersus(match: LiveMatch): void {
    say("TIME!");
    showStats();
    sendState();
    void versusApi?.finishMatch(match.id).catch(() => undefined);
    let waited = 0;
    const check = window.setInterval(() => {
      waited += 0.25;
      sendState();
      if (!match.done && waited < RESULT_WAIT_SECONDS) return;
      window.clearInterval(check);
      match.stop();
      live = null;
      // With both final scores in, note the winner for the leaderboard (a tie has none).
      if (match.done) void versusApi?.recordWinner(match.id, score === match.score ? "" : score > match.score ? versusApi.user()?.uid ?? "" : match.opponent.uid).catch(() => undefined);
      showStats();
      setupTitle.textContent = resultHeadline(score, match.score, match.opponent.name);
      setupNote.textContent = `${score} – ${match.score}${match.done ? "" : ` (${match.opponent.name} may still be finishing)`}`;
      setupNote.hidden = false;
      setStartLabel("Play again");
      setup.hidden = false;
    }, 250);
  }

  function startGame(): void {
    phase = "playing";
    timeLeft = GAME_SECONDS;
    score = 0;
    Object.assign(player, newMover({ x: -1.5, y: 0, z: 1.5 }, 0.9));
    Object.assign(defender, newMover({ x: 2.2, y: 0, z: 0.5 }, -0.9));
    Object.assign(defenderSees, player.position);
    Object.assign(defenderVelocity, { x: 0, z: 0 });
    Object.assign(defenderGoal, defender.position);
    guarding = false;
    planning = false;
    plan = pickDefensePlan();
    setMood("defend", 0);
    hasBall = true;
    charging = false;
    setup.hidden = true;
    showHowTo(false);
    say("GO!");
    showStats();
  }
  startButton.addEventListener("click", startGame);

  function shoot(): void {
    const meter = meterAt(chargeSeconds);
    const from = holdPoint();
    charging = false;
    const velocity = shotFromMeter(from, HOOP.center, meter);
    Object.assign(ball, { ...from, vx: velocity.x, vy: velocity.y, vz: velocity.z });
    hasBall = false;
    flightSeconds = 0;
    followThrough = FOLLOW_THROUGH_SECONDS;
    // The defender keeps contesting for a moment, then goes back to its usual plans.
    plan.secondsLeft = 0.6;
    scoredThisShot = false;
    blockedThisShot = false;
    shotPoints = pointsFor(player.position, HOOP.center);
    // A little jump shot.
    if (!isAirborne(player)) player.vy = JUMP_SPEED * 0.55;
  }

  function endGame(): void {
    phase = "over";
    if (live) {
      endVersus(live);
      return;
    }
    // The group leaderboard keeps each person's best; it only saves this one if it beats the one it has.
    void scores?.recordBasketball(score).catch(() => undefined);
    if (score > best) {
      best = score;
      saveBest(BEST_KEY, best);
      say("NEW HIGH SCORE!");
    } else say("TIME!");
    showStats();
    // Let the last callout show, then bring back the start screen with the result.
    window.setTimeout(() => {
      setupTitle.textContent = `Final score: ${score}`;
      setupNote.textContent = score === best && score > 0 ? "New high score!" : `Best: ${best}`;
      setupNote.hidden = false;
      setStartLabel("Play again");
      setup.hidden = false;
    }, 1500);
  }

  // Keyboard controls, only while the game is on screen and you're not typing somewhere.
  window.addEventListener("keydown", (event) => {
    if (!container.isConnected || phase !== "playing") return;
    if ((event.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
    const control = KEYS[event.key.toLowerCase()];
    if (!control) return;
    event.preventDefault();
    pressed[control] = true;
  });
  window.addEventListener("keyup", (event) => {
    const control = KEYS[event.key.toLowerCase()];
    if (control) pressed[control] = false;
  });
  // On-screen buttons for phones and tablets: hold to run or charge a shot.
  for (const button of touchControls.querySelectorAll<HTMLButtonElement>("button")) {
    const control = button.dataset.control as Control;
    const set = (down: boolean) => (event: Event) => {
      event.preventDefault();
      if (phase === "playing" || !down) pressed[control] = down;
    };
    button.addEventListener("pointerdown", set(true));
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(type, set(false));
  }

  function updatePlayer(seconds: number): void {
    // Hold to charge (standing still, facing the hoop), let go to shoot.
    if (hasBall && pressed.shoot && !charging) {
      charging = true;
      chargeSeconds = 0;
      // The defender rushes out to contest, and may read the shot to time its jump.
      if (mood === "defend") {
        plan = contestPlan();
        readsShot = Math.random() < chanceToReadShot(floorDistance(defender.position, player.position));
        jumpIn = -1;
      }
    }
    if (charging) {
      chargeSeconds += seconds;
      player.running = false;
      player.lean = 0;
      player.heading = turnToward(player.heading, headingToward(player.position, HOOP.center), seconds);
      if (!pressed.shoot) shoot();
    } else {
      const across = (pressed.right ? 1 : 0) - (pressed.left ? 1 : 0);
      const toward = (pressed.down ? 1 : 0) - (pressed.up ? 1 : 0);
      const length = Math.hypot(across, toward);
      if (length > 0) {
        const step = (RUN_SPEED * seconds) / length;
        player.position.x = clamp(player.position.x + across * step, BOUNDS.minX, BOUNDS.maxX);
        player.position.z = clamp(player.position.z + toward * step, BOUNDS.minZ, BOUNDS.maxZ);
        player.heading = turnToward(player.heading, Math.atan2(across, toward), seconds);
      }
      player.running = length > 0 && !isAirborne(player);
      player.lean = player.running ? 0.12 : 0;
      // Celebrating a basket: happy hops facing the camera, until you start running again.
      if (length > 0) cheerTime = 0;
      if (cheerTime > 0) {
        player.heading = turnToward(player.heading, 0, seconds);
        if (!isAirborne(player) && player.vy === 0) player.vy = JUMP_SPEED * 0.4;
      }
    }
    keepApart(player.position, defender.position, PERSONAL_SPACE);
    fall(player, seconds);
  }

  /**
   * Speeds the defender up toward `target` (or slows it to a stop, with no target), easing
   * into each change of speed and direction. Leans into the move. Returns how far it still has to go.
   */
  function moveDefender(target: Vec3 | null, pace: number, seconds: number): number {
    const distance = target ? floorDistance(target, defender.position) : 0;
    // Head for the target, slowing down on the way in so it doesn't overshoot by much.
    const speed = target ? DEFENDER_SPEED * pace * Math.min(1, distance / 0.6) : 0;
    const wanted = target && distance > 0.01 ? { x: ((target.x - defender.position.x) / distance) * speed, z: ((target.z - defender.position.z) / distance) * speed } : { x: 0, z: 0 };
    const change = { x: wanted.x - defenderVelocity.x, z: wanted.z - defenderVelocity.z };
    const changeSize = Math.hypot(change.x, change.z);
    const allowed = DEFENDER_ACCELERATION * seconds;
    if (changeSize > allowed) {
      change.x *= allowed / changeSize;
      change.z *= allowed / changeSize;
    }
    defenderVelocity.x += change.x;
    defenderVelocity.z += change.z;
    defender.position.x = clamp(defender.position.x + defenderVelocity.x * seconds, BOUNDS.minX, BOUNDS.maxX);
    defender.position.z = clamp(defender.position.z + defenderVelocity.z * seconds, BOUNDS.minZ, BOUNDS.maxZ);

    const moving = Math.hypot(defenderVelocity.x, defenderVelocity.z);
    // Starts running a little above the speed where it stops, so it doesn't flicker between the two.
    defender.running = moving > (defender.running ? 0.15 : 0.4) && !isAirborne(defender);
    // Leaning forward when it moves the way it faces, back when it backpedals, easing between the two.
    const facingWay = moving > 0.3 ? (Math.sin(defender.heading) * defenderVelocity.x + Math.cos(defender.heading) * defenderVelocity.z) / moving : 0;
    defender.lean = easeToward(defender.lean, defender.running ? Math.max(-0.08, Math.min(0.12, facingWay * 0.12)) : 0, seconds, 10);
    return distance;
  }

  /** Where the current defense plan wants the defender to be. */
  function planSpot(): Vec3 {
    const hoopOnFloor = { ...HOOP.center, y: 0 };
    const across = floorDistance(defenderSees, hoopOnFloor) || 1;
    // "Sideways" is across the straight line between you and the hoop.
    const sideways = { x: -(hoopOnFloor.z - defenderSees.z) / across, z: (hoopOnFloor.x - defenderSees.x) / across };
    let spot: Vec3;
    let side = plan.side;
    if (plan.kind === "lunge") spot = { ...defenderSees };
    else if (plan.kind === "contest") spot = guardSpot(player.position, hoopOnFloor, plan.distance);
    else if (plan.kind === "sag") spot = guardSpot(hoopOnFloor, defenderSees, plan.distance);
    else spot = guardSpot(defenderSees, hoopOnFloor, plan.distance);
    if (plan.kind === "slide") side = Math.sin(clock * 3.2) * 1.3;
    return { x: spot.x + sideways.x * side, y: 0, z: spot.z + sideways.z * side };
  }

  /** Whether you're close enough for the defender to play you. It keeps playing you a bit past the edge, so it doesn't flip between guarding and wandering. */
  function isGuarding(): boolean {
    const gap = floorDistance(player.position, defender.position);
    if (!guarding && gap < GUARD_RANGE) {
      guarding = true;
      Object.assign(defenderGoal, defender.position);
    } else if (guarding && gap > GUARD_RANGE + 1) {
      guarding = false;
    }
    return guarding;
  }

  function updateDefender(seconds: number): void {
    moodTime = Math.max(0, moodTime - seconds);
    if (moodTime === 0) mood = "defend";
    const catchUp = Math.min(1, seconds * plan.reaction);
    defenderSees.x += (player.position.x - defenderSees.x) * catchUp;
    defenderSees.z += (player.position.z - defenderSees.z) * catchUp;
    const facePlayer = () => {
      defender.heading = turnToward(defender.heading, headingToward(defender.position, player.position), seconds, DEFENDER_TURN_RATE);
    };
    const wasPlanning = planning;
    planning = false;

    if (mood === "sulk") {
      moveDefender(null, 0, seconds);
      defender.lean = -0.18;
    } else if (mood === "celebrate") {
      // Happy little hops, facing you.
      moveDefender(null, 0, seconds);
      defender.lean = 0;
      facePlayer();
      if (!isAirborne(defender) && defender.vy === 0) defender.vy = JUMP_SPEED * 0.45;
    } else if (charging || plan.kind === "contest" || isGuarding()) {
      // Playing you (or running out at a shot from anywhere): follow the current plan, switching
      // plans every second or two, always facing you.
      if (!wasPlanning) Object.assign(defenderGoal, defender.position);
      planning = true;
      plan.secondsLeft -= seconds;
      if (plan.secondsLeft <= 0) plan = pickDefensePlan();
      const spot = planSpot();
      // The goal glides toward the plan's spot (quicker when rushing out to contest a shot).
      const glide = plan.kind === "contest" ? 10 : 5;
      defenderGoal.x = easeToward(defenderGoal.x, spot.x, seconds, glide);
      defenderGoal.z = easeToward(defenderGoal.z, spot.z, seconds, glide);
      moveDefender(defenderGoal, plan.pace, seconds);
      facePlayer();
      wanderWait = 0;
      // Reading the shot: jump so its arms are up just as the meter reaches the green. Once it
      // has jumped, it can't go again in time for the meter's way back down, so a pump fake works.
      const grounded = !isAirborne(defender) && defender.vy === 0;
      if (charging && readsShot && grounded && jumpIn < 0) {
        const takeoff = nextGreenMoment(chargeSeconds + JUMP_LEAD) - JUMP_LEAD;
        // Fairly often it guesses early and jumps too soon.
        const guess = Math.random() < 0.35 ? -0.15 - 0.25 * Math.random() : (Math.random() - 0.5) * 0.08;
        jumpIn = Math.max(0, takeoff - chargeSeconds + guess);
      }
    } else if (wanderWait > 0) {
      wanderWait -= seconds;
      moveDefender(null, 0, seconds);
      facePlayer();
    } else {
      defender.heading = turnToward(defender.heading, headingToward(defender.position, wanderTarget), seconds, DEFENDER_TURN_RATE);
      if (moveDefender(wanderTarget, wanderPace, seconds) < 0.15) {
        wanderWait = 0.3 + Math.random() * 1.1;
        wanderPace = 0.55 + Math.random() * 0.6;
        wanderTarget = { x: -3 + Math.random() * 7.5, y: 0, z: -3.5 + Math.random() * 7 };
      }
    }
    // Jumps when it reacts to you, plus the odd hop of its own.
    hopIn -= seconds;
    if (jumpIn >= 0) jumpIn -= seconds;
    if (!isAirborne(defender) && defender.vy === 0) {
      if (jumpIn < 0 && jumpIn > -1) {
        defender.vy = JUMP_SPEED;
        jumpIn = -1;
      } else if (hopIn <= 0 && mood === "defend") {
        defender.vy = JUMP_SPEED * 0.6;
        hopIn = 2.5 + Math.random() * 4;
      }
    }
    fall(defender, seconds);
  }

  function finishShot(): void {
    if (!scoredThisShot && !blockedThisShot && messageTime <= 0) say("Miss!", "miss");
    hasBall = true;
    if (phase === "playing" && timeLeft <= 0) endGame();
  }

  function updateBall(seconds: number): void {
    if (hasBall) return;
    flightSeconds += seconds;
    const step = seconds / BALL_STEPS;
    for (let i = 0; i < BALL_STEPS; i++) {
      const previousY = ball.y;
      moveBall(ball, step);
      // Only a jumping defender can block; standing, its arms are below the shot.
      if (!blockedThisShot && isAirborne(defender) && isBlocked(ball, defenderHands(), HANDS_RADIUS, flightSeconds)) {
        blockedThisShot = true;
        ball.vx *= -0.5;
        ball.vz *= -0.5;
        ball.vy = 3.6;
        shake = 0.3;
        setMood("celebrate", 1.2);
        say("BLOCKED!", "blocked");
      }
      const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
      if (bounceOffRim(ball, HOOP, 0.55, 1.4)) {
        netWobble = 1;
        if (speed > 5 && clankCooldown === 0 && !scoredThisShot) {
          shake = 0.25;
          clankCooldown = 0.5;
          say("CLANK!", "clank");
        }
      }
      bounceOffBoard(ball, BOARD, 0.6);
      if (!scoredThisShot && passesThroughHoop(previousY, ball, HOOP)) {
        scoredThisShot = true;
        score += shotPoints;
        setMood("sulk", 1);
        cheerTime = CHEER_SECONDS;
        netSwish = 1;
        if (court3d) {
          const burstAt = court3d.toScreen({ ...HOOP.center, y: HOOP.center.y - 0.4 });
          burstConfetti(confetti, burstAt.x, burstAt.y);
        }
        say(shotPoints === 3 ? "SPLASH! +3" : "SWISH! +2", shotPoints === 3 ? "splash" : "swish");
        showStats();
      }
      if (bounceOffFloor(ball, 0.55, 0.8) > 3.6) ballSquash = 1;
    }
    const settled = ball.y <= ball.r + 0.01 && Math.abs(ball.vy) < 1.2;
    const gone = Math.abs(ball.x) > 12 || Math.abs(ball.z) > 9;
    if (settled || gone || flightSeconds > 4) finishShot();
  }

  function update(seconds: number): void {
    clock += seconds;
    messageTime = Math.max(0, messageTime - seconds);
    ballSquash = Math.max(0, ballSquash - seconds * 5);
    netSwish = Math.max(0, netSwish - seconds * 1.6);
    netWobble = Math.max(0, netWobble - seconds * 2.5);
    shake = Math.max(0, shake - seconds);
    clankCooldown = Math.max(0, clankCooldown - seconds);
    followThrough = Math.max(0, followThrough - seconds);
    cheerTime = Math.max(0, cheerTime - seconds);
    updateConfetti(confetti, seconds);
    for (const mover of [player, defender]) if (mover.running) mover.runPhase += seconds * 14;
    paletteAge += seconds;
    if (paletteAge > 0.25) {
      palette = picker.palette();
      paletteAge = 0;
    }
    if (phase === "countdown") {
      const before = Math.ceil(countdown);
      countdown -= seconds;
      if (countdown <= 0) {
        phase = "playing";
        say("GO!");
      } else if (Math.ceil(countdown) !== before) say(String(Math.ceil(countdown)));
    }
    if (phase === "playing") {
      const before = Math.ceil(timeLeft);
      timeLeft = Math.max(0, timeLeft - seconds);
      if (Math.ceil(timeLeft) !== before) showStats();
      // Time's up: a shot already in the air still counts (a buzzer beater!).
      if (timeLeft <= 0 && hasBall) endGame();
      updatePlayer(seconds);
      if (!live) updateDefender(seconds);
    } else {
      player.running = false;
      fall(player, seconds);
      if (!live) {
        defender.running = false;
        fall(defender, seconds);
      }
    }
    if (live) {
      updateRemote(seconds);
      live.sendIn -= seconds;
      if (live.sendIn <= 0) {
        live.sendIn = 1 / SEND_PER_SECOND;
        sendState();
      }
    }
    if (hasBall) Object.assign(ball, { ...holdPoint(), vx: 0, vy: 0, vz: 0 });
    updateBall(seconds);
  }

  /** The player's pose: holding or dribbling the ball, arms up after a shot, or swinging its arms as it runs. */
  function playerPose(): Pose {
    const swing = player.running ? Math.sin(player.runPhase) * 6 : 0;
    let frontHand: Reach = { forward: 14 + swing, up: 20 };
    let backHand: Reach = { forward: -12 - swing, up: 22 };
    if (hasBall) {
      // The front paw rests on top of the ball, following it down partway when dribbling.
      const held = holdReach();
      frontHand = { forward: held.forward - 3, up: Math.max(held.up + BALL_RADIUS * REACH_UNITS * 0.7, 20) };
      if (!player.running) backHand = { forward: frontHand.forward - 12, up: held.up - 2 };
    } else if (cheerTime > 0) {
      // A fist pump with one arm, the other paw on its hip.
      frontHand = { forward: 10, up: 62 + Math.sin(clock * 16) * 10 };
      backHand = { forward: -4, up: 22 };
    } else if (followThrough > 0) {
      frontHand = { forward: 26, up: 70 };
      backHand = { forward: 18, up: 72 };
    }
    // Squints happily while celebrating.
    return poseOf(player, cheerTime > 0 || isBlinking(clock), clock, frontHand, backHand);
  }

  /** The defender's pose: it flaps for joy after a block, droops after you score, reaches up in a jump, and waves its arms in your face. */
  function defenderPose(): Pose {
    if (live) return { ...live.pose, time: clock + 0.7 };
    const swing = defender.running ? Math.sin(defender.runPhase) * 6 : 0;
    const flap = Math.sin(clock * 20) * 5;
    let frontHand: Reach = { forward: 16 + swing, up: 20 };
    let backHand: Reach = { forward: -12 - swing, up: 22 };
    if (mood === "celebrate") {
      frontHand = { forward: 22 + flap, up: 66 };
      backHand = { forward: 10 - flap, up: 70 };
    } else if (mood === "sulk") {
      frontHand = { forward: 8, up: 10 };
      backHand = { forward: -6, up: 12 };
    } else if (isAirborne(defender)) {
      frontHand = { forward: 30, up: 68 };
      backHand = { forward: 24, up: 72 };
    } else if (floorDistance(defender.position, player.position) < 2.4) {
      const wave = Math.sin(clock * 9) * 7;
      frontHand = { forward: 26, up: 44 + wave };
      backHand = { forward: 20, up: 46 - wave };
    }
    // Squints happily while celebrating.
    return poseOf(defender, mood === "celebrate" || isBlinking(clock + 1.3), clock + 0.7, frontHand, backHand);
  }

  const game = createGameCanvas(OVERLAY_WIDTH, OVERLAY_HEIGHT);
  // The stage stacks the 3D court under the flat canvas, which draws the meter, messages, and confetti.
  const stage = document.createElement("div");
  stage.className = "game-stage";
  stage.append(game.canvas, setup, status);
  container.append(stage, touchControls);

  let court3d: Court3D | null = null;
  import("./court3d")
    .then(({ createCourt3D }) => {
      court3d = createCourt3D();
      stage.prepend(court3d.canvas);
      status.remove();
      phase = "ready";
      startButton.disabled = false;
      setStartLabel("Play");
    })
    .catch(() => {
      phase = "unavailable";
      setup.hidden = true;
    showHowTo(false);
      status.textContent = "Basketball needs 3D graphics, which this browser can't show. Try another browser, or turn on hardware acceleration.";
    });

  function draw(seconds: number): void {
    const c = game.context;
    c.clearRect(0, 0, OVERLAY_WIDTH, OVERLAY_HEIGHT);
    if (!court3d) return;
    stage.style.transform = shake > 0 ? `translate(${(Math.random() - 0.5) * shake * 12}px, ${(Math.random() - 0.5) * shake * 12}px)` : "";
    court3d.render(
      {
        colors: palette,
        playerToy: picker.picks.player,
        defenderToy: live ? live.opponent.toy : picker.picks.defender,
        playerPose: playerPose(),
        defenderPose: defenderPose(),
        ball,
        otherBall: live ? live.ball : null,
        ballSquash,
        netSwish,
        netWobble,
        time: clock,
      },
      seconds,
    );
    drawConfetti(c, confetti);
    if (live) {
      const above = court3d.toScreen({ ...defender.position, y: defender.position.y + 2.4 });
      drawNameTag(c, above.x, above.y, live.opponent.name, palette);
    }
    if (charging) {
      const above = court3d.toScreen({ ...player.position, y: player.position.y + 2.4 });
      drawMeter(c, above.x, above.y, meterAt(chargeSeconds));
    }
    if (messageTime > 0) drawCallout(c, message, messageTone, MESSAGE_SECONDS - messageTime, messageTime, palette);
  }

  game.loop((seconds) => {
    update(seconds);
    draw(seconds);
  });
  return container;
}

/** The "How to play" card: the controls (keys, or the on-screen buttons on touch screens) and a few tips. */
function createHowTo(): HTMLElement {
  const element = document.createElement("div");
  element.className = "game-howto";
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const steps: [string, string][] = touch
    ? [
        ["▲ ◀ ▼ ▶", "Run around the court"],
        ["Shoot", "Hold to charge your shot"],
        ["", "Let go when the meter is in the green"],
      ]
    : [
        ["W A S D", "Run around the court"],
        ["Space", "Hold to charge your shot"],
        ["", "Let go when the meter is in the green"],
      ];
  const list = document.createElement("ul");
  for (const [keys, what] of [...steps, ["", "Shots from outside the line are worth 3"], ["", "Beat the defender with a pump fake, or shoot when it's far away"]]) {
    const item = document.createElement("li");
    const keyBox = document.createElement("span");
    keyBox.className = "game-howto-keys";
    for (const key of keys.split(" ").filter(Boolean)) {
      const cap = document.createElement("kbd");
      cap.textContent = key;
      keyBox.append(cap);
    }
    const text = document.createElement("span");
    text.textContent = what;
    item.append(keyBox, text);
    list.append(item);
  }
  element.append(list);
  return element;
}

function newMover(position: Vec3, heading: number): Mover {
  return { position: { ...position }, vy: 0, heading, squash: 0, runPhase: 0, running: false, lean: 0 };
}

function poseOf(mover: Mover, blinking: boolean, time: number, frontHand: Reach, backHand: Reach): Pose {
  const stretch = mover.vy > 0 ? Math.min(1, mover.vy / JUMP_SPEED) : 0;
  return { ...mover, position: { ...mover.position }, blinking, stretch, time, frontHand, backHand };
}

/** Gravity and landing for the player and the defender; they squash a little when they land. */
function fall(mover: Mover, seconds: number): void {
  mover.vy -= CHARACTER_GRAVITY * seconds;
  mover.position.y = Math.max(0, mover.position.y + mover.vy * seconds);
  if (mover.position.y === 0) {
    if (mover.vy < -5) mover.squash = 1;
    mover.vy = 0;
  }
  mover.squash = Math.max(0, mover.squash - seconds * 5);
}

/** A quick blink every few seconds. */
function isBlinking(seconds: number): boolean {
  return seconds % 3.4 < 0.13;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
