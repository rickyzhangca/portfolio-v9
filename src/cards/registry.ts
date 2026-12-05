import type { ComponentType, ReactNode } from "react";

// ============================================================================
// Interaction Policy Types
// ============================================================================

/**
 * How a card responds to click/activation
 */
export type ActivationType =
  | "none" // No activation behavior
  | "open-modal" // Opens a modal (resume, about)
  | "toggle-focus"; // Toggles focused zoom state (macbook, street map)

/**
 * How a card responds to drag interactions
 */
export type DragPolicy =
  | "full" // Entire card is draggable
  | "handle" // Only a specific handle is draggable
  | "none"; // Card is not draggable

/**
 * Interaction policy for a card kind
 */
export interface InteractionPolicy {
  /** How the card responds to activation */
  activate: ActivationType;
  /** How the card responds to drag */
  drag: DragPolicy;
  /** Optional scale factor when focused (used by macbook) */
  focusScale?: number;
}

// ============================================================================
// Card Content Types
// ============================================================================

/** How a logo is applied to a folder's board; the desk lamp lights it. */
export type CoverLogoFinish =
  | "deboss"
  | "foil"
  | "glass"
  | "hot-foil"
  | "print";

/**
 * What a folder is made of, as the desk lamp shows it: its fine relief, how
 * its sheen spreads and what catches the light at its edge.
 */
export type FolderMaterial =
  | "cardstock"
  | "frosted-metal"
  | "frosted-poly"
  | "glass"
  | "kraft"
  | "leather"
  | "silicone";

/**
 * Optical transmission profile for frosted or smoked translucent folders under
 * WebGPU studio lighting (Desk Lamp and Nocturne Backlit Mode).
 */
export interface FolderOptics {
  /** Backlit desk caustic hex tint (`data-lamp-caustic`), e.g. "#10b981". */
  caustic?: string;
  /**
   * Polymer opacity / optical density in [0, 1].
   * Lower (~0.42–0.50) yields translucent frosted sage/emerald;
   * higher (~0.82) yields stealth smoked matte polycarbonate.
   */
  density: number;
  /** Maximum inner-stack frost blur radius at dome peak (`airGap = 1`), in local px. */
  maxFrostPx: number;
  /** Subsurface spine seam & thumb-notch edge light-piping gain (0..1.5). */
  pipeGlow: number;
  /** Vertical start position of the protruding die-cut right index tab, in local px. */
  tabY?: number;
  /** Optical body/absorption tint hex (e.g. "#e5822e", "#10b981", "#141518"). */
  tint: string;
}

/**
 * A pool of coloured light in a board, as an elliptical radial gradient
 * fading from `color` to transparent. Positions and radii are fractions of
 * the board's size; `color` is a six-digit hex.
 */
export interface BoardGlow {
  at: { x: number; y: number };
  color: string;
  size: { x: number; y: number };
}

/** A company folder's board, drawn as layers instead of a baked image. */
export interface CoverBoard {
  /** Title colour. */
  accent: string;
  /** CSS background of the board. */
  background: string;
  /** Solid colour standing in for the board, e.g. its back panel. */
  base: string;
  /** Optional backlit desk caustic tint (`#rrggbb`) for Nocturne desk caustics. */
  caustic?: string;
  /**
   * Coloured light pooled in the board, also drawn into `background` (see
   * getBoardGlowGradients); the desk lamp brightens them as it nears.
   */
  glows?: BoardGlow[];
  logoFinish: CoverLogoFinish;
  /**
   * Optical balancing for marks of different weight and padding: a scale of
   * COVER_LOGO's box, and an offset of it in CSS px.
   */
  logoFit?: { scale?: number; x?: number; y?: number };
  /** Folder material under the lamp. */
  material: FolderMaterial;
  /** Optional optical transmission profile for frosted/smoked polymer covers. */
  optics?: FolderOptics;
  /** A printed grid that fades down the board. */
  pattern?: "grid";
}

export interface CoverCardContent {
  board: CoverBoard;
  company: string;
  /** Optional printed archival folio index stamp (e.g. "01"). */
  index?: string;
  /**
   * `logo` pre-rendered as a bitmap for the desk lamp's relief, for artwork
   * Safari's canvas draws wrongly: it drops SVG masks when it rasterizes one.
   */
  litLogo?: string;
  /** Square logo artwork, drawn at COVER_LOGO's size. */
  logo: string;
  title?: string;
}

export interface ArticleCardContent {
  slug: string;
}

export interface FolderCoverCardContent {
  /** Optional backlit desk caustic tint (`#rrggbb`) for Nocturne desk caustics. */
  caustic?: string;
  count: number;
  image?: string;
  label: string;
  /** Folder material under WebGPU lighting (defaults to "cardstock"). */
  material?: FolderMaterial;
  /** Optional optical transmission profile for frosted sleeve folders. */
  optics?: FolderOptics;
}

export interface ProjectCardContent {
  description?: string;
  image: string;
  link?: {
    label?: string;
    url: string;
    icon?: ReactNode;
  };
  title: string;
}

export interface EmailCardContent {
  link: {
    label: string;
    url: string;
  };
}

export interface SocialsCardContent {
  githubUrl: string;
  linkedinUrl: string;
  twitterUrl: string;
}

export interface StickyNoteCardContent {
  color?: "yellow" | "pink" | "blue" | "green" | "orange";
  content: string;
}

export interface ProfilePicCardContent {
  alt?: string;
  images: string[];
}

export interface SwagCoverCardContent {
  color?: "yellow" | "pink" | "blue" | "green" | "orange";
  content: string; // "My Swag Collection"
}

export interface MacbookSticker {
  description: string;
  height: number;
  src: string;
  width: number;
  x: number;
  y: number;
}

export interface MacbookCardContent {
  stickers: MacbookSticker[];
}

/** A fun-project icon as the plastic keycap the desk lamp draws. */
export interface FunProjectKeycap {
  /**
   * The plastic's colour (hex) at the top face's far edge and at the front
   * wall's foot; a cap of one colour gives the same twice.
   */
  body: readonly [far: string, near: string];
  /** The print on the cap's top: a square image the size of the top face. */
  glyph: string;
  /** Speckle moulded into the plastic, from 0 (none) to 1. */
  grain?: number;
}

export interface FunProjectItem {
  description: string;
  icon: string;
  image?: string;
  link?: {
    url: string;
    type?: string;
    count?: number;
  };
  status: "Active" | "Maintaining" | "Archived";
  title: string;
}

export interface FunProjectCardContent {
  items: FunProjectItem[];
  /**
   * Loads the icons' keycaps for the desk lamp, by item title, outside the
   * first view's JS. Without a cap for every icon, the icons keep their
   * pictures under the lamp.
   */
  loadKeycaps?: () => Promise<Readonly<Record<string, FunProjectKeycap>>>;
}

/** A toy time machine on the desk; it opens the time machine. */
export interface TimecarCardContent {
  /**
   * Shot from above and tilted towards the screen's bottom, nose left, at 3x
   * and at 2x.
   */
  image: string;
  image2x: string;
  /** The lamp's maps at 3x: desk-space normals, and metal, roughness, glass. */
  normalMap: string;
  /** 8-tile Cycles directional PRT strip (6 ring + zenith + ambient sky). */
  prtMap: string;
  surfaceMap: string;
}

/** A folded street map whose sheet shows a live tiled map. */
export interface StreetmapCardContent {
  /** Where the map first opens on a phone held upright, whose frame is tall. */
  compactView: { scale: number; x: number; y: number };
  /** Cover artwork at 3x, and at 2x. */
  cover: string;
  cover2x: string;
  /** Where the map's tiles and tile index are served from, with a trailing slash. */
  tileBase: string;
  /** Where the map first opens: world px of its centre, frame px per world px. */
  view: { scale: number; x: number; y: number };
}

// Resume types (moved from canvas.ts)
export interface ResumeHeader {
  email: string;
  name: string;
  phone: string;
  website: string;
}

export interface ResumeEducation {
  degree: string;
  description: string;
  institution: string;
  logo: string;
  years: string;
}

export interface Experience {
  caption: string;
  company: string;
  description: string[];
  logo: string;
  title: string;
}

export interface SkillCategory {
  category: string;
  skills: string[];
}

export interface ResumeData {
  education: ResumeEducation;
  experiences: Experience[];
  header: ResumeHeader;
  skills: SkillCategory[];
}

// About card type (minimal, markdown-driven)
export type AboutCardContent = Record<string, never>;

// ============================================================================
// Card Definition Types
// ============================================================================

/**
 * Base card instance interface - all cards have id, size, and content
 */
export interface BaseCardInstance {
  id: string;
  size: {
    width?: number;
    height?: number;
  };
}

/**
 * Card instance for each kind
 */
export interface CoverCardInstance extends BaseCardInstance {
  content: CoverCardContent;
  kind: "cover";
}

export interface ArticleCardInstance extends BaseCardInstance {
  content: ArticleCardContent;
  kind: "article";
}

export interface FolderCoverCardInstance extends BaseCardInstance {
  content: FolderCoverCardContent;
  kind: "folder-cover";
}

export interface ProjectCardInstance extends BaseCardInstance {
  content: ProjectCardContent;
  kind: "project";
}

export interface ResumeCardInstance extends BaseCardInstance {
  content: ResumeData;
  kind: "resume";
}

export interface AboutCardInstance extends BaseCardInstance {
  content: AboutCardContent;
  kind: "about";
}

export interface EmailCardInstance extends BaseCardInstance {
  content: EmailCardContent;
  kind: "email";
}

export interface SocialsCardInstance extends BaseCardInstance {
  content: SocialsCardContent;
  kind: "socials";
}

export interface StickyNoteCardInstance extends BaseCardInstance {
  content: StickyNoteCardContent;
  kind: "stickynote";
}

export interface ProfilePicCardInstance extends BaseCardInstance {
  content: ProfilePicCardContent;
  kind: "profilepic";
}

export interface MacbookCardInstance extends BaseCardInstance {
  content: MacbookCardContent;
  kind: "macbook";
}

export interface FunProjectCardInstance extends BaseCardInstance {
  content: FunProjectCardContent;
  kind: "funproject";
}

export interface SwagCoverCardInstance extends BaseCardInstance {
  content: SwagCoverCardContent;
  kind: "swagcover";
}

export interface StreetmapCardInstance extends BaseCardInstance {
  content: StreetmapCardContent;
  kind: "streetmap";
}

export interface TimecarCardInstance extends BaseCardInstance {
  content: TimecarCardContent;
  kind: "timecar";
}

/**
 * Union of all card instances
 */
export type CardInstance =
  | ArticleCardInstance
  | FolderCoverCardInstance
  | CoverCardInstance
  | ProjectCardInstance
  | ResumeCardInstance
  | AboutCardInstance
  | EmailCardInstance
  | SocialsCardInstance
  | StickyNoteCardInstance
  | ProfilePicCardInstance
  | MacbookCardInstance
  | FunProjectCardInstance
  | SwagCoverCardInstance
  | StreetmapCardInstance
  | TimecarCardInstance;

/**
 * Card kind union type
 */
export type CardKind = CardInstance["kind"];

/**
 * Content type for a specific card kind
 */
export type CardContentByKind<K extends CardKind> = Extract<
  CardInstance,
  { kind: K }
>["content"];

/**
 * Card definition - maps kind to component and policy
 */
export interface CardDefinition<K extends CardKind = CardKind> {
  /** The React component that renders this card */
  component: ComponentType<{ content: CardContentByKind<K> }>;
  /** The interaction policy for this card */
  interactionPolicy: InteractionPolicy;
  /** The card kind identifier */
  kind: K;
}

// ============================================================================
// Card Registry
// ============================================================================

/**
 * Lazy card definition - allows deferring component import
 * This avoids circular dependency issues during the migration
 */
export interface LazyCardDefinition<K extends CardKind = CardKind> {
  interactionPolicy: InteractionPolicy;
  kind: K;
}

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
    email: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "email",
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
    socials: {
      interactionPolicy: {
        activate: "none",
        drag: "full",
      },
      kind: "socials",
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

/**
 * Check if a card kind has a specific activation type
 */
export function hasActivationType(
  kind: CardKind,
  type: ActivationType
): boolean {
  return getInteractionPolicy(kind).activate === type;
}

/**
 * Get all card kinds
 */
export function getCardKinds(): readonly CardKind[] {
  return Object.keys(CARD_REGISTRY) as readonly CardKind[];
}

/**
 * Type guard to check if a kind is a valid card kind
 */
export function isCardKind(value: string): value is CardKind {
  return Object.hasOwn(CARD_REGISTRY, value);
}
