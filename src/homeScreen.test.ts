import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const mainSource = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");

describe("the home screen stays minimal", () => {
  it("does not show the numbered steps about signing in, sharing the link and adding calendars", () => {
    expect(mainSource).not.toContain("Start a group and sign in with Google");
    expect(mainSource).not.toContain("Share the invite link with everyone");
    expect(mainSource).not.toContain("how-it-works");
  });

  it("has one line under the title's place, not a second one saying much the same thing", () => {
    expect(mainSource).not.toContain("See when your whole group is free");
    expect(mainSource).toContain("Pick a time without the endless group-chat back-and-forth.");
  });

  it("no longer carries the styling for those steps", () => {
    expect(css).not.toContain(".home-steps");
    expect(css).not.toContain(".step-number");
  });
});
