import animeSticker from "@/assets/macbook/anime.webp";
import badmintonSticker from "@/assets/macbook/badminton.webp";
import catSticker from "@/assets/macbook/cat.webp";
import gameSticker from "@/assets/macbook/game.webp";
import hackathonSticker from "@/assets/macbook/hackathon.webp";
import marathonSticker from "@/assets/macbook/marathon.webp";
import turtleSticker from "@/assets/macbook/turtle.webp";
import profilePic from "@/assets/profile-pic/ricky.webp";
import profilePicAlt from "@/assets/profile-pic/ricky-alt.webp";
import streetmapCover from "@/assets/streetmap/cover.webp";
import streetmapCover2x from "@/assets/streetmap/cover-2x.webp";
import { shuffledSwags } from "@/assets/swag/swag";
import timecarImage from "@/assets/timecar/delorean.webp";
import timecarImage2x from "@/assets/timecar/delorean-2x.webp";
import timecarSurface from "@/assets/timecar/delorean-material.webp";
import timecarNormal from "@/assets/timecar/delorean-normal.webp";
import timecarPrt from "@/assets/timecar/delorean-prt.avif";
import { ABOUT_CARD_SIZE } from "@/cards/about/about-data";
import { RESUME_CARD_SIZE, resumeData } from "@/cards/resume/resume-data";
import { ID1_SIZE } from "@/lib/id1";
import { PROFILE_LINKS } from "@/lib/site";
import { getDeskFrame } from "@/lib/slide-layout";
import type {
  CanvasFunStackItem,
  CanvasSingleItem,
  CanvasSwagStackItem,
} from "@/types/canvas";
import { funProjects } from "./fun-projects";

export const resumeItem: CanvasSingleItem = {
  id: "resume-item",
  kind: "single",
  position: { x: 40, y: 640 },
  zIndex: 1,
  card: {
    id: "resume-card",
    kind: "resume",
    size: RESUME_CARD_SIZE,
    content: resumeData,
  },
};

export const aboutItem: CanvasSingleItem = {
  id: "about-item",
  kind: "single",
  position: { x: 243, y: 684 },
  zIndex: 1,
  card: {
    id: "about-card",
    kind: "about",
    size: ABOUT_CARD_SIZE,
    content: {},
  },
};

/**
 * ID-1, the comms unit, beside the profile badge: the screen copies the
 * address and the paddles open mail and the profiles. Centred on the badge.
 */
export const id1Item: CanvasSingleItem = {
  id: "id1-item",
  kind: "single",
  position: {
    x: 148,
    y: 32 + (100 - ID1_SIZE.height) / 2,
  },
  zIndex: 1,
  card: {
    id: "id1-card",
    kind: "id1",
    size: { width: ID1_SIZE.width, height: ID1_SIZE.height },
    content: {
      email: "ricky.zhang@queensu.ca",
      links: {
        github: PROFILE_LINKS.github,
        linkedin: PROFILE_LINKS.linkedin,
        twitter: PROFILE_LINKS.x,
      },
    },
  },
};

export const profilePicItem: CanvasSingleItem = {
  id: "profilepic-item",
  kind: "single",
  position: { x: 32, y: 32 },
  zIndex: 1,
  card: {
    id: "profilepic-card",
    kind: "profilepic",
    size: { width: 100, height: 100 },
    content: {
      images: [profilePic, profilePicAlt],
      alt: "Profile pic",
    },
  },
};

export const macbookItem: CanvasSingleItem = {
  id: "macbook-item",
  kind: "single",
  position: { x: 1200, y: 688 },
  zIndex: 3,
  card: {
    id: "macbook-card",
    kind: "macbook",
    size: { width: 345, height: 244 },
    content: {
      stickers: [
        {
          src: animeSticker,
          description: "I'm a seasoned anime fan",
          x: 12,
          y: 32.3,
          width: 88,
          height: 218,
        },
        {
          src: badmintonSticker,
          description: "I love playing badminton!",
          x: 84,
          y: 19.7,
          width: 120,
          height: 120,
        },
        {
          src: catSticker,
          description: "I love my long-haired grey cat",
          x: 30,
          y: 77.8,
          width: 327,
          height: 147,
        },
        {
          src: gameSticker,
          description: "I play a lot of Cities: Skylines 2",
          x: 36,
          y: 17.2,
          width: 185,
          height: 92,
        },
        {
          src: hackathonSticker,
          description: "I love hackathons, sometimes as a judge too",
          x: 85,
          y: 62.6,
          width: 120,
          height: 120,
        },
        {
          src: marathonSticker,
          description: "I have run 7 marathons since 2023",
          x: 60,
          y: 22.2,
          width: 215,
          height: 105,
        },
        {
          src: turtleSticker,
          description: "Two turtles are sunbathing next to me",
          x: 72,
          y: 80.3,
          width: 109,
          height: 102,
        },
      ],
    },
  },
};

export const funProjectsItem: CanvasFunStackItem = {
  id: "fun-projects-stack",
  kind: "funstack",
  position: { x: 654, y: 644 },
  zIndex: 6,
  card: {
    id: "fun-projects-card",
    kind: "funproject",
    size: {
      width: getDeskFrame(funProjects.length).width,
      height: getDeskFrame(funProjects.length).height,
    },
    content: {
      items: funProjects,
    },
  },
};

export const swagItem: CanvasSwagStackItem = {
  id: "swag-stack",
  kind: "swagstack",
  position: { x: 886, y: 928 },
  zIndex: 7,
  cover: {
    id: "swag-cover",
    kind: "swagcover",
    size: { width: 180, height: 240 },
    content: {
      content: "My swag collection",
    },
  },
  swags: shuffledSwags,
};

/** Tiny Toronto, folded: it opens over the harbour, downtown and the Islands. */
export const streetmapItem: CanvasSingleItem = {
  id: "streetmap-item",
  kind: "single",
  position: { x: 1268, y: 980 },
  zIndex: 2,
  card: {
    id: "streetmap-card",
    kind: "streetmap",
    size: { width: 120, height: 272 },
    content: {
      compactView: { scale: 0.025, x: 1_045_234, y: 1_137_254 },
      cover: streetmapCover,
      cover2x: streetmapCover2x,
      tileBase: "https://tiles.rickyzhang.me/",
      // Downtown over a strip of harbour: the shore sits low in the frame.
      // World px of the true-north map (index frame "north", 0.073 m/px).
      view: { scale: 0.021_25, x: 1_042_269, y: 1_130_367 },
    },
  },
};

/**
 * A toy time machine parked below the swag, left of the map, with the desk
 * clear to its left: it drives off that way. It opens the earlier
 * portfolios. Desktop only, as the time machine is.
 */
export const timecarItem: CanvasSingleItem = {
  id: "timecar-item",
  kind: "single",
  position: { x: 900, y: 1214 },
  zIndex: 3,
  card: {
    id: "timecar-card",
    kind: "timecar",
    size: { width: 248, height: 117 },
    content: {
      image: timecarImage,
      image2x: timecarImage2x,
      normalMap: timecarNormal,
      prtMap: timecarPrt,
      surfaceMap: timecarSurface,
    },
  },
};

export const singleItems = [
  resumeItem,
  aboutItem,
  profilePicItem,
  id1Item,
  macbookItem,
  streetmapItem,
  timecarItem,
  funProjectsItem,
  swagItem,
];
