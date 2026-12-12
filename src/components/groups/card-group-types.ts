import type { CanvasStackItem, Position } from "@/types/canvas";

export interface CardStackProps {
  cardRepulsionOffsets?: ReadonlyMap<string, Position>;
  dragDisabled: boolean;
  isExpanded: boolean;
  onActivateCard?: (cardId: string, trigger: HTMLElement) => void;
  onBringToFront: () => void;
  onCardHeightMeasured?: (cardId: string, height: number) => void;
  onDragEnd?: () => void;
  onDragStart?: () => void;
  onPageChange?: (page: number) => void;
  onPositionUpdate: (position: Position) => void;
  onToggleExpanded: () => void;
  page?: number;
  repulsionOffset: Position;
  scale: number;
  setRootRef?: (el: HTMLDivElement | null) => void;
  stack: CanvasStackItem;
}
