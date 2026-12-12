import screenFontUrl from "@/assets/fonts/matrix-sans/MatrixSansRaster-Regular.woff2?url";
import type { Id1Control } from "@/lib/id1";

/** Room around the unit for its shadow, in local px. */
export const SHADOW_MARGIN = 96;
/** How quickly the paddles, mail cap and copy button follow, per second. */
export const TRAVEL_RATE = 40;
/** How quickly the display brightens, per second. */
export const GLOW_RATE = 18;

/**
 * The display's face: Matrix Sans Raster (OFL, alongside the file), dot
 * matrix glyphs drawn as the lines a CRT's beam traces. Self-hosted and
 * loaded with the lamp, so the first view never fetches it.
 */
const SCREEN_FONT_FAMILY = "Matrix Sans Raster";
let isScreenFontAdded = false;

export const loadScreenFont = () => {
  if (isScreenFontAdded) {
    return;
  }
  isScreenFontAdded = true;
  const face = new FontFace(SCREEN_FONT_FAMILY, `url(${screenFontUrl})`, {
    display: "swap",
  });
  document.fonts.add(face);
  face.load().catch((error: unknown) => {
    console.warn("Screen font unavailable", error);
  });
};

export const isCopyControl = (control: Id1Control | null) =>
  control === "copy" || control === "screen";

export interface LitId1Props {
  /** The control under the pointer or keyboard focus. */
  active: Id1Control | null;
  onReady: () => void;
  /** The control held down, kept for at least a short press. */
  pressed: Id1Control | null;
}
