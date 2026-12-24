// Choosing the crop of a profile photo: drag the photo around inside a square frame and
// zoom in. The same crop that's shown while editing is what gets saved.

import { AVATAR_PIXELS } from "./profiles";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** How big the editing frame is, in screen pixels. */
const FRAME_PIXELS = 240;
/** How far an arrow key moves the photo, as a fraction of the frame. */
const KEY_STEP = 0.05;

/** The crop: how far zoomed in, and which point of the photo is in the middle of the frame (0 to 1 each way). */
export interface Crop {
  zoom: number;
  centerX: number;
  centerY: number;
}

export const DEFAULT_CROP: Crop = { zoom: 1, centerX: 0.5, centerY: 0.5 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The square part of the photo (in the photo's own pixels) that the crop selects. At
 * zoom 1 it's the biggest square that fits; zooming in selects a smaller one. It's
 * always kept inside the photo, so no empty edges can show.
 */
export function cropSquare(imageWidth: number, imageHeight: number, crop: Crop): { x: number; y: number; side: number } {
  const zoom = clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM);
  const side = Math.min(imageWidth, imageHeight) / zoom;
  return {
    side,
    x: clamp(crop.centerX * imageWidth - side / 2, 0, imageWidth - side),
    y: clamp(crop.centerY * imageHeight - side / 2, 0, imageHeight - side),
  };
}

/** Moves the crop so the photo follows a drag of `dx`, `dy` pixels across a frame `framePixels` wide. */
export function dragCrop(imageWidth: number, imageHeight: number, crop: Crop, dx: number, dy: number, framePixels: number): Crop {
  const { side } = cropSquare(imageWidth, imageHeight, crop);
  // Dragging the photo right means looking at a part of it further left.
  const sourcePerPixel = side / framePixels;
  return keepInside(imageWidth, imageHeight, {
    ...crop,
    centerX: crop.centerX - (dx * sourcePerPixel) / imageWidth,
    centerY: crop.centerY - (dy * sourcePerPixel) / imageHeight,
  });
}

/** Changes the zoom while keeping the middle of the frame where it was. */
export function zoomCrop(imageWidth: number, imageHeight: number, crop: Crop, zoom: number): Crop {
  return keepInside(imageWidth, imageHeight, { ...crop, zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM) });
}

/** Pulls the center back so the selected square stays inside the photo. */
function keepInside(imageWidth: number, imageHeight: number, crop: Crop): Crop {
  const { x, y, side } = cropSquare(imageWidth, imageHeight, crop);
  return { zoom: crop.zoom, centerX: (x + side / 2) / imageWidth, centerY: (y + side / 2) / imageHeight };
}

/** Draws the cropped square of the photo onto a canvas of `size` × `size` pixels. */
export function drawCrop(context: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, crop: Crop, size: number): void {
  const { x, y, side } = cropSquare(image.width, image.height, crop);
  context.clearRect(0, 0, size, size);
  context.drawImage(image, x, y, side, side, 0, 0, size, size);
}

/** Opens a chosen file as an image, or explains why it can't be used. */
export function loadPhoto(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("That file isn't an image. Choose a JPG, PNG, or similar."));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that image. Try a different file."));
    };
    image.src = url;
  });
}

export interface CropEditor {
  element: HTMLElement;
  /** Starts editing a photo; `onChange` gets the cropped picture (a small square JPEG) each time it changes. */
  open(image: HTMLImageElement, onChange: (dataUrl: string) => void): void;
  close(): void;
}

/** The editor: the photo in a square frame with a circle showing the round result, plus a zoom slider. */
export function createCropEditor(): CropEditor {
  const element = document.createElement("div");
  element.className = "crop-editor";
  element.hidden = true;
  element.innerHTML = `
    <div class="crop-frame" tabindex="0" role="group" aria-label="Move the photo with the arrow keys or by dragging">
      <canvas class="crop-canvas" width="${FRAME_PIXELS * 2}" height="${FRAME_PIXELS * 2}"></canvas>
      <span class="crop-guide" aria-hidden="true"></span>
    </div>
    <label class="crop-zoom">
      <span>Zoom</span>
      <input type="range" min="${MIN_ZOOM}" max="${MAX_ZOOM}" step="0.01" value="${MIN_ZOOM}" aria-label="Zoom" />
    </label>
    <p class="crop-hint">Drag the photo to move it. The circle is what everyone will see.</p>
  `;
  const frame = element.querySelector<HTMLDivElement>(".crop-frame")!;
  const canvas = element.querySelector<HTMLCanvasElement>(".crop-canvas")!;
  const slider = element.querySelector<HTMLInputElement>("input[type=range]")!;
  const context = canvas.getContext("2d")!;

  let photo: HTMLImageElement | null = null;
  let crop: Crop = DEFAULT_CROP;
  let notify: ((dataUrl: string) => void) | null = null;
  let dragFrom: { x: number; y: number } | null = null;

  /** Draws the frame, and sends out the small square picture that would be saved. */
  function update(): void {
    if (!photo || !notify) return;
    drawCrop(context, photo, crop, canvas.width);
    const output = document.createElement("canvas");
    output.width = output.height = AVATAR_PIXELS;
    drawCrop(output.getContext("2d")!, photo, crop, AVATAR_PIXELS);
    notify(output.toDataURL("image/jpeg", 0.82));
  }

  function setCrop(next: Crop): void {
    crop = next;
    slider.value = String(crop.zoom);
    update();
  }

  frame.addEventListener("pointerdown", (event) => {
    if (!photo) return;
    dragFrom = { x: event.clientX, y: event.clientY };
    frame.setPointerCapture(event.pointerId);
    frame.classList.add("dragging");
  });
  frame.addEventListener("pointermove", (event) => {
    if (!photo || !dragFrom) return;
    const rect = frame.getBoundingClientRect();
    setCrop(dragCrop(photo.width, photo.height, crop, event.clientX - dragFrom.x, event.clientY - dragFrom.y, rect.width));
    dragFrom = { x: event.clientX, y: event.clientY };
  });
  const endDrag = () => {
    dragFrom = null;
    frame.classList.remove("dragging");
  };
  frame.addEventListener("pointerup", endDrag);
  frame.addEventListener("pointercancel", endDrag);
  // The mouse wheel zooms, like in most photo tools.
  frame.addEventListener(
    "wheel",
    (event) => {
      if (!photo) return;
      event.preventDefault();
      setCrop(zoomCrop(photo.width, photo.height, crop, crop.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08)));
    },
    { passive: false },
  );
  frame.addEventListener("keydown", (event) => {
    if (!photo) return;
    const step = KEY_STEP * FRAME_PIXELS;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setCrop(dragCrop(photo.width, photo.height, crop, move[0], move[1], FRAME_PIXELS));
  });
  slider.addEventListener("input", () => {
    if (photo) setCrop(zoomCrop(photo.width, photo.height, crop, Number(slider.value)));
  });

  return {
    element,
    open(image, onChange) {
      photo = image;
      notify = onChange;
      element.hidden = false;
      setCrop(DEFAULT_CROP);
    },
    close() {
      photo = null;
      notify = null;
      element.hidden = true;
    },
  };
}
