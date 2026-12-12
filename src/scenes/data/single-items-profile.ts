import profilePic from "@/assets/profile-pic/ricky.webp";
import profilePicAlt from "@/assets/profile-pic/ricky-alt.webp";
import { ABOUT_CARD_SIZE } from "@/cards/about/about-data";
import { RESUME_CARD_SIZE, resumeData } from "@/cards/resume/resume-data";
import { ID1_SIZE } from "@/lib/id1";
import { PROFILE_LINKS } from "@/lib/site";
import type { CanvasSingleItem } from "@/types/canvas";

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
