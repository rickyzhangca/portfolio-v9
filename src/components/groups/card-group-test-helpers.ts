import { vi } from "vitest";
import {
  createMockCard,
  createMockStack,
  createMockStickyNote,
} from "@/test-utils/test-helpers";

export const stack = createMockStack("company", 20, 30, 1, undefined, [
  createMockCard("one"),
  createMockCard("two"),
  createMockCard("three"),
  createMockStickyNote("note"),
]);
if (stack.cover.kind === "cover") {
  stack.cover.content.logo = "/logo.svg";
}
for (const card of stack.stack) {
  if (card.kind === "project") {
    card.content.image = "/project.webp";
  }
}
export const callbacks = () => ({
  onBringToFront: vi.fn(),
  onCardHeightMeasured: vi.fn(),
  onDragEnd: vi.fn(),
  onDragStart: vi.fn(),
  onPositionUpdate: vi.fn(),
  onToggleExpanded: vi.fn(),
});
export const ROTATE_Y_DEG_RE = /rotateY\((-?[\d.]+)deg\)/u;

export const base = {
  dragDisabled: false,
  repulsionOffset: { x: 0, y: 0 },
  scale: 1,
  stack,
};
