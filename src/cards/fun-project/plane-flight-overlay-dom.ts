import { PLANE_PERSPECTIVE } from "@/components/lighting/lit-plane";
import { PLANE_HEIGHT, PLANE_WIDTH } from "@/lib/origami-plane";
import type { FlightFramePose } from "@/lib/plane-flight";
import { RAD_TO_DEG } from "./plane-flight-overlay-support";

export const applyDomFallback = (
  pose: FlightFramePose,
  scale: number,
  planeEl: HTMLDivElement | null,
  shadowEl: HTMLDivElement | null
) => {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const dz = Math.max(PLANE_PERSPECTIVE - pose.z, 80);
  const perspScale = (PLANE_PERSPECTIVE / dz) * scale;
  const projX = vw * 0.5 + (pose.x - vw * 0.5) * (PLANE_PERSPECTIVE / dz);
  const projY = vh * 0.5 + (pose.y - vh * 0.5) * (PLANE_PERSPECTIVE / dz);

  if (planeEl) {
    planeEl.style.opacity = pose.opacity.toFixed(4);
    planeEl.style.transform =
      `translate3d(${(projX - PLANE_WIDTH * 0.5).toFixed(2)}px, ${(projY - PLANE_HEIGHT * 0.5).toFixed(2)}px, 0) ` +
      `perspective(${PLANE_PERSPECTIVE}px) scale(${perspScale.toFixed(4)}) ` +
      `rotateZ(${(pose.yaw * RAD_TO_DEG).toFixed(2)}deg) ` +
      `rotateY(${(-pose.pitch * RAD_TO_DEG).toFixed(2)}deg) ` +
      `rotateX(${(pose.roll * RAD_TO_DEG).toFixed(2)}deg)`;
  }
  if (shadowEl) {
    const shadowOffset = Math.min(pose.z * 0.28, 70);
    shadowEl.style.opacity = (pose.shadowOpacity * 0.22).toFixed(4);
    shadowEl.style.transform =
      `translate3d(${(pose.x - PLANE_WIDTH * 0.5 - shadowOffset * 0.3).toFixed(2)}px, ${(pose.y - PLANE_HEIGHT * 0.5 + shadowOffset).toFixed(2)}px, 0) ` +
      `scale(${(scale * (1 + pose.z * 0.0012)).toFixed(4)}) ` +
      `rotateZ(${(pose.yaw * RAD_TO_DEG).toFixed(2)}deg)`;
  }
};
