import type { LocalShadowProxy } from "./desk-proxies";
import type { LocalStudioRig } from "./lighting-rig";

/** What a lit surface needs each frame, in its own untransformed CSS px. */
export interface SurfaceView {
  height: number;
  /** 0 to 1 as the lamp warms up after the surface mounts. */
  intensity: number;
  /** Lamp or Nocturne horizon strip position; z is its effective height above the surface. */
  light: { x: number; y: number; z: number };
  /** Smooth 0..1 blend from Desk Lamp (0) to Nocturne Backlit Mode (1). */
  nocturne: number;
  /** Nocturne subsurface backlight & caustic intensity multiplier (0..2). */
  nocturneGlow: number;
  /** Device pixels per local px for the canvas backing store. */
  pixelScale: number;
  /** World-consistent StudioRig projected into this surface's local CSS px. */
  rig: LocalStudioRig;
  /** Up to 4 elevated neighbor proxies casting onto this surface, in local px. */
  shadows: readonly LocalShadowProxy[];
  /** Viewport center mapped into this surface's local CSS px. */
  viewCenter: { x: number; y: number };
  /** Surface top-left origin in viewport CSS px. */
  viewOrigin: { x: number; y: number };
  width: number;
}

export interface LitSurfaceOptions<Surface extends { destroy: () => void }> {
  attach: (signal: AbortSignal) => Promise<Surface>;
  /** Canvases each draw fills, overhang included; the budget counts them. */
  canvases?: number;
  draw: (surface: Surface, view: SurfaceView) => void;
  /** The element the surface covers; its box and transforms are measured. */
  element: HTMLElement;
  /**
   * Keeps the canvas's first view waiting (within its cap), as lit folders
   * do, until this surface has drawn its first frame or failed. Otherwise a
   * surface ready only once the scene had risen faded from its plain DOM
   * look to its lit one in view, which at night read as it dimming.
   */
  holdsEntrance?: boolean;
  /** Names the surface in the console when WebGPU fails. */
  label: string;
  /**
   * Optional upper bound on backing-store device pixels per local CSS px.
   * Caps `fullScale` before motion scaling and `MAX_CANVAS_PIXELS`.
   */
  maxPixelScale?: number;
  /**
   * Share of the full backing-store resolution to draw at while the lamp
   * moves fast; full resolution returns once it slows. For surfaces whose
   * detail is soft (paper grain, board relief), where fewer pixels let every
   * stale surface redraw each frame. Absent, the surface keeps full
   * resolution, as surfaces drawing sharp prints or text must.
   */
  motionScale?: number;
  /** Called when the surface cannot attach or a draw throws. */
  onFail?: (error: unknown) => void;
  onReady: () => void;
  /** How far the canvas overhangs the element on each side, in local px. */
  overhang?: number;
  /**
   * How much of the surface shows, from 0 to 1, read every frame. A mostly
   * covered surface waits for proportionally more lamp travel before it
   * redraws, leaving the turns to surfaces in plain view. At 0 it keeps its
   * last frame however the lamp moves, at full resolution, until it shows
   * again or its size or zoom changes.
   */
  prominence?: () => number;
  /**
   * Height of this surface's top face above z = 0 in local px. When provided,
   * `view.shadows` is populated with elevated neighbor proxies whose shadows
   * overlap this surface, and neighbor motion triggers redraws automatically.
   */
  receiverHeight?: number | (() => number);
  /**
   * Advances the surface's own animated values once per frame (seconds since
   * the last frame); a change in them redraws like a lamp move does.
   */
  step?: (elapsed: number) => readonly number[];
  /**
   * Draws the first frame even while the element lies off screen, at full
   * lamp intensity, then relights it as it approaches the viewport so the
   * camera and receiver shadows are current by the time its edge appears.
   */
  warmOffscreen?: boolean;
}

export interface PendingDraw {
  /** Whether the draw allocates its backing store. */
  allocates: boolean;
  draw: () => void;
  /** Backing pixels the draw fills. */
  pixels: number;
  since: number;
  /** How far the drawn frame is from the current one; larger goes first. */
  staleness: number;
}
