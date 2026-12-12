import type { CanvasFunStackItem } from "@/types/canvas";

export const createMockFunStack = (
  id: string,
  x: number,
  y: number,
  zIndex = 1,
  cardWidth = 240,
  cardHeight = 360,
  itemsCount = 8
): CanvasFunStackItem => ({
  id,
  kind: "funstack",
  position: { x, y },
  zIndex,
  card: {
    id: `${id}-card`,
    kind: "funproject",
    size: { width: cardWidth, height: cardHeight },
    content: {
      items: Array.from({ length: itemsCount }, (_, index) => ({
        icon: "x",
        title: `Item ${index}`,
        description: "Description",
        link: { url: "https://example.com" },
        status: "Active",
        image: "https://example.com/image.png",
      })),
    },
  },
});
