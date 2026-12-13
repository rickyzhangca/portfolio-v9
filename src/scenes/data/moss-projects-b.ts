import afterMirrorContent from "@/assets/fun-projects/content/after-mirror.webp";
import beforeMirrorContent from "@/assets/fun-projects/content/before-mirror.webp";
import slidesDemoContent from "@/assets/fun-projects/content/demo.webm";
import slidesPosterContent from "@/assets/fun-projects/content/slides-poster.webp";
import octiconsFigmaContent from "@/assets/fun-projects/content/octicons-figma.webp";
import octiconsWebContent from "@/assets/fun-projects/content/octicons-web.webp";
import paopaoContent from "@/assets/fun-projects/content/paopao.webp";
import mirrorIcon from "@/assets/fun-projects/icons/mirror-light.webp";
import octiconsIcon from "@/assets/fun-projects/icons/octicons-light.webp";
import paopaoIcon from "@/assets/fun-projects/icons/paopao-light.webp";
import slidesIcon from "@/assets/fun-projects/icons/slides-light.webp";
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
      "Extends GitHub's Octicons with more icons, a drop-in match for the original API.",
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
      "The classic Paopao meme stickers, redrawn from 32×32 bitmaps as clean vectors.",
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
      "Lets Figma Mirror preview frames at their true physical size instead of scaling them.",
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
        poster: slidesPosterContent,
        src: slidesDemoContent,
      },
    ],
    stats: "13.7K Figma installs",
    status: "Archived",
    summary:
      "Wired forward and back deck interactions across Figma frames, until Figma Slides arrived.",
    title: "Slides",
    url: "https://www.figma.com/community/plugin/1050766825375940133/slides",
  },
];
