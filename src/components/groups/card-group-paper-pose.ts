import {
  COLLAPSED_POSITIONS,
  COLLAPSED_VISIBLE_COUNT,
  type getExpandedStackLayout,
  type getStackPage,
  getWritingCollapsedPose,
  WRITING_COLLAPSED_GAP_PX,
} from "@/lib/card-layout";
import {
  COLLAPSED_HOVER_DRAG_ROTATE,
  COLLAPSED_HOVER_SLIDE_X,
  TUCKED_PROJECT_POSES,
} from "./card-group-constants";
import type { StackCoverWithSize } from "./card-group-cover";

export type StackPaperCard = ReturnType<typeof getStackPage>["cards"][number];
export type StackPlacement = ReturnType<
  typeof getExpandedStackLayout
>["placements"][number];

interface PaperPoseOptions {
  card: StackPaperCard;
  coverWithSize: StackCoverWithSize | undefined;
  index: number;
  isExpanded: boolean;
  isPeeking: boolean;
  isWritingFolder: boolean;
  placement: StackPlacement;
}

export function getPaperPose({
  card,
  coverWithSize,
  index,
  isExpanded,
  isPeeking,
  isWritingFolder,
  placement,
}: PaperPoseOptions) {
  // Calculate scale factor to fit project card within cover width when collapsed
  const coverWidth = coverWithSize?.size.width ?? card.size.width ?? 240;
  const collapsedScale = Math.min(1, coverWidth / (card.size.width ?? 350));

  // When collapsed: only first 2 cards visible, others stack behind 2nd card
  const isHiddenWhenCollapsed = !isExpanded && index >= COLLAPSED_VISIBLE_COUNT;

  const collapsedSlot = Math.min(index, COLLAPSED_VISIBLE_COUNT - 1);
  const collapsedPos = COLLAPSED_POSITIONS[collapsedSlot];
  const tuckedProjectPose = TUCKED_PROJECT_POSES[collapsedSlot];
  const isTuckedPeeking = isPeeking && !isExpanded;
  const writingPose = isWritingFolder
    ? getWritingCollapsedPose(
        collapsedSlot,
        {
          height: coverWithSize?.size.height ?? 340,
          width: coverWidth,
        },
        {
          height: card.size.height ?? 360,
          width: card.size.width ?? 240,
        },
        WRITING_COLLAPSED_GAP_PX
      )
    : null;

  // While the cover is hovered, the contents slide out to the right.
  const jigX = isTuckedPeeking ? (COLLAPSED_HOVER_SLIDE_X[index] ?? 0) : 0;

  // Calculate collapsed opacity - hidden cards get 0, visible cards get gradual reduction
  const collapsedOpacity = isHiddenWhenCollapsed ? 0 : 1;

  // Compute animation values to avoid nested ternaries
  const opacity = isExpanded ? 1 : collapsedOpacity;

  const cardScale = (() => {
    if (isExpanded) {
      return 1;
    }
    if (writingPose) {
      return writingPose.scale;
    }
    return collapsedScale * tuckedProjectPose.scaleFactor;
  })();

  const rotate = isExpanded
    ? placement.rotate
    : (writingPose?.rotate ?? tuckedProjectPose.rotate) +
      (isTuckedPeeking ? (COLLAPSED_HOVER_DRAG_ROTATE[index] ?? 0) : 0);

  const x = (() => {
    if (isExpanded) {
      return placement.x;
    }
    return (writingPose?.x ?? tuckedProjectPose.x) + jigX;
  })();

  const y = isExpanded ? placement.y : (writingPose?.y ?? tuckedProjectPose.y);
  // Cards past the visible pair are unmounted while collapsed.
  // Without a collapsed start, the first expand paints them at the fan position.
  const collapsedStackPose = writingPose
    ? {
        opacity: 1,
        rotate: writingPose.rotate,
        scale: writingPose.scale,
        x: writingPose.x,
        y: writingPose.y,
      }
    : {
        opacity: 1,
        rotate: collapsedPos.rotate,
        scale: collapsedScale * Math.max(0.94, 1 - 2 * 0.02),
        x: collapsedPos.x,
        y: collapsedPos.y,
      };

  const openPath = {
    coverWidth,
    from:
      !writingPose && index < COLLAPSED_VISIBLE_COUNT
        ? { x: tuckedProjectPose.x, y: tuckedProjectPose.y }
        : collapsedStackPose,
    to: placement,
  };
  return {
    collapsedStackPose,
    cardScale,
    coverWidth,
    isTuckedPeeking,
    opacity,
    openPath,
    rotate,
    x,
    y,
  };
}
