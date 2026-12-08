import { type CSSProperties, memo } from "react";
import envelopeBack from "@/assets/sv1/envelope-back.webp";
import envelopeFront from "@/assets/sv1/envelope-front.webp";
import slideMount from "@/assets/sv1/slide-mount.webp";
import type { FunProjectItem } from "@/cards/registry";
import {
  ENVELOPE_BAKE_MARGIN,
  ENVELOPE_SIZE,
  SLIDE_BAKE_MARGIN,
  SLIDE_SIZE,
  SLIDE_WINDOW,
} from "@/lib/sv1";

/**
 * The paper bakes (`tools/blender/sv1-bake.py`) dim with the room at night,
 * as the rest of the desk does.
 */
const NIGHT_DIM =
  "brightness(calc(1 - 0.55 * var(--night-surface, 0))) saturate(calc(1 - 0.25 * var(--night-surface, 0)))";

const WINDOW_X = (SLIDE_SIZE - SLIDE_WINDOW.width) / 2;
const WINDOW_Y = (SLIDE_SIZE - SLIDE_WINDOW.height) / 2;

/** Mount print: a slide-film pink, as the labs printed. */
const PRINT_INK = "#e0577a";

const padded = (number: number) => String(number).padStart(2, "0");

interface SlideMountProps {
  index: number;
  item: FunProjectItem;
  /** Loads the film's picture; off for slides that stay out of sight. */
  showFilm?: boolean;
  style?: CSSProperties;
  className?: string;
}

/**
 * A 35 mm slide: the film (a small print of the project's picture) in a
 * card mount with the project's name printed on it. Drawn in desk px,
 * SLIDE_SIZE square, from its top left.
 */
export const SlideMount = memo(
  ({ className, index, item, showFilm = true, style }: SlideMountProps) => (
    <div
      className={className}
      data-slide-mount={index}
      style={{
        height: SLIDE_SIZE,
        width: SLIDE_SIZE,
        ...style,
      }}
    >
      {/* The film: a positive transparency, its rebate a sliver of black. */}
      <div
        className="absolute overflow-hidden bg-[#0b0c0e]"
        style={{
          filter: NIGHT_DIM,
          height: SLIDE_WINDOW.height + 2,
          left: WINDOW_X - 1,
          top: WINDOW_Y - 1,
          width: SLIDE_WINDOW.width + 2,
        }}
      >
        {showFilm ? (
          <img
            alt=""
            className="absolute inset-[1px] h-[calc(100%-2px)] w-[calc(100%-2px)] max-w-none object-cover opacity-[0.86] contrast-[1.08] saturate-[1.12]"
            decoding="async"
            draggable={false}
            height={240}
            src={item.film}
            width={360}
          />
        ) : null}
        <div className="absolute inset-0 shadow-[inset_0_0_3px_1px_rgba(0,0,0,0.55)]" />
      </div>
      <img
        alt=""
        className="pointer-events-none absolute max-w-none select-none"
        decoding="async"
        draggable={false}
        height={SLIDE_SIZE + SLIDE_BAKE_MARGIN * 2}
        src={slideMount}
        style={{
          filter: NIGHT_DIM,
          left: -SLIDE_BAKE_MARGIN,
          top: -SLIDE_BAKE_MARGIN,
        }}
        width={SLIDE_SIZE + SLIDE_BAKE_MARGIN * 2}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 font-sans select-none"
        style={{
          color: PRINT_INK,
          filter: NIGHT_DIM,
          mixBlendMode: "multiply",
        }}
      >
        <span
          className="absolute inset-x-1 top-[12.5px] truncate text-center text-[7.4px] leading-none font-semibold tracking-[0.01em]"
          data-slide-title
        >
          {item.title}
        </span>
        <span className="absolute inset-x-0 bottom-[10.5px] text-center text-[4.1px] leading-none tracking-[0.04em]">
          this side towards screen
        </span>
        <span className="absolute top-[4.5px] left-[5.5px] text-[4.4px] leading-none tracking-[0.06em] text-[#6d6a66]">
          {padded(index + 1)}
        </span>
        <span className="absolute top-[4.5px] right-[5.5px] text-[4.4px] leading-none tracking-[0.06em] text-[#6d6a66]">
          SV
        </span>
      </div>
    </div>
  )
);
SlideMount.displayName = "SlideMount";

const ENVELOPE_FRAME = {
  height: ENVELOPE_SIZE.height + ENVELOPE_BAKE_MARGIN * 2,
  left: -ENVELOPE_BAKE_MARGIN,
  top: -ENVELOPE_BAKE_MARGIN,
  width: ENVELOPE_SIZE.width + ENVELOPE_BAKE_MARGIN * 2,
} as const;

/** The envelope's back sheet with its glued side flaps, under the slide. */
export const EnvelopeBack = memo(({ style }: { style?: CSSProperties }) => (
  <img
    alt=""
    className="pointer-events-none absolute max-w-none select-none"
    decoding="async"
    draggable={false}
    height={ENVELOPE_FRAME.height}
    src={envelopeBack}
    style={{ ...ENVELOPE_FRAME, filter: NIGHT_DIM, ...style }}
    width={ENVELOPE_FRAME.width}
  />
));
EnvelopeBack.displayName = "EnvelopeBack";

/** Where the project's mark is printed on the front, in envelope px. */
const LOGO = { size: 19, x: 77, y: 89 } as const;

/**
 * The envelope's front sheet over the slide, with the project's mark printed
 * on it in the corner.
 */
export const EnvelopeFront = memo(
  ({ logo, style }: { logo: string; style?: CSSProperties }) => (
    <>
      <img
        alt=""
        className="pointer-events-none absolute max-w-none select-none"
        decoding="async"
        draggable={false}
        height={ENVELOPE_FRAME.height}
        src={envelopeFront}
        style={{ ...ENVELOPE_FRAME, filter: NIGHT_DIM, ...style }}
        width={ENVELOPE_FRAME.width}
      />
      <img
        alt=""
        className="pointer-events-none absolute max-w-none select-none"
        decoding="async"
        draggable={false}
        height={LOGO.size}
        src={logo}
        style={{
          filter: `${NIGHT_DIM} saturate(0.92) contrast(0.96)`,
          left: LOGO.x,
          opacity: 0.94,
          top: LOGO.y,
          ...style,
        }}
        width={LOGO.size}
      />
    </>
  )
);
EnvelopeFront.displayName = "EnvelopeFront";

/** The slide's top left in its envelope's frame (its top left). */
export const SLIDE_IN_ENVELOPE_ORIGIN = {
  x: (ENVELOPE_SIZE.width - SLIDE_SIZE) / 2,
  y: ENVELOPE_SIZE.height - 3.5 - SLIDE_SIZE,
} as const;
