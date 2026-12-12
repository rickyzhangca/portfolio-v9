import type { CardKind, LazyCardDefinition } from "./registry-instances";
import type { InteractionPolicy } from "./registry-policies";

export type {
  ArticleCardContent,
  BoardGlow,
  CoverBoard,
  CoverCardContent,
  CoverLogoFinish,
  FolderCoverCardContent,
  FolderMaterial,
  FolderOptics,
  Id1CardContent,
  MacbookCardContent,
  MacbookSticker,
  ProfilePicCardContent,
  ProjectCardContent,
  StickyNoteCardContent,
  SwagCoverCardContent,
} from "./registry-content";
export type {
  AboutCardContent,
  Experience,
  ResumeData,
  ResumeEducation,
  ResumeHeader,
  SkillCategory,
  StreetmapCardContent,
  TimecarCardContent,
} from "./registry-content-extra";
export type {
  AboutCardInstance,
  ArticleCardInstance,
  BaseCardInstance,
  CardContentByKind,
  CardDefinition,
  CardInstance,
  CardKind,
  CoverCardInstance,
  FolderCoverCardInstance,
  FunProjectCardInstance,
  Id1CardInstance,
  MacbookCardInstance,
  ProfilePicCardInstance,
  ProjectCardInstance,
  ResumeCardInstance,
  StickyNoteCardInstance,
  StreetmapCardInstance,
  SwagCoverCardInstance,
  TimecarCardInstance,
} from "./registry-instances";
export type {
  ActivationType,
  DragPolicy,
  InteractionPolicy,
} from "./registry-policies";

// ============================================================================
// Card Registry
// ============================================================================

/**
 * Registry of all card kinds with their interaction policies.
 * Components are registered lazily to avoid import issues during migration.
 */
export const CARD_REGISTRY: Readonly<Record<CardKind, LazyCardDefinition>> =
  Object.freeze({
    about: {
      interactionPolicy: {
        activate: "open-modal",
        drag: "full",
      },
      kind: "about",
    },
    article: {
      interactionPolicy: { activate: "open-modal", drag: "full" },
      kind: "article",
    },
    cover: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "cover",
    },
    "folder-cover": {
      interactionPolicy: { activate: "none", drag: "full" },
      kind: "folder-cover",
    },
    funproject: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "funproject",
    },
    id1: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "id1",
    },
    macbook: {
      interactionPolicy: {
        activate: "toggle-focus",
        drag: "full",
        focusScale: 2,
      },
      kind: "macbook",
    },
    profilepic: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "profilepic",
    },
    project: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "project",
    },
    resume: {
      interactionPolicy: {
        activate: "open-modal",
        drag: "full",
      },
      kind: "resume",
    },
    stickynote: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "stickynote",
    },
    // The sheet sizes itself to the window as it unfolds.
    streetmap: {
      interactionPolicy: {
        activate: "toggle-focus",
        drag: "full",
      },
      kind: "streetmap",
    },
    swagcover: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "swagcover",
    },
    // The card opens the time machine itself, as the controls' clock does.
    timecar: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "timecar",
    },
  } as const);

/**
 * Get interaction policy for a card kind
 */
export function getInteractionPolicy(kind: CardKind): InteractionPolicy {
  return CARD_REGISTRY[kind].interactionPolicy;
}
