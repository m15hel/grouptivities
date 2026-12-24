// Saving Squish Room in the browser's storage, and reading it back safely.

import { BUTTON_ORDER, FIRE_MAX, FRIEND_ORDER, LOG_LIMIT } from "./darkRules";
import { BUILD_STEPS, LANTERNS_NEEDED } from "./darkTypes";
import type { ResourceId, RoomState, SaveStore } from "./darkTypes";

export const SAVE_KEY = "squishRoom.v1";

const RESOURCE_IDS: ResourceId[] = ["sticks", "warmth", "snacks", "shinies", "hugs", "planks"];

/** Writes the game down. A full or blocked store is ignored, since the game still works without a save. */
export function saveState(store: SaveStore, state: RoomState): void {
  try {
    store.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Saving is a nicety; losing it must never stop the game.
  }
}

/** Reads the saved game, or null if there is none or it doesn't look right. */
export function loadState(store: SaveStore): RoomState | null {
  try {
    const raw = store.getItem(SAVE_KEY);
    if (raw === null) return null;
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    // Older saves have no planks, built or lanterns; they start at zero.
    const upgraded = {
      ...data,
      built: data.built ?? 0,
      lanterns: data.lanterns ?? 0,
      resources: isRecord(data.resources) ? { planks: 0, ...data.resources } : data.resources,
    };
    return isRoomState(upgraded) ? upgraded : null;
  } catch {
    return null;
  }
}

export function clearSave(store: SaveStore): void {
  try {
    store.removeItem(SAVE_KEY);
  } catch {
    // Nothing to clear if the store is blocked.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isStringList(value: unknown, allowed?: readonly string[]): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" && (allowed === undefined || allowed.includes(item)))
  );
}

/** True when every key is one of `allowed` and every value is a finite number. */
function isNumberMap(value: unknown, allowed?: readonly string[]): value is Record<string, number> {
  return (
    isRecord(value) &&
    Object.entries(value).every(([key, entry]) => isNumber(entry) && (allowed === undefined || allowed.includes(key)))
  );
}

function isCount(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
}

function isRoomState(data: unknown): data is RoomState {
  if (!isRecord(data) || data.version !== 1) return false;
  const { resources, friends, pending, log } = data;
  if (!isNumber(data.startedAt) || !isNumber(data.lastSeen) || !isNumber(data.sticksEarned)) return false;
  if (!isNumber(data.fireFadeAt) || !isNumber(data.gatherPresses) || !isNumber(data.groupHugs)) return false;
  if (!isNumber(data.nextLogId) || typeof data.ended !== "boolean") return false;
  if (!isCount(data.built, BUILD_STEPS) || !isCount(data.lanterns, LANTERNS_NEEDED)) return false;
  if (!isNumber(data.fire) || data.fire < 0 || data.fire > FIRE_MAX) return false;
  if (!isNumberMap(resources, RESOURCE_IDS) || !RESOURCE_IDS.every((id) => id in resources)) return false;
  if (!isNumberMap(friends, FRIEND_ORDER)) return false;
  if (!isNumberMap(data.cooldownEnds, BUTTON_ORDER)) return false;
  if (!isNumberMap(data.incomeNext)) return false;
  if (!isStringList(data.flags) || !isStringList(data.seenButtons, BUTTON_ORDER)) return false;
  if (!isStringList(data.seenResources, RESOURCE_IDS)) return false;
  if (!Array.isArray(pending) || !pending.every((item) => isRecord(item) && typeof item.id === "string" && isNumber(item.firesAt))) {
    return false;
  }
  return (
    Array.isArray(log) &&
    log.length <= LOG_LIMIT &&
    log.every((line) => isRecord(line) && isNumber(line.id) && isNumber(line.at) && typeof line.text === "string")
  );
}
