import afterMirrorContent from "@/assets/fun-projects/content/after-mirror.webp";
import beforeMirrorContent from "@/assets/fun-projects/content/before-mirror.webp";
import slidesDemoContent from "@/assets/fun-projects/content/demo.webm";
import octiconsFigmaContent from "@/assets/fun-projects/content/octicons-figma.webp";
import octiconsWebContent from "@/assets/fun-projects/content/octicons-web.webp";
import paopaoContent from "@/assets/fun-projects/content/paopao.webp";
import twitterQuoteContent from "@/assets/fun-projects/content/twitter-quote.webp";
import mirrorIcon from "@/assets/fun-projects/icons/mirror.webp";
import octiconsIcon from "@/assets/fun-projects/icons/octicons.webp";
import paopaoIcon from "@/assets/fun-projects/icons/paopao.webp";
import slidesIcon from "@/assets/fun-projects/icons/slides.webp";
import type { MossProject } from "@/lib/moss-project";

/** Second half of the 9-project catalogue for Moss World. */
export const mossProjectsB: readonly MossProject[] = [
  {
    glowColor: [0.25, 0.58, 0.96],
    icon: octiconsIcon,
    id: "octicons-extended",
    slides: [
      {
        kind: "image",
        label: "Figma community library",
        src: octiconsFigmaContent,
      },
      {
        kind: "image",
        label: "Web icon browser",
        src: octiconsWebContent,
      },
    ],
    stats: "568 Figma copies · React & Node packages",
    status: "Archived",
    summary:
      "Expands GitHub's Octicons with broader icon coverage while staying a drop-in match for the original API. Shipped as a Figma Community library alongside Node, React, and web builds.",
    title: "Octicons Extended",
    url: "https://www.figma.com/community/file/1150065417044869754/octicons-extended",
  },
  {
    glowColor: [0.95, 0.76, 0.28],
    icon: paopaoIcon,
    id: "paopao-stickers",
    slides: [
      {
        kind: "image",
        label: "Vectorized sticker sheet",
        src: paopaoContent,
      },
    ],
    stats: "679 Figma copies · Vectorized from 32×32",
    status: "Maintaining",
    summary:
      "Redrew the classic Chinese Paopao meme stickers from 32x32 bitmaps into clean, scalable vectors in Figma. Ready to remix in Figma Community or install directly on Telegram.",
    title: "Paopao Stickers",
    url: "https://www.figma.com/community/file/1070232689050503920",
  },
  {
    glowColor: [0.42, 0.72, 0.88],
    icon: mirrorIcon,
    id: "mirror-actual-size",
    slides: [
      {
        kind: "image",
        label: "Actual size wrapper",
        src: afterMirrorContent,
      },
      {
        kind: "image",
        label: "Default Figma Mirror fit",
        src: beforeMirrorContent,
      },
    ],
    stats: "4.1K+ Figma installs",
    status: "Maintaining",
    summary:
      "Wraps Figma frames so Figma Mirror previews them at true physical dimensions instead of scaling to fill the screen. Created for prototyping IoT displays and print layouts at real scale on hardware.",
    title: "Mirror Actual Size",
    url: "https://www.figma.com/community/plugin/989887108667938748/mirror-actual-size",
  },
  {
    glowColor: [0.88, 0.48, 0.36],
    icon: slidesIcon,
    id: "slides",
    slides: [
      {
        kind: "video",
        label: "Plugin demo",
        poster: twitterQuoteContent,
        src: slidesDemoContent,
      },
      {
        kind: "image",
        label: "Community love",
        src: twitterQuoteContent,
      },
    ],
    stats: "13.7K Figma installs",
    status: "Archived",
    summary:
      "Automatically wired and updated forward and backward deck interactions across selected Figma frames, even after reordering slides. Retired after Figma launched native Figma Slides in 2024.",
    title: "Slides",
    url: "https://www.figma.com/community/plugin/1050766825375940133/slides",
  },
];
