import type { LampConfig } from "@/lib/lamp-config";
import type { Linear2D } from "@/lib/lamp-shadow";

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Stationary linear horizon tube light in viewport CSS px ("screen px"). */
export interface ScreenHorizonStrip {
  angleRad: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  z: number;
}

/** Authoritative per-frame world/screen-space StudioRig state. */
export interface ScreenStudioRig {
  /** Stationary linear horizon tube light along the Nocturne horizon edge. */
  horizon: ScreenHorizonStrip;
  /** Handheld desk lamp position in screen px (`z = config.heightPx`). */
  lamp: Vec3;
  /** Smooth 0..1 mode blend (0 = Desk Lamp, 1 = Nocturne Backlit). */
  nocturne: number;
  /** Backlight / subsurface intensity multiplier (0..2). */
  nocturneGlow: number;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw (0 = final picture). */
  renderPass: number;
  /** Unit 3D studio softbox direction in screen space. */
  softboxDir: Vec3;
  /** Linear multiplier on the horizon strip's light for its colour temperature. */
  stripTint: Vec3;
}

/** World-consistent StudioRig transformed into a surface's local CSS px. */
export interface LocalStudioRig {
  /** Backlight / subsurface intensity multiplier (0..2). */
  glow: number;
  /** Smooth 0..1 mode blend (0 = Desk Lamp, 1 = Nocturne Backlit). */
  nocturne: number;
  /** Handheld point lamp in surface-local CSS px (always tracks pointer/resting lamp even during transition). */
  pointLamp: Vec3;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw (0 = final picture). */
  renderPass: number;
  /** Camera scale (`screenScale`) for scale-invariant physical bevels and distance falloff. */
  scale: number;
  /** Unit 3D studio softbox direction rotated into surface-local space. */
  softboxDir: Vec3;
  /** Horizon tube endpoint A in surface-local CSS px (z = height above z = 0). */
  stripA: Vec3;
  /** Horizon tube endpoint B in surface-local CSS px. */
  stripB: Vec3;
  /** Linear multiplier on the horizon strip's light for its colour temperature. */
  stripTint: Vec3;
}

export interface ComputeScreenStudioRigInput {
  config: Partial<LampConfig>;
  /** `RENDER_PASS_INDEX` of what the lit surfaces draw; 0 when omitted. */
  renderPass?: number;
  lamp: Vec2;
  nocturne: number;
  viewportHeight: number;
  viewportWidth: number;
}

export interface ProjectStudioRigInput {
  height: number;
  linear: Linear2D;
  rectCenterX: number;
  rectCenterY: number;
  rig: ScreenStudioRig;
  width: number;
}
