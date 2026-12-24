// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, MENU_SECTIONS, THEMES, THEME_IDS, applySettings, buildCustomTheme, highlightColors, moveItem, sanitizeMenuOrder, sanitizeSettings } from "./settings";

describe("sanitizeSettings", () => {
  it("keeps valid settings as they are", () => {
    const settings = {
      theme: "custom",
      customColor: "#12ab34",
      highlightColor: "#8b5cf6",
      mode: "dark",
      calendarToys: false,
      squishTab: false,
      menuOrder: ["chat", "combined", "create", "fun", "connect", "games"],
      gamesTab: false,
    };
    expect(sanitizeSettings(settings)).toEqual(settings);
  });

  it("adds the Games section at the end of a menu order saved before it existed, and shows it by default", () => {
    const settings = sanitizeSettings({ menuOrder: ["combined", "create", "chat", "connect", "fun"] });
    expect(settings.menuOrder).toEqual(["combined", "create", "chat", "connect", "fun", "games"]);
    expect(settings.gamesTab).toBe(true);
    expect(sanitizeSettings({ gamesTab: "no" }).gamesTab).toBe(true);
  });

  it("adds the Connect section at the end of a menu order saved before it existed", () => {
    expect(sanitizeSettings({ menuOrder: ["fun", "chat", "create", "combined"] }).menuOrder).toEqual(["fun", "chat", "create", "combined", "connect", "games"]);
  });

  it("drops a Music menu item saved while Music was its own section, since it lives in Fun now", () => {
    expect(sanitizeSettings({ menuOrder: ["chat", "music", "combined", "create", "fun"] }).menuOrder).toEqual(["chat", "combined", "create", "fun", "connect", "games"]);
  });

  it("drops Wrapped and Leaderboard from a saved menu order, since they live in Fun now", () => {
    expect(sanitizeSettings({ menuOrder: ["chat", "wrapped", "combined", "leaderboard", "create", "fun"] }).menuOrder).toEqual(["chat", "combined", "create", "fun", "connect", "games"]);
  });

  it("folds an order saved before the sections were merged into the new sections, keeping their places", () => {
    const savedBefore = ["chat", "heatmap", "best", "calendar", "events", "wishlist", "fun", "assistant"];
    expect(sanitizeSettings({ menuOrder: savedBefore }).menuOrder).toEqual(["chat", "combined", "create", "fun", "connect", "games"]);
    expect(sanitizeSettings({ menuOrder: ["events", "fun", "heatmap", "chat"] }).menuOrder).toEqual(["create", "fun", "combined", "chat", "connect", "games"]);
  });

  it("uses the defaults when nothing is saved", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("replaces unknown values but keeps the good ones", () => {
    expect(sanitizeSettings({ theme: "neon", mode: "dark", calendarToys: "yes" })).toEqual({
      ...DEFAULT_SETTINGS,
      mode: "dark",
    });
  });
});

describe("sanitizeSettings custom color", () => {
  it("rejects a color that isn't a hex code", () => {
    expect(sanitizeSettings({ customColor: "red" }).customColor).toBe(DEFAULT_SETTINGS.customColor);
  });
});

describe("the highlight color", () => {
  it("follows the theme until a color is chosen", () => {
    expect(DEFAULT_SETTINGS.highlightColor).toBe("");
    expect(sanitizeSettings({}).highlightColor).toBe("");
  });

  it("keeps a chosen color (lowercased) and drops anything that isn't a color", () => {
    expect(sanitizeSettings({ highlightColor: "#EC4899" }).highlightColor).toBe("#ec4899");
    expect(sanitizeSettings({ highlightColor: "pink" }).highlightColor).toBe("");
    expect(sanitizeSettings({ highlightColor: 12 }).highlightColor).toBe("");
  });

  it("makes a strong color and a soft tint of it, lighter in light mode and deeper in dark mode", () => {
    const light = highlightColors("#ec4899", false)!;
    const dark = highlightColors("#ec4899", true)!;
    expect(light.strong).toBe("#ec4899");
    expect(light.soft).toMatch(/^rgb\(/);
    expect(light.soft).not.toBe(dark.soft);
    expect(highlightColors("", false)).toBeNull();
  });

  it("paints the page with the chosen color instead of the theme's", () => {
    applySettings({ ...DEFAULT_SETTINGS, highlightColor: "#14b8a6" });
    expect(document.documentElement.style.getPropertyValue("--theme-strong")).toBe("#14b8a6");
    applySettings({ ...DEFAULT_SETTINGS, highlightColor: "" });
    expect(document.documentElement.style.getPropertyValue("--theme-strong")).not.toBe("#14b8a6");
  });

  it("keeps the theme's own colors available when a highlight color replaces them", () => {
    applySettings({ ...DEFAULT_SETTINGS, theme: "peach", highlightColor: "#3b82f6" });
    const root = document.documentElement.style;
    expect(root.getPropertyValue("--theme-strong")).toBe("#3b82f6");
    expect(root.getPropertyValue("--theme-base-strong")).toBe("#f97316");
    expect(root.getPropertyValue("--theme-base-soft")).toBe("#ffedd5");
  });
});

describe("buildCustomTheme", () => {
  const lightness = ([r, g, b]: number[]) => (Math.max(r, g, b) + Math.min(r, g, b)) / 2;

  it("makes the heatmap go from light (everyone free) to strong (everyone busy)", () => {
    const [free, half, busy] = buildCustomTheme("#ff8fab").heat;
    expect(lightness(free)).toBeGreaterThan(lightness(half));
    expect(lightness(half)).toBeGreaterThan(lightness(busy));
  });

  it("keeps the picked hue: a red pick makes a reddish busy color", () => {
    const [r, g, b] = buildCustomTheme("#e11d48").heat[2];
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("still makes a usable theme from plain gray", () => {
    const [free, , busy] = buildCustomTheme("#808080").heat;
    expect(lightness(free)).toBeGreaterThan(lightness(busy));
  });
});

describe("menu order", () => {
  it("moves a section to a new spot", () => {
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("drops unknown or repeated sections and adds missing ones at the end", () => {
    expect(sanitizeMenuOrder(["chat", "nonsense", "chat", "combined"])).toEqual([
      "chat",
      "combined",
      ...MENU_SECTIONS.filter((id) => id !== "chat" && id !== "combined"),
    ]);
  });

  it("keeps Squish's old spot for the Fun section", () => {
    expect(sanitizeMenuOrder(["squish", "combined"]).slice(0, 2)).toEqual(["fun", "combined"]);
  });

  it("uses the starting order when nothing is saved", () => {
    expect(sanitizeMenuOrder(undefined)).toEqual([...MENU_SECTIONS]);
  });
});

describe("the Pink theme", () => {
  const isPink = ([red, green, blue]: number[]) => red > green + 40 && blue > green;
  const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

  it("is one of the themes to choose in Settings, labeled Pink", () => {
    expect(THEME_IDS).toContain("pink");
    expect(THEMES.pink.label).toBe("Pink");
  });

  it("is kept when saved settings are loaded", () => {
    expect(sanitizeSettings({ theme: "pink" }).theme).toBe("pink");
  });

  it("paints the page with a pink gradient and pink glows, with no blue left over", () => {
    applySettings({ ...DEFAULT_SETTINGS, theme: "pink" });
    const root = document.documentElement.style;
    expect(isPink(fromHex(root.getPropertyValue("--theme-strong")))).toBe(true);
    for (const stop of THEMES.pink.gradient) expect(isPink(fromHex(stop)), stop).toBe(true);
    for (const glow of THEMES.pink.glows) expect(isPink(glow), glow.join(",")).toBe(true);
    expect(root.getPropertyValue("--theme-gradient")).toContain(THEMES.pink.gradient[0]);
  });
});
