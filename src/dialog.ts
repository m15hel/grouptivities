// An in-app confirmation dialog, in place of the browser's own pop-up. It dims the page, centers a
// card with a question and two buttons, and answers with true (confirmed) or false (cancelled, by
// the Cancel button, the Escape key, or clicking outside it).

export interface DialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Leave out for a message with a single button; null shows only the confirm button. */
  cancelLabel?: string | null;
  /** Makes the confirm button red, for things that can't be undone. */
  danger?: boolean;
  /** For a message the cancel button turns off: Escape and clicking outside count as the confirm button, not as cancel. */
  closeConfirms?: boolean;
}

let nextId = 0;

export function confirmDialog({ title, message, confirmLabel = "OK", cancelLabel = "Cancel", danger = false, closeConfirms = false }: DialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const id = `dialog-${nextId++}`;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const backdrop = document.createElement("div");
    backdrop.className = "dialog-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", `${id}-title`);
    dialog.setAttribute("aria-describedby", `${id}-message`);

    const heading = document.createElement("h2");
    heading.id = `${id}-title`;
    heading.className = "dialog-title";
    heading.textContent = title;
    const body = document.createElement("p");
    body.id = `${id}-message`;
    body.className = "dialog-message";
    body.textContent = message;

    const buttons = document.createElement("div");
    buttons.className = "dialog-buttons";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "game-group-button dialog-cancel";
    cancel.textContent = cancelLabel ?? "";
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = `dialog-confirm${danger ? " is-danger" : ""}`;
    confirm.textContent = confirmLabel;
    if (cancelLabel !== null) buttons.append(cancel);
    buttons.append(confirm);

    dialog.append(heading, body, buttons);
    backdrop.append(dialog);

    const scrollBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.append(backdrop);
    // The safe choice has the focus, so pressing Enter by accident doesn't confirm.
    (cancelLabel === null || closeConfirms ? confirm : cancel).focus();

    function close(answer: boolean): void {
      document.removeEventListener("keydown", onKeyDown, true);
      backdrop.remove();
      document.body.style.overflow = scrollBefore;
      previouslyFocused?.focus();
      resolve(answer);
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(closeConfirms);
      } else if (event.key === "Tab") {
        // Keep the focus inside the dialog.
        event.preventDefault();
        (cancelLabel === null || document.activeElement === cancel ? confirm : cancel).focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);
    cancel.addEventListener("click", () => close(false));
    confirm.addEventListener("click", () => close(true));
    // Clicking the dimmed page outside the card cancels, but a click inside the card never does.
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) close(closeConfirms);
    });
  });
}

/** A message the person clicks "Understood" on. With `hideLabel` it also has a button to never show it again; that button answers true. */
export function noticeDialog(options: { title: string; message: string; buttonLabel?: string; hideLabel?: string }): Promise<boolean> {
  const { title, message, buttonLabel = "Understood", hideLabel } = options;
  if (!hideLabel) return confirmDialog({ title, message, confirmLabel: buttonLabel, cancelLabel: null }).then(() => false);
  // The confirm button is "Understood", so the "hide" button is the cancel one, and closing any other way means "Understood".
  return confirmDialog({ title, message, confirmLabel: buttonLabel, cancelLabel: hideLabel, closeConfirms: true }).then((understood) => !understood);
}
