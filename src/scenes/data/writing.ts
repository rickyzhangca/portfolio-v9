import thoughtsCover from "@/assets/covers/thoughts.webp";
import { ARTICLE_CARD_SIZE } from "@/cards/article/article-card";
import { articles } from "@/lib/articles/catalogue";
import type { CanvasStackItem } from "@/types/canvas";

export const writingStack: CanvasStackItem = {
  cover: {
    content: {
      caustic: "#cc8638",
      count: articles.length,
      image: thoughtsCover,
      label: "Thoughts",
      material: "frosted-poly",
      optics: {
        caustic: "#cc8638",
        density: 0.46,
        maxFrostPx: 8,
        pipeGlow: 1.05,
        tabY: 64,
        tint: "#cc8638",
      },
    },
    id: "writing-cover",
    kind: "folder-cover",
    size: { height: 340, width: 240 },
  },
  id: "writing-stack",
  kind: "stack",
  pageSize: 6,
  position: { x: 550, y: 857 },
  stack: articles.map((article) => ({
    content: { slug: article.slug },
    id: `article-${article.slug}`,
    kind: "article",
    size: ARTICLE_CARD_SIZE,
  })),
  zIndex: 8,
};
