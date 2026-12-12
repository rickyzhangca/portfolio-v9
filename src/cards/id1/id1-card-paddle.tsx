import {
  getPaddleX,
  ID1_PADDLES,
  ID1_RADIUS,
  ID1_TRAVEL,
  type Id1Paddle,
} from "@/lib/id1";
import { tw } from "@/lib/utils";
import type { Id1ControlProps } from "./id1-card-controls";
import {
  BAKE_STYLE,
  FOCUS_RING,
  keyStyle,
  keysAt,
  PADDLE_LABELS,
} from "./id1-card-styles";
import { ID1_GLYPHS } from "./id1-glyphs";

interface Id1PaddleKeyProps {
  controlProps: Id1ControlProps;
  drop: number;
  href: string;
  index: number;
  isDomHidden: boolean;
  paddle: Id1Paddle;
}

export const renderId1PaddleKey = ({
  controlProps,
  drop,
  href,
  index,
  isDomHidden,
  paddle,
}: Id1PaddleKeyProps) => {
  const Glyph = ID1_GLYPHS[paddle];
  const x = getPaddleX(index);
  const { width } = ID1_PADDLES;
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
      {...controlProps}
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
          ...keyStyle(drop, ID1_TRAVEL.paddlePressed),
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
};
