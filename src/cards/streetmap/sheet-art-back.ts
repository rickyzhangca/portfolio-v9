import {
  PANEL_HEIGHT,
  PANEL_WIDTH,
  SHEET_HEIGHT,
  SHEET_WIDTH,
} from "@/lib/map-fold";
import { FONT, INK, PAPER, UNDRAWN, YELLOW } from "./sheet-art-layout";
import { drawCreases } from "./sheet-art-creases";
import { STREETS } from "./sheet-art-streets";

/**
 * The back of the sheet, laid out as seen from behind: back column b sits
 * behind front column 7 - b. `cover` is the booklet's cover artwork.
 */
export const drawSheetBack = (
  context: CanvasRenderingContext2D,
  cover: CanvasImageSource | null
) => {
  context.save();
  context.fillStyle = PAPER;
  context.fillRect(0, 0, SHEET_WIDTH, SHEET_HEIGHT);
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  const cell = (column: number, row: number) =>
    [column * PANEL_WIDTH, row * PANEL_HEIGHT] as const;

  // Street index across the middle panels.
  let k = 0;
  for (let column = 1; column <= 6; column += 1) {
    for (let row = 0; row < 2; row += 1) {
      const [x, y] = cell(column, row);
      let line = y + 20;
      if (column === 1 && row === 0) {
        context.font = `800 11px ${FONT}`;
        context.fillStyle = INK;
        context.fillText("Street Index", x + 10, line + 4);
        line += 20;
      }
      context.font = `500 6.2px ${FONT}`;
      for (; line < y + PANEL_HEIGHT - 12; line += 8.6) {
        const name = STREETS[k % STREETS.length];
        k += 1;
        context.fillStyle = INK;
        context.textAlign = "left";
        context.fillText(name, x + 10, line);
        context.fillStyle = "#6b6760";
        context.textAlign = "right";
        context.fillText(
          `${"ABCDEFGH"[(k * 5) % 8]}${((k * 3) % 4) + 1}`,
          x + PANEL_WIDTH - 10,
          line
        );
      }
    }
  }
  context.textAlign = "left";

  // Legend: the face on top once the cross fold opens.
  {
    const [x, y] = cell(0, 0);
    context.fillStyle = INK;
    context.fillRect(x, y, PANEL_WIDTH, 30);
    context.fillStyle = YELLOW;
    context.font = `800 11px ${FONT}`;
    context.fillText("Legend", x + 10, y + 20);
    const items = [
      ["#3f8a3a", "Parks & ravines"],
      ["#1f4f8f", "Lake Ontario"],
      ["#7d93b0", "Downtown towers"],
      ["#b9b5ac", "Highways"],
      [UNDRAWN, "Not drawn yet"],
    ] as const;
    context.font = `500 7px ${FONT}`;
    for (const [i, [color, label]] of items.entries()) {
      context.fillStyle = color;
      context.fillRect(x + 10, y + 44 + i * 18, 14, 10);
      context.fillStyle = INK;
      context.fillText(label, x + 30, y + 52 + i * 18);
    }
  }
  {
    const [x, y] = cell(0, 1);
    context.fillStyle = INK;
    context.font = `800 10px ${FONT}`;
    context.fillText("How it was made", x + 10, y + 22);
    context.font = `500 6.6px ${FONT}`;
    const lines = [
      "Every tile of this map was",
      "redrawn by image models from",
      "3D city data, then stitched",
      "into one zoomable picture.",
      "",
      "Explore the full map at",
      "toronto.rickyzhang.me",
    ];
    for (const [i, text] of lines.entries()) {
      context.fillText(text, x + 10, y + 40 + i * 10);
    }
  }
  // Wear first, then the covers over it: the cover's crease is the folded
  // booklet's outer edge, where a worn line read as a white rule.
  drawCreases(context, 11, -1);
  {
    // The cover, upside down: it shows once the top row turns over.
    const [x, y] = cell(7, 0);
    context.save();
    context.translate(x + PANEL_WIDTH, y + PANEL_HEIGHT);
    context.rotate(Math.PI);
    context.fillStyle = YELLOW;
    context.fillRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    if (cover) {
      context.drawImage(cover, 0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    }
    context.restore();
  }
  {
    const [x, y] = cell(7, 1);
    context.fillStyle = YELLOW;
    context.fillRect(x, y, PANEL_WIDTH, PANEL_HEIGHT);
    context.fillStyle = INK;
    for (let i = 0; i < 34; i += 1) {
      context.fillRect(x + 22 + i * 2.2, y + 210, [0.6, 1.2, 1.8][i % 3], 30);
    }
    context.font = `600 6px ${FONT}`;
    context.fillText("Made in Toronto", x + 22, y + 252);
  }
  context.restore();
};
