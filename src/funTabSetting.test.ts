// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleFunTabToggle, handleGamesTabToggle } from "./funTabSetting";

const dialogButton = (text: string) => [...document.querySelectorAll<HTMLButtonElement>(".dialog button")].find((b) => b.textContent === text)!;

function makeToggle(checked: boolean): HTMLInputElement {
  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.checked = checked;
  document.body.append(toggle);
  return toggle;
}

afterEach(() => {
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("turning the Fun tab off in Settings", () => {
  it("asks first, saying the tab will disappear and how to bring it back", () => {
    const toggle = makeToggle(false);
    void handleFunTabToggle(toggle, vi.fn());
    const dialog = document.querySelector(".dialog")!;
    expect(dialog.textContent).toContain("Hide the Fun tab?");
    expect(dialog.textContent).toContain("bring it back");
  });

  it("hides it only after the person confirms", async () => {
    const toggle = makeToggle(false);
    const save = vi.fn();
    const done = handleFunTabToggle(toggle, save);
    expect(save).not.toHaveBeenCalled();
    dialogButton("Hide it").click();
    await done;
    expect(save).toHaveBeenCalledWith(false);
    expect(toggle.checked).toBe(false);
  });

  it("keeps the tab, and puts the switch back on, when the person changes their mind", async () => {
    const toggle = makeToggle(false);
    const save = vi.fn();
    const done = handleFunTabToggle(toggle, save);
    dialogButton("Keep it").click();
    await done;
    expect(save).not.toHaveBeenCalled();
    expect(toggle.checked).toBe(true);
    expect(document.querySelector(".dialog")).toBeNull();
  });

  it("does not ask when turning the Fun tab back on", async () => {
    const toggle = makeToggle(true);
    const save = vi.fn();
    await handleFunTabToggle(toggle, save);
    expect(document.querySelector(".dialog")).toBeNull();
    expect(save).toHaveBeenCalledWith(true);
  });
});

describe("turning the Games tab off in Settings", () => {
  it("asks first, saying the games will disappear and how to bring them back", () => {
    void handleGamesTabToggle(makeToggle(false), vi.fn());
    const dialog = document.querySelector(".dialog")!;
    expect(dialog.textContent).toContain("Hide the Games tab?");
    expect(dialog.textContent).toContain("bring it back");
  });

  it("hides it after a yes, and keeps it, with the switch back on, after a no", async () => {
    const hide = makeToggle(false);
    const saveHide = vi.fn();
    const hiding = handleGamesTabToggle(hide, saveHide);
    dialogButton("Hide it").click();
    await hiding;
    expect(saveHide).toHaveBeenCalledWith(false);

    const keep = makeToggle(false);
    const saveKeep = vi.fn();
    const keeping = handleGamesTabToggle(keep, saveKeep);
    dialogButton("Keep it").click();
    await keeping;
    expect(saveKeep).not.toHaveBeenCalled();
    expect(keep.checked).toBe(true);
  });

  it("does not ask when turning the Games tab back on", async () => {
    const save = vi.fn();
    await handleGamesTabToggle(makeToggle(true), save);
    expect(document.querySelector(".dialog")).toBeNull();
    expect(save).toHaveBeenCalledWith(true);
  });
});
