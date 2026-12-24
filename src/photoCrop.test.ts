import { describe, expect, it } from "vitest";
import { DEFAULT_CROP, MAX_ZOOM, cropSquare, dragCrop, zoomCrop } from "./photoCrop";

describe("which part of the photo is selected", () => {
  it("starts as the biggest square in the middle of the photo", () => {
    // A wide photo: the square is as tall as the photo, centered side to side.
    expect(cropSquare(1000, 500, DEFAULT_CROP)).toEqual({ x: 250, y: 0, side: 500 });
    // A tall photo: the square is as wide as the photo, centered top to bottom.
    expect(cropSquare(500, 1000, DEFAULT_CROP)).toEqual({ x: 0, y: 250, side: 500 });
  });

  it("selects a smaller square the more it's zoomed in", () => {
    expect(cropSquare(1000, 500, { ...DEFAULT_CROP, zoom: 2 }).side).toBe(250);
  });

  it("never lets the square go past the edge of the photo", () => {
    const corner = cropSquare(1000, 500, { zoom: 2, centerX: 0, centerY: 1 });
    expect(corner).toEqual({ x: 0, y: 250, side: 250 });
    expect(cropSquare(1000, 500, { zoom: 99, centerX: 0.5, centerY: 0.5 }).side).toBe(500 / MAX_ZOOM);
  });
});

describe("dragging the photo", () => {
  it("moves the photo along with the drag, so the view moves the other way", () => {
    const zoomed = zoomCrop(1000, 500, DEFAULT_CROP, 2);
    // The 240-pixel frame shows 250 photo pixels, so dragging 24px right shifts the view 25 photo pixels left.
    const moved = dragCrop(1000, 500, zoomed, 24, 0, 240);
    expect(cropSquare(1000, 500, moved).x).toBeCloseTo(375 - 25);
  });

  it("stops at the photo's edge instead of showing empty space", () => {
    const zoomed = zoomCrop(1000, 500, DEFAULT_CROP, 2);
    const farLeft = dragCrop(1000, 500, zoomed, 100000, 0, 240);
    expect(cropSquare(1000, 500, farLeft).x).toBe(0);
    const farRight = dragCrop(1000, 500, zoomed, -100000, 0, 240);
    expect(cropSquare(1000, 500, farRight).x).toBe(750);
  });

  it("can't move a photo that's fully shown across the direction it already fills", () => {
    // At zoom 1 a wide photo is as tall as the square, so up and down can't move it.
    const moved = dragCrop(1000, 500, DEFAULT_CROP, 0, 80, 240);
    expect(cropSquare(1000, 500, moved).y).toBe(0);
  });
});

describe("zooming", () => {
  it("keeps the same spot in the middle while zooming in and out", () => {
    const start = { zoom: 1, centerX: 0.7, centerY: 0.5 };
    const zoomed = zoomCrop(1000, 500, start, 3);
    const middle = cropSquare(1000, 500, zoomed);
    expect((middle.x + middle.side / 2) / 1000).toBeCloseTo(0.7);
  });

  it("pulls the view back inside the photo when zooming out near an edge", () => {
    const nearEdge = { zoom: 4, centerX: 0.95, centerY: 0.5 };
    const zoomedOut = zoomCrop(1000, 500, nearEdge, 1);
    const square = cropSquare(1000, 500, zoomedOut);
    expect(square.x + square.side).toBeLessThanOrEqual(1000);
  });

  it("keeps the zoom between the smallest and largest allowed", () => {
    expect(zoomCrop(1000, 500, DEFAULT_CROP, 0.2).zoom).toBe(1);
    expect(zoomCrop(1000, 500, DEFAULT_CROP, 50).zoom).toBe(MAX_ZOOM);
  });
});
