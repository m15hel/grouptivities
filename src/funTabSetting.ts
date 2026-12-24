// The Fun tab and Games tab switches in Settings. Turning a tab off hides a whole section of the app, and it is easy
// to forget it was ever turned off, so the person is asked first.

import { confirmDialog } from "./dialog";

type SaveSwitch = (isOn: boolean) => Promise<void> | void;

/** Saves the switch's new position, but first asks whether the person is sure when it was turned off. */
async function confirmThenSave(toggle: HTMLInputElement, save: SaveSwitch, title: string, message: string): Promise<void> {
  if (!toggle.checked) {
    const hide = await confirmDialog({ title, message, confirmLabel: "Hide it", cancelLabel: "Keep it" });
    if (!hide) {
      toggle.checked = true;
      return;
    }
  }
  await save(toggle.checked);
}

export function handleFunTabToggle(toggle: HTMLInputElement, save: SaveSwitch): Promise<void> {
  return confirmThenSave(
    toggle,
    save,
    "Hide the Fun tab?",
    "The Fun tab (Squish, music, the leaderboard, Wrapped, and memories) will disappear from the sidebar. You can bring it back any time in Settings.",
  );
}

export function handleGamesTabToggle(toggle: HTMLInputElement, save: SaveSwitch): Promise<void> {
  return confirmThenSave(
    toggle,
    save,
    "Hide the Games tab?",
    "The Games tab (basketball, karts, Squish Room, and Gulp) will disappear from the sidebar. You can bring it back any time in Settings.",
  );
}
