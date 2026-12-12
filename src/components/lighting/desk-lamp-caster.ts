import type { LampShadow } from "@/lib/lamp-shadow";
import {
  DEFAULT_GLASS_CAUSTIC,
  type DeskCasterKind,
  LAMP_CAUSTIC_ATTRIBUTE,
  parseCausticColor,
} from "./desk-proxies";
import {
  LAMP_CONTACT_ATTRIBUTE,
  LAMP_CUSTOM_SHADOW_ATTRIBUTE,
  LAMP_DEPTH_ATTRIBUTE,
  LAMP_GLASS_ATTRIBUTE,
  LAMP_SHADOW_ATTRIBUTE,
  LAMP_SHAPE_ATTRIBUTE,
  LAMP_TUCKED_ATTRIBUTE,
} from "./lamp-shadows";

export const LAMP_DRAGGING_ATTRIBUTE = "data-lamp-dragging";
export const LAMP_STACK_CARD_ATTRIBUTE = "data-lamp-stack-card";
const STACK_EMERGE_MIN_PX = 20;
const STACK_EMERGE_MAX_PX = 88;
/** Avoid re-blurring a caster for imperceptible screen-space changes. */
const FILTER_SHADOW_STEP = 0.5;
const FILTER_OPACITY_STEP = 0.004;

interface CasterMetadata {
  caustic: readonly [number, number, number] | null;
  depth: number;
  height: number;
  isCustomShadow: boolean;
  isDragged: boolean;
  isGlass: boolean;
  isRounded: boolean;
  isStackCard: boolean;
  isTucked: boolean;
  itemRoot: Element | null;
  shape: DeskCasterKind;
  stackCover: HTMLElement | null;
}

export const readCasterMetadata = (element: HTMLElement): CasterMetadata => {
  const itemRoot = element.closest(".canvas-entrance-item");
  const isStackCard =
    element.closest(`[${LAMP_STACK_CARD_ATTRIBUTE}]`) !== null;
  const isGlass = element.hasAttribute(LAMP_GLASS_ATTRIBUTE);
  const explicitCaustic = parseCausticColor(
    element.getAttribute(LAMP_CAUSTIC_ATTRIBUTE)
  );
  return {
    caustic: explicitCaustic ?? (isGlass ? DEFAULT_GLASS_CAUSTIC : null),
    depth: Number(element.getAttribute(LAMP_DEPTH_ATTRIBUTE)) || 1,
    height: Number(element.getAttribute(LAMP_SHADOW_ATTRIBUTE)) || 0,
    isCustomShadow: element.hasAttribute(LAMP_CUSTOM_SHADOW_ATTRIBUTE),
    isDragged: element.closest(`[${LAMP_DRAGGING_ATTRIBUTE}]`) !== null,
    isGlass,
    isRounded: element.hasAttribute(LAMP_CONTACT_ATTRIBUTE),
    isStackCard,
    isTucked: element.closest(`[${LAMP_TUCKED_ATTRIBUTE}]`) !== null,
    itemRoot,
    shape:
      element.getAttribute(LAMP_SHAPE_ATTRIBUTE) === "folder"
        ? "folder"
        : "box",
    stackCover: isStackCard
      ? (itemRoot?.querySelector<HTMLElement>(
          `[${LAMP_SHAPE_ATTRIBUTE}="folder"]`
        ) ?? null)
      : null,
  };
};

export interface CasterState extends CasterMetadata {
  applied: string;
  appliedContact: string;
  boxed: boolean;
  boxedShadow: LampShadow | null;
  boxShadow: string;
  filter: string;
  filteredShadow: LampShadow | null;
  lift: number;
  metadataVersion: number;
  position: { x: number; y: number } | null;
  speed: number;
  transition: string;
  willChange: string;
}

/** Preserve an existing compositor hint while promoting the caster's filter. */
export const promotedWillChange = (element: HTMLElement) => {
  const current = getComputedStyle(element).willChange;
  if (current === "auto") {
    return "filter";
  }
  return current.includes("filter") ? current : `${current}, filter`;
};

/** Whether a shadow moved too little since it was written to show. */
export const isFilterCurrent = (
  shadow: LampShadow,
  written: LampShadow | null,
  scale: number
) =>
  written !== null &&
  Math.max(
    Math.abs(shadow.x - written.x),
    Math.abs(shadow.y - written.y),
    Math.abs(shadow.blur - written.blur)
  ) *
    scale <
    FILTER_SHADOW_STEP &&
  Math.abs(shadow.opacity - written.opacity) < FILTER_OPACITY_STEP;

const radiusCache = new WeakMap<HTMLElement, number>();
/** Matches the physical archival folder silhouette's corner radius. */
const FOLDER_CORNER_RADIUS = 4.5;

export const cachedCornerRadius = (
  element: HTMLElement,
  shape: DeskCasterKind
) => {
  if (shape === "folder") {
    return FOLDER_CORNER_RADIUS;
  }
  const cached = radiusCache.get(element);
  if (cached !== undefined) {
    return cached;
  }
  const own = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius);
  if (own > 0) {
    radiusCache.set(element, own);
    return own;
  }
  const firstChild = element.firstElementChild;
  const childRadius =
    firstChild instanceof HTMLElement
      ? Number.parseFloat(getComputedStyle(firstChild).borderTopLeftRadius)
      : 0;
  const radius = Number.isFinite(childRadius) ? childRadius : 0;
  radiusCache.set(element, radius);
  return radius;
};

export const readCasterOpacity = (
  element: HTMLElement,
  root: Element | null,
  styles: Map<Element, CSSStyleDeclaration>
) => {
  let opacity = 1;
  let current: HTMLElement | null = element;
  while (current && current !== root) {
    const computed = styles.get(current);
    if (
      current.style.visibility === "hidden" ||
      computed?.visibility === "hidden"
    ) {
      return 0;
    }
    const raw =
      current.style.opacity === ""
        ? (computed?.opacity ?? "")
        : current.style.opacity;
    if (raw !== "" && raw !== "1") {
      const value = Number(raw);
      if (Number.isFinite(value)) {
        opacity *= value;
        if (opacity <= 0.005) {
          return 0;
        }
      }
    }
    current = current.parentElement;
  }
  return opacity;
};

export const stackEmergence = (
  rect: DOMRect,
  coverRect: DOMRect,
  cameraScale: number
) => {
  const protrusion = Math.max(
    0,
    coverRect.left - rect.left,
    rect.right - coverRect.right,
    coverRect.top - rect.top,
    rect.bottom - coverRect.bottom
  );
  const low = STACK_EMERGE_MIN_PX * cameraScale;
  const high = STACK_EMERGE_MAX_PX * cameraScale;
  const t = Math.min(
    1,
    Math.max(0, (protrusion - low) / Math.max(high - low, 1e-3))
  );
  return t * t * (3 - 2 * t);
};
