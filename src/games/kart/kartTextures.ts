// Pictures for the 3D race, drawn in code: asphalt, grass, sky, clouds, and a few small ones.
// Nothing here is downloaded, so there's nothing to load or license.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { seeded } from "./kartGeometry";
import { mixHex, shadeHex } from "./kartLooks";
import type { TrackTheme } from "./kartTypes";

/** A color number as a CSS string like "#6f7382". */
const css = (hex: number): string => `#${hex.toString(16).padStart(6, "0")}`;

function paint(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void, color = true): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  return texture;
}

function repeating(texture: CanvasTexture, anisotropy = 8): CanvasTexture {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Gritty road surface in the given color, with lighter and darker patches. */
export function asphaltTexture(road = 0x6f7382): CanvasTexture {
  const random = seeded(11);
  return repeating(
    paint(512, 512, (context) => {
      context.fillStyle = css(road);
      context.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 40; i++) {
        context.fillStyle = `rgba(${random() > 0.5 ? "255,255,255" : "20,22,30"}, ${0.03 + random() * 0.05})`;
        context.beginPath();
        context.ellipse(random() * 512, random() * 512, 30 + random() * 90, 20 + random() * 60, random() * 3, 0, Math.PI * 2);
        context.fill();
      }
      for (let i = 0; i < 9000; i++) {
        context.fillStyle = css(random() > 0.5 ? shadeHex(road, 1.25 + random() * 0.3) : shadeHex(road, 0.55 + random() * 0.3));
        context.globalAlpha = 0.25 + random() * 0.4;
        context.fillRect(random() * 512, random() * 512, 1 + random() * 2, 1 + random() * 2);
      }
      context.globalAlpha = 1;
    }),
  );
}

/** The same grit as a gray picture, to make the road surface feel bumpy. */
export function asphaltBump(): CanvasTexture {
  const random = seeded(12);
  return repeating(
    paint(
      256,
      256,
      (context) => {
        context.fillStyle = "#808080";
        context.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 5000; i++) {
          const v = 40 + Math.floor(random() * 170);
          context.fillStyle = `rgb(${v},${v},${v})`;
          context.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 2);
        }
      },
      false,
    ),
  );
}

/** The ground beside the track in the theme's light color: mown grass, sandy desert, snow, or dark night grass. */
export function groundTexture(kind: TrackTheme["scenery"], lightHex: number): CanvasTexture {
  const random = seeded(21);
  return repeating(
    paint(512, 512, (context) => {
      context.fillStyle = css(lightHex);
      context.fillRect(0, 0, 512, 512);
      const blobs = kind === "snow" ? 90 : 60;
      for (let i = 0; i < blobs; i++) {
        const shade = kind === "snow" ? mixHex(lightHex, random() > 0.5 ? 0xffffff : 0xb9d4f0, 0.6) : shadeHex(lightHex, 0.8 + random() * 0.4);
        context.fillStyle = css(shade);
        context.globalAlpha = 0.22;
        context.beginPath();
        context.ellipse(random() * 512, random() * 512, 25 + random() * 80, 20 + random() * 60, random() * 3, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      if (kind === "desert") {
        // Wind ripples and grains of sand.
        context.lineWidth = 1.2;
        for (let i = 0; i < 70; i++) {
          context.strokeStyle = css(shadeHex(lightHex, random() > 0.5 ? 1.12 : 0.86));
          context.globalAlpha = 0.35;
          const x = random() * 512;
          const y = random() * 512;
          context.beginPath();
          context.moveTo(x, y);
          context.quadraticCurveTo(x + 30 + random() * 20, y - 6 - random() * 6, x + 60 + random() * 40, y);
          context.stroke();
        }
        for (let i = 0; i < 5000; i++) {
          context.fillStyle = css(shadeHex(lightHex, 0.75 + random() * 0.5));
          context.globalAlpha = 0.5;
          context.fillRect(random() * 512, random() * 512, 1.5, 1.5);
        }
      } else if (kind === "snow") {
        // Glittering crystals in the snow.
        for (let i = 0; i < 1400; i++) {
          context.fillStyle = random() > 0.3 ? "#ffffff" : "#bcd8f5";
          context.globalAlpha = 0.5 + random() * 0.4;
          context.fillRect(random() * 512, random() * 512, 1.5, 1.5);
        }
      } else {
        for (let i = 0; i < 9000; i++) {
          context.strokeStyle = css(shadeHex(lightHex, 0.6 + random() * 0.8));
          context.globalAlpha = 0.55;
          context.lineWidth = 1;
          const x = random() * 512;
          const y = random() * 512;
          context.beginPath();
          context.moveTo(x, y);
          context.lineTo(x + (random() - 0.5) * 4, y - 3 - random() * 5);
          context.stroke();
        }
      }
      context.globalAlpha = 1;
    }),
  );
}

/** A soft, fluffy cloud, white fading to clear at the edges. */
export function cloudTexture(): CanvasTexture {
  const random = seeded(31);
  return paint(256, 128, (context) => {
    for (let i = 0; i < 26; i++) {
      const x = 50 + random() * 156;
      const y = 50 + random() * 34 - Math.abs(x - 128) * 0.1;
      const radius = 22 + random() * 28;
      const puff = context.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, "rgba(255,255,255,0.55)");
      puff.addColorStop(0.6, "rgba(255,255,255,0.22)");
      puff.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = puff;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  });
}

/** A soft round blob, for dust and smoke. */
export function softDot(): CanvasTexture {
  return paint(64, 64, (context) => {
    const blob = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    blob.addColorStop(0, "rgba(255,255,255,0.9)");
    blob.addColorStop(0.5, "rgba(255,255,255,0.35)");
    blob.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = blob;
    context.fillRect(0, 0, 64, 64);
  });
}

export function checkerTexture(columns: number, rows: number): CanvasTexture {
  const cell = 32;
  return paint(columns * cell, rows * cell, (context) => {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        context.fillStyle = (row + column) % 2 === 0 ? "#ffffff" : "#23262f";
        context.fillRect(column * cell, row * cell, cell, cell);
      }
    }
  });
}

/** The rainbow "?" on an item box. */
export function questionTexture(): CanvasTexture {
  return paint(128, 128, (context) => {
    const gradient = context.createLinearGradient(0, 0, 128, 128);
    gradient.addColorStop(0, "#ff9cb8");
    gradient.addColorStop(0.5, "#ffe08a");
    gradient.addColorStop(1, "#8fc7ff");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 8;
    context.strokeRect(4, 4, 120, 120);
    context.fillStyle = "#ffffff";
    context.font = "800 92px Fredoka, system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("?", 64, 70);
  });
}

/** A number on a white plate, for a kart's nose. */
export function numberPlate(number: number): CanvasTexture {
  return paint(64, 64, (context) => {
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.roundRect(2, 2, 60, 60, 12);
    context.fill();
    context.fillStyle = "#23262f";
    context.font = "800 46px Fredoka, system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(number), 32, 35);
  });
}

/** A flat dark oil puddle with a ragged edge, on a see-through background. */
export function oilTexture(): CanvasTexture {
  const random = seeded(41);
  return paint(128, 128, (context) => {
    context.translate(64, 64);
    context.fillStyle = "#1b1433";
    context.beginPath();
    const points = 18;
    for (let i = 0; i <= points; i++) {
      const angle = (i / points) * Math.PI * 2;
      const radius = 48 + (i === points ? 0 : random() * 12) * (0.6 + 0.4 * Math.sin(angle * 3));
      if (i === 0) context.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      else context.quadraticCurveTo(Math.cos(angle - 0.15) * radius * 1.12, Math.sin(angle - 0.15) * radius * 1.12, Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.fill();
    const shine = context.createRadialGradient(-14, -16, 2, -14, -16, 32);
    shine.addColorStop(0, "rgba(255,255,255,0.35)");
    shine.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = shine;
    context.fillRect(-64, -64, 128, 128);
  });
}

/** Swirling rainbow colors with soft edges, laid over an oil slick to give it a petrol sheen. */
export function rainbowSheenTexture(): CanvasTexture {
  return paint(128, 128, (context) => {
    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * Math.PI * 2;
      const ring = context.createRadialGradient(64, 64, 0, 64, 64, 60);
      ring.addColorStop(0, `hsla(${(i * 6) % 360}, 95%, 65%, 0.0)`);
      ring.addColorStop(0.5 + 0.2 * Math.sin(angle * 2), `hsla(${(i * 6) % 360}, 95%, 65%, 0.1)`);
      ring.addColorStop(1, "hsla(0, 0%, 0%, 0)");
      context.fillStyle = ring;
      context.save();
      context.translate(64, 64);
      context.rotate(angle);
      context.scale(1, 0.55 + 0.4 * Math.sin(angle * 3));
      context.translate(-64, -64);
      context.fillRect(0, 0, 128, 128);
      context.restore();
    }
  });
}

/** A strip of lit and dark windows, repeated over a building's walls. */
export function windowTexture(): CanvasTexture {
  const random = seeded(51);
  const texture = repeating(
    paint(128, 128, (context) => {
      context.fillStyle = "#0b0d1c";
      context.fillRect(0, 0, 128, 128);
      const lit = ["#ffd98a", "#ffcf70", "#9fe3ff", "#ffe9b8"];
      for (let row = 0; row < 8; row++) {
        for (let column = 0; column < 8; column++) {
          context.fillStyle = random() > 0.45 ? lit[Math.floor(random() * lit.length)] : "#161a33";
          context.fillRect(column * 16 + 3, row * 16 + 3, 10, 11);
        }
      }
    }),
    4,
  );
  return texture;
}

/** A trackside sign: a name in bright letters on a colored board. */
export function signTexture(text: string, background: string, foreground: string): CanvasTexture {
  return paint(256, 96, (context) => {
    context.fillStyle = background;
    context.fillRect(0, 0, 256, 96);
    context.strokeStyle = foreground;
    context.lineWidth = 6;
    context.strokeRect(6, 6, 244, 84);
    context.fillStyle = foreground;
    context.font = "800 54px Fredoka, system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 52);
  });
}

/** A board of arrows warning of a sharp corner. */
export function chevronTexture(): CanvasTexture {
  return paint(128, 128, (context) => {
    context.fillStyle = "#ffd23f";
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = "#23262f";
    context.lineWidth = 16;
    context.lineJoin = "miter";
    for (const y of [26, 66]) {
      context.beginPath();
      context.moveTo(24, y + 30);
      context.lineTo(64, y);
      context.lineTo(104, y + 30);
      context.stroke();
    }
  });
}

/** A soft beam of light that fades out along its length, for a kart's headlights on the road. */
export function beamTexture(): CanvasTexture {
  return paint(64, 128, (context) => {
    const fade = context.createLinearGradient(0, 128, 0, 0);
    fade.addColorStop(0, "rgba(255,244,214,0.85)");
    fade.addColorStop(1, "rgba(255,244,214,0)");
    context.fillStyle = fade;
    context.fillRect(0, 0, 64, 128);
    // Narrow the beam toward the far end and soften its sides.
    context.globalCompositeOperation = "destination-in";
    const sides = context.createLinearGradient(0, 0, 64, 0);
    sides.addColorStop(0, "rgba(0,0,0,0)");
    sides.addColorStop(0.5, "rgba(0,0,0,1)");
    sides.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = sides;
    context.fillRect(0, 0, 64, 128);
  });
}

/** Glowing neon lettering inside a glowing frame, on a dark board. */
export function neonTexture(text: string, color: string): CanvasTexture {
  return paint(256, 96, (context) => {
    context.fillStyle = "#0a0b16";
    context.fillRect(0, 0, 256, 96);
    context.shadowColor = color;
    context.shadowBlur = 14;
    context.fillStyle = color;
    context.font = "800 52px Fredoka, system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 50);
    context.strokeStyle = color;
    context.lineWidth = 4;
    context.strokeRect(8, 8, 240, 80);
  });
}
