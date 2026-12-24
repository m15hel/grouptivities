// Every emoji for the "All emoji" menu, worked out from the browser's own Unicode tables instead of a downloaded list.
// It has the single emoji and the country flags. Combined ones (families, jobs, skin tones) aren't listed.

export interface EmojiGroup {
  name: string;
  emojis: string[];
}

const FLAG_CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

const flag = (code: string): string => String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));

const isSkinTone = (codePoint: number): boolean => codePoint >= 0x1f3fb && codePoint <= 0x1f3ff;

/** The emoji for one code point, or null if it isn't one. Older symbols such as ❤ need a marker to draw as emoji. */
function emojiAt(codePoint: number): string | null {
  if (isSkinTone(codePoint)) return null;
  const character = String.fromCodePoint(codePoint);
  if (/\p{Emoji_Presentation}/u.test(character)) return /\p{Regional_Indicator}/u.test(character) ? null : character;
  return /\p{Extended_Pictographic}/u.test(character) && /\p{Emoji}/u.test(character) ? `${character}️` : null;
}

const RANGE_GROUPS: { name: string; ranges: [number, number][] }[] = [
  { name: "Faces", ranges: [[0x1f600, 0x1f644], [0x1f910, 0x1f917], [0x1f920, 0x1f92f], [0x1f970, 0x1f97a], [0x1fae0, 0x1fae8]] },
  { name: "People and gestures", ranges: [[0x1f440, 0x1f4aa], [0x1f645, 0x1f64f], [0x1f918, 0x1f91f], [0x1f930, 0x1f93e], [0x1f9b0, 0x1f9df], [0x1faf0, 0x1faf8]] },
  { name: "Nature and food", ranges: [[0x1f300, 0x1f37f], [0x1f400, 0x1f43f], [0x1f940, 0x1f96f], [0x1f980, 0x1f9af], [0x1fab0, 0x1fadf]] },
  { name: "Activities and objects", ranges: [[0x1f380, 0x1f3ff], [0x1f4ab, 0x1f5ff], [0x1f93f, 0x1f93f], [0x1f97b, 0x1f97f], [0x1f9e0, 0x1f9ff], [0x1fa70, 0x1faaf]] },
  { name: "Travel and places", ranges: [[0x1f680, 0x1f6ff]] },
  { name: "Hearts and symbols", ranges: [[0x2194, 0x2bff], [0x1f000, 0x1f2ff], [0x1f7e0, 0x1f7ff]] },
];

let cached: EmojiGroup[] | undefined;

export function allEmojiGroups(): EmojiGroup[] {
  if (cached) return cached;
  const seen = new Set<string>();
  const groups = RANGE_GROUPS.map(({ name, ranges }) => {
    const emojis: string[] = [];
    for (const [first, last] of ranges) {
      for (let codePoint = first; codePoint <= last; codePoint++) {
        const emoji = emojiAt(codePoint);
        if (emoji && !seen.has(emoji)) {
          seen.add(emoji);
          emojis.push(emoji);
        }
      }
    }
    return { name, emojis };
  });
  cached = [...groups, { name: "Flags", emojis: FLAG_CODES.split(" ").map(flag) }];
  return cached;
}
