import { describe, expect, it } from "vitest";
import { validateGroupName } from "./groups";

describe("validateGroupName", () => {
  it("trims spaces from a good name", () => {
    expect(validateGroupName("  Study group  ")).toEqual({ name: "Study group" });
  });

  it("rejects a blank name", () => {
    expect(validateGroupName("   ")).toEqual({ error: "Give your group a name." });
  });

  it("rejects a name that's too long", () => {
    expect(validateGroupName("x".repeat(81))).toHaveProperty("error");
  });
});
