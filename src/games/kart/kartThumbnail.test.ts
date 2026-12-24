// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import { createAnimatedTrackThumbnail, createTrackThumbnail, fitPoints, trackLoopPath } from "./kartThumbnail";
import { MEADOW_CIRCUIT } from "./tracks";

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
});

describe("fitting a track into a thumbnail", () => {
  it("keeps every point inside the box, with the padding", () => {
    const fitted = fitPoints(MEADOW_CIRCUIT.points, 112, 70, 12);
    for (const point of fitted.points) {
      expect(point.x).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(point.x).toBeLessThanOrEqual(112 - 12 + 1e-6);
      expect(point.y).toBeGreaterThanOrEqual(12 - 1e-6);
      expect(point.y).toBeLessThanOrEqual(70 - 12 + 1e-6);
    }
  });

  it("touches the padded box on the tighter side and centers on the other", () => {
    // A wide shape in a wide box: it should fill the width exactly and be centered vertically.
    const fitted = fitPoints([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 50 }, { x: 0, y: 50 }], 100, 80, 10);
    expect(fitted.scale).toBeCloseTo(0.4);
    const xs = fitted.points.map((point) => point.x);
    const ys = fitted.points.map((point) => point.y);
    expect(Math.min(...xs)).toBeCloseTo(10);
    expect(Math.max(...xs)).toBeCloseTo(90);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(40);
  });

  it("keeps the shape's proportions", () => {
    const fitted = fitPoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 300, 100, 0);
    expect(fitted.points[1].x - fitted.points[0].x).toBeCloseTo(fitted.points[2].y - fitted.points[1].y);
  });

  it("copes with no points and with a straight line", () => {
    expect(fitPoints([], 100, 100, 5).points).toEqual([]);
    const line = fitPoints([{ x: 0, y: 5 }, { x: 10, y: 5 }], 100, 100, 5);
    expect(line.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });
});

describe("the thumbnail canvas", () => {
  it("is made even where canvas drawing is unavailable (tests)", () => {
    const canvas = createTrackThumbnail(MEADOW_CIRCUIT);
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("the track's looping path", () => {
  it("is a closed loop with one curve for each corner point", () => {
    const path = trackLoopPath(MEADOW_CIRCUIT.points);
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
    expect(path.split("Q")).toHaveLength(MEADOW_CIRCUIT.points.length + 1);
  });
});

describe("the animated track picture", () => {
  const withMotion = (reduce: boolean) => {
    window.matchMedia = ((query: string) => ({ matches: reduce && query.includes("reduce") })) as unknown as typeof window.matchMedia;
  };

  it("shows the map with a kart that drives round it", () => {
    withMotion(false);
    const picture = createAnimatedTrackThumbnail(MEADOW_CIRCUIT);
    expect(picture.querySelector("canvas.kart-thumbnail")).toBeTruthy();
    const drive = picture.querySelector("svg animateMotion")!;
    expect(drive.getAttribute("repeatCount")).toBe("indefinite");
    expect(drive.getAttribute("path")).toContain("Q");
  });

  it("keeps the kart still for people who asked for less motion", () => {
    withMotion(true);
    const picture = createAnimatedTrackThumbnail(MEADOW_CIRCUIT);
    expect(picture.querySelector("svg .kart-map-kart")).toBeTruthy();
    expect(picture.querySelector("animateMotion")).toBeNull();
  });
});
