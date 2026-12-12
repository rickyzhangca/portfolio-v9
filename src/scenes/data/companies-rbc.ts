import rbcLogo from "@/assets/logos/rbc.svg?no-inline";
import amplify from "@/assets/rbc/amplify.webp";
import rbcProduct from "@/assets/rbc/product.webp";
import pyspark from "@/assets/rbc/pyspark.webp";
import redesign from "@/assets/rbc/redesign.webp";
import type { CanvasStackItem } from "@/types/canvas";
import { BOARDS, GAP_X, GAP_Y, START_X, START_Y } from "./companies-layout";

export const rbcStack: CanvasStackItem = {
  id: "rbc-stack",
  kind: "stack",
  position: { x: START_X + GAP_X * 3, y: START_Y + GAP_Y * 3 },
  zIndex: 1,
  cover: {
    id: "rbc-cover",
    kind: "cover",
    size: { width: 240, height: 340 },
    content: {
      board: BOARDS.rbc,
      company: "RBC",
      title: "UX Engineer, AIOps",
      logo: rbcLogo,
    },
  },
  stack: [
    {
      id: "rbc-product",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "New internal AIOps products",
        image: rbcProduct,
      },
    },
    {
      id: "rbc-redesign",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Redesigned UI for larger data volumes",
        image: redesign,
      },
    },
    {
      id: "rbc-pyspark",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Internal tool for managing PySpark jobs",
        image: pyspark,
      },
    },
    {
      id: "rbc-amplify",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Mentor and judge for 2 years of Amplify",
        image: amplify,
      },
    },
  ],
};
