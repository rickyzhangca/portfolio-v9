import { Provider } from "jotai";
import { vi } from "vitest";
import { DesktopCanvasContentProvider } from "@/components/canvas/desktop-canvas-content";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createMockSwagStack } from "@/test-utils/test-helpers";

const item = {
  ...createMockSwagStack("swag", 10, 20),
  swags: Array.from({ length: 12 }, (_, i) => ({
    src: `/swag-${i}.webp`,
    label: `Swag ${i}`,
    caption: `Caption ${i}`,
    isTextFree: i % 2 === 0,
  })),
};

export const props = () => ({
  item,
  scale: 1,
  dragDisabled: false,
  repulsionOffset: { x: 0, y: 0 },
  onBringToFront: vi.fn(),
  onToggleExpanded: vi.fn(),
  onPositionUpdate: vi.fn(),
  onDragStart: vi.fn(),
  onDragEnd: vi.fn(),
  onCardHeightMeasured: vi.fn(),
});

export const Providers = ({ children }: { children: React.ReactNode }) => (
  <Provider>
    <DesktopCanvasContentProvider>
      <TooltipProvider>{children}</TooltipProvider>
    </DesktopCanvasContentProvider>
  </Provider>
);
