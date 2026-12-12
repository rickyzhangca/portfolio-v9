import animeSticker from "@/assets/macbook/anime.webp";
import badmintonSticker from "@/assets/macbook/badminton.webp";
import catSticker from "@/assets/macbook/cat.webp";
import gameSticker from "@/assets/macbook/game.webp";
import hackathonSticker from "@/assets/macbook/hackathon.webp";
import marathonSticker from "@/assets/macbook/marathon.webp";
import turtleSticker from "@/assets/macbook/turtle.webp";
import streetmapCover from "@/assets/streetmap/cover.webp";
import streetmapCover2x from "@/assets/streetmap/cover-2x.webp";
import { shuffledSwags } from "@/assets/swag/swag";
import timecarImage from "@/assets/timecar/delorean.webp";
import timecarImage2x from "@/assets/timecar/delorean-2x.webp";
import timecarSurface from "@/assets/timecar/delorean-material.webp";
import timecarNormal from "@/assets/timecar/delorean-normal.webp";
import timecarPrt from "@/assets/timecar/delorean-prt.avif";
import type {
  CanvasFunStackItem,
  CanvasSingleItem,
  CanvasSwagStackItem,
} from "@/types/canvas";
import { funProjects, loadFunProjectKeycaps } from "./fun-projects";

export const macbookItem: CanvasSingleItem = {
  id: "macbook-item",
  kind: "single",
  position: { x: 1200, y: 688 },
  zIndex: 3,
  card: {
    id: "macbook-card",
    kind: "macbook",
    size: { width: 345, height: 244 },
    content: {
      stickers: [
        {
          src: animeSticker,
          description: "I'm a seasoned anime fan",
          x: 12,
          y: 32.3,
          width: 88,
          height: 218,
        },
        {
          src: badmintonSticker,
          description: "I love playing badminton!",
          x: 84,
          y: 19.7,
          width: 120,
          height: 120,
        },
        {
          src: catSticker,
          description: "I love my long-haired grey cat",
          x: 30,
          y: 77.8,
          width: 327,
          height: 147,
        },
        {
          src: gameSticker,
          description: "I play a lot of Cities: Skylines 2",
          x: 36,
          y: 17.2,
          width: 185,
          height: 92,
        },
        {
          src: hackathonSticker,
          description: "I love hackathons, sometimes as a judge too",
          x: 85,
          y: 62.6,
          width: 120,
          height: 120,
        },
        {
          src: marathonSticker,
          description: "I have run 7 marathons since 2023",
          x: 60,
          y: 22.2,
          width: 215,
          height: 105,
        },
        {
          src: turtleSticker,
          description: "Two turtles are sunbathing next to me",
          x: 72,
          y: 80.3,
          width: 109,
          height: 102,
        },
      ],
    },
  },
};

export const funProjectsItem: CanvasFunStackItem = {
  id: "fun-projects-stack",
  kind: "funstack",
  position: { x: 664, y: 558 },
  zIndex: 6,
  card: {
    id: "fun-projects-card",
    kind: "funproject",
    size: { width: 416, height: 232 },
    content: {
      entry: "plane",
      items: funProjects,
      loadKeycaps: loadFunProjectKeycaps,
    },
  },
};

export const swagItem: CanvasSwagStackItem = {
  id: "swag-stack",
  kind: "swagstack",
  position: { x: 886, y: 928 },
  zIndex: 7,
  cover: {
    id: "swag-cover",
    kind: "swagcover",
    size: { width: 180, height: 240 },
    content: {
      content: "My swag collection",
    },
  },
  swags: shuffledSwags,
};

/** Tiny Toronto, folded: it opens over the harbour, downtown and the Islands. */
export const streetmapItem: CanvasSingleItem = {
  id: "streetmap-item",
  kind: "single",
  position: { x: 1268, y: 980 },
  zIndex: 2,
  card: {
    id: "streetmap-card",
    kind: "streetmap",
    size: { width: 120, height: 272 },
    content: {
      compactView: { scale: 0.025, x: 1_045_234, y: 1_137_254 },
      cover: streetmapCover,
      cover2x: streetmapCover2x,
      tileBase: "https://tiles.rickyzhang.me/",
      // Downtown over a strip of harbour: the shore sits low in the frame.
      // World px of the true-north map (index frame "north", 0.073 m/px).
      view: { scale: 0.021_25, x: 1_042_269, y: 1_130_367 },
    },
  },
};

/**
 * A toy time machine parked below the swag, left of the map, with the desk
 * clear to its left: it drives off that way. It opens the earlier
 * portfolios. Desktop only, as the time machine is.
 */
export const timecarItem: CanvasSingleItem = {
  id: "timecar-item",
  kind: "single",
  position: { x: 900, y: 1214 },
  zIndex: 3,
  card: {
    id: "timecar-card",
    kind: "timecar",
    size: { width: 248, height: 117 },
    content: {
      image: timecarImage,
      image2x: timecarImage2x,
      normalMap: timecarNormal,
      prtMap: timecarPrt,
      surfaceMap: timecarSurface,
    },
  },
};
