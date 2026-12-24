// A short first-visit guide for a group page: the page dims, a bright spotlight lands on one real button at a time, and a
// small card beside it says what the button is for. It shows once (and can be skipped at any step); a "How this works"
// button in Settings brings it back.

export interface TourStep {
  /** A CSS selector for the real button on the page that this step points at. A step without one is an introduction. */
  target?: string;
  title: string;
  text: string;
}

export const GROUP_TOUR_STEPS: TourStep[] = [
  { title: "Welcome to Grouptivities", text: "Grouptivities helps your group find when everyone is free, using your Google Calendars. You can also plan events, chat, call, and play games together." },
  { target: "#add-calendar", title: "Start here", text: "Add your Google Calendar. The group sees event names and times, so everyone can find when they are all free." },
  { target: '.side-nav-item[data-id="combined"]', title: "Combined Calendar", text: "The heatmap, the combined calendar and the best times show when everyone is free." },
  { target: '.side-nav-item[data-id="create"]', title: "Create an Event", text: "Plan something, and keep a wish list of ideas for later." },
  { target: '.side-nav-item[data-id="chat"]', title: "Chat", text: "Talk with the group, or ask the AI to help find a time." },
  { target: '.side-nav-item[data-id="connect"]', title: "Connect", text: "Start a video call, or watch a YouTube video together." },
  { target: '.side-nav-item[data-id="games"]', title: "Games and Fun", text: "Play basketball and karts, then find music, memories and more under Fun." },
  { target: '.sidebar-actions a[href="?settings"]', title: "Come back any time", text: "Open Settings and press How this works to see this guide again." },
];

const SEEN_KEY = "grouptivities-tour-seen";
const REQUEST_KEY = "grouptivities-tour-requested";
const GAP = 14;
const EDGE = 12;

export function hasSeenTour(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Remembering is just a convenience; the guide would show again next time.
  }
}

/** Asked for in Settings, which is its own page: the group page starts the guide when it opens next. */
export function requestTour(): void {
  try {
    sessionStorage.setItem(REQUEST_KEY, "1");
  } catch {
    // Without this, going back to the group just doesn't start the guide.
  }
}

/** True once after the guide was asked for. */
export function takeTourRequest(): boolean {
  try {
    const requested = sessionStorage.getItem(REQUEST_KEY) === "1";
    sessionStorage.removeItem(REQUEST_KEY);
    return requested;
  } catch {
    return false;
  }
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Where the card goes: below the button if it fits, else above it, kept inside the window. */
export function tooltipPosition(target: Box, card: { width: number; height: number }, viewport: { width: number; height: number }): { top: number; left: number } {
  const below = target.top + target.height + GAP;
  const above = target.top - card.height - GAP;
  let top = below + card.height + EDGE <= viewport.height ? below : above >= EDGE ? above : Math.max(EDGE, viewport.height - card.height - EDGE);
  top = Math.max(EDGE, top);
  const left = Math.min(Math.max(EDGE, target.left), Math.max(EDGE, viewport.width - card.width - EDGE));
  return { top, left };
}

function isShowing(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement) || element.closest("[hidden]")) return false;
  return getComputedStyle(element).display !== "none";
}

let closeCurrent: (() => void) | null = null;

/**
 * Starts the guide. Steps whose button isn't on the page are left out. Leaves the page alone if none are.
 * `onEnd` gets true when the person finished and false when they skipped.
 */
export function startTour(steps: TourStep[], onEnd?: (finished: boolean) => void): void {
  closeCurrent?.();
  const available = steps.filter((step) => !step.target || isShowing(document.querySelector(step.target)));
  // An introduction isn't worth showing without any buttons to go on to.
  if (!available.some((step) => step.target)) return;
  // An opening introduction counts as step 0, so the first button is still step 1.
  const firstNumber = available[0].target ? 1 : 0;

  const root = document.createElement("div");
  root.className = "tour";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "tour-title");
  const spotlight = document.createElement("div");
  spotlight.className = "tour-spotlight";
  const card = document.createElement("div");
  card.className = "tour-card";
  const count = document.createElement("p");
  count.className = "tour-count";
  const title = document.createElement("h2");
  title.id = "tour-title";
  title.className = "tour-title";
  const body = document.createElement("p");
  body.className = "tour-text";
  const buttons = document.createElement("div");
  buttons.className = "tour-buttons";
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "link tour-skip";
  skip.textContent = "Skip tour";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "secondary small";
  back.textContent = "Back";
  const next = document.createElement("button");
  next.type = "button";
  next.className = "small";
  card.append(count, title, body, buttons);
  root.append(spotlight, card);
  document.body.append(root);

  let index = 0;

  function findTarget(): HTMLElement | null {
    const selector = available[index].target;
    return selector ? document.querySelector<HTMLElement>(selector) : null;
  }

  function place(): void {
    const cardSize = { width: card.offsetWidth || 300, height: card.offsetHeight || 160 };
    const isIntroduction = !available[index].target;
    spotlight.classList.toggle("is-blank", isIntroduction);
    if (isIntroduction) {
      // Nothing to light up: the spotlight shrinks to nothing, which dims the whole page, and the card sits in the middle.
      spotlight.style.top = "50%";
      spotlight.style.left = "50%";
      spotlight.style.width = "0px";
      spotlight.style.height = "0px";
      card.style.top = `${Math.max(EDGE, (window.innerHeight - cardSize.height) / 2)}px`;
      card.style.left = `${Math.max(EDGE, (window.innerWidth - cardSize.width) / 2)}px`;
      return;
    }
    const target = findTarget();
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const pad = 6;
    spotlight.style.top = `${rect.top - pad}px`;
    spotlight.style.left = `${rect.left - pad}px`;
    spotlight.style.width = `${rect.width + pad * 2}px`;
    spotlight.style.height = `${rect.height + pad * 2}px`;
    const spot = tooltipPosition(rect, cardSize, { width: window.innerWidth, height: window.innerHeight });
    card.style.top = `${spot.top}px`;
    card.style.left = `${spot.left}px`;
  }

  function show(): void {
    const step = available[index];
    count.textContent = `Step ${index + firstNumber} of ${available.length - 1 + firstNumber}`;
    title.textContent = step.title;
    body.textContent = step.text;
    buttons.replaceChildren(...(index === 0 ? [skip, next] : [skip, back, next]));
    next.textContent = index === available.length - 1 ? "Done" : "Next";
    findTarget()?.scrollIntoView({ block: "center", inline: "nearest" });
    place();
    next.focus();
  }

  function finish(finished: boolean): void {
    closeCurrent = null;
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, true);
    root.remove();
    markTourSeen();
    onEnd?.(finished);
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === "Escape") finish(false);
  }

  skip.addEventListener("click", () => finish(false));
  back.addEventListener("click", () => {
    index = Math.max(0, index - 1);
    show();
  });
  next.addEventListener("click", () => {
    if (index === available.length - 1) return finish(true);
    index += 1;
    show();
  });
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
  closeCurrent = () => {
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, true);
    root.remove();
  };
  show();
}
