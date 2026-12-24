import { describe, expect, it } from "vitest";
import { MEADOW_THEME, bandTint, cssToHex, lightLevels, mixHex, paintScheme, shadeHex } from "./kartLooks";

describe("theme colors", () => {
  it("reads long and short CSS colors, and flags unreadable ones", () => {
    expect(cssToHex("#2f6fd0")).toBe(0x2f6fd0);
    expect(cssToHex("#fa0")).toBe(0xffaa00);
    expect(cssToHex("blue")).toBe(0xff00ff);
    expect(cssToHex(MEADOW_THEME.fog)).toBe(0xdcecfa);
  });

  it("mixes and shades colors without leaving the valid range", () => {
    expect(mixHex(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixHex(0x102030, 0xffffff, 0)).toBe(0x102030);
    expect(mixHex(0x102030, 0xffffff, 4)).toBe(0xffffff);
    expect(shadeHex(0x808080, 2)).toBe(0xffffff);
    expect(shadeHex(0x808080, 0)).toBe(0x000000);
  });

  it("turns the light grass into the dark grass with multipliers of at most 1", () => {
    const tint = bandTint(0x79b85b, 0x6aa84e);
    for (const value of tint) {
      expect(value).toBeGreaterThan(0.8);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(bandTint(0x000000, 0x336699)).toEqual([1, 1, 1]);
  });
});

describe("light by night", () => {
  it("is full by day and dim, glowing, and darker-skied at night", () => {
    const day = lightLevels(0);
    const night = lightLevels(1);
    expect(day.sun).toBe(1);
    expect(day.glow).toBe(0);
    expect(night.sun).toBeLessThan(0.3);
    expect(night.sky).toBeLessThan(0.4);
    expect(night.glow).toBe(1);
    expect(night.skyDarkening).toBeGreaterThan(day.skyDarkening);
    expect(lightLevels(5)).toEqual(night);
  });
});

describe("kart paint", () => {
  it("gives the four racers different looks", () => {
    const looks = [1, 2, 3, 4].map((number) => JSON.stringify(paintScheme(number)));
    expect(new Set(looks).size).toBe(4);
  });

  it("never fails on odd racer numbers", () => {
    expect(() => paintScheme(0)).not.toThrow();
    expect(() => paintScheme(99)).not.toThrow();
  });
});
