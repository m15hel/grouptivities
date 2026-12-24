// The pop-up for renaming a group: a box with the current name, checked before saving, that stays open with an
// explanation if the new name can't be used or can't be saved.

import { MAX_GROUP_NAME_LENGTH, validateGroupName } from "./groups";

/** Resolves once the dialog is closed, whether or not a new name was saved. */
export function openRenameGroupDialog(currentName: string, save: (name: string) => Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const backdrop = document.createElement("div");
    backdrop.className = "dialog-backdrop";
    backdrop.innerHTML = `
      <form class="dialog" role="dialog" aria-modal="true" aria-labelledby="rename-group-title">
        <h2 id="rename-group-title" class="dialog-title">Rename group</h2>
        <label class="dialog-field">New name <input type="text" autocomplete="off" /></label>
        <p class="status" role="status"></p>
        <div class="dialog-buttons">
          <button type="button" class="game-group-button dialog-cancel">Cancel</button>
          <button type="submit" class="dialog-confirm">Save name</button>
        </div>
      </form>
    `;
    const form = backdrop.querySelector("form")!;
    const input = form.querySelector("input")!;
    const status = form.querySelector<HTMLParagraphElement>(".status")!;
    const saveButton = form.querySelector<HTMLButtonElement>(".dialog-confirm")!;
    input.value = currentName;
    // A little room past the limit, so a long paste gets the explanation instead of being silently cut short.
    input.maxLength = MAX_GROUP_NAME_LENGTH * 2;

    function close(): void {
      backdrop.remove();
      previouslyFocused?.focus();
      resolve();
    }

    function explain(message: string, isError: boolean): void {
      status.textContent = message;
      status.classList.toggle("error", isError);
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saveButton.disabled) return;
      const checked = validateGroupName(input.value);
      if ("error" in checked) return explain(checked.error, true);
      if (checked.name === currentName) return close();
      saveButton.disabled = true;
      explain("Saving…", false);
      try {
        await save(checked.name);
        close();
      } catch {
        saveButton.disabled = false;
        explain("Couldn't rename the group. Check your connection and try again.", true);
      }
    });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) close();
    });
    form.querySelector(".dialog-cancel")!.addEventListener("click", close);

    document.body.append(backdrop);
    input.focus();
    input.select();
  });
}
