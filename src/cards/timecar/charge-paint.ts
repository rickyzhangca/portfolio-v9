import {
  ARRIVAL,
  CHARGE_ORB,
  DEPARTURE,
  type getSliceTimes,
} from "@/lib/flux-charge";
import { drawArc } from "./charge-arcs";
import type { createChargeAssets } from "./charge-assets";
import { createBodyLightRenderer } from "./charge-body-light";
import {
  createBumperEdge,
  drawBumper,
  getBumperGlow as readBumperGlow,
} from "./charge-bumper";
import { createCoilRenderer } from "./charge-coils";
import { MARGIN } from "./charge-config";
import type { createChargeEffects } from "./charge-effects";
import { drawCarLamps, drawTwinkle } from "./charge-lights";
import { drawMotes } from "./charge-motes";
import { drawSliceBolts } from "./charge-slice-bolts";
import type { ChargeState } from "./charge-state";

interface PaintDependencies {
  assets: ReturnType<typeof createChargeAssets>;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  effects: ReturnType<typeof createChargeEffects>;
  height: number;
  renderShader: (now: number, offset: number) => boolean;
  slice: ReturnType<typeof getSliceTimes>;
  state: ChargeState;
  width: number;
}

export const createChargePaint = ({
  assets,
  canvas,
  context,
  effects,
  height,
  renderShader,
  slice,
  state,
  width,
}: PaintDependencies) => {
  const { getRift, isShown } = effects;
  const drawCoils = createCoilRenderer(context, width, height);
  const bumperEdge = createBumperEdge(width, height);
  const getBumper = () => bumperEdge(assets.outline.alpha);
  const getBumperGlow = (now: number) =>
    readBumperGlow(
      now,
      state.level,
      state.trip === "departing" && now - state.departedAt < slice.goneAt,
      state.departedAt,
      slice.noseAt
    );
  const lightCanvas = document.createElement("canvas");
  const lightContext = lightCanvas.getContext("2d");
  const renderBodyLight = createBodyLightRenderer(
    context,
    lightCanvas,
    lightContext,
    width,
    height
  );
  const resize = () => {
    state.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const scale = state.pixelRatio * 1.5;
    const pixelWidth = Math.round((width + MARGIN * 2) * scale);
    const pixelHeight = Math.round((height + MARGIN * 2) * scale);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(scale, 0, 0, scale, MARGIN * scale, MARGIN * scale);
    lightCanvas.width = Math.round(width * scale);
    lightCanvas.height = Math.round(height * scale);
  };
  const getLampLevels = (now: number) => {
    if (state.trip === "departing" && isShown(now)) {
      return { heads: 1, tails: 0.6 };
    }
    if (state.trip === "returning") {
      const landed = now - state.returnedAt - ARRIVAL.appearMs;
      const off = landed - ARRIVAL.slideMs - 1500;
      const on = landed < 0 ? 0 : 1 - Math.min(1, Math.max(0, off / 600));
      return { heads: on, tails: landed < ARRIVAL.slideMs ? 1 : on * 0.6 };
    }
    return { heads: state.level * 0.8, tails: state.level * 0.5 };
  };
  const drawBodyLight = (now: number, offset: number) => {
    const rift = getRift(now);
    const { heads } = getLampLevels(now);
    const bumperGlow = getBumperGlow(now);
    renderBodyLight({
      arcs: state.arcs,
      bumperGlow,
      getBumper,
      heads,
      lightMaps: assets.lightMaps,
      now,
      offset,
      photo: assets.outline.image,
      pixelRatio: state.pixelRatio,
      returning: state.trip === "returning",
      rift,
    });
  };
  const drawSlice = (now: number, offset: number) => {
    const elapsed = now - state.departedAt;
    const rift = getRift(now);
    if (
      state.trip !== "departing" ||
      rift.orb < 0.04 ||
      elapsed > slice.noseAt
    ) {
      return;
    }
    drawSliceBolts(
      context,
      state.sliceBolts,
      getBumper(),
      height,
      rift,
      now,
      offset
    );
  };
  const draw = (now: number, offset: number) => {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.restore();
    context.lineCap = "round";
    context.lineJoin = "round";
    if (isShown(now)) {
      const { heads, tails } = getLampLevels(now);
      drawCarLamps(context, width, height, heads, tails);
      drawBodyLight(now, offset);
      drawCoils(
        assets.outline.coils,
        state.pixelRatio,
        state.level,
        state.trip === "departing",
        state.departedAt,
        slice.noseAt,
        now
      );
      drawBumper(context, getBumper(), getBumperGlow(now));
    }
    drawSlice(now, offset);
    const rift = getRift(now);
    const parkedLead = DEPARTURE.orbLeadPx * CHARGE_ORB.lead;
    const focalX = state.trip === "parked" ? -parkedLead : rift.x;
    drawMotes(context, state.motes, height, focalX, now, offset);
    for (const arc of state.arcs) {
      drawArc(context, arc, now, assets.outline.alpha, width, height);
    }
    for (const twinkle of state.twinkles) {
      drawTwinkle(context, twinkle, now);
    }
    return renderShader(now, offset);
  };
  return { draw, getBumperGlow, resize };
};
