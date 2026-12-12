import {
  getEffectiveLampHeight,
  getLampIntensity,
  getLampPointer,
  getNocturneMix,
  getStudioRig,
} from "@/components/lighting/desk-lamp";
import { projectStudioRigToLocal } from "@/components/lighting/lighting-rig";
import {
  PLANE_EYE_OFFSET_Y,
  PLANE_PERSPECTIVE,
  PLANE_SHADOW_MARGIN,
} from "@/components/lighting/lit-plane";
import type { PaperPlaneSurface } from "@/components/lighting/plane-renderer";
import type { PaperPlaneVariant } from "@/lib/origami-plane";
import {
  buildPlaneMatrix,
  type FlightFramePose,
  type ScreenPoint,
} from "@/lib/plane-flight";
import {
  IDENTITY_LINEAR,
  MAX_FLIGHT_DPR,
  NO_SHADOWS,
  REST_COS,
  REST_SIN,
  smoothstep01,
} from "./plane-flight-overlay-support";
import type { PlaneFlightMode } from "./plane-flight-overlay-types";

interface GpuFrame {
  anchor: ScreenPoint;
  mode: PlaneFlightMode;
  pose: FlightFramePose;
  rawT: number;
  scale: number;
  variant: PaperPlaneVariant;
  vh: number;
  vw: number;
}

export const renderGpuFrame = (
  surface: PaperPlaneSurface,
  { anchor, mode, pose, rawT, scale, variant, vh, vw }: GpuFrame
) => {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_FLIGHT_DPR);
  const lamp = getLampPointer();
  const lampZ = getEffectiveLampHeight();
  const nocturne = getNocturneMix();
  const smoothNocturne = nocturne * nocturne * (3 - 2 * nocturne);
  const screenRig = getStudioRig();
  const litX = lamp.x + (screenRig.horizon.cx - lamp.x) * smoothNocturne;
  const litY = lamp.y + (screenRig.horizon.cy - lamp.y) * smoothNocturne;
  const localRig = projectStudioRigToLocal({
    height: vh,
    linear: IDENTITY_LINEAR,
    rectCenterX: vw * 0.5,
    rectCenterY: vh * 0.5,
    rig: screenRig,
    width: vw,
  });

  // Blend perspective eye seamlessly between the desk card's exact local
  // camera (`anchor + R(-14deg) * (0, EYE_OFFSET_Y) * scale`) and the
  // viewport center in the sky so raised-wing parallax matches 0.00px at
  // both takeoff (t = 0) and landing touchdown/settle (t >= 0.80).
  const deskBlend =
    mode === "takeoff"
      ? 1 - smoothstep01(rawT / 0.28)
      : smoothstep01((rawT - 0.45) / 0.35);
  const deskEyeX = anchor.x - REST_SIN * PLANE_EYE_OFFSET_Y * scale;
  const deskEyeY = anchor.y + REST_COS * PLANE_EYE_OFFSET_Y * scale;
  const deskEyeZ = PLANE_PERSPECTIVE * scale;
  const eyeX = vw * 0.5 + (deskEyeX - vw * 0.5) * deskBlend;
  const eyeY = vh * 0.5 + (deskEyeY - vh * 0.5) * deskBlend;
  const eyeZ = PLANE_PERSPECTIVE + (deskEyeZ - PLANE_PERSPECTIVE) * deskBlend;
  const deskShadowMargin = (PLANE_SHADOW_MARGIN - 52) * scale + 52;

  surface.render({
    bodyOpacity: pose.opacity,
    camera: { x: eyeX, y: eyeY, z: eyeZ },
    fadeShadowBorder: false,
    foldProgress: 1,
    intensity: getLampIntensity(),
    light: { x: litX, y: litY, z: lampZ },
    pixelHeight: Math.round(vh * dpr),
    pixelWidth: Math.round(vw * dpr),
    planePos: { x: pose.x, y: pose.y, z: pose.z },
    rig: localRig,
    rotation: buildPlaneMatrix(pose.yaw, pose.pitch, pose.roll),
    scale,
    shadowMargin: deskShadowMargin,
    shadowOpacity: pose.shadowOpacity,
    shadows: NO_SHADOWS,
    variant,
    viewport: { height: vh, width: vw, x: 0, y: 0 },
  });
};
