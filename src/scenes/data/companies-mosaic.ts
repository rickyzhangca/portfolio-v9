import mosaicLogo from "@/assets/logos/mosaic.svg?no-inline";
import b2b from "@/assets/mosaic/b2b.webp";
import ds from "@/assets/mosaic/ds.webp";
import graphic from "@/assets/mosaic/graphic.webp";
import icon from "@/assets/mosaic/icon.webp";
import packaging from "@/assets/mosaic/packaging.webp";
import printers from "@/assets/mosaic/printers.webp";
import type { CanvasStackItem } from "@/types/canvas";
import { BOARDS, GAP_X, GAP_Y, START_X, START_Y } from "./companies-layout";

export const mosaicStack: CanvasStackItem = {
  id: "mosaic-stack",
  kind: "stack",
  position: { x: START_X + GAP_X * 4, y: START_Y + GAP_Y * 4 },
  zIndex: 4,
  cover: {
    id: "mosaic-cover",
    kind: "cover",
    size: { width: 240, height: 340 },
    content: {
      board: BOARDS.mosaic,
      company: "Mosaic",
      title: "UI/UX Designer",
      logo: mosaicLogo,
    },
  },
  stack: [
    {
      id: "mosaic-ds",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Web + multi-device IoT design system",
        image: ds,
      },
    },
    {
      id: "mosaic-printers",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "UI for 3 new 3D printers",
        image: printers,
      },
    },
    {
      id: "mosaic-b2b",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "B2B service offerings from scratch",
        image: b2b,
      },
    },
    {
      id: "mosaic-icon",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Refreshed icon system and pipeline",
        image: icon,
      },
    },
    {
      id: "mosaic-graphic",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "All sorts of print materials",
        image: graphic,
      },
    },
    {
      id: "mosaic-packaging",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Unified packaging design",
        image: packaging,
      },
    },
  ],
};
