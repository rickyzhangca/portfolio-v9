import { ArrowUpRightIcon, XIcon } from "@phosphor-icons/react";
import {
  AnimatePresence,
  type MotionValue,
  motion,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import {
  type CSSProperties,
  memo,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { FunProjectItem } from "@/cards/registry";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassCard } from "@/components/liquid-glass/glass-card";
import { getViewerLayout } from "@/lib/slide-layout";
import {
  ENVELOPE_SIZE,
  SLIDE_SIZE,
  SV1_DEFAULT_SETTINGS,
  SV1_RADIUS,
  SV1_SCREEN,
  SV1_SIZE,
  type Sv1Settings,
} from "@/lib/sv1";
import { tw } from "@/lib/utils";
import {
  EnvelopeBack,
  EnvelopeFront,
  SLIDE_IN_ENVELOPE_ORIGIN,
  SlideMount,
} from "./slide-parts";
import { type DeskFrame, type PoseValues, Sv1Director } from "./sv1-director";
import { getBacklightTint, Sv1Device } from "./sv1-device";

/** Wheel travel (px) that steps one slide, and the rest between steps. */
const WHEEL_STEP = 36;
const WHEEL_REST_MS = 420;

const STATUS_CLASS: Record<string, string> = {
  Active:
    "bg-green-500/12 text-[color-mix(in_oklab,var(--color-green-700),var(--color-emerald-300)_var(--night-ink-amount))]",
  Archived:
    "bg-gray-500/12 text-[color-mix(in_oklab,var(--color-gray-700),var(--color-slate-300)_var(--night-ink-amount))]",
  Maintaining:
    "bg-blue-500/12 text-[color-mix(in_oklab,var(--color-blue-700),var(--color-sky-300)_var(--night-ink-amount))]",
};

const COUNT_FORMAT = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1,
  notation: "compact",
});

const getLinkLabel = (link: NonNullable<FunProjectItem["link"]>) => {
  switch (link.type) {
    case "Figma":
      return "Open in Figma";
    case "GitHub":
      return "View on GitHub";
    default:
      return "Visit site";
  }
};

const poseStyle = (
  values: PoseValues,
  width: number,
  height: number
): CSSProperties =>
  ({
    height,
    left: -width / 2,
    rotate: values.rotate,
    scale: values.scale,
    top: -height / 2,
    width,
    x: values.x,
    y: values.y,
  }) as unknown as CSSProperties;

interface ViewerEnvelopeProps {
  attached: boolean;
  index: number;
  item: FunProjectItem;
  onSelect: (index: number) => void;
  pull: MotionValue<number>;
  raised: boolean;
  values: PoseValues;
  zIndex: number;
}

const ViewerEnvelope = memo(
  ({
    attached,
    index,
    item,
    onSelect,
    pull,
    raised,
    values,
    zIndex,
  }: ViewerEnvelopeProps) => {
    const handleClick = useCallback(() => onSelect(index), [index, onSelect]);
    return (
      <motion.button
        aria-label={`Insert ${item.title}`}
        className="pointer-events-auto absolute cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#ff5a1f]/60"
        data-no-collapse
        data-sv1-viewer-envelope={index}
        onClick={handleClick}
        style={{
          ...poseStyle(values, ENVELOPE_SIZE.width, ENVELOPE_SIZE.height),
          filter: "drop-shadow(0 1px 1.5px rgba(0,0,0,0.18))",
          zIndex: raised ? 200 + zIndex : zIndex,
        }}
        type="button"
      >
        <EnvelopeBack />
        {attached ? (
          <motion.div
            className="absolute"
            style={{
              left: SLIDE_IN_ENVELOPE_ORIGIN.x,
              top: SLIDE_IN_ENVELOPE_ORIGIN.y,
              y: pull,
            }}
          >
            <SlideMount className="relative" index={index} item={item} />
          </motion.div>
        ) : null}
        <EnvelopeFront logo={item.logo} />
      </motion.button>
    );
  }
);
ViewerEnvelope.displayName = "ViewerEnvelope";

const FreeSlide = memo(
  ({
    index,
    item,
    values,
  }: {
    index: number;
    item: FunProjectItem;
    values: PoseValues;
  }) => (
    <motion.div
      className="absolute"
      data-sv1-free-slide={index}
      style={{
        ...poseStyle(values, SLIDE_SIZE, SLIDE_SIZE),
        filter: "drop-shadow(0 1.5px 2px rgba(0,0,0,0.22))",
      }}
    >
      <SlideMount className="relative" index={index} item={item} />
    </motion.div>
  )
);
FreeSlide.displayName = "FreeSlide";

const ProjectCard = ({
  index,
  item,
  total,
}: {
  index: number;
  item: FunProjectItem;
  total: number;
}) => (
  <GlassCard
    className="flex w-[min(34rem,calc(100vw-2rem))] flex-col gap-3 rounded-[28px] px-6 pt-5 pb-5"
    data-sv1-card={index}
  >
    <div className="flex items-center gap-2.5">
      <h2 className="text-lg leading-tight font-semibold">{item.title}</h2>
      <span
        className={tw(
          "rounded-full px-2 py-0.5 text-xs font-medium",
          STATUS_CLASS[item.status]
        )}
      >
        {item.status}
      </span>
      <span className="ml-auto text-xs tabular-nums opacity-50">
        {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </span>
    </div>
    <p className="text-[15px] leading-relaxed opacity-75">{item.summary}</p>
    {item.link ? (
      <div className="flex">
        <a
          className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.06] px-4 py-2 text-sm font-medium transition-colors hover:bg-black/[0.1] dark:bg-white/10 dark:hover:bg-white/15"
          href={item.link.url}
          rel="noopener noreferrer"
          target="_blank"
        >
          {getLinkLabel(item.link)}
          <ArrowUpRightIcon weight="bold" />
          {item.link.count ? (
            <span className="ml-1 tabular-nums opacity-55">
              {COUNT_FORMAT.format(item.link.count)} users
            </span>
          ) : null}
        </a>
      </div>
    ) : null}
  </GlassCard>
);

export interface Sv1ViewerProps {
  items: FunProjectItem[];
  /** The slide pressed on the desk. */
  initialIndex: number;
  /** False plays the way back to the desk, then calls `onClosed`. */
  open: boolean;
  /** SV-1's frame on the desk, read when the viewer opens and closes. */
  getDesk: () => DeskFrame | null;
  onRequestClose: () => void;
  /** The viewer stands in for the desk card from now on. */
  onShown: () => void;
  onClosed: () => void;
}

/**
 * The lifted viewer: SV-1 enlarged on the right, switched on, the
 * envelopes in a loose column on the left, the seated project described on a
 * glass card at the bottom. Scroll, the arrow keys or a click on an envelope
 * change slides; the eject tab puts the slide away and lets SV-1 sleep.
 */
export const Sv1Viewer = ({
  getDesk,
  initialIndex,
  items,
  onClosed,
  onRequestClose,
  onShown,
  open,
}: Sv1ViewerProps) => {
  const reducedMotion = useReducedMotion() ?? false;
  const count = items.length;
  const [attached, setAttachedState] = useState<boolean[]>(() =>
    items.map(() => true)
  );
  const [raised, setRaised] = useState<ReadonlySet<number>>(() => new Set());
  const [screen, setScreen] = useState<number | null>(null);
  const [card, setCard] = useState<number | null>(null);
  const [power, setPowerState] = useState<{ on: boolean; fade: string }>({
    fade: "fast",
    on: false,
  });
  const [seated, setSeated] = useState<number | null>(null);
  const [settings, setSettings] = useState<Sv1Settings>(SV1_DEFAULT_SETTINGS);
  const [pan, setPan] = useState({ x: 0.5, y: 0.5 });

  const director = useMemo(
    () =>
      new Sv1Director(
        count,
        getViewerLayout(window.innerWidth, window.innerHeight),
        {
          setAttached: (index, value) =>
            setAttachedState((previous) => {
              if (previous[index] === value) {
                return previous;
              }
              const next = [...previous];
              next[index] = value;
              return next;
            }),
          setCard,
          setPower: (on, fade) => setPowerState({ fade, on }),
          setRaised,
          setScreen,
          setSeated,
        },
        reducedMotion
      ),
    [count, reducedMotion]
  );

  // Opens once, on mount (twice in strict mode): the desk is read then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount only
  useLayoutEffect(() => {
    director.start();
    const desk = getDesk();
    if (desk) {
      director.placeOnDesk(desk);
    }
    onShown();
    director.open(initialIndex);
    return () => director.stop();
  }, [director]);

  useEffect(() => {
    if (open) {
      return;
    }
    let cancelled = false;
    director.close(getDesk).then(() => {
      if (!cancelled) {
        onClosed();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [director, getDesk, onClosed, open]);

  useEffect(() => {
    const handleResize = () =>
      director.resize(getViewerLayout(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [director]);

  // Scroll steps through the slides; the knobs take their own scroll.
  useEffect(() => {
    if (!open) {
      return;
    }
    let travel = 0;
    let restUntil = 0;
    const handleWheel = (event: WheelEvent) => {
      const target = event.target as Element | null;
      event.preventDefault();
      if (target?.closest?.("[data-sv1-control]")) {
        return;
      }
      event.stopPropagation();
      const now = performance.now();
      travel +=
        Math.abs(event.deltaY) >= Math.abs(event.deltaX)
          ? event.deltaY
          : event.deltaX;
      if (now < restUntil) {
        travel = 0;
        return;
      }
      if (Math.abs(travel) >= WHEEL_STEP) {
        director.step(travel > 0 ? 1 : -1);
        travel = 0;
        restUntil = now + WHEEL_REST_MS;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.("[data-sv1-control]")) {
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        director.step(1);
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        director.step(-1);
      }
    };
    window.addEventListener("wheel", handleWheel, {
      capture: true,
      passive: false,
    });
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("wheel", handleWheel, { capture: true });
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [director, open]);

  const handleSelect = useCallback(
    (index: number) => director.request(index),
    [director]
  );
  const handleEject = useCallback(() => director.request(null), [director]);

  // Zoomed in, dragging on the screen looks around the picture.
  const dragRef = useRef<{ x: number; y: number; pan: typeof pan } | null>(
    null
  );
  const handleScreenPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (settings.zoom <= 0.01 || event.button !== 0) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = { pan, x: event.clientX, y: event.clientY };
    },
    [pan, settings.zoom]
  );
  const handleScreenPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) {
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      const clamp = (value: number) => Math.min(1, Math.max(0, value));
      setPan({
        x: clamp(drag.pan.x - (event.clientX - drag.x) / rect.width),
        y: clamp(drag.pan.y - (event.clientY - drag.y) / rect.height),
      });
    },
    []
  );
  const handleScreenPointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);
  const stopClick = useCallback((event: MouseEvent) => {
    event.stopPropagation();
  }, []);

  const shadow = useTransform(
    director.lift,
    (lift) =>
      `0 ${0.5 + lift * 2}px ${1 + lift * 3}px rgba(0,0,0,${0.22 - lift * 0.06}), ${-2 - lift * 4}px ${6 + lift * 22}px ${10 + lift * 38}px rgba(0,0,0,${0.14 + lift * 0.08}), ${-6 - lift * 8}px ${16 + lift * 46}px ${28 + lift * 70}px rgba(0,0,0,${0.1 + lift * 0.06})`
  );

  const screenItem = screen === null ? undefined : items[screen];
  const cardItem = card === null ? undefined : items[card];

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      data-sv1-viewer=""
      data-sv1-seated={seated ?? undefined}
    >
      {items.map((item, index) => (
        <ViewerEnvelope
          attached={attached[index] ?? true}
          index={index}
          item={item}
          key={item.title}
          onSelect={handleSelect}
          pull={director.pulls[index] as MotionValue<number>}
          raised={raised.has(index)}
          values={director.envelopes[index] as PoseValues}
          zIndex={(count - index) * 2}
        />
      ))}
      <div className="absolute inset-0" style={{ zIndex: 400 }}>
        {items.map((item, index) =>
          attached[index] ? null : (
            <FreeSlide
              index={index}
              item={item}
              key={item.title}
              values={director.slides[index] as PoseValues}
            />
          )
        )}
      </div>
      {/*
        At night the lit screen spills onto what lies in front of it: a soft
        pool in the backlight's colour over the envelopes, under SV-1.
      */}
      <motion.div
        aria-hidden="true"
        className="absolute"
        data-sv1-spill=""
        style={{
          ...poseStyle(director.device, SV1_SIZE.width, SV1_SIZE.height),
          zIndex: 450,
        }}
      >
        <div
          className="absolute mix-blend-plus-lighter"
          style={{
            background: `radial-gradient(closest-side, color-mix(in srgb, ${getBacklightTint(settings.temperature)} 70%, #ffc98a) 0%, transparent 100%)`,
            height: SV1_SCREEN.height * 3.2,
            left: SV1_SCREEN.x + SV1_SCREEN.width / 2 - SV1_SCREEN.width * 1.7,
            opacity: `calc(var(--night-surface, 0) * ${power.on ? 0.1 + settings.brightness * 0.32 : 0})`,
            top: SV1_SCREEN.y + SV1_SCREEN.height / 2 - SV1_SCREEN.height * 1.6,
            transition:
              power.on || power.fade === "fast"
                ? "opacity 500ms ease-out"
                : "opacity 1800ms cubic-bezier(0.4, 0, 0.6, 1)",
            width: SV1_SCREEN.width * 3.4,
          }}
        />
      </motion.div>
      <motion.div
        className="pointer-events-auto absolute"
        data-no-collapse
        onClick={stopClick}
        style={{
          ...poseStyle(director.device, SV1_SIZE.width, SV1_SIZE.height),
          zIndex: 500,
        }}
      >
        <motion.div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ borderRadius: SV1_RADIUS, boxShadow: shadow }}
        />
        <Sv1Device
          hiRes
          image={screenItem?.image}
          insert={director.insert}
          interactive
          onEject={handleEject}
          onSettingsChange={setSettings}
          pan={pan}
          power={power.on ? "on" : "off"}
          powerFade={power.fade === "slow" ? "slow" : "fast"}
          screenContent={
            <div
              className={tw(
                "absolute inset-0",
                settings.zoom > 0.01 && "cursor-move"
              )}
              onLostPointerCapture={handleScreenPointerUp}
              onPointerDown={handleScreenPointerDown}
              onPointerMove={handleScreenPointerMove}
              onPointerUp={handleScreenPointerUp}
            />
          }
          settings={settings}
          title={screenItem?.title}
        />
      </motion.div>

      <div
        className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4"
        style={{ zIndex: 600 }}
      >
        <AnimatePresence mode="popLayout">
          {cardItem && card !== null ? (
            <motion.div
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="pointer-events-auto"
              data-no-collapse
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              initial={{ opacity: 0, scale: 0.97, y: 14 }}
              key={card}
              transition={{
                duration: reducedMotion ? 0 : 0.32,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <ProjectCard index={card} item={cardItem} total={count} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <motion.div
        animate={{ opacity: open ? 1 : 0 }}
        className="pointer-events-auto absolute top-6 right-6"
        data-no-collapse
        initial={{ opacity: 0 }}
        style={{ zIndex: 600 }}
        transition={{ delay: open ? 0.5 : 0, duration: 0.25 }}
      >
        <GlassButton
          aria-label="Close slide viewer"
          className="!h-11 !w-11 !px-0 [&_svg]:!size-4"
          onClick={onRequestClose}
        >
          <XIcon weight="bold" />
        </GlassButton>
      </motion.div>
    </div>,
    document.body
  );
};
