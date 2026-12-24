// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMoreMenu } from "./moreMenu";

const edit = vi.fn();
function menu(label = "⋯") {
  const button = document.createElement("button");
  button.textContent = "Edit";
  button.addEventListener("click", edit);
  const made = createMoreMenu({ label, name: "Event options", items: [button] });
  document.body.append(made);
  return made;
}

beforeEach(() => {
  document.body.replaceChildren();
  edit.mockClear();
});

describe("a small tuck-away menu", () => {
  it("starts closed, with a named button that opens it", () => {
    const made = menu();
    expect(made.open).toBe(false);
    expect(made.querySelector("summary")!.textContent).toBe("⋯");
    expect(made.querySelector("summary")!.getAttribute("aria-label")).toBe("Event options");
  });

  it("runs the choice and closes again", () => {
    const made = menu();
    made.open = true;
    made.querySelector("button")!.click();
    expect(edit).toHaveBeenCalled();
    expect(made.open).toBe(false);
  });

  it("closes when you click somewhere else, but not inside it", () => {
    const made = menu();
    made.open = true;
    made.querySelector<HTMLElement>(".more-menu-list")!.click();
    expect(made.open).toBe(true);
    document.body.click();
    expect(made.open).toBe(false);
  });

  it("closes with the Escape key", () => {
    const made = menu();
    made.open = true;
    made.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(made.open).toBe(false);
  });

  it("only leaves one open at a time", () => {
    const first = menu();
    const second = menu();
    first.open = true;
    second.querySelector("summary")!.click();
    expect(first.open).toBe(false);
  });
});
