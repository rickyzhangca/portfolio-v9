import communityLoveContent from "@/assets/fun-projects/content/community-love.webp";
import figKiwiContent from "@/assets/fun-projects/content/fig-kiwi.webp";
import fprintsContent from "@/assets/fun-projects/content/fprints.webp";
import fpsrContent from "@/assets/fun-projects/content/fpsr.webp";
import summarySlidesContent from "@/assets/fun-projects/content/summary-slides.webp";
import svgouiContent from "@/assets/fun-projects/content/svgoui.webp";
import appleIcon from "@/assets/fun-projects/icons/apple-light.webp";
import fprintsIcon from "@/assets/fun-projects/icons/fprints-light.webp";
import fpsrIcon from "@/assets/fun-projects/icons/fpsr-light.webp";
import kiwiIcon from "@/assets/fun-projects/icons/kiwi-light.webp";
import svgoIcon from "@/assets/fun-projects/icons/svgo-light.webp";
import type { MossProject } from "@/lib/moss-project";

/** First half of the 9-project catalogue for Moss World. */
export const mossProjectsA: readonly MossProject[] = [
  {
    glowColor: [0.85, 0.56, 0.24],
    icon: fpsrIcon,
    id: "fpsr",
    slides: [
      {
        kind: "image",
        label: "Blueprint layout renderer",
        src: fpsrContent,
      },
    ],
    summary: "Renders Factorio blueprints into images in the browser.",
    title: "FPSR",
    url: "https://fpsr.fprints.xyz/",
    year: 2026,
  },
  {
    glowColor: [0.92, 0.58, 0.22],
    icon: fprintsIcon,
    id: "fprints",
    slides: [
      {
        kind: "image",
        label: "Factorio blueprint directory",
        src: fprintsContent,
      },
    ],
    summary: "A community site for sharing Factorio blueprints.",
    title: "Fprints",
    url: "https://fprints.xyz",
    year: 2024,
  },
  {
    glowColor: [0.48, 0.62, 0.95],
    icon: appleIcon,
    id: "apple-summary-slides",
    slides: [
      {
        kind: "image",
        label: "2019–2025 Bento archive",
        src: summarySlidesContent,
      },
      {
        kind: "image",
        label: "Community reactions",
        src: communityLoveContent,
      },
    ],
    summary: "Apple's Bento-style keynote summary slides, 2019 to 2025.",
    title: "Apple summary slides",
    url: "https://apple-summary-slides.vercel.app/",
    year: 2022,
  },
  {
    glowColor: [0.35, 0.78, 0.62],
    icon: svgoIcon,
    id: "svgoui",
    slides: [
      {
        kind: "image",
        label: "SVG optimizer workspace",
        src: svgouiContent,
      },
    ],
    summary: "A modern SVGO web interface with cleaner controls.",
    title: "SVGOUI",
    url: "https://svgoui.pages.dev/",
    year: 2025,
  },
  {
    glowColor: [0.52, 0.85, 0.38],
    icon: kiwiIcon,
    id: "fig-kiwi-toolbox",
    slides: [
      {
        kind: "image",
        label: "Decoded Figma clipboard JSON",
        src: figKiwiContent,
      },
    ],
    summary: "Decodes Figma's Kiwi clipboard data into JSON.",
    title: "fig-kiwi-toolbox",
    url: "https://github.com/interlace-app/fig-kiwi-toolbox",
    year: 2023,
  },
];
