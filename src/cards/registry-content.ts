import type { ReactNode } from "react";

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

/** ID-1, the comms unit: copies the address and opens the profiles. */
export interface Id1CardContent {
  email: string;
  links: {
    github: string;
    linkedin: string;
    twitter: string;
  };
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
  /** Printed on the bag, e.g. "My swag collection". */
  content: string;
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
