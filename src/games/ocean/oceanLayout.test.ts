import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/games/ocean/ocean.css", "utf8");

/** The declarations of the first rule written for exactly this selector. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

// jsdom doesn't lay anything out, so these check the style rules; the sizes themselves were measured in a browser.
describe("the size of the game box", () => {
  it("is one fixed height on the start, ending and playing screens", () => {
    expect(rule(".ocean-backdrop")).toContain("height: var(--ocean-height);");
    expect(rule(".ocean-stage")).toContain("height: var(--ocean-height);");
    expect(rule(".ocean")).toContain("--ocean-height:");
  });

  it("scrolls a card that grows, such as with How to play open, instead of stretching", () => {
    expect(rule(".ocean-card")).toContain("max-height: 100%;");
    expect(rule(".ocean-card")).toContain("overflow-y: auto;");
    expect(rule(".ocean-card > *")).toContain("flex-shrink: 0;");
  });
});
