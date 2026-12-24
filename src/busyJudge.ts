// Decides which calendar events don't really make someone busy, like a "Break" or "Free time"
// someone put on their calendar. A small AI model reads each event's title in the browser, so
// titles never leave the person's computer. Anything it isn't sure about still counts as busy.

import type { BusyBlock } from "./busyTimes";

/** How sure the AI must be that an event is free time before the event stops counting as busy. */
export const FREE_CONFIDENCE = 0.85;

const BUSY_LABEL = "something I have to do, like class, studying, work, a meeting, or an appointment";
const FREE_LABEL = "a break, rest, or free time";
const MODEL = "Xenova/nli-deberta-v3-xsmall";
// Titles the calendar fills in itself when there is nothing to judge.
const UNJUDGEABLE_TITLES = new Set(["busy", "(no title)", ""]);

/** Gives how likely (0 to 1) it is that an event with this title is free time. */
export type FreeTimeScorer = (title: string) => Promise<number>;

export interface JudgedBlocks {
  /** The events that still make the person busy. */
  busy: BusyBlock[];
  /** The events the AI is confident are free time, left out of the busy times. */
  freed: BusyBlock[];
}

// Scores are kept in this browser, so a title is only ever judged once instead of after every page reload.
const SAVED_SCORES_KEY = "grouptivities-free-time-scores";

function loadSavedScores(): Map<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_SCORES_KEY) ?? "{}") as Record<string, unknown>;
    return new Map(Object.entries(saved).filter((entry): entry is [string, number] => typeof entry[1] === "number"));
  } catch {
    return new Map();
  }
}

function saveScores(scores: Map<string, number>): void {
  try {
    localStorage.setItem(SAVED_SCORES_KEY, JSON.stringify(Object.fromEntries(scores)));
  } catch {
    // Storage can be full or blocked; the scores just won't be remembered next time.
  }
}

const scoresByTitle = loadSavedScores();

/** Splits blocks into those that make someone busy and those the AI is confident are free time. Any trouble judging a title counts it as busy. */
export async function splitFreeTimeEvents(blocks: BusyBlock[], scoreTitle: FreeTimeScorer): Promise<JudgedBlocks> {
  const titles = new Set<string>();
  for (const block of blocks) {
    const title = block.title?.trim() ?? "";
    if (!UNJUDGEABLE_TITLES.has(title.toLowerCase()) && !scoresByTitle.has(title)) titles.add(title);
  }
  for (const title of titles) {
    try {
      scoresByTitle.set(title, await scoreTitle(title));
    } catch {
      // Nothing is stored, so the title is tried again next time and counts as busy until then.
    }
  }
  if (titles.size > 0) saveScores(scoresByTitle);
  const busy: BusyBlock[] = [];
  const freed: BusyBlock[] = [];
  for (const block of blocks) {
    const score = scoresByTitle.get(block.title?.trim() ?? "") ?? 0;
    (score >= FREE_CONFIDENCE ? freed : busy).push(block);
  }
  return { busy, freed };
}

/** Loads the AI model (a one-time download the browser then remembers) and returns a scorer that uses it. */
export async function loadBrowserScorer(): Promise<FreeTimeScorer> {
  const { pipeline, env } = await import("@huggingface/transformers");
  // Run the model in a background worker, so judging a long calendar doesn't freeze the page.
  env.backends.onnx.wasm!.proxy = true;
  const classify = await pipeline("zero-shot-classification", MODEL, { dtype: "q8" });
  return async (title) => {
    const result = (await classify(title, [BUSY_LABEL, FREE_LABEL])) as { labels: string[]; scores: number[] };
    const freeIndex = result.labels.indexOf(FREE_LABEL);
    return freeIndex === -1 ? 0 : result.scores[freeIndex];
  };
}

let scorerPromise: Promise<FreeTimeScorer> | null = null;

/** Judges blocks with the browser AI. If it can't load (offline, say), every event stays busy. */
export async function leaveOutFreeTimeEvents(blocks: BusyBlock[]): Promise<JudgedBlocks> {
  try {
    scorerPromise ??= loadBrowserScorer();
    return await splitFreeTimeEvents(blocks, await scorerPromise);
  } catch {
    scorerPromise = null;
    return { busy: blocks, freed: [] };
  }
}

const NOTICE_HIDDEN_KEY = "grouptivities-hide-free-time-notice";

/** Whether the person chose "Don't show this again" on the free-time pop-up. */
export function isFreeTimeNoticeHidden(): boolean {
  try {
    return localStorage.getItem(NOTICE_HIDDEN_KEY) === "yes";
  } catch {
    return false;
  }
}

export function hideFreeTimeNotice(): void {
  try {
    localStorage.setItem(NOTICE_HIDDEN_KEY, "yes");
  } catch {
    // Storage is blocked, so the pop-up will simply show again next time.
  }
}

/** The names of the events that were left out, each once, or an empty string if none were. */
export function freedEventsMessage(freed: BusyBlock[]): string {
  const names = [...new Set(freed.map((block) => block.title?.trim() ?? ""))].filter(Boolean);
  if (names.length === 0) return "";
  const shown = names.slice(0, 5).map((name) => `"${name}"`).join(", ");
  const more = names.length > 5 ? ` and ${names.length - 5} more` : "";
  return `These events on your Google Calendar look like breaks or free time, so your group will see you as free during them: ${shown}${more}. Your Google Calendar itself is unchanged.`;
}
