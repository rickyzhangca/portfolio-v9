import type {
  MossGlassLens,
  MossMeadowRipple,
  MossRenderFrameState,
} from "./moss-renderer-types";
import type { MossWorldRefs } from "./moss-world-refs";

export const measureGlassLenses = (refs: MossWorldRefs) => {
  if (
    refs.transitionPhaseRef.current !== "open" &&
    refs.glassLensesRef.current[1] !== null
  ) {
    return;
  }
  const el = refs.backButtonRef.current;
  let lens: MossGlassLens | null = null;
  if (el) {
    const rect = el.getBoundingClientRect();
    if (!(rect.width <= 1 || rect.height <= 1)) {
      lens = {
        bevelWidth: 22,
        cornerRadius: 28,
        height: rect.height,
        refractStrength: 28,
        width: rect.width,
        x: rect.left,
        y: rect.top,
      };
    }
  }
  refs.glassLensesRef.current = [null, lens];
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
  const [hudLens, rawBackLens] = refs.glassLensesRef.current;
  let backLens = rawBackLens;
  if (rawBackLens && isFlightLensLive) {
    const nextW = rawBackLens.width * flightLens.scale;
    const nextH = rawBackLens.height * flightLens.scale;
    const cx = rawBackLens.x + rawBackLens.width / 2;
    const cy = rawBackLens.y + rawBackLens.height / 2 + flightLens.dy;
    backLens = {
      ...rawBackLens,
      bevelWidth: (rawBackLens.bevelWidth ?? 22) * flightLens.scale,
      cornerRadius: Math.max(nextW, nextH) / 2,
      height: nextH,
      refractStrength: (rawBackLens.refractStrength ?? 28) * flightLens.scale,
      width: nextW,
      x: cx - nextW / 2,
      y: cy - nextH / 2,
    };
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
