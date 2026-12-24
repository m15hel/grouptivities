// What the sound system remembers between visits: whether it is muted, and the music and effects volumes.

export const MUTED_KEY = "busy.kart.muted";
export const MUSIC_VOLUME_KEY = "busy.kart.musicVolume";
export const SFX_VOLUME_KEY = "busy.kart.sfxVolume";

/** The part of localStorage that is used, so tests can pass a fake. */
export type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

/** The browser's storage, or null where it is missing or blocked. */
export function browserStorage(): SettingsStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadMuted(storage: SettingsStorage | null): boolean {
  try {
    return storage?.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMuted(storage: SettingsStorage | null, muted: boolean): void {
  try {
    storage?.setItem(MUTED_KEY, muted ? "1" : "0");
  } catch {
    // Storage can be full or blocked; the choice just won't be remembered.
  }
}

/** A saved volume from 0 to 1, or the fallback if there is none or it isn't a sensible number. */
export function loadVolume(storage: SettingsStorage | null, key: string, fallback: number): number {
  try {
    const raw = storage?.getItem(key);
    if (raw === null || raw === undefined || raw === "") return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
  } catch {
    return fallback;
  }
}

export function saveVolume(storage: SettingsStorage | null, key: string, volume: number): void {
  try {
    storage?.setItem(key, String(volume));
  } catch {
    // See saveMuted.
  }
}
