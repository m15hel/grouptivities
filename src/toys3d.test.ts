import { describe, expect, it } from "vitest";
import { TOY_IDS } from "./toyInfo";
import { buildToy } from "./toys3d";

describe("buildToy", () => {
  it.each(TOY_IDS)("builds a %s with a head that can turn and a body that can glow", (id) => {
    const toy = buildToy(id);
    expect(toy.group.children.length).toBeGreaterThan(0);
    expect(toy.group.children).toContain(toy.head);
    expect(toy.bodyMaterials.length).toBeGreaterThan(0);
  });
});
