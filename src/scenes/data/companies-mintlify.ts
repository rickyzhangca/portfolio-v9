import mintlifyLogo from "@/assets/logos/mintlify.svg?no-inline";
import mintlifyLitLogo from "@/assets/logos/mintlify-lit.webp?no-inline";
import auth from "@/assets/mintlify/auth.webp";
import chat from "@/assets/mintlify/chat.webp";
import editor from "@/assets/mintlify/editor.webp";
import fonts from "@/assets/mintlify/fonts.webp";
import footer from "@/assets/mintlify/footer.webp";
import gitlab from "@/assets/mintlify/gitlab.webp";
import support from "@/assets/mintlify/support.webp";
import type { CanvasStackItem } from "@/types/canvas";
import { BOARDS, GAP_X, GAP_Y, START_X, START_Y } from "./companies-layout";

export const mintlifyStack: CanvasStackItem = {
  id: "mintlify-stack",
  kind: "stack",
  position: { x: START_X + GAP_X * 2, y: START_Y + GAP_Y * 2 },
  zIndex: 3,
  cover: {
    id: "mintlify-cover",
    kind: "cover",
    size: { width: 240, height: 340 },
    content: {
      board: BOARDS.mintlify,
      company: "Mintlify",
      title: "Design Engineer",
      logo: mintlifyLogo,
      litLogo: mintlifyLitLogo,
    },
  },
  stack: [
    {
      id: "mintlify-chat",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "New search & chat and Mintlify widget",
        image: chat,
      },
    },
    {
      id: "mintlify-editor",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Editor file tree",
        image: editor,
      },
    },
    {
      id: "mintlify-auth",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Refreshed auth and onboarding",
        image: auth,
      },
    },
    {
      id: "mintlify-support",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Dashboard support form",
        image: support,
      },
    },
    {
      id: "mintlify-fonts",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Custom fonts",
        image: fonts,
      },
    },
    {
      id: "mintlify-footer",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Advanced footer",
        image: footer,
      },
    },
    {
      id: "mintlify-gitlab",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Gitlab configuration",
        image: gitlab,
      },
    },
  ],
};
