import { useEffect, useRef } from "react";
import screenFontUrl from "@/assets/fonts/matrix-sans/MatrixSansRaster-Regular.woff2?url";
import {
  easeToward,
  getLedLevel,
  ID1_LED_BLIP_SETTLE_MS,
  ID1_LED_FLASH_SETTLE_MS,
  ID1_PADDLE_ORDER,
  ID1_RADIUS,
  ID1_THICKNESS,
  ID1_TRAVEL,
  type Id1Control,
} from "@/lib/id1";
import { wakeLamp } from "./desk-lamp";
import { isDeskShadowPlaneReady, registerDeskCaster } from "./desk-proxies";
import { runLitSurface } from "./lit-surface";

interface LitId1Props {
  /** The control under the pointer or keyboard focus. */
  active: Id1Control | null;
  /** Bumped each time hover/focus enters a control; fires a telemetry LED blip. */
  blip: number;
  /** Bumped on every copy and control click; each fires a full LED flash. */
  flash: number;
  onReady: () => void;
  /** The control held down, kept for at least a short press. */
  pressed: Id1Control | null;
}

/** Room around the unit for its shadow, in local px. */
const SHADOW_MARGIN = 96;
/** How quickly the paddles, mail cap and copy button follow, per second. */
const TRAVEL_RATE = 40;
/** How quickly the display brightens, per second. */
const GLOW_RATE = 18;

/**
 * The display's face: Matrix Sans Raster (OFL, alongside the file), dot
 * matrix glyphs drawn as the lines a CRT's beam traces. Self-hosted and
 * loaded with the lamp, so the first view never fetches it.
 */
const SCREEN_FONT_FAMILY = "Matrix Sans Raster";
let isScreenFontAdded = false;

const loadScreenFont = () => {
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

const isCopyControl = (control: Id1Control | null) =>
  control === "copy" || control === "screen";

/**
 * Draws ID-1 with WebGPU in true 90° top-down plan view, relighting the
 * unit `tools/blender/id1-bake.py` models and renders in Cycles on a strict
 * 11px modular grid: cool-silver CNC bead-blasted aluminium with a crisp
 * 2.2px 45° perimeter bevel, a 1.4px diamond-cut display chamfer cradling
 * curved 2.5D cover glass over a recessed OLED die, a flush 8.5px telemetry
 * LED diffuser that blips on each hover/focus entry and flashes on click, a
 * 22px concave copy button, a proud TX-6 circular CNC aluminium mail
 * button, and three bottom-flush hinged paddles. Geometry comes from
 * `src/lib/id1.ts`, and once every motion and LED decay lands on exact rest
 * the surface stops asking for frames.
 */
export const LitId1 = ({
  active,
  blip,
  flash,
  onReady,
  pressed,
}: LitId1Props) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onReadyRef = useRef(onReady);
  const activeRef = useRef(active);
  const pressedRef = useRef(pressed);
  const blipAtRef = useRef<number | null>(null);
  const lastBlipRef = useRef(blip);
  const flashAtRef = useRef<number | null>(null);
  const lastFlashRef = useRef(flash);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    activeRef.current = active;
    pressedRef.current = pressed;
    wakeLamp();
  }, [active, pressed]);

  useEffect(() => {
    if (blip === lastBlipRef.current) {
      return;
    }
    lastBlipRef.current = blip;
    blipAtRef.current = performance.now();
    wakeLamp();
  }, [blip]);

  useEffect(() => {
    // The count a remount starts with is not a new flash.
    if (flash === lastFlashRef.current) {
      return;
    }
    lastFlashRef.current = flash;
    flashAtRef.current = performance.now();
    wakeLamp();
  }, [flash]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }
    const legends = [
      ...element.querySelectorAll<HTMLElement>("[data-id1-legend]"),
    ];
    const copyIcon = element.querySelector<HTMLElement>("[data-id1-copy-icon]");
    const mailIcon = element.querySelector<HTMLElement>("[data-id1-mail-icon]");
    loadScreenFont();

    const drops: [number, number, number] = [0, 0, 0];
    const legendOffsets = ["", "", ""];
    let copyIconOffset = "";
    let mailIconOffset = "";
    let copyDip = 0;
    let mailDip = 0;
    let glow = 0;
    let led = 0;

    const unregisterCaster = registerDeskCaster(element, () => ({
      bottomZ: 0,
      depth: 1,
      planeOwned: true,
      radius: ID1_RADIUS,
      restZ: ID1_THICKNESS,
      shape: "box",
      topZ: ID1_THICKNESS,
    }));

    const stop = runLitSurface({
      attach: async (signal) => {
        const { attachId1 } = await import("./id1-renderer");
        return attachId1(canvas, signal);
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) =>
        surface.render({
          copyDip,
          drawDeskShadow: !isDeskShadowPlaneReady(),
          drops,
          glow,
          height,
          intensity,
          led,
          light,
          mailDip,
          margin: SHADOW_MARGIN,
          pixelHeight: Math.round((height + SHADOW_MARGIN * 2) * pixelScale),
          pixelWidth: Math.round((width + SHADOW_MARGIN * 2) * pixelScale),
          rig,
          shadows,
          width,
        }),
      element,
      label: "ID-1 lighting",
      onReady: () => onReadyRef.current(),
      overhang: SHADOW_MARGIN,
      receiverHeight: ID1_THICKNESS,
      step: (elapsed) => {
        const { current } = activeRef;
        const { current: held } = pressedRef;
        for (const [index, paddle] of ID1_PADDLE_ORDER.entries()) {
          let target = 0;
          if (held === paddle) {
            target = ID1_TRAVEL.paddlePressed;
          } else if (current === paddle) {
            target = ID1_TRAVEL.paddleHover;
          }
          const drop = easeToward(
            drops[index] ?? 0,
            target,
            TRAVEL_RATE,
            elapsed
          );
          drops[index] = drop;
          // Subtle physical depression of the legend as the paddle tilts in plan view.
          const offset = `0 ${(drop * 0.35).toFixed(2)}px`;
          const legend = legends[index];
          if (legend && offset !== legendOffsets[index]) {
            legendOffsets[index] = offset;
            legend.style.translate = offset;
          }
        }
        let mailTarget = 0;
        if (held === "mail") {
          mailTarget = ID1_TRAVEL.mailPressed;
        } else if (current === "mail") {
          mailTarget = ID1_TRAVEL.mailHover;
        }
        mailDip = easeToward(mailDip, mailTarget, TRAVEL_RATE, elapsed);
        if (mailIcon) {
          const nextMailOffset = `0 ${(mailDip * 0.25).toFixed(2)}px`;
          if (nextMailOffset !== mailIconOffset) {
            mailIconOffset = nextMailOffset;
            mailIcon.style.translate = nextMailOffset;
          }
        }
        let copyTarget = 0;
        if (isCopyControl(held)) {
          copyTarget = ID1_TRAVEL.copyPressed;
        } else if (isCopyControl(current)) {
          copyTarget = ID1_TRAVEL.copyHover;
        }
        copyDip = easeToward(copyDip, copyTarget, TRAVEL_RATE, elapsed);
        if (copyIcon) {
          const nextCopyOffset = `0 ${(copyDip * 0.25).toFixed(2)}px`;
          if (nextCopyOffset !== copyIconOffset) {
            copyIconOffset = nextCopyOffset;
            copyIcon.style.translate = nextCopyOffset;
          }
        }
        glow = easeToward(
          glow,
          current === "screen" ? 1 : 0,
          GLOW_RATE,
          elapsed
        );
        const now = performance.now();
        const blipAt = blipAtRef.current;
        const flashAt = flashAtRef.current;
        const sinceBlip = blipAt === null ? null : now - blipAt;
        const sinceFlash = flashAt === null ? null : now - flashAt;
        led = getLedLevel(current !== null, sinceBlip, sinceFlash);
        if (sinceBlip !== null && sinceBlip >= ID1_LED_BLIP_SETTLE_MS) {
          blipAtRef.current = null;
        }
        if (sinceFlash !== null && sinceFlash >= ID1_LED_FLASH_SETTLE_MS) {
          flashAtRef.current = null;
        }
        return [
          ...drops,
          mailDip,
          copyDip,
          glow,
          led,
          isDeskShadowPlaneReady() ? 1 : 0,
        ];
      },
    });

    return () => {
      unregisterCaster();
      stop();
      for (const legend of legends) {
        legend.style.translate = "";
      }
      if (copyIcon) {
        copyIcon.style.translate = "";
      }
      if (mailIcon) {
        mailIcon.style.translate = "";
      }
    };
  }, []);

  return (
    <canvas
      className="pointer-events-none absolute"
      ref={canvasRef}
      style={{
        height: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
        left: -SHADOW_MARGIN,
        top: -SHADOW_MARGIN,
        width: `calc(100% + ${SHADOW_MARGIN * 2}px)`,
      }}
    />
  );
};
