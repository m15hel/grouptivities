// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { describeHour, heatColor, renderAvailabilityGrid } from "./availabilityGrid";

const people = [
  { id: "a", name: "Alex" },
  { id: "s", name: "Sam" },
  { id: "p", name: "Priya" },
];

describe("describeHour", () => {
  it("names who is busy", () => {
    expect(describeHour("Thursday", 18, people, ["p"])).toBe("Thursday 6 PM: 1 of 3 free. Busy: Alex, Sam");
  });

  it("celebrates when everyone is free", () => {
    expect(describeHour("Thursday", 0, people, ["a", "s", "p"])).toBe("Thursday 12 AM: 3 of 3 free. Everyone's free!");
  });
});

describe("heatmap tooltip", () => {
  it("shows who's busy when a cell is tapped", () => {
    const thursday = new Date(2026, 9, 8);
    const samBusy = { person: "s", start: new Date(2026, 9, 8, 18), end: new Date(2026, 9, 8, 19) };
    const grid = renderAvailabilityGrid(people, [samBusy], [thursday]);
    document.body.append(grid);

    const sixPmRow = grid.querySelectorAll("tbody tr")[18];
    sixPmRow.querySelector("td")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const tooltip = grid.querySelector<HTMLElement>(".grid-tooltip")!;
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain("2 of 3 free");
    expect(tooltip.textContent).toContain("Busy: Sam");
    grid.remove();
  });
});

describe("heatColor", () => {
  it("uses the default theme: light blue (everyone free) through purple to pink (everyone busy)", () => {
    expect(heatColor(0)).toBe("rgb(219, 234, 254)");
    expect(heatColor(0.5)).toBe("rgb(196, 181, 253)");
    expect(heatColor(1)).toBe("rgb(244, 114, 182)");
  });

  it("follows the chosen theme's colors", () => {
    const ocean: [number, number, number][] = [[224, 247, 250], [125, 211, 252], [37, 99, 235]];
    expect(heatColor(1, ocean)).toBe("rgb(37, 99, 235)");
    expect(heatColor(0.25, ocean)).toBe("rgb(175, 229, 251)");
  });
});
