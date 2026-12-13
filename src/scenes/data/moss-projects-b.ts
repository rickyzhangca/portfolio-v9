import afterMirrorContent from "@/assets/fun-projects/content/after-mirror.webp";
import beforeMirrorContent from "@/assets/fun-projects/content/before-mirror.webp";
import slidesDemoContent from "@/assets/fun-projects/content/demo.webm";
import octiconsFigmaContent from "@/assets/fun-projects/content/octicons-figma.webp";
import octiconsWebContent from "@/assets/fun-projects/content/octicons-web.webp";
import paopaoContent from "@/assets/fun-projects/content/paopao.webp";
import slidesPosterContent from "@/assets/fun-projects/content/slides-poster.webp";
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
    summary: "GitHub's Octicons with more icons, same API.",
    title: "Octicons Extended",
    url: "https://www.figma.com/community/file/1150065417044869754/octicons-extended",
    year: 2022,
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
    summary: "The classic Paopao stickers, redrawn as vectors.",
    title: "Paopao Stickers",
    url: "https://www.figma.com/community/file/1070232689050503920",
    year: 2022,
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
    summary: "Previews Figma frames at true size in Figma Mirror.",
    title: "Mirror Actual Size",
    url: "https://www.figma.com/community/plugin/989887108667938748/mirror-actual-size",
    year: 2021,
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
    summary: "Forward and back deck interactions across Figma frames.",
    title: "Slides",
    url: "https://www.figma.com/community/plugin/1050766825375940133/slides",
    year: 2021,
  },
];
