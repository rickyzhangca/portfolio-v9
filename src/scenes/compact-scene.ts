import { getFunProjectListHeight } from "@/lib/fun-project-list";
import type { CanvasItem } from "@/types/canvas";

/** Reading order of the phone scene; ids not listed follow in scene order. */
const COMPACT_ORDER = [
  "profilepic-item",
  "id1-item",
  "github-stack",
  "wealthsimple-stack",
  "mintlify-stack",
  "rbc-stack",
  "mosaic-stack",
  "writing-stack",
  "resume-item",
  "about-item",
  "macbook-item",
  "streetmap-item",
  "fun-projects-stack",
  "swag-stack",
] as const;

const FUN_COVER_HEIGHT_ESTIMATE = 156;
const DEFAULT_CARD_HEIGHT = 360;
const DEFAULT_CARD_WIDTH = 240;
const PROJECT_CARD_MAX_WIDTH = 350;
const FUN_LIST_MAX_WIDTH = 360;
const SIDE_MARGIN_PX = 16;
const TOP_MARGIN_PX = 32;
const ROW_GAP_PX = 40;
/** Small header cards sit closer together than the large folders below. */
const SMALL_ROW_GAP_PX = 24;
/** Extra room above items that something above reaches toward: swag pours out of the bag's mouth, over the row above. */
const OVERHANG_ABOVE_PX: Readonly<Record<string, number>> = {
  // The street map lies tilted, so its corner reaches past its footprint.
  "fun-projects-stack": 36,
  "swag-stack": 80,
};
/** Optical corrections: the street map's tilt makes it read left of centre. */
const NUDGE_X_PX: Readonly<Record<string, number>> = {
  "streetmap-item": 14,
};
const SMALL_CARD_MAX_HEIGHT_PX = 120;
const DESKTOP_ONLY_ITEMS: ReadonlySet<string> = new Set(["timecar-item"]);
/** How far alternating cards drift off the centre line. */
const MAX_SWAY_PX = 20;
const PROFILE_INSET_PX = 24;

interface Footprint {
  height: number;
  width: number;
}

const fitToViewport = (width: number, viewportWidth: number) =>
  Math.min(width, viewportWidth - SIDE_MARGIN_PX * 2);

/** Resize cards that would otherwise be wider than the screen. */
const adaptItem = (item: CanvasItem, viewportWidth: number): CanvasItem => {
  if (item.kind === "stack") {
    return {
      ...item,
      stack: item.stack.map((card) =>
        card.kind === "project"
          ? {
              ...card,
              size: {
                ...card.size,
                width: fitToViewport(
                  card.size.width ?? PROJECT_CARD_MAX_WIDTH,
                  viewportWidth
                ),
              },
            }
          : card
      ),
    };
  }
  if (item.kind === "funstack") {
    // Phones get no SV-1: the projects are a plain list of links.
    return {
      ...item,
      card: {
        ...item.card,
        size: {
          height: getFunProjectListHeight(item.card.content.items.length),
          width: fitToViewport(FUN_LIST_MAX_WIDTH, viewportWidth),
        },
      },
    };
  }
  if (item.kind === "single" && item.card.kind === "id1") {
    // ID-1 is a machined unit: it scales down whole rather than narrowing.
    const width = item.card.size.width ?? DEFAULT_CARD_WIDTH;
    const height = item.card.size.height ?? DEFAULT_CARD_HEIGHT;
    const fitted = fitToViewport(width, viewportWidth);
    return {
      ...item,
      card: {
        ...item.card,
        size: {
          height: Math.round(height * (fitted / width)),
          width: fitted,
        },
      },
    };
  }
  return item;
};

const getFootprint = (item: CanvasItem): Footprint => {
  if (item.kind === "single") {
    return {
      height: item.card.size.height ?? DEFAULT_CARD_HEIGHT,
      width: item.card.size.width ?? DEFAULT_CARD_WIDTH,
    };
  }
  if (item.kind === "funstack") {
    return {
      height: item.card.size.height ?? FUN_COVER_HEIGHT_ESTIMATE,
      width: item.card.size.width ?? DEFAULT_CARD_WIDTH,
    };
  }
  return {
    height: item.cover.size.height ?? DEFAULT_CARD_HEIGHT,
    width: item.cover.size.width ?? DEFAULT_CARD_WIDTH,
  };
};

const getOrderRank = (item: CanvasItem) => {
  const rank = COMPACT_ORDER.indexOf(item.id as (typeof COMPACT_ORDER)[number]);
  return rank === -1 ? COMPACT_ORDER.length : rank;
};

/**
 * Re-flows the desktop scene into a single column that fits a phone: cards
 * alternate slightly left and right of centre so it still reads as a table
 * of cards rather than a list. Collapsed cards and their repulsion keep the
 * same geometry as on desktop.
 */
export const createCompactScene = (
  items: readonly CanvasItem[],
  viewportWidth: number
): CanvasItem[] => {
  const ordered = items
    // The time machine is desktop only, and so is the car that opens it.
    .filter((item) => !DESKTOP_ONLY_ITEMS.has(item.id))
    .map((item, index) => ({ index, item: adaptItem(item, viewportWidth) }))
    .sort(
      (a, b) => getOrderRank(a.item) - getOrderRank(b.item) || a.index - b.index
    );
  let y = TOP_MARGIN_PX;
  return ordered.map(({ item }, position) => {
    const { height, width } = getFootprint(item);
    const slack = viewportWidth - width - SIDE_MARGIN_PX * 2;
    let x: number;
    if (item.id === "profilepic-item") {
      x = PROFILE_INSET_PX;
    } else if (slack <= 0) {
      x = Math.max(0, (viewportWidth - width) / 2);
    } else {
      const sway = Math.min(MAX_SWAY_PX, slack / 2);
      x = SIDE_MARGIN_PX + slack / 2 + (position % 2 === 0 ? -sway : sway);
    }
    y += OVERHANG_ABOVE_PX[item.id] ?? 0;
    x += NUDGE_X_PX[item.id] ?? 0;
    const placed = { ...item, position: { x: Math.round(x), y } };
    y +=
      height +
      (height <= SMALL_CARD_MAX_HEIGHT_PX ? SMALL_ROW_GAP_PX : ROW_GAP_PX);
    return placed;
  });
};
