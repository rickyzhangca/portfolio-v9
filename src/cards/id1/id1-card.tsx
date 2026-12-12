import { useAtomValue } from "jotai";
import { lazy, memo, Suspense, useCallback, useEffect, useState } from "react";
import chassisImage from "@/assets/id1/id1-chassis.webp";
import type { Id1CardContent } from "@/cards/registry";
import { HoldFirstView } from "@/components/lighting/hold-first-view";
import { deskLampAtom } from "@/context/atoms";
import {
  ID1_BAKE_FRAME,
  ID1_PADDLE_ORDER,
  ID1_RADIUS,
  ID1_SIZE,
  ID1_TRAVEL,
  ID1_WORDMARK_X,
  ID1_WORDMARK_Y,
  type Id1Paddle,
} from "@/lib/id1";
import { tw } from "@/lib/utils";
import { Id1Display } from "./id1-card-display";
import { Id1CopyKey, Id1MailKey } from "./id1-card-keys";
import { Id1PaddleKey } from "./id1-card-paddle";
import { BAKE_STYLE, ROOT_STYLE } from "./id1-card-styles";
import { useId1Controls } from "./id1-card-controls";
import { Id1Wordmark } from "./id1-glyphs";

// Loaded only when the desk lamp is switched on, outside the first view's JS.
const LitId1 = lazy(() =>
  import("@/components/lighting/lit-id1").then((module) => ({
    default: module.LitId1,
  }))
);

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
  const { active, controlProps, hasReadoutChanged, notice, pressed, readout } =
    useId1Controls(content);

  useEffect(() => {
    if (!isLampOn) {
      setLitReady(false);
    }
  }, [isLampOn]);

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
  if (hasReadoutChanged) {
    readoutAnimClass =
      notice === "copied" ? "id1-oled-copied" : "id1-oled-refresh";
  }

  return (
    <div className="relative h-full w-full" data-id1 style={ROOT_STYLE}>
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          height: ID1_SIZE.height,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          width: ID1_SIZE.width,
        }}
      >
        {isLampOn ? (
          <Suspense fallback={<HoldFirstView />}>
            <LitId1
              active={active}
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
        <Id1Display
          active={active}
          email={content.email}
          isDomHidden={isDomHidden}
          notice={notice}
          readout={readout}
          readoutAnimClass={readoutAnimClass}
          screenProps={screenProps}
        />
        <span aria-live="polite" className="sr-only" role="status">
          {notice === "copied" ? "Email address copied" : ""}
          {notice === "failed" ? "Could not copy the email address" : ""}
        </span>

        {/* Exact Univers TE40 Light ID–9 wordmark aligned with the inner OLED die & bottom button axis. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute"
          data-id1-part="wordmark"
          style={{
            left: ID1_WORDMARK_X,
            top: ID1_WORDMARK_Y - 5.5,
          }}
        >
          <Id1Wordmark />
        </span>

        {/* Middle column top: proud TX-6 circular CNC aluminium copy button. */}
        <Id1CopyKey
          copyDip={copyDip}
          copyProps={copyProps}
          isDomHidden={isDomHidden}
        />

        {/* Middle column: proud TX-6 circular CNC aluminium mail button. */}
        <Id1MailKey
          email={content.email}
          isDomHidden={isDomHidden}
          mailDip={mailDip}
          mailProps={mailProps}
        />

        {/* Three equal-width hinged TP-7 aluminium paddles breaking the bottom-right corner flush. */}
        {ID1_PADDLE_ORDER.map((paddle, index) => (
          <Id1PaddleKey
            controlProps={controlProps(paddle)}
            drop={dropOf(paddle)}
            href={content.links[paddle]}
            index={index}
            isDomHidden={isDomHidden}
            key={paddle}
            paddle={paddle}
          />
        ))}
      </div>
    </div>
  );
};

export const Id1Card = memo(Id1CardComponent);
