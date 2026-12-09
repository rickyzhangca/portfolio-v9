import { useAtomValue } from "jotai";
import { memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SwagCoverCardContent } from "@/cards/registry";
import { holdFolderReadiness } from "@/components/lighting/folder-readiness";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { deskLampAtom } from "@/context/atoms";
import {
  BAG_HEIGHT,
  BAG_RADIUS,
  BAG_TITLE_BASELINE,
  BAG_TITLE_SIZE,
  BAG_WIDTH,
  BAG_WINDOW,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_Y,
  getBagPileSlots,
} from "@/lib/swag-bag";
import { tw } from "@/lib/utils";
import { SwagBagContext } from "./swag-bag-context";
import type { SwagBagController } from "./swag-bag-controller";

interface SwagCoverCardProps {
  content: SwagCoverCardContent;
}

/** The first view waits this long at most for the bag's first frame. */
const READY_TIMEOUT_MS = 1500;
const TITLE_FONT = `700 ${BAG_TITLE_SIZE}px Inter`;

const loadController = () => import("./swag-bag-controller");

/**
 * The plain bag, for browsers without WebGL2 and until the lit one has drawn
 * its first frame: satin silver, the zip, the title and the window showing
 * the top of the pile.
 */
const FallbackBag = ({
  srcs,
  title,
}: {
  srcs: readonly string[];
  title: string;
}) => {
  const slots = getBagPileSlots(srcs.length);
  return (
    <div
      aria-hidden
      className="absolute inset-0 overflow-hidden bg-[linear-gradient(165deg,#dfe0e2,#c9cbce_35%,#d8d9dc_60%,#bfc1c5)] brightness-[calc(1_-_0.55*var(--night))]"
      style={{ borderRadius: BAG_RADIUS }}
    >
      <div
        className="absolute inset-x-0 bg-black/5"
        style={{
          height: BAG_ZIP_GAP + 2 * BAG_ZIP_BAND,
          top: BAG_ZIP_Y - BAG_ZIP_BAND,
        }}
      />
      {[BAG_ZIP_Y, BAG_ZIP_Y + BAG_ZIP_GAP].map((top) => (
        <div
          className="absolute inset-x-0 h-[1.5px] bg-black/12 shadow-[0_1px_0_rgb(255_255_255/0.5)]"
          key={top}
          style={{ top: top - 1 }}
        />
      ))}
      <div
        className="absolute overflow-hidden bg-[#3c3e42]"
        style={{
          borderRadius: BAG_WINDOW.radius,
          height: BAG_WINDOW.height,
          left: BAG_WINDOW.x,
          top: BAG_WINDOW.y,
          width: BAG_WINDOW.width,
        }}
      >
        {srcs.map((src, index) => {
          const slot = slots[index];
          if (!slot) {
            return null;
          }
          return (
            <img
              alt=""
              className="absolute w-auto max-w-none -translate-1/2 drop-shadow-[0.5px_1px_1.5px_rgb(0_0_0/0.3)]"
              decoding="async"
              height={slot.height}
              key={src}
              src={src}
              style={{
                height: slot.height,
                left: slot.x - BAG_WINDOW.x,
                rotate: `${slot.angle}deg`,
                top: slot.y - BAG_WINDOW.y,
              }}
              width={slot.height}
            />
          );
        })}
        <div className="absolute inset-0 bg-[linear-gradient(150deg,rgb(255_255_255/0.28),transparent_40%,rgb(255_255_255/0.1)_70%,transparent)]" />
      </div>
      <p
        className="absolute leading-none font-bold tracking-[-0.35px] whitespace-nowrap text-[#121212]"
        style={{
          fontSize: BAG_TITLE_SIZE,
          left: BAG_WINDOW.x,
          // Line box top, from the canvas's alphabetic baseline.
          top: BAG_TITLE_BASELINE - BAG_TITLE_SIZE * 0.86,
        }}
      >
        {title}
      </p>
    </div>
  );
};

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
