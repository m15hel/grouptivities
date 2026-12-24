// Getting a picture small enough to keep inside a memory: scaled down, and saved as a JPEG that's
// squeezed harder until it fits. This is what lets photos live in the database without extra storage.

/** The most characters a saved photo can have (a data URL), which the database rules also enforce. */
export const MAX_PHOTO_CHARS = 250_000;
/** Sizes (the longest side, in pixels) and JPEG qualities to try, biggest and best first. */
const SIDES = [960, 800, 640, 480];
const QUALITIES = [0.8, 0.7, 0.6, 0.5];

/** The size to draw a picture at so its longest side is at most `maxSide`, keeping its shape and never enlarging it. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Whether a saved photo is small enough to keep. */
export function photoFits(dataUrl: string): boolean {
  return dataUrl.length <= MAX_PHOTO_CHARS;
}

/** The first size and quality that makes the picture fit, or null if even the smallest doesn't. */
export function shrinkPhoto(image: { width: number; height: number }, draw: (width: number, height: number, quality: number) => string): string | null {
  for (const side of SIDES) {
    const { width, height } = fitWithin(image.width, image.height, side);
    for (const quality of QUALITIES) {
      const dataUrl = draw(width, height, quality);
      if (photoFits(dataUrl)) return dataUrl;
    }
  }
  return null;
}

/** Shrinks a loaded picture for saving, using a canvas. Null if it can't be made small enough. */
export function shrinkImage(image: HTMLImageElement): string | null {
  return shrinkPhoto(image, (width, height, quality) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", quality);
  });
}
