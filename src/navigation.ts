// Remembering where someone was, so opening Settings and coming back returns them to
// the same group and section instead of the home page.

const LAST_VIEW_PREFIX = "busy.lastView.";
const SETTINGS_RETURN_KEY = "busy.settingsReturn";

/** Remembers which section of a group was open, so coming back to the group reopens it. */
export function saveLastView(groupId: string, view: string): void {
  try {
    localStorage.setItem(LAST_VIEW_PREFIX + groupId, view);
  } catch {
    // Remembering the section is just a convenience.
  }
}

/** The section last open in this group, if it's still one of the `allowed` ones. */
export function loadLastView<T extends string>(groupId: string, allowed: readonly T[]): T | null {
  try {
    const saved = localStorage.getItem(LAST_VIEW_PREFIX + groupId);
    return allowed.find((view) => view === saved) ?? null;
  } catch {
    return null;
  }
}

const SUB_TAB_PREFIX = "busy.subTab.";

/** Remembers which tab was open inside a section of a group (e.g. Wishlist inside Create an Event). */
export function saveSubTab(groupId: string, section: string, tab: string): void {
  try {
    localStorage.setItem(`${SUB_TAB_PREFIX}${groupId}.${section}`, tab);
  } catch {
    // Remembering the tab is just a convenience.
  }
}

/** The tab last open inside a section, if it's still one of the `allowed` ones, else the first. */
export function loadSubTab<T extends string>(groupId: string, section: string, allowed: readonly T[]): T {
  try {
    const saved = localStorage.getItem(`${SUB_TAB_PREFIX}${groupId}.${section}`);
    return allowed.find((tab) => tab === saved) ?? allowed[0];
  } catch {
    return allowed[0];
  }
}

/** Where Settings should send the person back to (and what to call it), noted as they leave for Settings. */
export interface SettingsReturn {
  href: string;
  label: string;
}

export function rememberSettingsReturn(href: string, label: string): void {
  try {
    sessionStorage.setItem(SETTINGS_RETURN_KEY, JSON.stringify({ href, label }));
  } catch {
    // Without this, Settings just goes back to the home page.
  }
}

/** Forgets where Settings came from (when it's opened from the home page instead). */
export function clearSettingsReturn(): void {
  try {
    sessionStorage.removeItem(SETTINGS_RETURN_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Where Settings came from, or null when it didn't come from a group. Only links back
 * into this same app (a group page) are accepted.
 */
export function loadSettingsReturn(origin: string): SettingsReturn | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SETTINGS_RETURN_KEY) ?? "null") as Partial<SettingsReturn> | null;
    if (!saved || typeof saved.href !== "string" || typeof saved.label !== "string" || saved.label === "") return null;
    const url = new URL(saved.href, origin);
    if (url.origin !== origin || !url.searchParams.get("group")) return null;
    return { href: url.pathname + url.search, label: saved.label };
  } catch {
    return null;
  }
}
