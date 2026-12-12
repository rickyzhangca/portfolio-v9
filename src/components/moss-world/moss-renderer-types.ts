import type { MossCamera, MossIpadScreenHit } from "@/lib/moss-floor";

export type MossRenderMode = "ascii" | "flow";

export interface MossSlideSource {
  glowColor: readonly [number, number, number];
  image?: ImageBitmap | HTMLImageElement | null;
  video?: HTMLVideoElement | null;
}

export interface MossGlassLens {
  /** Optional curved bevel width in CSS px (defaults to 26 for card, 14 for button). */
  bevelWidth?: number;
  /** Corner radius in CSS px. */
  cornerRadius: number;
  /** Optional interactive hover/press luminosity boost [0..1] for crystal buttons. */
  glow?: number;
  /** Height in CSS px. */
  height: number;
  /** Optional optical refraction pull in CSS px (defaults to 30 for card, 18 for button). */
  refractStrength?: number;
  /** Width in CSS px. */
  width: number;
  /** Left edge in viewport CSS px. */
  x: number;
  /** Top edge in viewport CSS px. */
  y: number;
}

export interface MossMeadowRipple {
  /** Seconds elapsed since the meadow tap ripple started. */
  ageSeconds: number;
  /** Ripple strength [0..1]; 0 when inactive. */
  strength: number;
  /** World px origin of the breeze ring. */
  x: number;
  y: number;
}

export interface MossTransitionState {
  /** Vertical altitude sweep through the cloud layer during takeoff/landing. */
  ascentZ: number;
  /** Cloud-edge gathering surge [0..1] while piercing the cloud deck. */
  cloudRush: number;
  /** Vertical pitch angle (radians) aligned with ascent/descent camera travel. */
  ipadExtraPitch: number;
  /** Horizontal world-px sweep offset during departure so the iPad clears past the upper-right. */
  ipadOffsetX?: number;
  /** Vertical world-px glide offset along the ascent/descent camera axis. */
  ipadOffsetY?: number;
  /** Opacity [0..1] of the floating 3D iPad Pro. */
  ipadOpacity: number;
  /** Scale multiplier of the floating 3D iPad Pro during arrival/departure. */
  ipadScale: number;
  /** Height above cloud base [0..1]; zero throughout the clear-air leg. */
  skyProgress: number;
}

export interface MossRenderFrameState {
  camera: MossCamera;
  /** Frame delta time in seconds for air-wake integration. */
  dtSeconds?: number;
  flying?: boolean;
  /** Up to 2 live screen-space glass lenses (0: HUD card, 1: Back button). */
  glassLenses?: readonly [MossGlassLens | null, MossGlassLens | null];
  night?: boolean;
  /** True when pointer is actively swirling clouds (not dragging / over screen / over HUD). */
  pointerActive?: boolean;
  /** Smoothed pointer velocity in world px/sec for parting cloud vapor. */
  pointerVelWorldX?: number;
  pointerVelWorldY?: number;
  /** Current pointer world coordinates in world px. */
  pointerWorldX?: number;
  pointerWorldY?: number;
  /** Normalized pointer [-1, 1]; drives 3D iPad mouse-tilt, parallax & AR glass reflection. */
  pointerX: number;
  pointerY: number;
  /** "ascii" (default crisp 5x7 rolling ASCII clouds) or "flow" (pure 3D volumetric clouds). */
  renderMode?: MossRenderMode;
  /** Optional active sky tap ripple. */
  ripple?: MossMeadowRipple | null;
  /** Directional slide glide sign (-1, 0, or +1) during project/slide transitions. */
  slideDir?: number;
  /** Slide/project crossfade [0..1] (1 = current). */
  slideMix?: number;
  /** Elapsed seconds, for rolling 3D cloud advection and convective boiling. */
  timeSeconds: number;
  /** Optional Ascent/Descent cloud transition state (defaults to settled open sky). */
  transition?: MossTransitionState;
}

export interface MossRendererOptions {
  /** Called if an asynchronous resource finishes preparing. */
  onAssetReady?: () => void;
  onFrameNeeded?: () => void;
  /** Static light and frozen strands when prefers-reduced-motion is enabled. */
  reducedMotion?: boolean;
}

export interface MossRenderer {
  /** True while the meadow animates: the frame loop should keep running. */
  readonly animated: boolean;
  readonly canvas: HTMLCanvasElement;
  captureFrameBitmap: (
    state: MossRenderFrameState
  ) => Promise<ImageBitmap | null>;
  destroy: () => void;
  hitTestScreen: (
    xNorm: number,
    yNorm: number,
    state: MossRenderFrameState
  ) => MossIpadScreenHit | null;
  render: (state: MossRenderFrameState) => void;
  resize: (widthCss: number, heightCss: number, dpr: number) => void;
  setActiveMedia: (
    current: MossSlideSource,
    previous?: MossSlideSource | null
  ) => void;
}
