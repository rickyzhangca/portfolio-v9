import { COMPACT_VIEWPORT_MAX_WIDTH_PX } from "@/lib/canvas-layout";
import {
  COLOR_SCHEME_STORAGE_KEY,
  DARK_SCHEME_QUERY,
  NOCTURNE_START_ATTRIBUTE,
} from "@/lib/color-scheme";

export const CSS_LAYER_ORDER = "@layer theme, base, components, utilities;";

// The desk is client-only. Paint its night colours before downloading or
// hydrating the app; the real lamp takes over when its adapter is ready.
export const NOCTURNE_FIRST_PAINT = `(() => {
  const path = location.pathname.replace(/\\/$/, "");
  if ((path !== "" && path !== "/toronto") ||
      innerWidth < ${COMPACT_VIEWPORT_MAX_WIDTH_PX} || !("gpu" in navigator)) return;
  let scheme;
  try {
    scheme = JSON.parse(localStorage.getItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)}));
  } catch {
    // Invalid or blocked storage: use the system preference.
  }
  const dark = scheme === "dark" ||
    (scheme !== "light" && matchMedia(${JSON.stringify(DARK_SCHEME_QUERY)}).matches);
  if (dark || new URLSearchParams(location.search).get("lighting") === "nocturne") {
    document.documentElement.setAttribute(${JSON.stringify(NOCTURNE_START_ATTRIBUTE)}, "");
  }
})();`;

// A lit surface can subscribe before the room mounts and writes its mode.
// Keep the first-paint values above those provisional inline lamp values.
export const NOCTURNE_FIRST_PAINT_STYLE = `:root[${NOCTURNE_START_ATTRIBUTE}] {
  background-color: var(--background1, #080a0e);
  color-scheme: dark;
  --night: 1 !important;
  --night-surface: 1 !important;
  --night-ink: 1 !important;
}`;
