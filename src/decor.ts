// Flat cartoon versions of the Squish toys: stickers on the home page, and
// peeking over the buttons at the bottom of a group's sidebar.

import { playToySound } from "./sounds";
import { pickReaction, recordSquish } from "./squishy";
import { TOY_DRAWINGS } from "./toyDrawings";
import { TOYS, type ToyId } from "./toyInfo";

/** A toy's flat cartoon drawing, styled and placed by the `placement` CSS classes. */
export function toyDrawing(toy: ToyId, placement: string): HTMLElement {
  const holder = document.createElement("span");
  holder.className = `toy-decor ${placement}`;
  holder.setAttribute("aria-hidden", "true");
  holder.innerHTML = TOY_DRAWINGS[toy];
  return holder;
}

/**
 * All four toys in a row, peeking over the top of the sidebar's buttons.
 * Hover one and it pops up to look around; click it and it squishes and says something.
 */
export function peekingToys(): HTMLElement {
  const row = document.createElement("div");
  row.className = "sidebar-peekers";
  for (const toy of ["glowy", "puppy", "seal", "otter"] as const) {
    const peeker = toyDrawing(toy, "peeker");
    peeker.removeAttribute("aria-hidden");
    peeker.setAttribute("role", "button");
    peeker.setAttribute("aria-label", `Squish ${TOYS[toy].label}`);
    let lastReaction: string | null = null;
    peeker.addEventListener("click", () => {
      // Restart the squish so quick repeat clicks still bounce.
      peeker.classList.remove("squished");
      void peeker.offsetWidth;
      peeker.classList.add("squished");
      playToySound();
      recordSquish(toy);
      lastReaction = pickReaction(lastReaction, TOYS[toy].reactions);
      const bubble = document.createElement("span");
      bubble.className = "peeker-bubble";
      bubble.textContent = lastReaction;
      peeker.append(bubble);
      bubble.addEventListener("animationend", () => bubble.remove());
    });
    row.append(peeker);
  }
  return row;
}

/** A toy drawn as a sticker (white outline, slight tilt), placed by `placement`'s CSS class. */
export function toySticker(toy: ToyId, placement: string): HTMLElement {
  return toyDrawing(toy, `toy-sticker ${placement}`);
}
