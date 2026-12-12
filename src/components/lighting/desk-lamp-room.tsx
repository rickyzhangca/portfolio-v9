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
import { hasRenderOverlay } from "@/lib/render-pass";
import {
  setLampConfig,
  setLightingMode,
  setRenderPass,
  wakeLamp,
} from "./desk-lamp";
import { drawRoomCanvas, ROOM_CANVAS_SIZE } from "./desk-lamp-room-gradient";
import { useRoomPosition } from "./desk-lamp-room-position";
import { startLampShadows } from "./desk-lamp-shadows";
import { runDeskShadowPlane } from "./desk-shadow-plane";
import { RenderOverlay } from "./render-overlay";

const ROOM_FADE_MS = 700;
const DESK_COLOR =
  "color-mix(in oklab, #fff, #080a0e calc(var(--night) * 100%))";

interface DeskLampRoomProps {
  onShadowsCast?: () => void;
  shadowHostRef?: RefObject<HTMLDivElement | null>;
}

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

  useRoomPosition(ref, canvasRef);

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
