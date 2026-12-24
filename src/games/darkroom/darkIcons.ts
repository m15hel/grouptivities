// Tiny pixel icons for Squish Room's buttons and resources, in the same soft colors as the scene. Each one is a
// small grid of letters that is painted onto a canvas once and handed to the stylesheet as a picture.

export type IconId = "log" | "flame" | "cookie" | "gem" | "heart" | "sparkle" | "saw" | "hammer" | "lantern" | "plank";

const COLORS: Record<string, string> = {
  B: "#b98a5e",
  D: "#8a6244",
  T: "#e0c19a",
  C: "#d9a15f",
  R: "#e8756b",
  O: "#f4a261",
  Y: "#f9d97a",
  P: "#f2a7c3",
  W: "#fff8ec",
  S: "#b8c3d4",
  L: "#8fd0e6",
};

const ICON_ROWS: Record<IconId, string[]> = {
  log: [
    "..........",
    ".DDDDDDD..",
    "DTTBBBBBD.",
    "DTDTBBBBBD",
    "DTTBBBBBD.",
    ".DDDDDDD..",
  ],
  flame: [
    "....O.....",
    "...OO.....",
    "...OOY....",
    "..OOYYO...",
    ".OOYYYYO..",
    ".OOYWYYO..",
    ".OOYYYYO..",
    "..OOYYO...",
    "...OOO....",
  ],
  cookie: [
    "...DDDD...",
    "..DCCCCD..",
    ".DCCDCCCD.",
    ".DCCCCDCD.",
    ".DCDCCCCD.",
    ".DCCCCDCD.",
    "..DCCDCD..",
    "...DDDD...",
  ],
  gem: [
    "..........",
    "...LLLL...",
    "..LWLLSL..",
    ".LLLLLLSL.",
    "..LLLLSL..",
    "...LLSL...",
    "....LL....",
  ],
  heart: [
    "..PP..PP..",
    ".PPPPPPPP.",
    ".PWPPPPPP.",
    ".PPPPPPPP.",
    "..PPPPPP..",
    "...PPPP...",
    "....PP....",
  ],
  sparkle: [
    "....Y.....",
    "....Y.....",
    "...YWY....",
    "YYYWWWYYY.",
    "...YWY....",
    "....Y.....",
    "....Y.....",
  ],
  saw: [
    "..........",
    ".SSSSSSS..",
    ".SWWWWSS..",
    ".SSSSSSS..",
    ".S.S.S.SBB",
    "........BB",
  ],
  hammer: [
    "..SSSSS...",
    "..SWSSSS..",
    "..SSSSSS..",
    "....BB....",
    "....BB....",
    "....BB....",
    "....BB....",
  ],
  lantern: [
    "....DD....",
    "...DDDD...",
    "..DOOOOD..",
    "..DOYYOD..",
    "..DOYYOD..",
    "..DOOOOD..",
    "...DDDD...",
  ],
  plank: [
    "..........",
    "DDDDDDDDDD",
    "DTTTTTTTTD",
    "DTBTTTBTTD",
    "DDDDDDDDDD",
  ],
};

const urls = new Map<IconId, string>();

/** The icon as a CSS `url(...)` value, or an empty string where canvas isn't available. */
export function iconUrl(id: IconId): string {
  const cached = urls.get(id);
  if (cached !== undefined) return cached;
  const rows = ICON_ROWS[id];
  const canvas = document.createElement("canvas");
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  const ctx = canvas.getContext("2d");
  let url = "";
  if (ctx) {
    rows.forEach((row, y) => {
      [...row].forEach((letter, x) => {
        const color = COLORS[letter];
        if (!color) return;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      });
    });
    url = `url(${canvas.toDataURL()})`;
  }
  urls.set(id, url);
  return url;
}
