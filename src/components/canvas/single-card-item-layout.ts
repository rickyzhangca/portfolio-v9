import { getInteractionPolicy } from "@/cards/registry";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import type { CanvasSingleItem, Position } from "@/types/canvas";

export interface SingleCardItemProps {
  documentOpen?: boolean;
  dragDisabled: boolean;
  isFocused: boolean;
  item: CanvasSingleItem;
  obscured?: boolean;
  onActivate?: (trigger?: HTMLElement) => void;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPositionUpdate: (position: Position) => void;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
}

/** How a single card is cast, focused and activated; pure, no hooks. */
export const getSingleCardLayout = (
  item: CanvasSingleItem,
  cardWithSize: CanvasSingleItem["card"],
  isFocused: boolean,
  isDragged: boolean,
  isLampOn: boolean
) => {
  const interactionPolicy = getInteractionPolicy(item.card.kind);
  const projectsPaper = interactionPolicy.activate === "open-modal";
  const isLampLit =
    isLampOn &&
    (item.card.kind === "macbook" ||
      item.card.kind === "profilepic" ||
      item.card.kind === "id1" ||
      item.card.kind === "timecar");
  // The street map's cover and unfolded sheet cast their own shadows.
  const drawsOwnShadow = item.card.kind === "streetmap";
  // Papers cast from their own surface; the lit laptop, badge and ID-1 draw
  // their own shadows.
  let castShadowLift: number | undefined;
  if (!(projectsPaper || isLampLit || drawsOwnShadow)) {
    castShadowLift = isDragged ? LAMP_LIFT.dragged : LAMP_LIFT.card;
  }
  const isActivatable = interactionPolicy.activate !== "none";
  const focusScale =
    interactionPolicy.activate === "toggle-focus"
      ? (interactionPolicy.focusScale ?? 1)
      : 1;
  const shouldRenderFocusHiRes =
    interactionPolicy.activate === "toggle-focus" && focusScale > 1;

  const baseWidth = cardWithSize.size.width ?? 0;
  const baseHeight = cardWithSize.size.height ?? 0;
  const hiResCard = shouldRenderFocusHiRes
    ? ({
        ...cardWithSize,
        size: {
          ...cardWithSize.size,
          height: baseHeight * focusScale,
          width: baseWidth * focusScale,
        },
      } satisfies typeof cardWithSize)
    : cardWithSize;

  // When scaling up via `transform: scale(...)`, browsers may decode images at the
  // element's untransformed layout size (which can look blurry when scaled up).
  // For focusable cards, render at the "focused" layout size and scale down when
  // unfocused so the image stays crisp at full focus scale.
  const focusRenderScale = (() => {
    if (!shouldRenderFocusHiRes) {
      return 1;
    }
    return isFocused ? 1 : 1 / focusScale;
  })();
  const focusOffsetX = shouldRenderFocusHiRes
    ? -((baseWidth * focusScale - baseWidth) / 2)
    : 0;
  const focusOffsetY = shouldRenderFocusHiRes
    ? -((baseHeight * focusScale - baseHeight) / 2)
    : 0;
  return {
    baseHeight,
    baseWidth,
    castShadowLift,
    drawsOwnShadow,
    focusOffsetX,
    focusOffsetY,
    focusRenderScale,
    focusScale,
    hiResCard,
    isActivatable,
    isLampLit,
    projectsPaper,
    shouldRenderFocusHiRes,
  };
};
