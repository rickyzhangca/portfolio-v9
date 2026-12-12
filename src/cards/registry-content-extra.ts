/** A fun-project icon as the plastic keycap the desk lamp draws. */
export interface FunProjectKeycap {
  /**
   * The plastic's colour (hex) at the top face's far edge and at the front
   * wall's foot; a cap of one colour gives the same twice.
   */
  body: readonly [far: string, near: string];
  /** The print on the cap's top: a square image the size of the top face. */
  glyph: string;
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
  /** How the desk shows the way in: one keycap per project, or a paper plane. */
  entry?: "keycaps" | "plane";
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
