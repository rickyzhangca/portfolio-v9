import { useAtomValue } from "jotai";
import {
  type FocusEvent,
  lazy,
  memo,
  type MouseEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import chassisImage from "@/assets/id1/id1-chassis.webp";
import keysImage from "@/assets/id1/id1-keys.webp";
import type { Id1CardContent } from "@/cards/registry";
import { deskLampAtom } from "@/context/atoms";
import { AnalyticsEvents, track } from "@/lib/analytics";
import {
  getId1Readout,
  getPaddleX,
  ID1_BAKE_FRAME,
  ID1_COPIED_MS,
  ID1_COPY,
  ID1_LED,
  ID1_LED_DIP_MS,
  ID1_MAIL,
  ID1_MIN_PRESS_MS,
  ID1_PADDLE_ORDER,
  ID1_PADDLES,
  ID1_RADIUS,
  ID1_SCREEN,
  ID1_SIZE,
  ID1_TRAVEL,
  ID1_WORDMARK_X,
  type Id1Control,
  type Id1Notice,
  type Id1Paddle,
} from "@/lib/id1";
import { tw } from "@/lib/utils";
import { CopyGlyph, ID1_GLYPHS, Id1Wordmark, MailGlyph } from "./id1-glyphs";

// Loaded only when the desk lamp is switched on, outside the first view's JS.
const LitId1 = lazy(() =>
  import("@/components/lighting/lit-id1").then((module) => ({
    default: module.LitId1,
  }))
);

/** The 2.5D curved obsidian cover glass inside the 1.4px diamond-cut chamfer. */
const GLASS_INSET = ID1_SCREEN.chamfer + ID1_SCREEN.ledge;
const GLASS = {
  height: ID1_SCREEN.height - GLASS_INSET * 2,
  radius: Math.max(ID1_SCREEN.radius - GLASS_INSET, 1),
  width: ID1_SCREEN.width - GLASS_INSET * 2,
  x: ID1_SCREEN.x + GLASS_INSET,
  y: ID1_SCREEN.y + GLASS_INSET,
};
/** Active OLED silicon die inset inside the outer dead-black glass mask. */
const OLED_DIE_INSET = 3.5;
const OLED_GRID_STYLE = {
  backgroundImage:
    "linear-gradient(to right, rgba(190,225,255,0.03) 0.5px, transparent 0.5px), linear-gradient(to bottom, rgba(190,225,255,0.03) 0.5px, transparent 0.5px)",
  backgroundSize: "1.5px 1.5px",
  borderRadius: Math.max(GLASS.radius - OLED_DIE_INSET + 0.5, 1.5),
  boxShadow: "inset 0 0 0 0.5px rgba(200,225,255,0.08)",
  inset: OLED_DIE_INSET,
} as const;
/**
 * Top cover-glass specular & 2.5D curved meniscus overlay layered ABOVE the
 * readout pixels so the dot matrix unmistakably sits beneath physical glass.
 */
const GLASS_OVERLAY_STYLE = {
  background: [
    "linear-gradient(148deg, rgba(210,242,255,0.11) 0%, rgba(210,242,255,0.045) 26%, rgba(255,255,255,0) 44%)",
    "radial-gradient(ellipse 60% 45% at 0% 10%, rgba(195,240,255,0.16) 0%, rgba(195,240,255,0) 70%)",
  ].join(", "),
  boxShadow:
    "inset 1px 1px 1.8px rgba(195,240,255,0.22), inset -0.7px -0.7px 1.2px rgba(180,225,255,0.07)",
  opacity: "calc(1 - 0.58 * var(--night-surface, 0))",
} as const;

const PADDLE_LABELS: Record<Id1Paddle, string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  twitter: "Twitter",
};

/**
 * The baked unit (`tools/blender/id1-bake.py`) as the DOM draws it without
 * the lamp: Cycles 90° plan renders of the chassis and movers in a cool
 * architectural studio. Night dims them with the room.
 */
const BAKE_STYLE = {
  backgroundSize: `${ID1_BAKE_FRAME.width}px ${ID1_BAKE_FRAME.height}px`,
  filter:
    "brightness(calc(1 - 0.62 * var(--night-surface, 0))) saturate(calc(1 - 0.2 * var(--night-surface, 0)))",
} as const;
const KEYS_BACKGROUND = `url(${keysImage})`;
/** The copy button's centre in plan. */
const COPY_CENTER = {
  x: ID1_COPY.x + ID1_COPY.size / 2,
  y: ID1_COPY.y + ID1_COPY.size / 2,
};
/** A slice of the movers' render, placed at (x, y) on the faceplate. */
const keysAt = (x: number, y: number) => ({
  ...BAKE_STYLE,
  backgroundImage: KEYS_BACKGROUND,
  backgroundPosition: `${ID1_BAKE_FRAME.x - x}px ${ID1_BAKE_FRAME.y - y}px`,
});

type LedState = "blip" | "dip" | "flash" | "off" | "steady";
/** Whisper-tight optical rim around the 8.5px flush diffuser. */
const LED_HALO = 13;
const LED_HALO_OPACITY: Record<LedState, number> = {
  blip: 0.38,
  dip: 0.04,
  flash: 0.44,
  off: 0,
  steady: 0.2,
};
/** Crisp machined perimeter edge on the 8.5px flush diffuser. */
const LED_RIM_GLOW: Record<LedState, string> = {
  blip: "inset 0 0 0 0.5px rgba(255,168,118,0.38)",
  dip: "inset 0 0 0 0.5px rgba(0,0,0,0.14)",
  flash: "inset 0 0 0 0.5px rgba(255,180,130,0.42)",
  off: "inset 0 0 0 0.5px rgba(0,0,0,0.16)",
  steady: "inset 0 0 0 0.5px rgba(255,140,92,0.24)",
};
/** Ringless flush matte diffuser: grey off, steady warm glow on hover, wink + flash on switch. */
const LED_DISC: Record<LedState, string> = {
  blip: "radial-gradient(circle at 50% 48%, #FF824D 0%, #FF4D1C 66%, #F63B13 100%)",
  dip: "#a0827a",
  flash:
    "radial-gradient(circle at 50% 48%, #FF8652 0%, #FF4F1E 66%, #FA3C14 100%)",
  off: "#9499a1",
  steady:
    "radial-gradient(circle at 50% 48%, #FF622E 0%, #F04016 70%, #D93410 100%)",
};
const DOM_LED_BLIP_MS = 130;
const DOM_LED_FLASH_MS = 280;

/** A focus ring that reads on silver by day and at night. */
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF521B]";

const isFocusVisible = (event: FocusEvent<HTMLElement>) => {
  try {
    return event.currentTarget.matches(":focus-visible");
  } catch {
    return true;
  }
};

interface Id1CardProps {
  content: Id1CardContent;
  /** The card's laid-out size: smaller than ID-1 on phones, which scale it. */
  size?: { width?: number };
}

const Id1CardComponent = ({ content, size }: Id1CardProps) => {
  const scale = (size?.width ?? ID1_SIZE.width) / ID1_SIZE.width;
  const isLampOn = useAtomValue(deskLampAtom);
  const [isLitReady, setLitReady] = useState(false);
  // The DOM chassis gives way once WebGPU has drawn its first frame; the
  // readout, legends and hit targets stay on top.
  const isDomHidden = isLampOn && isLitReady;
  const handleLitReady = useCallback(() => setLitReady(true), []);
  const [hovered, setHovered] = useState<Id1Control | null>(null);
  const [focused, setFocused] = useState<Id1Control | null>(null);
  const [pressed, setPressed] = useState<Id1Control | null>(null);
  const [notice, setNotice] = useState<Id1Notice | null>(null);
  // Counts hover/focus entries (telemetry blip) and clicks/copies (full flash).
  const [blip, setBlip] = useState(0);
  const [flash, setFlash] = useState(0);
  const [domLed, setDomLed] = useState<LedState>("off");
  const pressedAtRef = useRef(0);
  const releaseTimerRef = useRef<number | undefined>(undefined);
  const noticeTimerRef = useRef<number | undefined>(undefined);
  const domLedTimerRef = useRef<number | undefined>(undefined);
  const isFlashingRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

  useEffect(
    () => () => {
      window.clearTimeout(releaseTimerRef.current);
      window.clearTimeout(noticeTimerRef.current);
      window.clearTimeout(domLedTimerRef.current);
    },
    []
  );

  const active = hovered ?? focused;
  const activeRef = useRef<Id1Control | null>(active);
  activeRef.current = active;
  const prevActiveRef = useRef<Id1Control | null>(null);
  const readout = getId1Readout(active, notice, content);

  // Skip OLED scan-in on initial mount; animate every subsequent readout change.
  const prevReadoutRef = useRef(readout);
  const hasReadoutChangedRef = useRef<boolean>(false);
  if (readout !== prevReadoutRef.current) {
    prevReadoutRef.current = readout;
    hasReadoutChangedRef.current = true;
  }

  // Trigger a switch wink + bright flash whenever active changes to a control,
  // settling onto steady warm hover glow while hovered, and returning to off on leave.
  useEffect(() => {
    const previous = prevActiveRef.current;
    prevActiveRef.current = active;
    if (active === previous) {
      return;
    }
    if (active === null) {
      if (!isFlashingRef.current) {
        window.clearTimeout(domLedTimerRef.current);
        setDomLed("off");
      }
      return;
    }
    setBlip((count) => count + 1);
    if (isFlashingRef.current) {
      return;
    }
    window.clearTimeout(domLedTimerRef.current);
    setDomLed("dip");
    domLedTimerRef.current = window.setTimeout(() => {
      setDomLed("blip");
      domLedTimerRef.current = window.setTimeout(() => {
        setDomLed(activeRef.current ? "steady" : "off");
      }, DOM_LED_BLIP_MS);
    }, ID1_LED_DIP_MS);
  }, [active]);

  const triggerFlash = useCallback(() => {
    setFlash((count) => count + 1);
    window.clearTimeout(domLedTimerRef.current);
    isFlashingRef.current = true;
    setDomLed("flash");
    domLedTimerRef.current = window.setTimeout(() => {
      isFlashingRef.current = false;
      setDomLed(activeRef.current ? "steady" : "off");
    }, DOM_LED_FLASH_MS);
  }, []);

  const press = useCallback((control: Id1Control) => {
    window.clearTimeout(releaseTimerRef.current);
    pressedAtRef.current = performance.now();
    setPressed(control);
  }, []);

  // A press shows for at least ID1_MIN_PRESS_MS, however quick the tap.
  const release = useCallback(() => {
    window.clearTimeout(releaseTimerRef.current);
    const left = ID1_MIN_PRESS_MS - (performance.now() - pressedAtRef.current);
    if (left <= 0) {
      setPressed(null);
      return;
    }
    releaseTimerRef.current = window.setTimeout(() => setPressed(null), left);
  }, []);

  const copyAddress = useCallback(() => {
    window.clearTimeout(noticeTimerRef.current);
    const show = (next: Id1Notice) => {
      setNotice(next);
      noticeTimerRef.current = window.setTimeout(
        () => setNotice(null),
        ID1_COPIED_MS
      );
    };
    const write = navigator.clipboard?.writeText(content.email);
    if (!write) {
      show("failed");
      track(AnalyticsEvents.EMAIL_COPY, { success: false });
      return;
    }
    triggerFlash();
    show("copied");
    write.then(
      () => track(AnalyticsEvents.EMAIL_COPY, { success: true }),
      () => {
        show("failed");
        track(AnalyticsEvents.EMAIL_COPY, { success: false });
      }
    );
  }, [content.email, triggerFlash]);

  const controlProps = (control: Id1Control) => ({
    "data-id1-control": control,
    onBlur: () =>
      setFocused((current) => (current === control ? null : current)),
    // Keyboard activation has no pointer press; show a short one.
    onClick: (event: MouseEvent) => {
      if (event.detail === 0) {
        press(control);
        release();
      }
      if (control === "copy" || control === "screen") {
        copyAddress();
        return;
      }
      triggerFlash();
      if (control === "mail") {
        track(AnalyticsEvents.EMAIL_OPEN, { method: "mailto" });
      } else {
        track(AnalyticsEvents.SOCIAL_LINK_CLICK, { platform: control });
      }
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (isFocusVisible(event)) {
        setFocused(control);
      }
    },
    onPointerCancel: release,
    onPointerDown: (event: { button: number }) => {
      if (event.button === 0) {
        press(control);
      }
    },
    onPointerEnter: () => {
      setHovered(control);
    },
    onPointerLeave: () => {
      setHovered((current) => (current === control ? null : current));
      if (pressed === control) {
        release();
      }
    },
    onPointerUp: release,
  });

  const screenProps = controlProps("screen");
  const copyProps = controlProps("copy");
  const mailProps = controlProps("mail");
  const isCopyArmed = active === "copy" || active === "screen";
  const isCopyPressed = pressed === "copy" || pressed === "screen";
  let copyDip = 0;
  if (isCopyPressed) {
    copyDip = ID1_TRAVEL.copyPressed;
  } else if (isCopyArmed) {
    copyDip = ID1_TRAVEL.copyHover;
  }
  let mailDip = 0;
  if (pressed === "mail") {
    mailDip = ID1_TRAVEL.mailPressed;
  } else if (active === "mail") {
    mailDip = ID1_TRAVEL.mailHover;
  }
  const dropOf = (paddle: Id1Paddle) => {
    if (pressed === paddle) {
      return ID1_TRAVEL.paddlePressed;
    }
    return active === paddle ? ID1_TRAVEL.paddleHover : 0;
  };
  let readoutAnimClass: string | undefined;
  if (hasReadoutChangedRef.current) {
    readoutAnimClass =
      notice === "copied" ? "id1-oled-copied" : "id1-oled-refresh";
  }

  return (
    <div className="relative h-full w-full" data-id1>
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          height: ID1_SIZE.height,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          width: ID1_SIZE.width,
        }}
      >
        {isLampOn ? (
          <Suspense fallback={null}>
            <LitId1
              active={active}
              blip={blip}
              flash={flash}
              onReady={handleLitReady}
              pressed={pressed}
            />
          </Suspense>
        ) : null}

        {/* The baked chassis in 90° plan view, flush to the card footprint. */}
        <div
          aria-hidden="true"
          className={tw(
            "pointer-events-none absolute inset-0",
            isDomHidden && "opacity-0"
          )}
        >
          <div
            className="absolute inset-0"
            style={{
              borderRadius: ID1_RADIUS,
              boxShadow:
                "0 1px 2px rgba(0,0,0,0.16), -3px 7px 14px rgba(0,0,0,0.12)",
            }}
          />
          <img
            alt=""
            className="absolute max-w-none select-none"
            decoding="async"
            draggable={false}
            height={ID1_BAKE_FRAME.height}
            src={chassisImage}
            style={{
              filter: BAKE_STYLE.filter,
              left: ID1_BAKE_FRAME.x,
              top: ID1_BAKE_FRAME.y,
            }}
            width={ID1_BAKE_FRAME.width}
          />
        </div>

        {/* The 2.5D curved obsidian OLED display window: clicking it copies too. */}
        <button
          aria-label={`Copy ${content.email}`}
          className={tw(
            "no-drag absolute flex cursor-pointer items-center justify-center overflow-hidden",
            FOCUS_RING
          )}
          data-id1-part="screen"
          style={{
            background: isDomHidden ? undefined : "#020305",
            borderRadius: GLASS.radius,
            height: GLASS.height,
            left: GLASS.x,
            top: GLASS.y,
            width: GLASS.width,
          }}
          type="button"
          {...screenProps}
        >
          {/* Recessed inner OLED active silicon die + unlit 1.5px dot-matrix grid (DOM fallback). */}
          {isDomHidden ? null : (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bg-[#07090d]"
              style={OLED_GRID_STYLE}
            />
          )}
          {/* Faint offset internal glass ghost reflection underneath the primary pixels. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center pt-[1px] font-['Matrix_Sans_Raster',SFMono-Regular,Menlo,Consolas,monospace] text-[13px] leading-none tracking-[0.02em] whitespace-nowrap text-[#bfeaff] antialiased opacity-12"
            style={{
              filter: "blur(0.45px)",
              transform: "translate(0.75px, 0.85px)",
            }}
          >
            <span className={tw("block", readoutAnimClass)} key={readout}>
              {readout}
            </span>
          </span>
          {/* Primary crisp OLED pixel readout, hardware-refreshed on every change. */}
          <span
            aria-hidden="true"
            className={tw(
              "pointer-events-none absolute inset-0 flex items-center justify-center pt-[1px] font-['Matrix_Sans_Raster',SFMono-Regular,Menlo,Consolas,monospace] text-[13px] leading-none tracking-[0.02em] whitespace-nowrap antialiased",
              active === "screen" || notice === "copied"
                ? "text-white [text-shadow:0_0_2px_rgba(235,248,255,0.34)]"
                : "text-[#F4F7FB] [text-shadow:0_0_1.5px_rgba(230,245,255,0.18)]"
            )}
            data-id1-readout
          >
            <span className={tw("block", readoutAnimClass)} key={readout}>
              {readout}
            </span>
          </span>
          {/* Top 2.5D cover-glass reflection & meniscus rim glint layered OVER the pixels. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              ...GLASS_OVERLAY_STYLE,
              borderRadius: GLASS.radius,
            }}
          />
        </button>
        <span aria-live="polite" className="sr-only" role="status">
          {notice === "copied" ? "Email address copied" : ""}
          {notice === "failed" ? "Could not copy the email address" : ""}
        </span>

        {/* Exact Univers TE40 Light ID–1 wordmark aligned with the inner OLED die. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute"
          data-id1-part="wordmark"
          style={{
            left: ID1_WORDMARK_X,
            top: COPY_CENTER.y - 5.5,
          }}
        >
          <Id1Wordmark />
        </span>

        {/* Flush, ringless 8.5px matte telemetry LED diffuser: off at rest, blips on hover, flashes on click. */}
        <span
          aria-hidden="true"
          className={tw(
            "pointer-events-none absolute",
            isDomHidden && "opacity-0"
          )}
          data-id1-led={domLed}
          data-id1-part="led"
          style={{ left: ID1_LED.x, top: ID1_LED.y }}
        >
          <span
            className="absolute rounded-full transition-opacity duration-150"
            data-id1-led-halo
            style={{
              background:
                "radial-gradient(circle, rgba(255,72,24,0.9) 55%, rgba(255,58,18,0) 100%)",
              height: LED_HALO,
              left: -LED_HALO / 2,
              opacity: LED_HALO_OPACITY[domLed],
              top: -LED_HALO / 2,
              transitionDuration: domLed === "off" ? "160ms" : "0ms",
              width: LED_HALO,
            }}
          />
          <span
            className="absolute rounded-full transition-[background,box-shadow] duration-150"
            style={{
              background: LED_DISC[domLed],
              boxShadow: LED_RIM_GLOW[domLed],
              filter:
                domLed === "off"
                  ? "brightness(calc(1 - 0.55 * var(--night-surface, 0)))"
                  : undefined,
              height: ID1_LED.size,
              left: -ID1_LED.size / 2,
              top: -ID1_LED.size / 2,
              transitionDuration: domLed === "off" ? "160ms" : "0ms",
              width: ID1_LED.size,
            }}
          />
        </span>

        {/* 22px concave copy button with 0.65px hairline circular gap and etched copy mark. */}
        <button
          aria-label="Copy email address"
          className={tw(
            "no-drag absolute flex cursor-pointer items-center justify-center rounded-full",
            FOCUS_RING
          )}
          data-id1-part="copy"
          style={{
            height: ID1_COPY.size,
            left: ID1_COPY.x,
            top: ID1_COPY.y,
            width: ID1_COPY.size,
          }}
          type="button"
          {...copyProps}
        >
          <span
            aria-hidden="true"
            className={tw(
              "pointer-events-none absolute inset-0 overflow-hidden rounded-full",
              isDomHidden && "opacity-0"
            )}
          >
            <span
              className="absolute inset-0 transition-[filter,transform] duration-75"
              style={{
                ...keysAt(ID1_COPY.x, ID1_COPY.y),
                filter: `${BAKE_STYLE.filter} brightness(${1 - copyDip * 0.04})`,
                transform:
                  copyDip > 0
                    ? `translateY(${(copyDip * 0.2).toFixed(2)}px) scale(${1 - copyDip * 0.008})`
                    : undefined,
              }}
            />
          </span>
          <span
            aria-hidden="true"
            className={tw(
              "pointer-events-none relative flex items-center justify-center",
              !isDomHidden && "transition-transform duration-75"
            )}
            data-id1-copy-icon
            style={{
              transform:
                !isDomHidden && copyDip > 0
                  ? `translateY(${(copyDip * 0.25).toFixed(2)}px)`
                  : undefined,
            }}
          >
            <CopyGlyph />
          </span>
        </button>

        {/* Middle column: proud TX-6 circular CNC aluminium mail button. */}
        <a
          aria-label="Send email"
          className={tw(
            "no-drag absolute flex cursor-pointer items-center justify-center rounded-full",
            FOCUS_RING
          )}
          data-id1-part="mail"
          href={`mailto:${content.email}`}
          style={{
            height: ID1_MAIL.size,
            left: ID1_MAIL.x,
            top: ID1_MAIL.y,
            width: ID1_MAIL.size,
          }}
          {...mailProps}
        >
          <span
            aria-hidden="true"
            className={tw(
              "pointer-events-none absolute inset-0 overflow-hidden rounded-full",
              isDomHidden && "opacity-0"
            )}
          >
            <span
              className="absolute inset-0 transition-[filter,transform] duration-75"
              style={{
                ...keysAt(ID1_MAIL.x, ID1_MAIL.y),
                filter: `${BAKE_STYLE.filter} brightness(${1 - mailDip * 0.035})`,
                transform:
                  mailDip > 0
                    ? `translateY(${(mailDip * 0.2).toFixed(2)}px) scale(${1 - mailDip * 0.007})`
                    : undefined,
              }}
            />
          </span>
          <span
            aria-hidden="true"
            className={tw(
              "pointer-events-none relative flex items-center justify-center",
              !isDomHidden && "transition-transform duration-75"
            )}
            data-id1-mail-icon
            style={{
              transform:
                !isDomHidden && mailDip > 0
                  ? `translateY(${(mailDip * 0.25).toFixed(2)}px)`
                  : undefined,
            }}
          >
            <MailGlyph />
          </span>
        </a>

        {/* Three equal-width hinged TP-7 aluminium paddles breaking the bottom-right corner flush. */}
        {ID1_PADDLE_ORDER.map((paddle, index) => {
          const Glyph = ID1_GLYPHS[paddle];
          const href = content.links[paddle];
          const x = getPaddleX(index);
          const { width } = ID1_PADDLES;
          const drop = dropOf(paddle);
          const cornerRadius =
            index === ID1_PADDLES.count - 1
              ? `${ID1_PADDLES.radius}px ${ID1_PADDLES.radius}px ${ID1_RADIUS}px ${ID1_PADDLES.radius}px`
              : `${ID1_PADDLES.radius}px`;
          return (
            <a
              aria-label={PADDLE_LABELS[paddle]}
              className={tw(
                "group no-drag absolute flex cursor-pointer justify-center",
                FOCUS_RING
              )}
              data-id1-part="paddle"
              href={href}
              key={paddle}
              rel="noopener noreferrer"
              style={{
                borderRadius: cornerRadius,
                height: ID1_PADDLES.height,
                left: x,
                top: ID1_PADDLES.y,
                width,
              }}
              target="_blank"
              {...controlProps(paddle)}
            >
              <span
                aria-hidden="true"
                className={tw(
                  "pointer-events-none absolute inset-0 overflow-hidden",
                  isDomHidden && "opacity-0"
                )}
                style={{ borderRadius: cornerRadius }}
              >
                <span
                  className="absolute inset-0 transition-[filter,transform] duration-75"
                  style={{
                    ...keysAt(x, ID1_PADDLES.y),
                    filter: `${BAKE_STYLE.filter} brightness(${1 - drop * 0.025})`,
                    transform:
                      drop > 0
                        ? `translateY(${(drop * 0.35).toFixed(2)}px)`
                        : undefined,
                  }}
                />
                {drop > 0 ? (
                  <span
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(180deg, rgba(255,255,255,${(drop * 0.028).toFixed(3)}) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,${(drop * 0.032).toFixed(3)}) 100%)`,
                    }}
                  />
                ) : null}
              </span>
              <span
                aria-hidden="true"
                className={tw(
                  "pointer-events-none relative flex items-center justify-center",
                  !isDomHidden && "transition-[translate] duration-75"
                )}
                data-id1-legend
                style={{
                  height: 20,
                  marginTop: ID1_PADDLES.height * ID1_PADDLES.legendAt - 10,
                  translate: isDomHidden
                    ? undefined
                    : `0 ${(drop * 0.35).toFixed(2)}px`,
                }}
              >
                <Glyph />
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
};

export const Id1Card = memo(Id1CardComponent);
