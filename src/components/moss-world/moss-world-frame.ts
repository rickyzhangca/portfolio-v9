import { getFlightLens } from "./moss-flight-lens";
import type {
  MossGlassLens,
  MossMeadowRipple,
  MossRenderFrameState,
} from "./moss-renderer-types";
import type { MossWorldRefs } from "./moss-world-refs";

const measureLens = (
  el: HTMLElement | null,
  bevelWidth: number,
  refractStrength: number
): MossGlassLens | null => {
  if (!el) {
    return null;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return null;
  }
  return {
    bevelWidth,
    cornerRadius: Number.parseFloat(getComputedStyle(el).borderRadius) || 0,
    height: rect.height,
    refractStrength,
    width: rect.width,
    x: rect.left,
    y: rect.top,
  };
};

/** Lens 0 is the dock's frosted glass, lens 1 the Close button's clear one. */
export const measureGlassLenses = (refs: MossWorldRefs) => {
  if (
    refs.transitionPhaseRef.current !== "open" &&
    refs.glassLensesRef.current[1] !== null
  ) {
    return;
  }
  // Close bends as the dock does: a 22px bevel on a 28px radius curved the
  // whole disc, smearing its edge into ripples and swelling it.
  const back = measureLens(refs.backButtonRef.current, 12, 14);
  refs.glassLensesRef.current = [
    measureLens(refs.dockRef.current, 12, 14),
    back && { ...back, cornerRadius: 28 },
  ];
};

export const getMossFrameState = (
  refs: MossWorldRefs,
  includeLenses = refs.deskHiddenRef.current
): MossRenderFrameState => {
  const brush = refs.pointerBrushRef.current;
  const now = performance.now();
  const brushLive = brush.active && now - brush.lastMoveAtMs < 140;
  const rawRipple = refs.meadowRippleRef.current;
  let ripple: MossMeadowRipple | null = null;
  if (rawRipple) {
    const ageSeconds = Math.max(
      0,
      refs.timeSecondsRef.current - rawRipple.startedAtSec
    );
    if (ageSeconds < 2.8) {
      ripple = {
        ageSeconds,
        strength: rawRipple.strength,
        x: rawRipple.x,
        y: rawRipple.y,
      };
    } else {
      refs.meadowRippleRef.current = null;
    }
  }
  const tr = refs.transitionStateRef.current;
  const flightLens = refs.flightBackLensRef.current;
  const isFlightLensLive =
    refs.transitionPhaseRef.current !== "open" &&
    flightLens.visible &&
    tr.skyProgress > 0.62;
  const allowLenses =
    (includeLenses && tr.skyProgress > 0.96) || isFlightLensLive;
  const [rawDockLens, rawBackLens] = refs.glassLensesRef.current;
  // In flight the dock's and Close's glass follow the row they share.
  let hudLens = refs.transitionPhaseRef.current === "open" ? rawDockLens : null;
  if (rawDockLens && isFlightLensLive) {
    hudLens = getFlightLens(rawDockLens, flightLens);
  }
  let backLens = rawBackLens;
  if (rawBackLens && isFlightLensLive) {
    backLens = getFlightLens(rawBackLens, flightLens);
  } else if (rawBackLens) {
    const hover = refs.backHoverCurRef.current;
    const press = refs.backPressCurRef.current;
    const swell = hover * 5 - press * 4.5;
    if (Math.abs(swell) > 0.01 || hover > 0.005 || press > 0.005) {
      const nextW = rawBackLens.width + swell;
      const nextH = rawBackLens.height + swell;
      backLens = {
        ...rawBackLens,
        bevelWidth: (rawBackLens.bevelWidth ?? 22) + hover * 2,
        cornerRadius: Math.max(nextW, nextH) / 2,
        glow: Math.min(1, Math.max(0, hover * 0.55 + press * 0.45)),
        height: nextH,
        refractStrength: (rawBackLens.refractStrength ?? 28) + hover * 4,
        width: nextW,
        x: rawBackLens.x - swell / 2,
        y: rawBackLens.y - swell / 2,
      };
    }
  }
  return {
    camera: refs.currentCameraRef.current,
    dtSeconds: refs.lastDtRef.current,
    flying: refs.transitionPhaseRef.current !== "open",
    glassLenses: allowLenses ? [hudLens, backLens] : [null, null],
    night: refs.nightRef.current,
    pointerActive: brushLive,
    pointerVelWorldX: brushLive ? brush.velX : 0,
    pointerVelWorldY: brushLive ? brush.velY : 0,
    pointerWorldX: brush.worldX,
    pointerWorldY: brush.worldY,
    pointerX: refs.pointerCurrentRef.current.x,
    pointerY: refs.pointerCurrentRef.current.y,
    renderMode: refs.renderModeRef.current,
    ripple,
    slideDir: refs.slideDirRef.current,
    slideMix: refs.slideMixRef.current,
    timeSeconds: refs.timeSecondsRef.current,
    transition: tr,
  };
};
