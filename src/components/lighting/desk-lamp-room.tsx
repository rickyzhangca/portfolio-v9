import { useAtomValue } from "jotai";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  lampConfigAtom,
  lightingModeAtom,
  renderOverlaysAtom,
  renderPassAtom,
} from "@/context/atoms";
import type { LampConfig } from "@/lib/lamp-config";
import {
  contactBoxShadow,
  type LampShadow,
  lampBoxShadow,
  lampShadowFilter,
  projectLampShadow,
} from "@/lib/lamp-shadow";
import { hasRenderOverlay } from "@/lib/render-pass";
import { getRoomGradientStops } from "@/lib/room-gradient";
import {
  areLampShadowsHeld,
  getEffectiveLampHeight,
  getFrameTransformCache,
  getLampIntensity,
  getLampPointer,
  getLampResumeGeneration,
  getNocturneMix,
  isLampSceneHidden,
  setLampConfig,
  setLightingMode,
  setRenderPass,
  subscribeLamp,
  wakeLamp,
} from "./desk-lamp";
import {
  DEFAULT_GLASS_CAUSTIC,
  type DeskCasterKind,
  type DeskProxiesCamera,
  type DeskProxy,
  followDeskProxiesCamera,
  getRegisteredDeskCasters,
  isDeskShadowPlaneReady,
  LAMP_CAUSTIC_ATTRIBUTE,
  parseCausticColor,
  readItemZIndex,
  setDeskProxies,
  setLiveCasterHeight,
} from "./desk-proxies";
import { runDeskShadowPlane } from "./desk-shadow-plane";
import {
  getShadowDepth,
  hasOwnTransform,
  isLampVisible,
  LAMP_CONTACT_ATTRIBUTE,
  LAMP_CUSTOM_SHADOW_ATTRIBUTE,
  LAMP_DEPTH_ATTRIBUTE,
  LAMP_GLASS_ATTRIBUTE,
  LAMP_SHADOW_ATTRIBUTE,
  LAMP_SHADOW_MARGIN,
  LAMP_SHAPE_ATTRIBUTE,
  LAMP_TUCKED_ATTRIBUTE,
  screenBounds,
  screenLinear,
} from "./lamp-shadows";
import { getLampShadowClaim, setClaimedLampShadow } from "./lit-shadow";
import { RenderOverlay } from "./render-overlay";

/** How long the room takes to dim when the lamp switches on. */
const ROOM_FADE_MS = 700;
/** Fixed backing store for the room radial gradient (0.26 Mpx, compositor-translated). */
const ROOM_CANVAS_SIZE = 512;
/**
 * The desk under the lamp (#fff) blended toward Nocturne's obsidian (#080a0e)
 * by the root's `--night`, so the desk follows the day/night glide frame by
 * frame.
 */
const DESK_COLOR =
  "color-mix(in oklab, #fff, #080a0e calc(var(--night) * 100%))";
/** Top 2D overlay hides completely once faded past this threshold. */
const ROOM_OVERLAY_EPSILON = 0.002;
/**
 * Once the entrance lets go of the shadows, they ease round to wherever the
 * lamp has moved meanwhile instead of jumping there.
 */
const RELEASE_EASE_MS = 400;
/**
 * A caster within this much of its own height, in canvas px, counts as
 * resting: a sticker's blurred outline stands in for its filter until then.
 */
const RESTING_LIFT = 0.5;
/** How quickly a caster rises or settles, per second. */
const LIFT_RATE = 14;
/**
 * Moving casters ride higher, as a card does when it is picked up and
 * carried: extra height per canvas px/s of travel, up to a ceiling. Speed is
 * measured in canvas space, so camera pans lift nothing.
 */
const FLIGHT_LIFT_PER_SPEED = 0.008;
const MAX_FLIGHT_LIFT = 18;
/**
 * Rounded casters moving faster than this, in canvas px per second, take the
 * lamp's shadow as a box-shadow instead of the filter, and go back to it
 * once slower than the second speed. A drop-shadow filter is blurred by the
 * compositor every frame its caster scales or rotates: a folder of 15 prints
 * fanning out, each with its caption, dropped about one frame in eight even
 * with the filters held still. A box-shadow is painted into the card's own
 * layer, which only moves. The filter stays for casters at rest, since a
 * lamp sweep would repaint every box-shadow it changes.
 */
const BOXED_SHADOW_SPEED = 120;
const FILTERED_SHADOW_SPEED = 30;
/**
 * A box-shadow change repaints its card, image and all, so while in flight
 * it is rewritten only once the shadow has moved or softened this far, in the
 * caster's own px, or darkened by the second amount. Rewritten every frame,
 * a folder of 15 prints and their captions still dropped frames opening.
 */
const BOXED_SHADOW_STEP = 3;
const BOXED_OPACITY_STEP = 0.03;
/**
 * A filtered shadow is rewritten only once it has moved or softened this
 * far, in screen px, or darkened by the second amount: each rewrite re-blurs
 * its caster on the GPU. Casters across the desk from the lamp change by a
 * fraction of a pixel a frame, so they now redraw every few frames while
 * those under the lamp still follow it every frame.
 */
const FILTER_SHADOW_STEP = 0.5;
const FILTER_OPACITY_STEP = 0.004;
/** The camera's content element from react-zoom-pan-pinch. */
const CAMERA_SELECTOR = ".react-transform-component";
const LAMP_DRAGGING_ATTRIBUTE = "data-lamp-dragging";
const LAMP_STACK_CARD_ATTRIBUTE = "data-lamp-stack-card";
const DOF_BACKDROP_ATTRIBUTE = "data-dof-backdrop";
const STACK_EMERGE_MIN_PX = 20;
const STACK_EMERGE_MAX_PX = 88;
const DOM_OBSERVER_ATTRIBUTES = [
  LAMP_SHADOW_ATTRIBUTE,
  LAMP_TUCKED_ATTRIBUTE,
  LAMP_STACK_CARD_ATTRIBUTE,
  LAMP_GLASS_ATTRIBUTE,
  LAMP_CAUSTIC_ATTRIBUTE,
  LAMP_DEPTH_ATTRIBUTE,
  LAMP_CUSTOM_SHADOW_ATTRIBUTE,
  LAMP_SHAPE_ATTRIBUTE,
  LAMP_CONTACT_ATTRIBUTE,
  LAMP_DRAGGING_ATTRIBUTE,
  DOF_BACKDROP_ATTRIBUTE,
];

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

const readCasterMetadata = (element: HTMLElement): CasterMetadata => {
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

interface CasterState extends CasterMetadata {
  /** Last filter written; style.filter reads back normalized. */
  applied: string;
  /** Last contact box-shadow written, for casters that take one. */
  appliedContact: string;
  /** Whether the lamp's shadow is written as a box-shadow, while in flight. */
  boxed: boolean;
  /** The lamp shadow last written as a box-shadow, while boxed. */
  boxedShadow: LampShadow | null;
  /** The stylesheet's box-shadow, restored when the lamp goes off. */
  boxShadow: string;
  filter: string;
  /** The lamp shadow last written as a filter, in screen px. */
  filteredShadow: LampShadow | null;
  lift: number;
  /** DOM mutation generation when metadata was last refreshed. */
  metadataVersion: number;
  /** Center in canvas px last frame, for its speed. */
  position: { x: number; y: number } | null;
  /** Smoothed speed in canvas px per second. */
  speed: number;
  transition: string;
  /** The inline will-change, restored when the lamp goes off. */
  willChange: string;
}

interface RegisteredCasterMotion {
  dragLift: number;
  isDragged: boolean;
  itemRoot: Element | null;
  metadataVersion: number;
  position: { x: number; y: number } | null;
  speed: number;
}

/**
 * Casters get their own compositor layer while the lamp is on, so a changed
 * drop-shadow re-blurs the layer's cached pixels on the GPU. Painted in
 * place, every rewrite re-rasterized the card under it, text and images
 * included: with a folder open, a lamp sweep dropped one frame in five and
 * left the lit surfaces a third of their redraw budget. A caster that is
 * already a layer for its transform keeps that hint.
 */
const promotedWillChange = (element: HTMLElement) => {
  const current = getComputedStyle(element).willChange;
  if (current === "auto") {
    return "filter";
  }
  return current.includes("filter") ? current : `${current}, filter`;
};

/** Whether a shadow moved too little since it was written to show. */
const isFilterCurrent = (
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

const cachedCornerRadius = (element: HTMLElement, shape: DeskCasterKind) => {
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

const readCasterOpacity = (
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

const stackEmergence = (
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

/**
 * Points every caster's drop shadow away from the desk lamp and publishes the
 * frame's 3D desk proxy list in the "early" phase before lit surfaces read it.
 * When `DeskShadowPlane` is ready, plane-owned casters leave their DOM filter
 * and sprite off so bare-desk shadows render behind all cards with zero double
 * shadowing. Returns a function that restores the stylesheet shadows.
 */
const startLampShadows = (
  onCast: () => void,
  onCameraTransform: (
    scale: number,
    origin: { left: number; top: number }
  ) => void,
  isPlaneSettled: () => boolean
) => {
  const states = new Map<HTMLElement, CasterState>();
  const registeredMotion = new Map<HTMLElement, RegisteredCasterMotion>();
  let domDirty = true;
  let metadataVersion = 0;
  let cachedCasters: HTMLElement[] = [];
  let cachedCamera: Element | null = null;
  let cachedDofBackdrop: HTMLElement | null = null;
  const observer = new MutationObserver(() => {
    domDirty = true;
  });
  if (document.body) {
    observer.observe(document.body, {
      attributeFilter: DOM_OBSERVER_ATTRIBUTES,
      attributes: true,
      childList: true,
      subtree: true,
    });
  }
  let held = false;
  let hasCast = false;
  let lastResumeGen = getLampResumeGeneration();
  // The lamp already eases; a CSS filter transition would lag behind it.
  // Only while the lamp switches on, or the entrance lets go of the shadows,
  // do they ease round instead of snapping in one frame.
  let easeUntil = performance.now() + ROOM_FADE_MS;
  let easeTransition = `filter ${ROOM_FADE_MS}ms ease-out`;
  let appliedTransition = "";

  const restore = (element: HTMLElement, state: CasterState) => {
    element.style.filter = state.filter;
    if (state.appliedContact) {
      element.style.boxShadow = state.boxShadow;
    }
    element.style.transition = state.transition;
    element.style.willChange = state.willChange;
  };

  const readCamera = () => {
    const cache = getFrameTransformCache();
    if (!cachedCamera?.isConnected) {
      cachedCamera = document.querySelector(CAMERA_SELECTOR);
    }
    const cameraElement = cachedCamera;
    const cameraLinear = screenLinear(cameraElement, cache);
    const cameraScale = Math.sqrt(
      Math.abs(
        cameraLinear.a * cameraLinear.d - cameraLinear.b * cameraLinear.c
      )
    );
    const cameraOrigin = cameraElement
      ? screenBounds(cameraElement, cache)
      : { left: 0, top: 0 };
    const camera: DeskProxiesCamera = {
      left: cameraOrigin.left,
      scale: cameraScale || 1,
      top: cameraOrigin.top,
    };
    onCameraTransform(camera.scale, { left: camera.left, top: camera.top });
    return { camera, cameraOrigin, cameraScale };
  };

  const unsubscribe = subscribeLamp((lamp, _time, frameElapsed) => {
    if (areLampShadowsHeld()) {
      held = true;
      // The proxies stay as they were, but their shadows are drawn in
      // screen space: they still follow a pan mid-wave.
      followDeskProxiesCamera(readCamera().camera);
      return;
    }
    const now = performance.now();
    const resumeGen = getLampResumeGeneration();
    if (resumeGen !== lastResumeGen) {
      // Clear cached positions after a pause so repelling cards returning to
      // rest never produce a bogus frame-1 velocity spike across the whole desk.
      lastResumeGen = resumeGen;
      for (const state of states.values()) {
        state.position = null;
        state.speed = 0;
      }
      for (const motion of registeredMotion.values()) {
        motion.position = null;
        motion.speed = 0;
      }
    }
    if (held) {
      // The cards moved while shadows held; that travel is not flight.
      held = false;
      easeUntil = now + RELEASE_EASE_MS;
      easeTransition = `filter ${RELEASE_EASE_MS}ms ease-out`;
      for (const state of states.values()) {
        state.position = null;
      }
    }
    if (isLampSceneHidden()) {
      easeUntil = 0;
    }
    const isSyncOnly = frameElapsed <= 0;
    const elapsed = Math.max(frameElapsed, 1 / 240);
    const follow = isSyncOnly ? 0 : 1 - Math.exp(-elapsed * LIFT_RATE);
    const transition = now < easeUntil ? easeTransition : "none";
    const retransition = transition !== appliedTransition;
    appliedTransition = transition;

    if (observer.takeRecords().length > 0) {
      domDirty = true;
    }

    const removed: [HTMLElement, CasterState][] = [];
    if (domDirty) {
      domDirty = false;
      metadataVersion += 1;
      cachedCasters = [
        ...document.querySelectorAll<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`),
      ];
      let topBackdrop: HTMLElement | null = null;
      let topBackdropZ = Number.NEGATIVE_INFINITY;
      for (const backdrop of document.querySelectorAll<HTMLElement>(
        `[${DOF_BACKDROP_ATTRIBUTE}]`
      )) {
        const z = Number(backdrop.style.zIndex) || 0;
        if (z >= topBackdropZ) {
          topBackdrop = backdrop;
          topBackdropZ = z;
        }
      }
      cachedDofBackdrop = topBackdrop;
      if (states.size > 0) {
        const present = new Set(cachedCasters);
        for (const [element, state] of states) {
          if (!present.has(element)) {
            removed.push([element, state]);
            states.delete(element);
            setClaimedLampShadow(element, null, false);
          }
        }
      }
      if (registeredMotion.size > 0) {
        for (const element of registeredMotion.keys()) {
          if (!element.isConnected) {
            registeredMotion.delete(element);
          }
        }
      }
    }

    const cache = getFrameTransformCache();
    const { camera, cameraOrigin, cameraScale } = readCamera();
    // The entrance freezes this snapshot and can be panned before it ends.
    // Include the whole desk while preparing it, not just the first viewport.
    const casterMargin =
      isLampSceneHidden() || !hasCast
        ? Number.POSITIVE_INFINITY
        : LAMP_SHADOW_MARGIN * 3 * cameraScale;
    const heightPx = getEffectiveLampHeight();
    const nocturneMix = getNocturneMix();
    const intensity = getLampIntensity();

    // Expanded folders and focused items sit above a DOF backdrop: their
    // shadows must stay above the blur rather than moving to DeskShadowPlane.
    const dofBackdrop = cachedDofBackdrop?.isConnected
      ? cachedDofBackdrop
      : null;
    const dofZ = dofBackdrop
      ? Number(dofBackdrop.style.zIndex) || 0
      : Number.POSITIVE_INFINITY;
    const planeActive = isDeskShadowPlaneReady();
    // The backdrop fades in and out; shadows above it cross-fade with it
    // between the desk plane (under the blur) and their own canvas or
    // filter (above it). Switching at once made an opening folder's shadow
    // jump darker, and lighter again as it closed.
    const dofMix = dofBackdrop
      ? Math.min(1, Math.max(0, Number(getComputedStyle(dofBackdrop).opacity)))
      : 0;
    if (dofMix > 0 && dofMix < 1) {
      wakeLamp();
    }
    const proxies: DeskProxy[] = [];

    // Reads, and the shadows they give; the DOM is written afterwards.
    const added: [HTMLElement, string][] = [];
    const filters: [HTMLElement, string][] = [];
    const contacts: [HTMLElement, string][] = [];
    for (const element of cachedCasters) {
      let state = states.get(element);
      const rect = screenBounds(element, cache);
      if (cameraScale === 0 || !isLampVisible(rect, casterMargin)) {
        if (state) {
          if (state.metadataVersion !== metadataVersion) {
            Object.assign(state, readCasterMetadata(element));
            state.metadataVersion = metadataVersion;
          }
          state.position = null;
          state.speed = 0;
          state.lift = state.height;
        }
        setClaimedLampShadow(element, null, false);
        continue;
      }
      if (!state) {
        const metadata = readCasterMetadata(element);
        state = {
          ...metadata,
          applied: "",
          appliedContact: "",
          boxed: false,
          boxedShadow: null,
          boxShadow: element.style.boxShadow,
          filter: element.style.filter,
          filteredShadow: null,
          lift: metadata.height,
          metadataVersion,
          position: null,
          speed: 0,
          transition: element.style.transition,
          willChange: element.style.willChange,
        };
        states.set(element, state);
        added.push([element, promotedWillChange(element)]);
      } else if (state.metadataVersion !== metadataVersion) {
        Object.assign(state, readCasterMetadata(element));
        state.metadataVersion = metadataVersion;
      }
      const {
        caustic,
        depth,
        height,
        isCustomShadow,
        isDragged,
        isGlass,
        isRounded,
        isStackCard,
        isTucked,
        itemRoot,
        shape,
        stackCover,
      } = state;
      const position = {
        x: (rect.left + rect.width / 2 - cameraOrigin.left) / cameraScale,
        y: (rect.top + rect.height / 2 - cameraOrigin.top) / cameraScale,
      };
      const speed =
        !isSyncOnly && state.position
          ? Math.hypot(
              position.x - state.position.x,
              position.y - state.position.y
            ) / elapsed
          : state.speed;
      state.position = position;
      state.speed += (speed - state.speed) * follow;
      const itemZ = readItemZIndex(itemRoot);
      const aboveDof = dofBackdrop !== null && itemZ > dofZ;
      const baseHeight = isDragged ? Math.max(height, 28) : height;
      // Only cards actually dragged or flying inside an expanded stack lift
      // off the desk with speed; caption pills, covers and repelling cards
      // stay at their own height so sprite bitmaps remain active.
      const flightLift =
        isDragged || (aboveDof && (isRounded || isCustomShadow))
          ? Math.min(state.speed * FLIGHT_LIFT_PER_SPEED, MAX_FLIGHT_LIFT)
          : 0;
      const targetLift = baseHeight + flightLift;
      state.lift += (targetLift - state.lift) * follow;
      if (
        isDragged ||
        Math.abs(targetLift - state.lift) > 0.01 ||
        state.speed > 0.1
      ) {
        wakeLamp();
      } else {
        state.lift = targetLift;
        state.speed = 0;
      }
      const linear = screenLinear(element, cache);
      const scaleX = Math.hypot(linear.a, linear.b);
      const scaleY = Math.hypot(linear.c, linear.d);
      const screenScale = Math.sqrt(
        Math.abs(linear.a * linear.d - linear.b * linear.c)
      );
      let opacity = readCasterOpacity(element, itemRoot, cache.styles);
      if (isStackCard && stackCover?.isConnected && opacity > 0.005) {
        opacity *= stackEmergence(
          rect,
          screenBounds(stackCover, cache),
          cameraScale
        );
      }
      const isPlaneOwned = planeActive && !aboveDof && !isCustomShadow;
      // Above a backdrop that is still fading: the share the backdrop has
      // not yet covered stays on the desk plane.
      const planeFade =
        aboveDof && planeActive && !isCustomShadow ? 1 - dofMix : 0;
      const thickness = shape === "folder" ? 3 : 0.8;
      setLiveCasterHeight(element, state.lift + thickness);

      // Tucked folder internals (peeking papers behind a closed cover) do not
      // add duplicate shadows on top of the folder cover.
      if (
        !(isCustomShadow || isTucked) &&
        opacity > 0.005 &&
        element.offsetWidth > 0 &&
        element.offsetHeight > 0 &&
        scaleX > 1e-4 &&
        scaleY > 1e-4
      ) {
        const radius = cachedCornerRadius(element, shape) * screenScale;
        proxies.push({
          bottomZ: state.lift * cameraScale,
          causticB: caustic?.[2],
          causticG: caustic?.[1],
          causticR: caustic?.[0],
          cosA: linear.a / scaleX,
          cx: rect.left + rect.width / 2,
          cy: rect.top + rect.height / 2,
          depth: getShadowDepth(depth, intensity),
          element,
          extraLift: Math.max(0, state.lift - height) * cameraScale,
          glass: isGlass,
          halfH: (element.offsetHeight * scaleY) / 2,
          halfW: (element.offsetWidth * scaleX) / 2,
          itemRoot,
          opacity,
          planeOwned: isPlaneOwned,
          radius,
          shape,
          sinA: linear.b / scaleX,
          topZ: (state.lift + thickness) * cameraScale,
          zIndex: itemZ,
        });
        if (planeFade > 0.005) {
          const own = proxies.at(-1);
          if (own) {
            proxies.push({
              ...own,
              opacity: opacity * planeFade,
              planeOnly: true,
              planeOwned: true,
            });
          }
        }
      }

      if (isPlaneOwned || isTucked || opacity <= 0.005) {
        setClaimedLampShadow(element, null, isPlaneOwned);
        state.filteredShadow = null;
        state.boxed = false;
        state.boxedShadow = null;
        if (state.applied !== "none") {
          state.applied = "none";
          filters.push([element, "none"]);
        }
        if (state.appliedContact !== "none" && isRounded) {
          state.appliedContact = "none";
          contacts.push([element, "none"]);
        }
        continue;
      }

      const shadow = projectLampShadow({
        center: {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
        lamp,
        lampHeight: heightPx,
        lift: state.lift * cameraScale,
        linear,
        nocturne: nocturneMix,
        rest: height * cameraScale,
      });
      if (!shadow) {
        setClaimedLampShadow(element, null, false);
        continue;
      }
      const cast = {
        ...shadow,
        opacity:
          shadow.opacity *
          getShadowDepth(depth, intensity) *
          opacity *
          (aboveDof && planeActive ? dofMix : 1),
      };
      // A canvas draws the caster's shadow while it can (see
      // `claimLampShadow`); it rides along, so it needs no box-shadow in
      // flight.
      const claim = getLampShadowClaim(element);
      const isResting = state.lift <= height + RESTING_LIFT;
      const isCanvasShadow =
        claim?.ready === true &&
        (claim.inside ? isResting : !hasOwnTransform(element, cache));
      if (claim) {
        // An unready canvas reads the shadow to prepare its bitmap, once
        // the caster rests: a sticker still flying in blurs more.
        setClaimedLampShadow(
          element,
          isCanvasShadow || (!claim.ready && isResting) ? cast : null,
          false
        );
      }
      // This frame's speed switches at once, as a card takes off; the
      // smoothed speed holds the box-shadow until it has landed.
      state.boxed =
        !isCanvasShadow &&
        isRounded &&
        Math.max(speed, state.speed) >
          (state.boxed ? FILTERED_SHADOW_SPEED : BOXED_SHADOW_SPEED);
      if (state.boxed || isCanvasShadow) {
        state.filteredShadow = null;
      } else if (
        isLampSceneHidden() ||
        !isFilterCurrent(cast, state.filteredShadow, screenScale)
      ) {
        state.filteredShadow = cast;
      }
      const written = state.filteredShadow;
      const filter = written ? lampShadowFilter(written) : "none";
      if (state.applied !== filter) {
        state.applied = filter;
        filters.push([element, filter]);
      }
      if (!state.boxed) {
        state.boxedShadow = null;
      }
      const boxed = state.boxedShadow;
      const holdBoxed =
        boxed !== null &&
        Math.max(
          Math.abs(cast.x - boxed.x),
          Math.abs(cast.y - boxed.y),
          Math.abs(cast.blur - boxed.blur)
        ) < BOXED_SHADOW_STEP &&
        Math.abs(cast.opacity - boxed.opacity) < BOXED_OPACITY_STEP;
      if (isRounded && !holdBoxed) {
        if (state.boxed) {
          state.boxedShadow = cast;
        }
        const contact = state.boxed
          ? `${lampBoxShadow(cast)}, ${contactBoxShadow(shadow)}`
          : contactBoxShadow(shadow);
        if (state.appliedContact !== contact) {
          state.appliedContact = contact;
          contacts.push([element, contact]);
        }
      }
    }

    // Collect self-lit 3D WebGPU cards (MacBook, DeLorean, ID-1, Badge).
    for (const [element, readState] of getRegisteredDeskCasters()) {
      const caster = readState();
      if (!caster || cameraScale === 0) {
        continue;
      }
      const rect = screenBounds(element, cache);
      if (!isLampVisible(rect, casterMargin)) {
        continue;
      }
      const linear = screenLinear(element, cache);
      const scaleX = Math.hypot(linear.a, linear.b);
      const scaleY = Math.hypot(linear.c, linear.d);
      const screenScale = Math.sqrt(
        Math.abs(linear.a * linear.d - linear.b * linear.c)
      );
      if (
        !(
          element.offsetWidth &&
          element.offsetHeight &&
          scaleX > 1e-4 &&
          scaleY > 1e-4
        )
      ) {
        continue;
      }
      let motion = registeredMotion.get(element);
      if (!motion) {
        motion = {
          dragLift: 0,
          isDragged: element.closest(`[${LAMP_DRAGGING_ATTRIBUTE}]`) !== null,
          itemRoot: element.closest(".canvas-entrance-item"),
          metadataVersion,
          position: null,
          speed: 0,
        };
        registeredMotion.set(element, motion);
      } else if (motion.metadataVersion !== metadataVersion) {
        motion.itemRoot = element.closest(".canvas-entrance-item");
        motion.isDragged =
          element.closest(`[${LAMP_DRAGGING_ATTRIBUTE}]`) !== null;
        motion.metadataVersion = metadataVersion;
      }
      const { isDragged, itemRoot } = motion;
      const itemZ = readItemZIndex(itemRoot);
      const aboveDof = dofBackdrop !== null && itemZ > dofZ;
      const opacity = readCasterOpacity(element, itemRoot, cache.styles);
      if (opacity <= 0.005) {
        continue;
      }
      const insetX = (caster.insetX ?? 0) * scaleX;
      const insetY = (caster.insetY ?? 0) * scaleY;
      const halfW = Math.max(1, (element.offsetWidth * scaleX) / 2 - insetX);
      const halfH = Math.max(1, (element.offsetHeight * scaleY) / 2 - insetY);
      const restZ = caster.restZ ?? caster.topZ;
      const dragTarget = isDragged ? 28 : 0;
      const pos = {
        x: (rect.left + rect.width / 2 - cameraOrigin.left) / cameraScale,
        y: (rect.top + rect.height / 2 - cameraOrigin.top) / cameraScale,
      };
      const instantSpeed =
        !isSyncOnly && motion.position
          ? Math.hypot(pos.x - motion.position.x, pos.y - motion.position.y) /
            elapsed
          : motion.speed;
      motion.position = pos;
      motion.speed += (instantSpeed - motion.speed) * follow;
      motion.dragLift += (dragTarget - motion.dragLift) * follow;
      if (
        isDragged ||
        Math.abs(dragTarget - motion.dragLift) > 0.05 ||
        motion.speed > 0.1
      ) {
        wakeLamp();
      } else {
        motion.dragLift = dragTarget;
        motion.speed = 0;
      }
      const { dragLift } = motion;
      setLiveCasterHeight(element, caster.topZ + dragLift);
      const casterCaustic =
        parseCausticColor(caster.caustic) ??
        (caster.glass ? DEFAULT_GLASS_CAUSTIC : null);
      proxies.push({
        bottomZ: (caster.bottomZ + dragLift) * screenScale,
        causticB: casterCaustic?.[2],
        causticG: casterCaustic?.[1],
        causticR: casterCaustic?.[0],
        cosA: linear.a / scaleX,
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        depth: getShadowDepth(caster.depth ?? 1, intensity),
        element,
        extraLift: Math.max(0, caster.topZ + dragLift - restZ) * screenScale,
        glass: caster.glass ?? false,
        halfH,
        halfW,
        itemRoot,
        opacity,
        planeOwned: planeActive && caster.planeOwned && !aboveDof,
        radius: caster.radius * screenScale,
        shape: caster.shape,
        sinA: linear.b / scaleX,
        topZ: (caster.topZ + dragLift) * screenScale,
        zIndex: itemZ,
      });
    }

    setDeskProxies(proxies, camera);

    return () => {
      for (const [element, state] of removed) {
        restore(element, state);
      }
      // Set before the filters, so this frame's change already eases.
      for (const [element, willChange] of added) {
        element.style.willChange = willChange;
      }
      for (const element of retransition
        ? states.keys()
        : added.map(([caster]) => caster)) {
        element.style.transition = transition;
      }
      for (const [element, filter] of filters) {
        element.style.filter = filter;
      }
      for (const [element, contact] of contacts) {
        element.style.boxShadow = contact;
      }
      if (!hasCast && isPlaneSettled()) {
        hasCast = true;
        onCast();
      }
    };
  }, "early");

  return () => {
    observer.disconnect();
    unsubscribe();
    setDeskProxies([]);
    for (const [element, state] of states) {
      restore(element, state);
      setClaimedLampShadow(element, null, false);
    }
    states.clear();
    registeredMotion.clear();
  };
};

/**
 * Draws the room's radial dimming gradient into a fixed 512x512 backing store
 * sized large enough to cover the viewport from any lamp position, so pointer
 * motion translates the canvas on the GPU compositor with zero re-rasterization.
 */
const drawRoomCanvas = (
  canvas: HTMLCanvasElement,
  config: Pick<LampConfig, "kelvin" | "poolRadiusPx" | "roomDim">
) => {
  const size = Math.ceil(
    Math.max(window.innerWidth, window.innerHeight) * 2 +
      config.poolRadiusPx * 2
  );
  const half = size / 2;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.style.left = `${-half}px`;
  canvas.style.top = `${-half}px`;

  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  const stops = getRoomGradientStops(config);
  const center = ROOM_CANVAS_SIZE / 2;
  const radius = Math.max(0, (config.poolRadiusPx / size) * ROOM_CANVAS_SIZE);
  context.clearRect(0, 0, ROOM_CANVAS_SIZE, ROOM_CANVAS_SIZE);
  if (radius > 0) {
    const gradient = context.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      radius
    );
    for (const { color, offset } of stops) {
      gradient.addColorStop(offset, color);
    }
    context.fillStyle = gradient;
  } else {
    context.fillStyle = stops.at(-1)?.color ?? "rgba(0, 0, 0, 0)";
  }
  context.fillRect(0, 0, ROOM_CANVAS_SIZE, ROOM_CANVAS_SIZE);
};

interface DeskLampRoomProps {
  /** Called once the lamp's first shadows are written. */
  onShadowsCast?: () => void;
  /** Behind-cards host element for the unified z = 0 DeskShadowPlane canvas. */
  shadowHostRef?: RefObject<HTMLDivElement | null>;
}

/**
 * The room under the desk lamp: every caster's shadow points away from the
 * lamp, and the room dims around it so the DOM cards share the lit laptop's
 * light. A translucent layer over the desk leaves the pool under the lamp
 * untouched and darkens the rest as multiplying by the room's tone would
 * (room-gradient.ts), without repainting anything underneath.
 */
export const DeskLampRoom = ({
  onShadowsCast,
  shadowHostRef,
}: DeskLampRoomProps) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const planeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraScaleRef = useRef(1);
  const cameraOriginRef = useRef({ left: 0, top: 0 });
  const [shadowHost, setShadowHost] = useState<HTMLDivElement | null>(
    () => shadowHostRef?.current ?? null
  );
  const planeSettledRef = useRef(!(shadowHostRef?.current ?? null));
  const config = useAtomValue(lampConfigAtom);
  const lightingMode = useAtomValue(lightingModeAtom);
  const renderPass = useAtomValue(renderPassAtom);
  const renderOverlays = useAtomValue(renderOverlaysAtom);
  const onShadowsCastRef = useRef(onShadowsCast);

  useEffect(() => {
    onShadowsCastRef.current = onShadowsCast;
  }, [onShadowsCast]);

  useEffect(() => {
    setShadowHost(shadowHostRef?.current ?? null);
  }, [shadowHostRef]);

  // Sync lighting mode and `.dark` document tokens before any shadow or
  // WebGPU listener reads them on the first frame.
  useLayoutEffect(() => {
    setLightingMode(lightingMode);
    const root = document.documentElement;
    root.classList.toggle("dark", lightingMode === "nocturne");
    root.dataset.lighting = lightingMode;
  }, [lightingMode]);

  useEffect(
    () => () => {
      const root = document.documentElement;
      root.classList.remove("dark");
      root.dataset.lighting = "off";
      setLightingMode("off");
    },
    []
  );

  // The playground's Render tab: the lit surfaces read the pass from the rig,
  // and the root's attribute lets the stylesheet hide the room and grey the
  // DOM-only pictures, which have no normals or clay to show.
  useLayoutEffect(() => {
    setRenderPass(renderPass);
    const root = document.documentElement;
    if (renderPass === "final") {
      delete root.dataset.renderPass;
    } else {
      root.dataset.renderPass = renderPass;
    }
  }, [renderPass]);

  useEffect(
    () => () => {
      setRenderPass("final");
      delete document.documentElement.dataset.renderPass;
    },
    []
  );

  // The lamp's loops run outside React; they read the playground's settings
  // every frame.
  useEffect(() => {
    setLampConfig(config);
  }, [config]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const draw = () => drawRoomCanvas(canvas, config);
    draw();
    window.addEventListener("resize", draw, { passive: true });
    return () => {
      window.removeEventListener("resize", draw);
    };
  }, [config]);

  useEffect(
    () =>
      startLampShadows(
        () => onShadowsCastRef.current?.(),
        (scale, origin) => {
          cameraScaleRef.current = scale;
          cameraOriginRef.current = origin;
        },
        () => planeSettledRef.current
      ),
    []
  );

  useEffect(() => {
    const canvas = planeCanvasRef.current;
    if (!(shadowHost && canvas)) {
      planeSettledRef.current = true;
      wakeLamp();
      return;
    }
    planeSettledRef.current = false;
    return runDeskShadowPlane(
      canvas,
      () => cameraScaleRef.current,
      () => cameraOriginRef.current,
      () => {
        planeSettledRef.current = true;
        wakeLamp();
      }
    );
  }, [shadowHost]);

  // The desk fades in from the page colour when the lamp switches on; after
  // that the transition is dropped, because `--night` already eases every
  // frame and a second easing would make the desk lag the day/night slider.
  useEffect(() => {
    const { body } = document;
    const bodyStyle = {
      background: body.style.backgroundColor,
      transition: body.style.transition,
    };
    body.style.transition = `background-color ${ROOM_FADE_MS}ms`;
    const fade = requestAnimationFrame(() => {
      body.style.backgroundColor = DESK_COLOR;
    });
    const settle = window.setTimeout(() => {
      body.style.transition = bodyStyle.transition;
    }, ROOM_FADE_MS + 50);
    return () => {
      cancelAnimationFrame(fade);
      window.clearTimeout(settle);
      body.style.backgroundColor = bodyStyle.background;
      body.style.transition = bodyStyle.transition;
    };
  }, []);

  useEffect(() => {
    const element = ref.current;
    const canvas = canvasRef.current;
    if (!(element && canvas)) {
      return;
    }
    // Fade in after mount so the room dims instead of snapping dark.
    const fade = requestAnimationFrame(() => {
      element.style.opacity = "1";
    });
    let previous = "";
    let previousRoomAlpha = "";
    let previousHidden: boolean | null = null;
    const applyPosition = (x: string, y: string) => {
      canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const applyRoomVisibility = (alpha: number) => {
      const hidden = alpha <= ROOM_OVERLAY_EPSILON;
      const alphaStr = hidden ? "0" : alpha.toFixed(3);
      if (alphaStr !== previousRoomAlpha) {
        previousRoomAlpha = alphaStr;
        canvas.style.opacity = alphaStr;
      }
      if (hidden !== previousHidden) {
        previousHidden = hidden;
        const display = hidden ? "none" : "";
        canvas.style.display = display;
        element.style.display = display;
      }
    };
    const unsubscribe = subscribeLamp((lamp) => {
      const roomAlpha = Math.max(0, 1 - getNocturneMix());
      const hidden = roomAlpha <= ROOM_OVERLAY_EPSILON;
      const alphaStr = hidden ? "0" : roomAlpha.toFixed(3);
      const x = lamp.x.toFixed(1);
      const y = lamp.y.toFixed(1);
      const moved = !hidden && `${x} ${y}` !== previous;
      const alphaChanged =
        alphaStr !== previousRoomAlpha || hidden !== previousHidden;
      // The lamp eases forever toward the pointer; skip sub-pixel steps and
      // hidden Nocturne frames so a resting rig stops touching the DOM.
      if (!(moved || alphaChanged)) {
        return;
      }
      if (moved) {
        previous = `${x} ${y}`;
      }
      return () => {
        if (alphaChanged) {
          applyRoomVisibility(roomAlpha);
        }
        if (moved) {
          applyPosition(x, y);
        }
      };
    });
    const initialAlpha = Math.max(0, 1 - getNocturneMix());
    applyRoomVisibility(initialAlpha);
    if (initialAlpha > ROOM_OVERLAY_EPSILON) {
      const initial = getLampPointer();
      const initialX = initial.x.toFixed(1);
      const initialY = initial.y.toFixed(1);
      previous = `${initialX} ${initialY}`;
      applyPosition(initialX, initialY);
    }
    return () => {
      cancelAnimationFrame(fade);
      unsubscribe();
    };
  }, []);

  return (
    <>
      {shadowHost
        ? createPortal(
            <canvas
              className="pointer-events-none absolute inset-0 h-full w-full"
              data-glass-skip=""
              ref={planeCanvasRef}
            />,
            shadowHost
          )
        : null}
      {/* Liquid Glass leaves the room out of the page it bends: copied into
          its 2D snapshot, this canvas came out solid white and hid
          everything behind the glass. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 overflow-hidden opacity-0 transition-opacity"
        data-glass-skip=""
        data-lamp-room=""
        ref={ref}
        style={{ transitionDuration: `${ROOM_FADE_MS}ms` }}
      >
        <canvas
          className="absolute"
          height={ROOM_CANVAS_SIZE}
          ref={canvasRef}
          style={{ willChange: "transform" }}
          width={ROOM_CANVAS_SIZE}
        />
      </div>
      {hasRenderOverlay(renderOverlays) ? (
        <RenderOverlay overlays={renderOverlays} />
      ) : null}
    </>
  );
};
