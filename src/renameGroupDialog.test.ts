// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { openRenameGroupDialog } from "./renameGroupDialog";

const input = () => document.querySelector<HTMLInputElement>(".dialog input")!;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".dialog button")].find((b) => b.textContent === label)!;
const submit = (name: string) => {
  input().value = name;
  button("Save name").click();
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => document.body.replaceChildren());

describe("the rename group dialog", () => {
  it("starts with the current name, saves the trimmed new one, and closes", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    void openRenameGroupDialog("Study group", save);
    expect(input().value).toBe("Study group");
    submit("  Lunch crew  ");
    await settle();
    expect(save).toHaveBeenCalledWith("Lunch crew");
    expect(document.querySelector(".dialog")).toBeNull();
  });

  it("explains a blank or too-long name, and saves nothing", () => {
    const save = vi.fn();
    void openRenameGroupDialog("Study group", save);
    submit("   ");
    expect(document.querySelector(".dialog [role=status]")!.textContent).toBe("Give your group a name.");
    submit("x".repeat(81));
    expect(document.querySelector(".dialog [role=status]")!.textContent).toContain("under 80");
    expect(save).not.toHaveBeenCalled();
  });

  it("stays open with an explanation if saving fails, so you can try again", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    void openRenameGroupDialog("Study group", save);
    submit("Lunch crew");
    await settle();
    expect(document.querySelector(".dialog [role=status]")!.textContent).toContain("Couldn't rename the group");
    expect(button("Save name").disabled).toBe(false);
    submit("Lunch crew");
    await settle();
    expect(document.querySelector(".dialog")).toBeNull();
  });

  it("changes nothing when cancelled, by button or Escape", () => {
    const save = vi.fn();
    void openRenameGroupDialog("Study group", save);
    button("Cancel").click();
    expect(document.querySelector(".dialog")).toBeNull();
    void openRenameGroupDialog("Study group", save);
    input().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".dialog")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("closes without saving when the name hasn't changed", async () => {
    const save = vi.fn();
    void openRenameGroupDialog("Study group", save);
    submit("Study group");
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(document.querySelector(".dialog")).toBeNull();
  });
});
