import { describe, expect, it } from "vitest";
import { formatPlace } from "./placeSearch";

describe("formatPlace", () => {
  it("joins a place's name and address", () => {
    expect(
      formatPlace({
        name: "Grainger Engineering Library",
        housenumber: "1301",
        street: "West Springfield Avenue",
        city: "Urbana",
        state: "Illinois",
        country: "United States",
      }),
    ).toBe("Grainger Engineering Library, 1301 West Springfield Avenue, Urbana, Illinois");
  });

  it("skips missing parts and doesn't repeat a city named like the place", () => {
    expect(formatPlace({ name: "Chicago", city: "Chicago", state: "Illinois", country: "United States" })).toBe(
      "Chicago, Illinois",
    );
  });

  it("keeps the country for places outside the US", () => {
    expect(formatPlace({ name: "Louvre", city: "Paris", country: "France" })).toBe("Louvre, Paris, France");
  });
});
