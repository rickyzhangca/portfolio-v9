import type { ComponentType } from "react";
import type { InteractionPolicy } from "./registry-policies";
import type {
  ArticleCardContent,
  CoverCardContent,
  FolderCoverCardContent,
  Id1CardContent,
  MacbookCardContent,
  ProfilePicCardContent,
  ProjectCardContent,
  StickyNoteCardContent,
  SwagCoverCardContent,
} from "./registry-content";
import type {
  AboutCardContent,
  FunProjectCardContent,
  ResumeData,
  StreetmapCardContent,
  TimecarCardContent,
} from "./registry-content-extra";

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

export interface Id1CardInstance extends BaseCardInstance {
  content: Id1CardContent;
  kind: "id1";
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
  | Id1CardInstance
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

/**
 * Lazy card definition - allows deferring component import
 * This avoids circular dependency issues during the migration
 */
export interface LazyCardDefinition<K extends CardKind = CardKind> {
  interactionPolicy: InteractionPolicy;
  kind: K;
}
