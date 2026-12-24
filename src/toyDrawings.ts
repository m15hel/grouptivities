// The flat cartoon drawings of the four Squish toys, as SVG. Shared by the stickers on the
// home page, the toys peeking over the sidebar, and animal profile pictures.

import type { ToyId } from "./toyInfo";

const OUTLINE = `stroke="#1a2433" stroke-opacity="0.12" stroke-width="2.5"`;
const EYE = "#2d2a3a";
const BLUSH = `fill="#f9a8d4" opacity="0.7"`;

export const TOY_DRAWINGS: Record<ToyId, string> = {
  glowy: `
    <svg viewBox="0 0 120 130">
      <ellipse cx="60" cy="100" rx="34" ry="28" fill="#c8f2a6" ${OUTLINE} />
      <ellipse cx="27" cy="98" rx="8" ry="15" fill="#c8f2a6" ${OUTLINE} transform="rotate(20 27 98)" />
      <ellipse cx="93" cy="98" rx="8" ry="15" fill="#c8f2a6" ${OUTLINE} transform="rotate(-20 93 98)" />
      <circle cx="60" cy="48" r="38" fill="#c8f2a6" ${OUTLINE} />
      <ellipse cx="47" cy="52" rx="4" ry="5" fill="${EYE}" />
      <ellipse cx="73" cy="52" rx="4" ry="5" fill="${EYE}" />
      <ellipse cx="38" cy="63" rx="7" ry="4" ${BLUSH} />
      <ellipse cx="82" cy="63" rx="7" ry="4" ${BLUSH} />
    </svg>`,
  puppy: `
    <svg viewBox="0 0 120 130">
      <ellipse cx="60" cy="98" rx="33" ry="30" fill="#f3dcc0" ${OUTLINE} />
      <ellipse cx="46" cy="122" rx="11" ry="7" fill="#faebd7" ${OUTLINE} />
      <ellipse cx="74" cy="122" rx="11" ry="7" fill="#faebd7" ${OUTLINE} />
      <ellipse cx="22" cy="52" rx="12" ry="24" fill="#c89f7a" ${OUTLINE} transform="rotate(18 22 52)" />
      <ellipse cx="98" cy="52" rx="12" ry="24" fill="#c89f7a" ${OUTLINE} transform="rotate(-18 98 52)" />
      <circle cx="60" cy="48" r="34" fill="#f3dcc0" ${OUTLINE} />
      <ellipse cx="60" cy="62" rx="15" ry="11" fill="#faebd7" />
      <ellipse cx="60" cy="57" rx="6" ry="4.5" fill="${EYE}" />
      <ellipse cx="47" cy="44" rx="4" ry="5" fill="${EYE}" />
      <ellipse cx="73" cy="44" rx="4" ry="5" fill="${EYE}" />
      <ellipse cx="38" cy="58" rx="6" ry="3.5" ${BLUSH} />
      <ellipse cx="82" cy="58" rx="6" ry="3.5" ${BLUSH} />
    </svg>`,
  seal: `
    <svg viewBox="0 0 140 110">
      <ellipse cx="78" cy="78" rx="52" ry="28" fill="#dfe6ef" ${OUTLINE} />
      <path d="M124 72 q16 -10 14 6 q-6 10 -16 2 z" fill="#dfe6ef" ${OUTLINE} />
      <ellipse cx="54" cy="96" rx="16" ry="6" fill="#dfe6ef" ${OUTLINE} transform="rotate(-15 54 96)" />
      <ellipse cx="66" cy="84" rx="26" ry="16" fill="#f8fafc" />
      <circle cx="48" cy="48" r="30" fill="#dfe6ef" ${OUTLINE} />
      <ellipse cx="48" cy="60" rx="13" ry="9" fill="#f8fafc" />
      <ellipse cx="48" cy="55" rx="5" ry="3.5" fill="${EYE}" />
      <ellipse cx="37" cy="44" rx="3.5" ry="4.5" fill="${EYE}" />
      <ellipse cx="59" cy="44" rx="3.5" ry="4.5" fill="${EYE}" />
      <ellipse cx="29" cy="56" rx="5" ry="3" ${BLUSH} />
      <ellipse cx="67" cy="56" rx="5" ry="3" ${BLUSH} />
    </svg>`,
  otter: `
    <svg viewBox="0 0 120 130">
      <path d="M78 112 q30 6 34 -14 q-14 6 -30 2 z" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="60" cy="96" rx="32" ry="30" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="60" cy="100" rx="21" ry="22" fill="#f1e2cf" />
      <ellipse cx="44" cy="124" rx="10" ry="5" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="76" cy="124" rx="10" ry="5" fill="#b98a6a" ${OUTLINE} />
      <path d="M74 88 l11 -7 v14 z" fill="#7aa9e8" ${OUTLINE} />
      <ellipse cx="60" cy="88" rx="17" ry="7" fill="#93c5fd" ${OUTLINE} />
      <circle cx="48" cy="86.5" r="1.6" fill="${EYE}" />
      <ellipse cx="53" cy="90" rx="6" ry="5.5" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="68" cy="90" rx="6" ry="5.5" fill="#b98a6a" ${OUTLINE} />
      <circle cx="28" cy="26" r="8" fill="#b98a6a" ${OUTLINE} />
      <circle cx="92" cy="26" r="8" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="60" cy="44" rx="34" ry="30" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="60" cy="56" rx="19" ry="13" fill="#f1e2cf" />
      <ellipse cx="60" cy="50" rx="6" ry="4" fill="${EYE}" />
      <ellipse cx="46" cy="40" rx="3.5" ry="4.5" fill="${EYE}" />
      <ellipse cx="74" cy="40" rx="3.5" ry="4.5" fill="${EYE}" />
      <ellipse cx="37" cy="54" rx="5" ry="3" ${BLUSH} />
      <ellipse cx="83" cy="54" rx="5" ry="3" ${BLUSH} />
    </svg>`,
};

/**
 * Face-only portraits of the four toys, drawn to fill a round profile picture.
 * Each is a 100 × 100 picture with the face's outline centered in it (each is nudged
 * up a little, since the heads sit slightly low in their own drawings) and the
 * background left clear. The otter and puppy are drawn a little smaller, because their
 * ears and floppy ears would otherwise reach past the edge of the round picture.
 */
export const TOY_FACES: Record<ToyId, string> = {
  glowy: `
    <svg viewBox="0 0 100 100">
      <g transform="translate(0 -2.9)">
      <circle cx="50" cy="53" r="41" fill="#c8f2a6" ${OUTLINE} />
      <ellipse cx="36" cy="48" rx="4.8" ry="6.4" fill="${EYE}" />
      <ellipse cx="64" cy="48" rx="4.8" ry="6.4" fill="${EYE}" />
      <circle cx="37.6" cy="45.6" r="1.7" fill="#ffffff" />
      <circle cx="65.6" cy="45.6" r="1.7" fill="#ffffff" />
      <ellipse cx="25" cy="63" rx="7" ry="4.2" ${BLUSH} />
      <ellipse cx="75" cy="63" rx="7" ry="4.2" ${BLUSH} />
      <path d="M44 64 Q50 70 56 64" fill="none" stroke="${EYE}" stroke-width="2.6" stroke-linecap="round" />
      </g>
    </svg>`,
  puppy: `
    <svg viewBox="0 0 100 100">
      <g transform="translate(50 50) scale(0.92) translate(-50 -50) translate(0 -1.9)">
      <ellipse cx="17" cy="46" rx="11" ry="23" fill="#c89f7a" ${OUTLINE} transform="rotate(14 17 46)" />
      <ellipse cx="83" cy="46" rx="11" ry="23" fill="#c89f7a" ${OUTLINE} transform="rotate(-14 83 46)" />
      <circle cx="50" cy="52" r="35" fill="#f3dcc0" ${OUTLINE} />
      <ellipse cx="50" cy="65" rx="15" ry="11" fill="#faebd7" />
      <ellipse cx="50" cy="59" rx="6.5" ry="4.8" fill="${EYE}" />
      <ellipse cx="37" cy="46" rx="4.4" ry="5.6" fill="${EYE}" />
      <ellipse cx="63" cy="46" rx="4.4" ry="5.6" fill="${EYE}" />
      <circle cx="38.4" cy="44" r="1.5" fill="#ffffff" />
      <circle cx="64.4" cy="44" r="1.5" fill="#ffffff" />
      <ellipse cx="27" cy="60" rx="6" ry="3.6" ${BLUSH} />
      <ellipse cx="73" cy="60" rx="6" ry="3.6" ${BLUSH} />
      </g>
    </svg>`,
  seal: `
    <svg viewBox="0 0 100 100">
      <g transform="translate(0 -1.9)">
      <circle cx="50" cy="52" r="40" fill="#dfe6ef" ${OUTLINE} />
      <ellipse cx="50" cy="65" rx="15" ry="10.5" fill="#f8fafc" />
      <ellipse cx="50" cy="59" rx="5.6" ry="4" fill="${EYE}" />
      <ellipse cx="35" cy="46" rx="4.2" ry="5.4" fill="${EYE}" />
      <ellipse cx="65" cy="46" rx="4.2" ry="5.4" fill="${EYE}" />
      <circle cx="36.4" cy="44" r="1.5" fill="#ffffff" />
      <circle cx="66.4" cy="44" r="1.5" fill="#ffffff" />
      <ellipse cx="23" cy="60" rx="6" ry="3.6" ${BLUSH} />
      <ellipse cx="77" cy="60" rx="6" ry="3.6" ${BLUSH} />
      </g>
    </svg>`,
  otter: `
    <svg viewBox="0 0 100 100">
      <g transform="translate(50 50) scale(0.82) translate(-50 -50) translate(0 -2.9)">
      <circle cx="21" cy="25" r="10" fill="#b98a6a" ${OUTLINE} />
      <circle cx="79" cy="25" r="10" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="50" cy="54" rx="41" ry="37" fill="#b98a6a" ${OUTLINE} />
      <ellipse cx="50" cy="66" rx="21" ry="14" fill="#f1e2cf" />
      <ellipse cx="50" cy="59" rx="6.5" ry="4.5" fill="${EYE}" />
      <ellipse cx="35" cy="47" rx="4.4" ry="5.6" fill="${EYE}" />
      <ellipse cx="65" cy="47" rx="4.4" ry="5.6" fill="${EYE}" />
      <circle cx="36.4" cy="45" r="1.5" fill="#ffffff" />
      <circle cx="66.4" cy="45" r="1.5" fill="#ffffff" />
      <ellipse cx="22" cy="60" rx="6.5" ry="3.8" ${BLUSH} />
      <ellipse cx="78" cy="60" rx="6.5" ry="3.8" ${BLUSH} />
      </g>
    </svg>`,
};
