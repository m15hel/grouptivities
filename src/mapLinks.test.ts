// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderMap, renderMapLinks } from "./mapLinks";

describe("the map under a place", () => {
  it("links to Google Maps and to directions for that place, opening in a new tab", () => {
    const links = renderMapLinks("Grainger Library", false, () => undefined);
    const anchors = [...links.querySelectorAll("a")];
    expect(anchors.map((anchor) => anchor.textContent)).toEqual(["Open in Google Maps", "Directions"]);
    expect(anchors[0].href).toContain("google.com/maps/search");
    expect(anchors[0].href).toContain("Grainger%20Library");
    expect(anchors[1].href).toContain("google.com/maps/dir");
    expect(anchors.every((anchor) => anchor.target === "_blank" && anchor.rel.includes("noopener"))).toBe(true);
  });

  it("offers Show map or Hide map, and tells you when it's pressed", () => {
    const onToggle = vi.fn();
    const shut = renderMapLinks("Here", false, onToggle).querySelector("button")!;
    expect(shut.textContent).toBe("Show map");
    expect(shut.getAttribute("aria-expanded")).toBe("false");
    shut.click();
    expect(onToggle).toHaveBeenCalledOnce();
    const open = renderMapLinks("Here", true, onToggle).querySelector("button")!;
    expect(open.textContent).toBe("Hide map");
    expect(open.getAttribute("aria-expanded")).toBe("true");
  });

  it("draws a map of the place with a descriptive title", () => {
    const map = renderMap("Illinois Ice Arena") as HTMLIFrameElement;
    expect(map.getAttribute("src")).toContain("Illinois%20Ice%20Arena");
    expect(map.title).toBe("Map of Illinois Ice Arena");
  });
});
