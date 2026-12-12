import { vi } from "vitest";

export const createMockMouseEvent = (
  _x: number,
  _y: number,
  clientX: number,
  clientY: number
) =>
  ({
    clientX,
    clientY,
    target: { closest: () => null },
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
  }) as unknown as React.MouseEvent;

export const createMockTouchEvent = (
  touches: Array<{ clientX: number; clientY: number }>
) =>
  ({
    touches,
    target: { closest: () => null },
    stopPropagation: vi.fn(),
  }) as unknown as React.TouchEvent;
