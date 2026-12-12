import type { CardInstance } from "@/cards/registry";
import type { FanConfig } from "@/lib/fan";
import { EXPAND_MAX_PER_ROW, STACK_OFFSET_PX } from "./card-layout-base";

/** Space below a project card's square print for its gap and title pill. */
const PROJECT_CAPTION_HEIGHT_PX = 54;

const getEstimatedCardHeight = (card: CardInstance) =>
  card.size.height ??
  (card.kind === "project"
    ? (card.size.width ?? 350) + PROJECT_CAPTION_HEIGHT_PX
    : 360);

export function getExpandedStackLayout(
  cover: CardInstance | undefined,
  cards: CardInstance[],
  fanConfig: FanConfig,
  columns = EXPAND_MAX_PER_ROW
) {
  const offsets = getOffsets(cover, cards, true, fanConfig, columns);
  const placements = cards.map((card, index) => {
    const col = index % columns;
    return {
      ...offsets[index],
      card,
      rotate: (col + 1) * fanConfig.rotateStepDeg,
      y: offsets[index].y + (col + 1) ** 2 * fanConfig.arcStepPx,
    };
  });
  const bounds = {
    maxX: cover?.size.width ?? 0,
    maxY: cover ? (cover.size.height ?? 360) : 0,
    minX: 0,
    minY: 0,
  };
  // The same box without the cover: what the camera reveals on small screens.
  const contentBounds = {
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
  };
  for (const { card, x, y, rotate } of placements) {
    const angle = (rotate * Math.PI) / 180;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const width = card.size.width ?? 350;
    const height = getEstimatedCardHeight(card);
    // CardStack rotates around the top-left corner, so positive rotation
    // extends left of x; a width-only bounding box would miss that edge.
    const corners = [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ];
    for (const [cornerX, cornerY] of corners) {
      const pointX = x + cornerX * cosine - cornerY * sine;
      const pointY = y + cornerX * sine + cornerY * cosine;
      bounds.minX = Math.min(bounds.minX, pointX);
      bounds.minY = Math.min(bounds.minY, pointY);
      bounds.maxX = Math.max(bounds.maxX, pointX);
      bounds.maxY = Math.max(bounds.maxY, pointY);
      contentBounds.minX = Math.min(contentBounds.minX, pointX);
      contentBounds.minY = Math.min(contentBounds.minY, pointY);
      contentBounds.maxX = Math.max(contentBounds.maxX, pointX);
      contentBounds.maxY = Math.max(contentBounds.maxY, pointY);
    }
  }
  return {
    bounds,
    contentBounds: placements.length > 0 ? contentBounds : bounds,
    placements,
  };
}

export const getRotatedBoundingBox = (
  width: number,
  height: number,
  deg: number
) => {
  const theta = (Math.abs(deg) * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);

  return {
    height: Math.abs(height * cos) + Math.abs(width * sin),
    width: Math.abs(width * cos) + Math.abs(height * sin),
  };
};

export const getOffsets = (
  cover: CardInstance | undefined,
  projects: CardInstance[],
  expanded: boolean,
  fanConfig: FanConfig,
  columns = EXPAND_MAX_PER_ROW
) => {
  if (!expanded) {
    return projects.map((_, index) => ({
      x: index * STACK_OFFSET_PX,
      y: index * STACK_OFFSET_PX,
    }));
  }

  const offsets = projects.map(() => ({ x: 0, y: 0 }));

  const coverWidth = cover?.size.width ?? 0;
  const baseX = coverWidth + fanConfig.expandGapPx;

  let y = 0;
  let rowMaxHeight = 0;
  let col = 0;
  let x = baseX;
  let prevWidth = 0;
  let prevExtraWidth = 0;
  let hasPrevInRow = false;

  for (let index = 0; index < projects.length; index += 1) {
    const card = projects[index];
    if (!card) {
      continue;
    }

    if (col === columns) {
      y += rowMaxHeight + fanConfig.expandRowGapPx;
      x = baseX;
      rowMaxHeight = 0;
      col = 0;
      prevWidth = 0;
      prevExtraWidth = 0;
      hasPrevInRow = false;
    }

    const cardHeight = getEstimatedCardHeight(card);
    const cardWidth = card.size.width ?? 350;
    const rotationDeg = (col + 1) * fanConfig.rotateStepDeg;
    const { width: bboxWidth, height: bboxHeight } = getRotatedBoundingBox(
      cardWidth,
      cardHeight,
      rotationDeg
    );
    const extraWidth = bboxWidth - cardWidth;

    if (hasPrevInRow) {
      // Prevent rotated cards from visually colliding by widening the gap
      // based on their rotated bounding boxes.
      const minGap = (prevExtraWidth + extraWidth) / 2;
      x += prevWidth + Math.max(fanConfig.expandGapPx, minGap);
    }

    offsets[index] = { x, y };
    rowMaxHeight = Math.max(rowMaxHeight, (cardHeight + bboxHeight) / 2);
    prevWidth = cardWidth;
    prevExtraWidth = extraWidth;
    hasPrevInRow = true;
    col += 1;
  }

  return offsets;
};
