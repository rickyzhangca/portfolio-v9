import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { deskLampAtom } from "@/context/atoms";
import { wakeLamp } from "./desk-lamp";
import { getLiveCasterHeight } from "./desk-proxies";
import { LAMP_LIFT, LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";
import {
  between,
  COVERED_PROMINENCE,
  CURL_REFERENCE_SIZE,
  MIN_CURL_SCALE,
  PAPER_STOCKS,
  type PaperLightingProps,
  pickCorner,
  RELIEF,
  SHADOW_MARGIN,
} from "./lit-paper-stock";
import { runLitSurface } from "./lit-surface";
import { runNearDeskSurface } from "./near-desk-surface";
import { startLazily } from "./start-lazily";

/**
 * Lights a paper's grain and curl under the desk lamp with WebGPU. The canvas
 * covers its parent, the paper and its text, so the shading lands on the ink
 * as well; the parent is an isolated group so the shadow canvas can sit
 * behind the paper.
 */
const LitPaper = ({
  castsShadow = false,
  covered = false,
  hidden = false,
  kind,
  radius,
}: PaperLightingProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coveredRef = useRef(covered);
  const glossRef = useRef<HTMLCanvasElement | null>(null);
  const shadowRef = useRef<HTMLCanvasElement | null>(null);
  const [isGlossReady, setGlossReady] = useState(false);
  const stock = PAPER_STOCKS[kind];
  const isPhotoOnly = !stock.shade && stock.gloss > 0;
  // Tucked coated prints keep their 2D shadow sprite but skip the WebGPU
  // gloss canvas until the folder opens.
  const shouldMountSurface = !(isPhotoOnly && covered);

  useEffect(() => {
    coveredRef.current = covered;
    wakeLamp();
  }, [covered]);

  useEffect(() => {
    if (!shouldMountSurface) {
      setGlossReady(false);
      return;
    }
    const canvas = canvasRef.current;
    const gloss = glossRef.current;
    const element = (canvas ?? gloss)?.parentElement;
    if (!element) {
      return;
    }
    // Each sheet lies a little differently.
    const seed = { x: between(0, 400), y: between(0, 400) };
    const corner = pickCorner(Math.random());
    const curlShare = between(...stock.curlShare);
    const curlScale = Math.min(
      1,
      Math.max(
        MIN_CURL_SCALE,
        Math.min(element.offsetWidth, element.offsetHeight) /
          CURL_REFERENCE_SIZE
      )
    );
    const curlLift = between(...stock.curlLift) * curlScale;

    const runSurface = element.closest("[data-card-stack-id]")
      ? runNearDeskSurface
      : runLitSurface;
    const readReceiverHeight = () => {
      const caster =
        element.closest<HTMLElement>(`[${LAMP_SHADOW_ATTRIBUTE}]`) ??
        element.querySelector<HTMLElement>(
          `:scope > [${LAMP_SHADOW_ATTRIBUTE}]`
        );
      const base = caster
        ? (Number(caster.getAttribute(LAMP_SHADOW_ATTRIBUTE)) || 0) + 0.8
        : LAMP_LIFT.card + 0.8;
      return getLiveCasterHeight(caster, base);
    };

    return runSurface({
      attach: async (signal) => {
        const { attachPaper } = await import("./paper-renderer");
        return attachPaper(canvas, gloss, signal);
      },
      canvases: (stock.shade ? 1 : 0) + (stock.gloss > 0 ? 1 : 0),
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) =>
        surface.render({
          curl: curlLift,
          curlCorner: { x: corner.x * width, y: corner.y * height },
          curlRadius:
            curlShare *
            (stock.curl === "foot" ? height : Math.min(width, height)),
          gloss: stock.gloss,
          height,
          intensity,
          kind: stock.curl === "foot" ? "sticky" : "sheet",
          light,
          margin: SHADOW_MARGIN,
          pixelHeight: Math.round((height + SHADOW_MARGIN * 2) * pixelScale),
          pixelWidth: Math.round((width + SHADOW_MARGIN * 2) * pixelScale),
          radius,
          receiverZ: readReceiverHeight(),
          relief: RELIEF,
          rig,
          seed,
          shadows,
          texture: stock.texture,
          width,
        }),
      element,
      holdsEntrance: stock.shade,
      label: "Paper lighting",
      // Grain, curl and photo gloss are soft overlays while DOM text and
      // images stay native resolution; capping at 1x avoids Retina overdraw.
      maxPixelScale: 1,
      motionScale: 0.5,
      onReady: () => {
        if (isPhotoOnly) {
          setGlossReady(true);
        }
      },
      overhang: SHADOW_MARGIN,
      prominence: () => (coveredRef.current ? COVERED_PROMINENCE : 1),
      receiverHeight: readReceiverHeight,
      warmOffscreen: stock.shade,
    });
  }, [isPhotoOnly, radius, shouldMountSurface, stock]);

  // A covered print relights only once the folder opens, but its shadow,
  // which shows past the cover, keeps following the lamp.
  const isShadowDrawn = castsShadow && !hidden;
  useEffect(() => {
    const canvas = shadowRef.current;
    const caster = canvas?.parentElement?.querySelector<HTMLElement>(
      `:scope > [${LAMP_SHADOW_ATTRIBUTE}]`
    );
    if (!(isShadowDrawn && canvas && caster)) {
      return;
    }
    return startLazily(
      () => import("./lit-sprite"),
      ({ runLampSprite }) =>
        runLampSprite({ canvas, caster, inside: false, outline: { radius } }),
      "Lamp shadow"
    );
  }, [isShadowDrawn, radius]);

  // Shaded paper is transparent until its first GPU draw; showing that
  // canvas from mount avoids replaying the reader-return fade on first sight.
  const visible = (stock.shade || isGlossReady) && !hidden;
  const style = {
    height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
    left: -SHADOW_MARGIN,
    opacity: visible ? 1 : 0,
    top: -SHADOW_MARGIN,
    // Vanish at once when the paper starts to move; return after it lands.
    transition: visible ? "opacity 0.3s ease-out 0.35s" : "none",
    width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
  };
  return (
    <>
      {castsShadow ? (
        // Behind the caster in the parent's isolated group.
        <canvas
          className="pointer-events-none absolute top-0 left-0 -z-10 opacity-0 will-change-[transform,opacity]"
          ref={shadowRef}
        />
      ) : null}
      {stock.shade ? (
        <canvas
          className="pointer-events-none absolute z-10"
          ref={canvasRef}
          style={style}
        />
      ) : null}
      {stock.gloss > 0 && shouldMountSurface ? (
        <canvas
          className="pointer-events-none absolute z-10"
          ref={glossRef}
          style={style}
        />
      ) : null}
    </>
  );
};

/** Paper grain and curl, drawn only while the desk lamp is on. */
export const PaperLighting = (props: PaperLightingProps) => {
  const isLampOn = useAtomValue(deskLampAtom);
  return isLampOn ? <LitPaper {...props} /> : null;
};
