import { useEffect, useRef } from "react";
import {
  type BadgeWobbleSample,
  buildBadgeRotation,
  REST_WOBBLE,
  sampleBadgeWobble,
  WOBBLE_DURATION_S,
} from "@/lib/badge-wobble";
import { wakeLamp } from "./desk-lamp";
import { registerDeskCaster } from "./desk-proxies";
import { LAMP_LIFT } from "./lamp-shadows";
import {
  badgeShape,
  FLIP_LIFT,
  HOVER_LIFT,
  LIFT_RATE,
  type LitBadgeProps,
  PERSPECTIVE,
  SHADOW_MARGIN,
} from "./lit-badge-config";
import { runLitSurface } from "./lit-surface";

/** Draws the turning badge and its shadow beside the fallback DOM faces. */
export const LitBadge = ({
  indexRef,
  onReady,
  photos,
  preparePhotoRef,
  requestedPhotoRef,
  rotation,
}: LitBadgeProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const element = canvas?.parentElement;
    if (!(canvas && element)) {
      return;
    }
    let isHovered = false;
    const handleEnter = () => {
      isHovered = true;
    };
    const handleLeave = () => {
      isHovered = false;
    };
    element.addEventListener("pointerenter", handleEnter);
    element.addEventListener("pointerleave", handleLeave);

    let lift: number = LAMP_LIFT.card;
    let angle = 0;
    let previousAngle = 0;
    let front = 0;
    let wasMidFlip = false;
    let wobbleAge = WOBBLE_DURATION_S;
    let wobblePhi0 = 0;
    let wobble: BadgeWobbleSample = REST_WOBBLE;

    const unsubscribeRotation = rotation.on("change", wakeLamp);
    const unregisterCaster = registerDeskCaster(element, () => ({
      bottomZ: Math.max(0, lift - 5 - wobble.extraLift),
      depth: 0.9,
      // Keep the badge's own 3D ray-marched SDF shadow across rest, flips and
      // wobbles so settling never jumps across a DeskShadowPlane handoff.
      planeOwned: false,
      radius: Math.max(1, element.offsetWidth / 2),
      restZ: LAMP_LIFT.card + 5,
      shape: "circle",
      topZ: lift + 5 + wobble.extraLift,
    }));

    const stop = runLitSurface({
      attach: async (signal) => {
        const { attachBadge } = await import("./badge-renderer");
        const surface = await attachBadge(
          canvas,
          photos,
          indexRef.current,
          signal
        );
        try {
          signal.throwIfAborted();
          preparePhotoRef.current = surface.preparePhoto;
          await surface.preparePhoto(requestedPhotoRef.current);
          return surface;
        } catch (error) {
          if (!signal.aborted) {
            preparePhotoRef.current = null;
          }
          surface.destroy();
          throw error;
        }
      },
      draw: (
        surface,
        { height, intensity, light, pixelScale, rig, shadows, width }
      ) =>
        surface.render({
          back: (front + 1) % photos.length,
          drawDeskShadow: true,
          front,
          height,
          intensity,
          lift,
          light,
          margin: SHADOW_MARGIN,
          perspective: PERSPECTIVE,
          pixelHeight: Math.round((height + SHADOW_MARGIN * 2) * pixelScale),
          pixelWidth: Math.round((width + SHADOW_MARGIN * 2) * pixelScale),
          rig,
          rotation: buildBadgeRotation(
            (angle * Math.PI) / 180,
            wobble.theta,
            wobble.phi
          ),
          shadows,
          shape: badgeShape(width),
          width,
        }),
      element,
      holdsEntrance: true,
      label: "Badge lighting",
      onReady,
      overhang: SHADOW_MARGIN,
      receiverHeight: () => lift + 5 + wobble.extraLift,
      step: (elapsed) => {
        angle = rotation.get();
        front = indexRef.current;
        const angleRad = (angle * Math.PI) / 180;
        const absSin = Math.abs(Math.sin(angleRad));
        const radius = Math.max(1, element.offsetWidth / 2);
        const angularSpeed =
          elapsed > 1e-4 ? Math.abs(angle - previousAngle) / elapsed : 0;
        previousAngle = angle;

        if (absSin > 0.25) {
          wasMidFlip = true;
          wobbleAge = WOBBLE_DURATION_S;
        } else if (wasMidFlip && absSin < 0.08 && angularSpeed < 300) {
          wasMidFlip = false;
          wobbleAge = 0;
          // Align initial rim tilt near the Y-flip axis (+/-28 deg) so the
          // wobble catches the flip's momentum while landing uniquely each time.
          wobblePhi0 = Math.PI / 2 + (Math.random() - 0.5);
        } else if (wobbleAge < WOBBLE_DURATION_S) {
          wobbleAge += elapsed;
        }

        wobble = sampleBadgeWobble(wobbleAge, radius, wobblePhi0);
        if (wobble.active) {
          wakeLamp();
        } else {
          wobbleAge = WOBBLE_DURATION_S;
        }

        const target =
          LAMP_LIFT.card +
          (isHovered ? HOVER_LIFT : 0) +
          absSin * FLIP_LIFT +
          wobble.extraLift;
        lift += (target - lift) * (1 - Math.exp(-elapsed * LIFT_RATE));
        lift = Math.max(lift, LAMP_LIFT.card + wobble.extraLift);
        if (Math.abs(target - lift) < 0.001) {
          lift = target;
        }

        return [
          angle,
          lift,
          front,
          wobble.active ? wobble.theta * 1000 : 0,
          wobble.active ? wobble.phi : 0,
        ];
      },
    });

    return () => {
      preparePhotoRef.current = null;
      unsubscribeRotation();
      unregisterCaster();
      stop();
      element.removeEventListener("pointerenter", handleEnter);
      element.removeEventListener("pointerleave", handleLeave);
    };
  }, [indexRef, onReady, photos, preparePhotoRef, requestedPhotoRef, rotation]);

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
