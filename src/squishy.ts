// Just for fun: plush toys to squish while you wait for your group.

import { playToySound, setSoundsEnabled, soundsEnabled } from "./sounds";
import type { FigureControls } from "./squishy3d";
import { TOYS, TOY_IDS, type ToyId } from "./toyInfo";

const SQUISH_COUNT_KEY = "busy.squishCount";
const TOY_KEY = "busy.squishToy";

/** Picks a reaction, never the same one twice in a row so every squish feels new. */
export function pickReaction(previous: string | null, reactions: string[], random: () => number = Math.random): string {
  const choices = reactions.filter((reaction) => reaction !== previous);
  return choices[Math.floor(random() * choices.length)];
}

function loadToy(): ToyId {
  try {
    const saved = localStorage.getItem(TOY_KEY);
    return TOY_IDS.includes(saved as ToyId) ? (saved as ToyId) : "glowy";
  } catch {
    return "glowy";
  }
}

function saveToy(toy: ToyId): void {
  try {
    localStorage.setItem(TOY_KEY, toy);
  } catch {
    // Remembering the toy is just a convenience.
  }
}

/** Each toy's count is saved separately; the old single total (from when Glowy was the only toy) becomes Glowy's. */
function countKey(toy: ToyId): string {
  return `${SQUISH_COUNT_KEY}.${toy}`;
}

/** Told whenever any toy is squished, so every counter on the page can update. */
const SQUISHED_EVENT = "busy:squished";

/** How many times this toy has been squished, in this browser. */
export function squishCount(toy: ToyId): number {
  try {
    const saved = localStorage.getItem(countKey(toy));
    if (saved !== null) return Number(saved) || 0;
    return toy === "glowy" ? Number(localStorage.getItem(SQUISH_COUNT_KEY)) || 0 : 0;
  } catch {
    return 0;
  }
}

/** Adds one squish to this toy's count (from the Squish tab or the sidebar) and returns the new count. */
export function recordSquish(toy: ToyId): number {
  const count = squishCount(toy) + 1;
  try {
    localStorage.setItem(countKey(toy), String(count));
  } catch {
    // The count is just for fun; if the browser blocks storage it simply resets.
  }
  window.dispatchEvent(new CustomEvent(SQUISHED_EVENT, { detail: toy }));
  return count;
}

export function squishCountLabel(toy: ToyId, count: number): string {
  return `${TOYS[toy].label}: squished ${count} ${count === 1 ? "time" : "times"}`;
}

// An original little figure: a round head on a round body, with little arms at its sides.
const FIGURE_SVG = `
  <svg class="squishy-figure" viewBox="0 0 200 230" aria-hidden="true">
    <defs>
      <filter id="squishy-glow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="8" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
    <g class="squishy-body">
      <ellipse cx="100" cy="168" rx="52" ry="50" />
      <ellipse cx="50" cy="172" rx="11" ry="24" transform="rotate(20 50 172)" />
      <ellipse cx="150" cy="172" rx="11" ry="24" transform="rotate(-20 150 172)" />
      <circle cx="100" cy="82" r="62" />
    </g>
    <g class="squishy-face">
      <ellipse cx="80" cy="88" rx="5" ry="6.5" />
      <ellipse cx="120" cy="88" rx="5" ry="6.5" />
    </g>
    <ellipse class="squishy-blush" cx="68" cy="104" rx="9" ry="5" />
    <ellipse class="squishy-blush" cx="132" cy="104" rx="9" ry="5" />
  </svg>
`;

export interface SquishyView {
  element: HTMLElement;
}

/** The Squish tab: press the figure to squish it, and turn the lights off to see it glow. */
export function createSquishyView(): SquishyView {
  const element = document.createElement("section");
  element.className = "panel squishy";
  element.innerHTML = `
    <div class="squishy-stage">
      <p class="squishy-reaction" aria-live="polite"></p>
      <button type="button" class="squishy-button" aria-label="Squish it">${FIGURE_SVG}</button>
    </div>
    <div class="toy-picker" role="radiogroup" aria-label="Choose a toy"></div>
    <div class="row squishy-controls">
      <span class="squishy-count"></span>
      <button type="button" class="secondary small squishy-lights">Lights off</button>
      <button type="button" class="secondary small squishy-sound" aria-pressed="true">🔊 Sound on</button>
    </div>
  `;
  const squishButton = element.querySelector<HTMLButtonElement>(".squishy-button")!;
  const reaction = element.querySelector<HTMLParagraphElement>(".squishy-reaction")!;
  const countLabel = element.querySelector<HTMLSpanElement>(".squishy-count")!;
  const lightsButton = element.querySelector<HTMLButtonElement>(".squishy-lights")!;

  let lastReaction: string | null = null;
  let figure3d: FigureControls | null = null;
  let glowing = false;
  let toy = loadToy();

  const picker = element.querySelector<HTMLDivElement>(".toy-picker")!;
  const renderPicker = () => {
    picker.replaceChildren(
      ...TOY_IDS.map((id) => {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "secondary small toy-option";
        option.setAttribute("role", "radio");
        option.setAttribute("aria-checked", String(id === toy));
        option.textContent = TOYS[id].label;
        option.addEventListener("click", () => {
          if (id === toy) return;
          toy = id;
          saveToy(id);
          showCount();
          lastReaction = null;
          figure3d?.setToy(id);
          renderPicker();
        });
        return option;
      }),
    );
  };
  renderPicker();

  // Swap in the 3D figure once three.js loads; keep the flat drawing if 3D isn't available.
  import("./squishy3d")
    .then(({ mountFigure }) => {
      figure3d = mountFigure(squishButton, toy);
      figure3d.setGlow(glowing);
    })
    .catch(() => {
      figure3d = null;
    });
  function showCount(): void {
    countLabel.textContent = squishCountLabel(toy, squishCount(toy));
  }
  showCount();
  // Squishes from the sidebar's peeking toys count too.
  window.addEventListener(SQUISHED_EVENT, (event) => {
    if ((event as CustomEvent<ToyId>).detail === toy) showCount();
  });

  const soundButton = element.querySelector<HTMLButtonElement>(".squishy-sound")!;
  const showSoundState = () => {
    const on = soundsEnabled();
    soundButton.textContent = on ? "🔊 Sound on" : "🔇 Sound off";
    soundButton.setAttribute("aria-pressed", String(on));
  };
  showSoundState();
  soundButton.addEventListener("click", () => {
    setSoundsEnabled(!soundsEnabled());
    showSoundState();
  });

  const squish = () => {
    playToySound();
    squishButton.classList.add("squished");
    figure3d?.squish();
    recordSquish(toy);
    lastReaction = pickReaction(lastReaction, TOYS[toy].reactions);
    reaction.textContent = lastReaction;
    // Restart the pop-up animation even when the same element is reused.
    reaction.classList.remove("pop");
    void reaction.offsetWidth;
    reaction.classList.add("pop");
  };
  const release = () => {
    squishButton.classList.remove("squished");
    figure3d?.release();
  };

  squishButton.addEventListener("pointerdown", squish);
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) squishButton.addEventListener(type, release);
  // Keyboard: Space or Enter squishes too.
  squishButton.addEventListener("keydown", (event) => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      squish();
    }
  });
  squishButton.addEventListener("keyup", release);

  lightsButton.addEventListener("click", () => {
    glowing = element.classList.toggle("lights-off");
    lightsButton.textContent = glowing ? "Lights on" : "Lights off";
    figure3d?.setGlow(glowing);
  });

  return { element };
}
