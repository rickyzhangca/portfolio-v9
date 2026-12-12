import { shuffle } from "fast-shuffle";
import type { SwagItem } from "@/types/canvas";
import { SWAGS_1 } from "./swag-data-1";
import { SWAGS_2 } from "./swag-data-2";
import { SWAGS_3 } from "./swag-data-3";
import { SWAGS_4 } from "./swag-data-4";
import { SWAGS_5 } from "./swag-data-5";

/**
 * `isTextFree` whitelists stickers that may show through the bag's window:
 * pictures with no words, or only small ones under a big mark, so the
 * packed pile reads as a jumble of shapes rather than competing text.
 * Absent means not allowed. Screened by a vision model and checked by eye;
 * left out are tote bags (no sticker), and second copies of one design
 * (two Notion cubes, two W marks, two of the purple character), since the
 * window never repeats a sticker.
 */
const swags: SwagItem[] = [
  ...SWAGS_1,
  ...SWAGS_2,
  ...SWAGS_3,
  ...SWAGS_4,
  ...SWAGS_5,
];

export const shuffledSwags = shuffle(swags);
