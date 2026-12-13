import { MOSS_SCREEN_TEXT_PX } from "@/lib/moss-screen-layout";

/**
 * A length that measures `px` CSS px while the iPad rests, on any viewport:
 * the screen layer is in world px, and `--moss-body` is 14px at rest
 * (`resizeMossScreenLayer`). Zoom then magnifies it with the iPad.
 */
export const restPx = (px: number): string =>
  `calc(var(--moss-body) * ${(px / MOSS_SCREEN_TEXT_PX).toFixed(5)})`;
