// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSettingsReturn,
  loadLastView,
  loadSettingsReturn,
  rememberSettingsReturn,
  saveLastView,
} from "./navigation";

const ORIGIN = "https://busy.example";
const SECTIONS = ["heatmap", "chat", "fun"] as const;

describe("remembering the open section of a group", () => {
  beforeEach(() => localStorage.clear());

  it("reopens the section that was open last time in that group", () => {
    saveLastView("group1", "chat");
    saveLastView("group2", "fun");
    expect(loadLastView("group1", SECTIONS)).toBe("chat");
    expect(loadLastView("group2", SECTIONS)).toBe("fun");
  });

  it("starts fresh for a group it hasn't seen, or for a section that no longer exists", () => {
    expect(loadLastView("new-group", SECTIONS)).toBeNull();
    saveLastView("group1", "music");
    expect(loadLastView("group1", SECTIONS)).toBeNull();
  });
});

describe("going back from Settings", () => {
  beforeEach(() => sessionStorage.clear());

  it("goes back to the group Settings was opened from", () => {
    rememberSettingsReturn(`${ORIGIN}/?group=abc123`, "Study group");
    expect(loadSettingsReturn(ORIGIN)).toEqual({ href: "/?group=abc123", label: "Study group" });
  });

  it("goes back to the home page when Settings was opened from there", () => {
    rememberSettingsReturn(`${ORIGIN}/?group=abc123`, "Study group");
    clearSettingsReturn();
    expect(loadSettingsReturn(ORIGIN)).toBeNull();
  });

  it("only accepts links back into a group in this app", () => {
    rememberSettingsReturn("https://elsewhere.example/?group=abc123", "Study group");
    expect(loadSettingsReturn(ORIGIN)).toBeNull();
    rememberSettingsReturn(`${ORIGIN}/?new`, "Study group");
    expect(loadSettingsReturn(ORIGIN)).toBeNull();
  });
});
