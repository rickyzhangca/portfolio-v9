export type MossSweepDirection = "enter" | "exit";

export interface CaptureDeskSnapshotOptions {
  /** Optional pressed keycap viewport rect to sink and dissolve toward the origin. */
  dissolveKeycapRect?: DOMRect | null;
  /** Cap for snapshot device pixel ratio (defaults to 1.5). */
  maxDpr?: number;
}

export type MossWaveMaskMode = "inside" | "outside";

export interface MossSweepOptions {
  /** Optional initial snapshot of the destination screen (omitted when live WebGPU shows behind). */
  afterScreen?: TexImageSource | null;
  /** Optional snapshot ahead of the wave (omitted when live WebGPU desk shows ahead). */
  beforeScreen?: TexImageSource | null;
  /** "enter" plays the emerald-moss wave; "exit" echoes the desk's day/night palette. */
  direction: MossSweepDirection;
  /** Optional live overlay element whose `clip-path` tracks the exact wavering `o.d = 0` front. */
  maskElement?: HTMLElement | null;
  /** "inside" reveals `maskElement` behind the front; "outside" cuts an expanding hole in `maskElement`. */
  maskMode?: MossWaveMaskMode;
  /** Called once the wave finishes completely (or aborts due to WebGL loss / reduced motion). */
  onDone?: () => void;
  /**
   * Called once the wave front has crossed all four corners of the viewport,
   * allowing the underlying layer to be retired or unmounted with zero visual seam.
   */
  onRevealLive?: () => void;
  /** Wave center in viewport CSS pixels (e.g. pressed keycap center or Back button). */
  origin: { x: number; y: number };
  /** Optional source control size in CSS pixels (defaults to 48 x 48). */
  sourceSize?: { height: number; width: number };
}

export interface MossSweepHandle {
  /** Cancels the active sweep and clears the overlay canvas cleanly. */
  cancel: () => void;
  /** Replaces the revealed screen texture in place if a sharper frame arrives mid-flight. */
  updateAfterScreen: (source: TexImageSource) => void;
}
