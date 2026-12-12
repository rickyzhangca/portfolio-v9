import type { GlassView } from "@/components/liquid-glass/engine";
import type { Size } from "@/lib/time-machine";

export type RoomGlassButtonId = "close" | "newer" | "older";

export interface RoomWindowFrame {
  height: number;
  radius: number;
  veilOpacity: number;
  width: number;
  x: number;
  y: number;
}

export interface RoomButtonFrame {
  /** Optional half-width in CSS px; defaults to the 56px button's radius. */
  hx?: number;
  visible: boolean;
  x: number;
  y: number;
}

/**
 * Shared frame state between the time-machine camera writer and the three
 * clear Liquid Glass controls. Mutated in place inside the camera's rAF
 * writer so updating refraction and rim reflection every frame allocates
 * nothing and never touches the DOM.
 */
export interface RoomGlassScene {
  buttons: Record<RoomGlassButtonId, RoomButtonFrame>;
  deskColor: string;
  images: (HTMLImageElement | null)[];
  notify: () => void;
  registerView: (id: RoomGlassButtonId, view: GlassView | null) => void;
  version: number;
  viewport: Size;
  windows: RoomWindowFrame[];
}
