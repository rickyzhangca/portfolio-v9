import { render } from "@testing-library/react";
import { vi } from "vitest";
import type {
  CardInstance,
  CoverBoard,
  CoverCardInstance,
  FunProjectCardInstance,
  ProjectCardInstance,
  StickyNoteCardInstance,
  SwagCoverCardInstance,
} from "@/cards/registry";
import type {
  CanvasFunStackItem,
  CanvasSingleItem,
  CanvasStackItem,
  CanvasSwagStackItem,
  StackCardInstance,
} from "@/types/canvas";
import { MockProvider } from "./mock-provider";

export const createMockCard = (
  id: string,
  width = 100,
  height = 100
): ProjectCardInstance => ({
  id,
  kind: "project",
  size: { width, height },
  content: { title: "Test", description: "Test", image: "" },
});

/** A plain dark board for company-folder covers in tests. */
export const TEST_COVER_BOARD: CoverBoard = {
  accent: "#bbbbbb",
  background: "#171717",
  base: "#171717",
  logoFinish: "print",
  material: "silicone",
};

export const createMockCover = (
  id: string,
  width = 100,
  height = 100
): CoverCardInstance => ({
  id,
  kind: "cover",
  size: { width, height },
  content: { board: TEST_COVER_BOARD, company: "Test Company", logo: "" },
});

export const createMockStickyNote = (
  id: string,
  width = 100,
  height = 100,
  content = "Test sticky note"
): StickyNoteCardInstance => ({
  id,
  kind: "stickynote",
  size: { width, height },
  content: { content, color: "yellow" },
});

export const createMockStack = (
  id: string,
  x = 0,
  y = 0,
  zIndex = 1,
  cover?: CoverCardInstance,
  stack?: StackCardInstance[]
): CanvasStackItem => ({
  id,
  kind: "stack",
  position: { x, y },
  zIndex,
  cover:
    cover ??
    ({
      id: `${id}-cover`,
      kind: "cover",
      size: { width: 100, height: 100 },
      content: { board: TEST_COVER_BOARD, company: "Test Company", logo: "" },
    } satisfies CoverCardInstance),
  stack: stack ?? [],
});

export const createMockSingle = (
  id: string,
  x = 0,
  y = 0,
  zIndex = 1,
  card?: CardInstance
): CanvasSingleItem => ({
  id,
  kind: "single",
  position: { x, y },
  zIndex,
  card:
    card ??
    ({
      id: `${id}-card`,
      kind: "resume",
      size: { width: 100, height: 100 },
      content: {
        header: {
          name: "Test",
          website: "https://test.com",
          email: "test@test.com",
          phone: "+1 234 567 8900",
        },
        education: {
          logo: "/test.png",
          degree: "Test Degree",
          institution: "Test Institution",
          years: "2020-2024",
          description: "Test description",
        },
        experiences: [],
        skills: [],
      },
    } satisfies CardInstance),
});

// Alias for backward compatibility
export const createMockGroup = createMockStack;

export const createMockFunStack = (
  id: string,
  x = 0,
  y = 0,
  zIndex = 1,
  card?: FunProjectCardInstance
): CanvasFunStackItem => ({
  id,
  kind: "funstack",
  position: { x, y },
  zIndex,
  card:
    card ??
    ({
      id: `${id}-card`,
      kind: "funproject",
      size: { width: 100, height: 100 },
      content: {
        items: [
          {
            film: "test-film",
            image: { height: 200, src: "test-image", width: 300 },
            logo: "test-logo",
            status: "Active",
            summary: "A test fun project",
            title: "Test Project",
          },
        ],
      },
    } satisfies FunProjectCardInstance),
});

export const createMockSwagStack = (
  id: string,
  x = 0,
  y = 0,
  zIndex = 1,
  cover?: SwagCoverCardInstance
): CanvasSwagStackItem => ({
  id,
  kind: "swagstack",
  position: { x, y },
  zIndex,
  cover:
    cover ??
    ({
      id: `${id}-cover`,
      kind: "swagcover",
      size: { width: 100, height: 100 },
      content: { content: "My Swag Collection" },
    } satisfies SwagCoverCardInstance),
  swags: [],
});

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

export const renderWithProviders = (ui: React.ReactNode) =>
  render(<MockProvider>{ui}</MockProvider>);
