import figKiwiFilm from "@/assets/fun-projects/content/fig-kiwi-film.webp?no-inline";
import figKiwiContent from "@/assets/fun-projects/content/fig-kiwi.webp?no-inline";
import fprintsFilm from "@/assets/fun-projects/content/fprints-film.webp?no-inline";
import fprintsContent from "@/assets/fun-projects/content/fprints.webp?no-inline";
import fpsrFilm from "@/assets/fun-projects/content/fpsr-film.webp?no-inline";
import fpsrContent from "@/assets/fun-projects/content/fpsr.webp?no-inline";
import mirrorFilm from "@/assets/fun-projects/content/mirror-film.webp?no-inline";
import mirrorContent from "@/assets/fun-projects/content/mirror.webp?no-inline";
import octiconsFilm from "@/assets/fun-projects/content/octicons-film.webp?no-inline";
import octiconsContent from "@/assets/fun-projects/content/octicons.webp?no-inline";
import paopaoFilm from "@/assets/fun-projects/content/paopao-film.webp?no-inline";
import paopaoContent from "@/assets/fun-projects/content/paopao.webp?no-inline";
import slidesFilm from "@/assets/fun-projects/content/slides-film.webp?no-inline";
import slidesContent from "@/assets/fun-projects/content/slides.webp?no-inline";
import summarySlidesFilm from "@/assets/fun-projects/content/summary-slides-film.webp?no-inline";
import summarySlidesContent from "@/assets/fun-projects/content/summary-slides.webp?no-inline";
import svgouiFilm from "@/assets/fun-projects/content/svgoui-film.webp?no-inline";
import svgouiContent from "@/assets/fun-projects/content/svgoui.webp?no-inline";
import appleGlyph from "@/assets/fun-projects/glyphs/apple.webp?no-inline";
import fprintsGlyph from "@/assets/fun-projects/glyphs/fprints.webp?no-inline";
import fpsrGlyph from "@/assets/fun-projects/glyphs/fpsr.webp?no-inline";
import kiwiGlyph from "@/assets/fun-projects/glyphs/kiwi.webp?no-inline";
import mirrorGlyph from "@/assets/fun-projects/glyphs/mirror.webp?no-inline";
import octiconsGlyph from "@/assets/fun-projects/glyphs/octicons.webp?no-inline";
import paopaoGlyph from "@/assets/fun-projects/glyphs/paopao.webp?no-inline";
import slidesGlyph from "@/assets/fun-projects/glyphs/slides.webp?no-inline";
import svgoGlyph from "@/assets/fun-projects/glyphs/svgo.webp?no-inline";
import type { FunProjectItem } from "@/cards/registry";

/**
 * The fun projects, one 35 mm slide each: the picture SV-1 shows (`image`),
 * a small print of it for the slide's film (`film`), the mark printed on its
 * glassine envelope (`logo`) and what the glass card under SV-1 says.
 */
export const funProjects: FunProjectItem[] = [
  {
    film: fpsrFilm,
    image: { height: 944, src: fpsrContent, width: 1595 },
    link: { type: "Site", url: "https://fpsr.fprints.xyz/" },
    logo: fpsrGlyph,
    status: "Maintaining",
    summary:
      "A browser tool that renders Factorio blueprint strings into images. Paste a blueprint, or pick a demo, and it shows the blueprint’s version, size and byte size, counts every component and draws the whole layout.",
    title: "FPSR",
  },
  {
    film: fprintsFilm,
    image: { height: 768, src: fprintsContent, width: 1480 },
    link: { type: "Site", url: "https://fprints.xyz" },
    logo: fprintsGlyph,
    status: "Maintaining",
    summary:
      "A platform where Factorio players publish their blueprints, the encoded strings that share a factory, and find inspiration in each other’s. Over 152K visits, 550+ users and nearly 400 blueprints so far.",
    title: "Fprints",
  },
  {
    film: summarySlidesFilm,
    image: { height: 801, src: summarySlidesContent, width: 1480 },
    link: {
      count: 18_600,
      type: "Figma",
      url: "https://www.figma.com/community/file/1150817983915754582",
    },
    logo: appleGlyph,
    status: "Active",
    summary:
      "Every Bento summary slide from Apple’s events since 2019, collected on the web and in Figma. Over 14K designers and 30K visitors have used it for inspiration, and the community loves it.",
    title: "Apple summary slides",
  },
  {
    film: svgouiFilm,
    image: { height: 885, src: svgouiContent, width: 1480 },
    link: { type: "Site", url: "https://svgoui.pages.dev/" },
    logo: svgoGlyph,
    status: "Maintaining",
    summary:
      "A UI for the SVG optimizer SVGO, built while preparing card network icons for Kibo UI. Next to SVGOMG it runs a newer SVGO core on a modern stack, with a friendlier UI and plenty of quality-of-life features.",
    title: "SVGOUI",
  },
  {
    film: figKiwiFilm,
    image: { height: 789, src: figKiwiContent, width: 1480 },
    link: {
      type: "GitHub",
      url: "https://github.com/interlace-app/fig-kiwi-toolbox",
    },
    logo: kiwiGlyph,
    status: "Archived",
    summary:
      "Decodes the Figma data on your clipboard into JSON, a first step towards moving components freely between design tools. Inspired by the Sketch team’s Figma importer, it went on to inspire other developers on Reddit.",
    title: "fig-kiwi-toolbox",
  },
  {
    film: octiconsFilm,
    image: { height: 708, src: octiconsContent, width: 1480 },
    link: {
      count: 568,
      type: "Figma",
      url: "https://www.figma.com/community/file/1150065417044869754/octicons-extended",
    },
    logo: octiconsGlyph,
    status: "Archived",
    summary:
      "A growing set of icons extending GitHub’s Octicons, born from Mosaic’s icon refresh. In the Figma Community, on npm for Node and React, and on a site for copying SVGs: a drop-in swap for the original packages.",
    title: "Octicons Extended",
  },
  {
    film: paopaoFilm,
    image: { height: 827, src: paopaoContent, width: 1480 },
    link: {
      count: 679,
      type: "Figma",
      url: "https://www.figma.com/community/file/1070232689050503920",
    },
    logo: paopaoGlyph,
    status: "Maintaining",
    summary:
      "Every Paopao sticker, a much-loved meme set from mainland China once only 32×32, vectorized by hand in Figma and ready to remix. Duplicate them in the Figma Community or add the set to Telegram.",
    title: "Paopao Stickers",
  },
  {
    film: mirrorFilm,
    image: { height: 1446, src: mirrorContent, width: 1480 },
    link: {
      count: 4100,
      type: "Figma",
      url: "https://www.figma.com/community/plugin/989887108667938748/mirror-actual-size",
    },
    logo: mirrorGlyph,
    status: "Maintaining",
    summary:
      "A Figma plugin that shows designs at their actual size in Figma Mirror instead of fitting them to the screen, so a business card is 3.5″ × 2″ on an iPad. Built for prototyping devices at Mosaic; 3.2K+ installs without any marketing.",
    title: "Mirror Actual Size",
  },
  {
    film: slidesFilm,
    image: { height: 575, src: slidesContent, width: 1323 },
    link: {
      count: 13_700,
      type: "Figma",
      url: "https://www.figma.com/community/plugin/1050766825375940133/slides",
    },
    logo: slidesGlyph,
    status: "Archived",
    summary:
      "A Figma plugin that adds and updates the forward and back interactions on the frames you select, so a deck keeps working when its slides are re-ordered. A great ride, until Figma launched Figma Slides in 2024.",
    title: "Slides",
  },
];
