/**
 * Plans and frames for scrambling one text into another. Characters are
 * placed along the text by visual width (a Chinese character is about twice
 * as wide as a Latin letter), so the old text gives way to the new one at the
 * same pace across the block and its width never overshoots either end.
 * Pure, so the reader can drive it per frame.
 */

const LATIN_GLYPHS = "abcdefghijklmnopqrstuvwxyz";
// Common characters, so the noise reads as Chinese rather than as rare glyphs.
const CJK_GLYPHS =
  "的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处理府研";
// Han characters and the full-width punctuation only Chinese uses.
const CJK_PATTERN = /[\p{Script=Han}，。、；：？！（）《》「」]/u;
const WHITESPACE_PATTERN = /\s/u;

const LATIN_WIDTH = 0.55;
const UPPER_WIDTH = 0.68;
const SPACE_WIDTH = 0.28;
const UPPER_PATTERN = /\p{Lu}/u;

export type ScrambleRandom = () => number;

function isCjk(character: string) {
  return CJK_PATTERN.test(character);
}

/** Approximate advance of one character, in ems. */
export function glyphWidth(character: string) {
  if (WHITESPACE_PATTERN.test(character)) {
    return SPACE_WIDTH;
  }
  if (isCjk(character)) {
    return 1;
  }
  return UPPER_PATTERN.test(character) ? UPPER_WIDTH : LATIN_WIDTH;
}

/** A random glyph in the same script as `character`; spaces stay spaces. */
export function scrambleGlyph(character: string, random: ScrambleRandom) {
  if (WHITESPACE_PATTERN.test(character)) {
    return " ";
  }
  const pool = isCjk(character) ? CJK_GLYPHS : LATIN_GLYPHS;
  return pool[Math.floor(random() * pool.length)] ?? character;
}

/** Splits text into user-perceived characters, so emoji never break apart. */
export function splitGraphemes(text: string) {
  if (typeof Intl.Segmenter === "function") {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
      (part) => part.segment
    );
  }
  return Array.from(text);
}

/** Each character's centre along the text, as a share of its full width. */
export function placeGraphemes(characters: readonly string[]) {
  const widths = characters.map(glyphWidth);
  const total = widths.reduce((sum, width) => sum + width, 0) || 1;
  let offset = 0;
  return widths.map((width) => {
    const centre = (offset + width / 2) / total;
    offset += width;
    return centre;
  });
}

export interface PlannedCharacter {
  /** When it scrambles (old text: when it leaves), in ms. */
  start: number;
  /** When it lands on its real glyph, in ms; unused for the old text. */
  land: number;
  /** Centre along the text, 0 to 1 by visual width. */
  share: number;
  text: string;
}

export interface ScramblePlan {
  /** The longest time any character takes to land, in ms. */
  duration: number;
  from: PlannedCharacter[];
  to: PlannedCharacter[];
}

export interface ScrambleTiming {
  /** Delay before the character at `share` (0 to 1 along the text) turns. */
  delayAt: (share: number) => number;
  /** Extra scramble time per character, 0 to `jitter` ms. */
  jitter: number;
  random: ScrambleRandom;
  /** How long a character cycles through glyphs before it lands, in ms. */
  scramble: number;
}

/**
 * Times every character of both texts. The old character at share `s` and
 * the new one at the same share leave and arrive together, so the visible
 * width moves steadily from one text to the other.
 */
export function planScramble(
  fromText: string,
  toText: string,
  timing: ScrambleTiming
): ScramblePlan {
  const plan = (text: string) => {
    const characters = splitGraphemes(text);
    const shares = placeGraphemes(characters);
    return characters.map((character, index) => {
      const share = shares[index] ?? 0;
      const start = timing.delayAt(share);
      return {
        land: start + timing.scramble + timing.random() * timing.jitter,
        share,
        start,
        text: character,
      };
    });
  };
  const from = plan(fromText);
  const to = plan(toText);
  const duration = Math.max(
    0,
    ...to.map((character) => character.land),
    ...from.map((character) => character.start)
  );
  return { duration, from, to };
}

export interface ScrambleRun {
  /** Still cycling through glyphs, not yet its real character. */
  settled: boolean;
  text: string;
}

/**
 * The text at `elapsed` ms, as runs of settled and scrambling characters.
 * Old characters hold until their turn; new ones scramble, then land.
 */
export function scrambleRuns(
  plan: ScramblePlan,
  elapsed: number,
  random: ScrambleRandom = Math.random
) {
  const runs: ScrambleRun[] = [];
  const push = (text: string, settled: boolean) => {
    const last = runs.at(-1);
    if (last && last.settled === settled) {
      last.text += text;
    } else {
      runs.push({ settled, text });
    }
  };
  // Walk both texts in step by share: before the wave, the old character;
  // after it, the new one.
  const { from, to } = plan;
  let next = 0;
  for (const character of to) {
    while (next < from.length && (from[next]?.share ?? 1) <= character.share) {
      const old = from[next];
      if (old && elapsed < old.start) {
        push(old.text, true);
      }
      next += 1;
    }
    if (elapsed >= character.land) {
      push(character.text, true);
    } else if (elapsed >= character.start) {
      push(scrambleGlyph(character.text, random), false);
    }
  }
  for (; next < from.length; next += 1) {
    const old = from[next];
    if (old && elapsed < old.start) {
      push(old.text, true);
    }
  }
  return runs;
}
