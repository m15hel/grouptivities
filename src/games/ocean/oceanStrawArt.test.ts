import { describe, expect, it } from "vitest";
import { oceanRules } from "./oceanRules";
import { strawArt } from "./oceanStrawArt";

describe("straw drawings", () => {
  it("draws a different picture for every straw", () => {
    const drawings = oceanRules.STRAWS.map((straw) => strawArt(straw.id));
    for (const drawing of drawings) expect(drawing).toContain("<svg");
    expect(new Set(drawings).size).toBe(oceanRules.STRAWS.length);
  });

  it("still draws something for a straw it doesn't know", () => {
    expect(strawArt("mystery")).toContain("<svg");
  });
});
