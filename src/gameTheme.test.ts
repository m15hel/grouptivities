import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");

/** The declarations inside the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  if (start === -1) return "";
  return css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
}

describe("the tabs at the top of Games and Fun follow the chosen theme", () => {
  it("use the theme's own colors, so the picked tab is not the highlight color", () => {
    const tabs = rule(".fun-tabs");
    expect(tabs).toContain("--theme-strong: var(--theme-base-strong)");
    expect(tabs).toContain("--theme-soft: var(--theme-base-soft)");
  });
});

describe("the Basketball and Karts screens follow the chosen theme", () => {
  const game = rule(".game");

  it("use the theme's own strong and soft colors, not the highlight color, for their buttons and panels", () => {
    expect(game).toContain("--theme-strong: var(--theme-base-strong)");
    expect(game).toContain("--theme-soft: var(--theme-base-soft)");
  });

  it("the theme's own colors really are kept separate from the highlight color in Settings", () => {
    const settings = readFileSync(new URL("./settings.ts", import.meta.url), "utf8");
    expect(settings).toContain('"--theme-base-strong"');
    expect(settings).toContain('"--theme-base-soft"');
  });
});

describe("the start screen headings in a narrow window", () => {
  it("move the current choice to its own line instead of squeezing it into a column of words", () => {
    expect(rule(".menu-group-summary")).toContain("flex-wrap: wrap");
    expect(rule(".menu-group-note")).toContain("white-space: nowrap");
    expect(rule(".menu-group-note")).toContain("text-overflow: ellipsis");
  });
});
