import { useAtomValue } from "jotai";
import { type MouseEvent, memo, useCallback, useMemo } from "react";
import type { FunProjectCardContent, FunProjectItem } from "@/cards/registry";
import {
  EnvelopeBack,
  EnvelopeFront,
  SLIDE_IN_ENVELOPE_ORIGIN,
  SlideMount,
} from "@/cards/sv1/slide-parts";
import { Sv1Device } from "@/cards/sv1/sv1-device";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { LampSprite } from "@/components/lighting/lamp-sprite";
import { deskLampAtom } from "@/context/atoms";
import { getDeskEnvelopePose, getDeskFrame } from "@/lib/slide-layout";
import {
  ENVELOPE_SIZE,
  SV1_DEFAULT_SETTINGS,
  SV1_RADIUS,
  SV1_SIZE,
  SV1_THICKNESS,
} from "@/lib/sv1";
import { tw } from "@/lib/utils";

/** Without the lamp: a slab's soft contact shadow and a sheet's. */
const DEVICE_SHADOW =
  "0 0.5px 1px rgba(0,0,0,0.22), -2px 6px 10px rgba(0,0,0,0.14), -6px 16px 28px rgba(0,0,0,0.1)";
const ENVELOPE_SHADOW = "drop-shadow(0 0.75px 1px rgba(0,0,0,0.16))";

interface DeskEnvelopeProps {
  /** SV-1's top left in the card's frame, which the heap is laid out from. */
  device: { x: number; y: number };
  index: number;
  item: FunProjectItem;
  count: number;
  isLampOn: boolean;
  onOpen?: (index: number) => void;
}

/** One glassine envelope on the heap, its slide inside. */
const DeskEnvelope = memo(
  ({ count, device, index, isLampOn, item, onOpen }: DeskEnvelopeProps) => {
    const pose = getDeskEnvelopePose(index);
    const handleClick = useCallback(
      (event: MouseEvent<HTMLElement>) => {
        // Pointer presses open through the card's tap handling, which tells
        // a press from a drag; a click with no pointer is the keyboard's.
        if (event.detail === 0) {
          onOpen?.(index);
        }
      },
      [index, onOpen]
    );
    const style = {
      filter: isLampOn ? undefined : ENVELOPE_SHADOW,
      height: ENVELOPE_SIZE.height,
      left: device.x + pose.x - ENVELOPE_SIZE.width / 2,
      rotate: `${pose.rotate}deg`,
      top: device.y + pose.y - ENVELOPE_SIZE.height / 2,
      width: ENVELOPE_SIZE.width,
      zIndex: count - index,
    } as const;
    const Element = onOpen ? "button" : "div";
    return (
      <Element
        aria-label={onOpen ? `View ${item.title}` : undefined}
        className={tw(
          "sv1-desk-envelope absolute block p-0 outline-none",
          onOpen &&
            "cursor-pointer focus-visible:ring-2 focus-visible:ring-[#ff5a1f]/60"
        )}
        data-lamp-shadow={isLampOn ? LAMP_LIFT.envelope : undefined}
        data-sv1-envelope={index}
        onClick={onOpen ? handleClick : undefined}
        style={style}
        type={onOpen ? "button" : undefined}
      >
        <LampSprite outline={{ radius: 2 }} />
        <div className="sv1-desk-envelope-lift absolute inset-0">
          <EnvelopeBack />
          <SlideMount
            className="absolute"
            index={index}
            item={item}
            style={{
              left: SLIDE_IN_ENVELOPE_ORIGIN.x,
              top: SLIDE_IN_ENVELOPE_ORIGIN.y,
            }}
          />
          <EnvelopeFront logo={item.logo} />
        </div>
      </Element>
    );
  }
);
DeskEnvelope.displayName = "DeskEnvelope";

interface FunProjectCardProps {
  content: FunProjectCardContent;
  /** Opens the viewer on a slide; without it the card is a still picture. */
  onOpen?: (index: number) => void;
  /** Hides the heap while the lifted viewer stands in for it. */
  lifted?: boolean;
}

/**
 * SV-1 on the desk, switched off, with the projects' slides heaped beside and
 * over it in their glassine envelopes, in a frame that holds both
 * (`getDeskFrame`). Pressing an envelope lifts SV-1 into the viewer
 * (`Sv1Viewer`) on that slide.
 */
export const FunProjectCard = ({
  content,
  lifted = false,
  onOpen,
}: FunProjectCardProps) => {
  // While lifted, the viewer's copy stands in: the desk's casts no shadow.
  const isLampOn = useAtomValue(deskLampAtom) && !lifted;
  const itemCount = content.items.length;
  const frame = useMemo(() => getDeskFrame(itemCount), [itemCount]);
  return (
    <div
      className={tw("relative", lifted && "opacity-0")}
      data-lifted={lifted ? "" : undefined}
      data-sv1-desk=""
      style={{ height: frame.height, width: frame.width }}
    >
      <div
        className="absolute"
        data-lamp-shadow={isLampOn ? SV1_THICKNESS : undefined}
        data-sv1-desk-device=""
        style={{
          borderRadius: SV1_RADIUS,
          boxShadow: isLampOn ? undefined : DEVICE_SHADOW,
          height: SV1_SIZE.height,
          left: frame.device.x,
          top: frame.device.y,
          width: SV1_SIZE.width,
        }}
      >
        <LampSprite outline={{ radius: SV1_RADIUS }} />
        <Sv1Device power="off" settings={SV1_DEFAULT_SETTINGS} />
      </div>
      {content.items.map((item, index) => (
        <DeskEnvelope
          count={content.items.length}
          device={frame.device}
          index={index}
          isLampOn={isLampOn}
          item={item}
          key={item.title}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
};

FunProjectCard.displayName = "FunProjectCard";
