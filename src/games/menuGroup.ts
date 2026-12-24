// One closed-until-clicked part of a game's start screen: a heading (with an optional quiet note, like "Otter vs Seal") that
// opens to show its choices. Games share it so their start screens match each other.

export interface MenuGroup {
  element: HTMLDetailsElement;
  /** Changes the quiet note on the heading. */
  setNote(text: string): void;
  setOpen(open: boolean): void;
}

export function createMenuGroup(name: string, body: HTMLElement[], options: { note?: string } = {}): MenuGroup {
  const element = document.createElement("details");
  element.className = "menu-group";
  const summary = document.createElement("summary");
  summary.className = "menu-group-summary";
  const title = document.createElement("span");
  title.className = "menu-group-name";
  title.textContent = name;
  summary.append(title);
  element.append(summary, ...body);

  let noteElement: HTMLElement | null = null;
  function setNote(text: string): void {
    if (!noteElement) {
      noteElement = document.createElement("span");
      noteElement.className = "menu-group-note";
      summary.append(noteElement);
    }
    noteElement.textContent = text;
  }
  if (options.note !== undefined) setNote(options.note);

  return {
    element,
    setNote,
    setOpen(open) {
      element.open = open;
    },
  };
}
