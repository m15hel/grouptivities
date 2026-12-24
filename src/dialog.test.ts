// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { confirmDialog, noticeDialog } from "./dialog";

const dialogs = () => document.querySelectorAll(".dialog-backdrop");
const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>(".dialog button")].find((b) => b.textContent === text)!;
const ask = (over = {}) => confirmDialog({ title: "Delete it?", message: "It will be gone.", confirmLabel: "Delete", ...over });

afterEach(() => {
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("the confirmation dialog", () => {
  it("shows the question over the page, with a title, message, and two buttons", () => {
    void ask();
    expect(dialogs()).toHaveLength(1);
    const dialog = document.querySelector(".dialog")!;
    expect(dialog.getAttribute("role")).toBe("alertdialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.textContent).toContain("Delete it?");
    expect(dialog.textContent).toContain("It will be gone.");
    expect(button("Delete")).toBeTruthy();
    expect(button("Cancel")).toBeTruthy();
  });

  it("answers yes when the confirm button is pressed, and goes away", async () => {
    const answer = ask();
    button("Delete").click();
    expect(await answer).toBe(true);
    expect(dialogs()).toHaveLength(0);
  });

  it("answers no for the Cancel button, the Escape key, and a click outside the card", async () => {
    const byButton = ask();
    button("Cancel").click();
    expect(await byButton).toBe(false);

    const byEscape = ask();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await byEscape).toBe(false);

    const byOutside = ask();
    document.querySelector<HTMLElement>(".dialog-backdrop")!.click();
    expect(await byOutside).toBe(false);
    expect(dialogs()).toHaveLength(0);
  });

  it("stays open when you click inside the card", () => {
    void ask();
    document.querySelector<HTMLElement>(".dialog")!.click();
    expect(dialogs()).toHaveLength(1);
  });

  it("puts the focus on Cancel, the safe choice, and keeps Tab inside the dialog", () => {
    void ask();
    expect(document.activeElement).toBe(button("Cancel"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(button("Delete"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(button("Cancel"));
  });

  it("gives the focus back to what had it, and lets the page scroll again", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const answer = ask();
    expect(document.body.style.overflow).toBe("hidden");
    button("Cancel").click();
    await answer;
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe("");
  });

  it("marks a dangerous confirm button, and uses custom labels", () => {
    void ask({ danger: true, confirmLabel: "Leave group", cancelLabel: "Stay" });
    expect(button("Leave group").classList.contains("is-danger")).toBe(true);
    expect(button("Stay")).toBeTruthy();
  });

  it("shows words as plain text, never as markup", () => {
    void ask({ title: "<b>Hi</b>", message: "<img src=x onerror=alert(1)>" });
    expect(document.querySelector(".dialog img")).toBeNull();
    expect(document.querySelector(".dialog-title")!.textContent).toBe("<b>Hi</b>");
  });
});

describe("the notice dialog", () => {
  it("has one button that closes it", async () => {
    const seen = noticeDialog({ title: "Heads up", message: "Something changed." });
    expect(document.querySelectorAll(".dialog button")).toHaveLength(1);
    button("Understood").click();
    await seen;
    expect(dialogs()).toHaveLength(0);
  });

  it("answers true only for the 'don't show again' button, not for Understood or Escape", async () => {
    const hide = noticeDialog({ title: "Heads up", message: "Something changed.", hideLabel: "Don't show this again" });
    button("Don't show this again").click();
    expect(await hide).toBe(true);

    const understood = noticeDialog({ title: "Heads up", message: "Something changed.", hideLabel: "Don't show this again" });
    button("Understood").click();
    expect(await understood).toBe(false);

    const escaped = noticeDialog({ title: "Heads up", message: "Something changed.", hideLabel: "Don't show this again" });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(await escaped).toBe(false);
  });
});
