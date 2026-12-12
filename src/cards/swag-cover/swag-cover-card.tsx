import { useAtomValue } from "jotai";
import { memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SwagCoverCardContent } from "@/cards/registry";
import { holdFolderReadiness } from "@/components/lighting/folder-readiness";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { deskLampAtom } from "@/context/atoms";
import {
  BAG_HEIGHT,
  BAG_RADIUS,
  BAG_TITLE_SIZE,
  BAG_WIDTH,
} from "@/lib/swag-bag";
import { tw } from "@/lib/utils";
import { FallbackBag } from "./swag-cover-card-fallback";
import { SwagBagContext } from "./swag-bag-context";
import type { SwagBagController } from "./swag-bag-controller";

interface SwagCoverCardProps {
  content: SwagCoverCardContent;
}

/** The first view waits this long at most for the bag's first frame. */
const READY_TIMEOUT_MS = 1500;
const TITLE_FONT = `700 ${BAG_TITLE_SIZE}px Allo`;

const loadController = () => import("./swag-bag-controller");

const SwagCoverCardComponent = ({ content }: SwagCoverCardProps) => {
  const { backCanvas, isExpanded, isPeeking, swags } =
    useContext(SwagBagContext);
  const isLampOn = useAtomValue(deskLampAtom);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<SwagBagController | null>(null);
  const [status, setStatus] = useState<"lost" | "pending" | "ready">("pending");
  // Only whitelisted, text-free stickers may show through the window.
  const srcs = useMemo(
    () => swags.filter((swag) => swag.isTextFree).map((swag) => swag.src),
    [swags]
  );
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;
  const isLampOnRef = useRef(isLampOn);
  isLampOnRef.current = isLampOn;
  const backCanvasRef = useRef(backCanvas);
  backCanvasRef.current = backCanvas;

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!(canvas && root)) {
      return;
    }
    let active = true;
    let controller: SwagBagController | null = null;
    const releaseReadiness = holdFolderReadiness();
    const timeout = window.setTimeout(releaseReadiness, READY_TIMEOUT_MS);
    const fontsReady = document.fonts
      ? Promise.race([
          document.fonts.load(TITLE_FONT),
          new Promise((resolve) => window.setTimeout(resolve, 800)),
        ])
      : Promise.resolve();

    Promise.all([loadController(), fontsReady])
      .then(([{ startSwagBag }]) =>
        startSwagBag({
          canvas,
          isOpen: isExpandedRef.current,
          onLost: () => {
            if (active) {
              setStatus("lost");
            }
          },
          onReady: () => {
            releaseReadiness();
            if (active) {
              setStatus("ready");
            }
          },
          print: { title: content.content },
          root,
          srcs,
        })
      )
      .then((started) => {
        if (!active) {
          started.destroy();
          return;
        }
        controller = started;
        controllerRef.current = started;
        started.setLamp(isLampOnRef.current);
        started.setBackCanvas(backCanvasRef.current);
      })
      .catch(() => {
        // No WebGL2 (or a sticker failed to decode): keep the plain bag.
        releaseReadiness();
        if (active) {
          setStatus("lost");
        }
      });

    return () => {
      active = false;
      window.clearTimeout(timeout);
      releaseReadiness();
      controller?.destroy();
      controllerRef.current = null;
    };
  }, [content.content, srcs]);

  useEffect(() => {
    controllerRef.current?.setOpen(isExpanded);
  }, [isExpanded]);

  useEffect(() => {
    controllerRef.current?.setLamp(isLampOn);
  }, [isLampOn]);

  useEffect(() => {
    controllerRef.current?.setBackCanvas(backCanvas);
  }, [backCanvas]);

  useEffect(() => {
    controllerRef.current?.setPeek(isPeeking && !isExpanded);
  }, [isExpanded, isPeeking]);

  const isLit = status === "ready";

  return (
    <div
      className="relative h-full w-full"
      data-lamp-contact={isLampOn ? "" : undefined}
      data-lamp-shadow={isLampOn ? LAMP_LIFT.bag : undefined}
      data-swag-bag={status}
      ref={rootRef}
      style={{ borderRadius: BAG_RADIUS }}
    >
      {isLampOn ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 shadow-[0_0.5px_1px_rgba(20,16,10,0.22),0_6px_14px_-4px_rgba(20,16,10,0.28)]"
          style={{ borderRadius: BAG_RADIUS }}
        />
      )}
      <span className="sr-only">{content.content}</span>
      <div
        className={tw("absolute inset-0", isLit && "opacity-0")}
        data-snapshot-hidden={isLit ? "" : undefined}
      >
        <FallbackBag srcs={srcs} title={content.content} />
      </div>
      <canvas
        aria-hidden
        className={tw(
          "pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300",
          isLit ? "opacity-100" : "opacity-0"
        )}
        height={BAG_HEIGHT}
        ref={canvasRef}
        width={BAG_WIDTH}
      />
    </div>
  );
};

export const SwagCoverCard = memo(SwagCoverCardComponent);
