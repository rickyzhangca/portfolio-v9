import afterMirrorContent from "@/assets/fun-projects/content/after-mirror.webp";
import beforeMirrorContent from "@/assets/fun-projects/content/before-mirror.webp";
import communityLoveContent from "@/assets/fun-projects/content/community-love.webp";
import slidesDemoContent from "@/assets/fun-projects/content/demo.webm";
import figKiwiContent from "@/assets/fun-projects/content/fig-kiwi.webp";
import fprintsContent from "@/assets/fun-projects/content/fprints.webp";
import fpsrContent from "@/assets/fun-projects/content/fpsr.webp";
import octiconsFigmaContent from "@/assets/fun-projects/content/octicons-figma.webp";
import octiconsWebContent from "@/assets/fun-projects/content/octicons-web.webp";
import paopaoContent from "@/assets/fun-projects/content/paopao.webp";
import summarySlidesContent from "@/assets/fun-projects/content/summary-slides.webp";
import svgouiContent from "@/assets/fun-projects/content/svgoui.webp";
import twitterQuoteContent from "@/assets/fun-projects/content/twitter-quote.webp";
import appleIcon from "@/assets/fun-projects/icons/apple.webp";
import fprintsIcon from "@/assets/fun-projects/icons/fprints.webp";
import fpsrIcon from "@/assets/fun-projects/icons/fpsr.webp";
import kiwiIcon from "@/assets/fun-projects/icons/kiwi.webp";
import mirrorIcon from "@/assets/fun-projects/icons/mirror.webp";
import octiconsIcon from "@/assets/fun-projects/icons/octicons.webp";
import paopaoIcon from "@/assets/fun-projects/icons/paopao.webp";
import slidesIcon from "@/assets/fun-projects/icons/slides.webp";
import svgoIcon from "@/assets/fun-projects/icons/svgo.webp";
import type { MossProject } from "@/lib/moss-project";

/**
 * Concrete 9-project catalogue for Moss World.
 * Order matches `funProjects` (0..8) 1-to-1 so keycap index maps directly to station index.
 */
export const mossProjects: readonly MossProject[] = [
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
    status: "Maintaining",
    summary:
      "Renders Factorio blueprint strings into full layout images right in the browser. Paste a blueprint or pick a demo to inspect its game version, dimensions, byte size, and component counts.",
    title: "FPSR",
    url: "https://fpsr.fprints.xyz/",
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
    stats: "152K+ visits · 550+ users · ~400 blueprints",
    status: "Maintaining",
    summary:
      "A community platform where Factorio players publish encoded factory blueprints and browse builds from other engineers. Built to make sharing complex layouts as quick as pasting a string.",
    title: "Fprints",
    url: "https://fprints.xyz",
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
    stats: "18.6K Figma copies · 30K+ visitors",
    status: "Active",
    summary:
      "A living archive of Apple's Bento-style keynote summary slides collected from 2019 through 2025. Available both as a browsable web gallery and as an editable Figma Community file.",
    title: "Apple summary slides",
    url: "https://apple-summary-slides.vercel.app/",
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
    status: "Maintaining",
    summary:
      "A modern web interface for SVGO built while optimizing payment network icons for Kibo UI and react-card-network-icons. Runs on a newer SVGO core than SVGOMG with cleaner controls and quality-of-life tweaks.",
    title: "SVGOUI",
    url: "https://svgoui.pages.dev/",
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
    status: "Archived",
    summary:
      "Reads and decodes Figma's Kiwi clipboard payload straight into structured JSON. Built as the first step toward copying design system components freely across different tools.",
    title: "fig-kiwi-toolbox",
    url: "https://github.com/interlace-app/fig-kiwi-toolbox",
  },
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
] as const;
