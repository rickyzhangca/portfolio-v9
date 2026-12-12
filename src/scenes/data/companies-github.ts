import releases from "@/assets/github/releases.webp";
import storybook from "@/assets/github/storybook.webp";
import githubLogo from "@/assets/logos/github.svg?no-inline";
import type { CanvasStackItem } from "@/types/canvas";
import { BOARDS, START_X, START_Y } from "./companies-layout";

export const githubStack: CanvasStackItem = {
  id: "github-stack",
  kind: "stack",
  position: { x: START_X, y: START_Y },
  zIndex: 0,
  cover: {
    id: "github-cover",
    kind: "cover",
    size: { width: 240, height: 340 },
    content: {
      board: BOARDS.github,
      company: "GitHub",
      title: "Senior Design Engineer",
      logo: githubLogo,
    },
  },
  stack: [
    {
      id: "github-storybook",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Storybook cleanup",
        image: storybook,
      },
    },
    {
      id: "github-releases",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "New page layout",
        image: releases,
      },
    },
  ],
};
