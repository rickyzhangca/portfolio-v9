import { getChargeBounds } from "./charge-bounds";
import { MAX_SHADER_PX, SHADER_DENSITY } from "./charge-config";
import type { Trip } from "./flux-charge";
import type {
  BackingSize,
  TripBounds,
  TripFrame,
  TripRenderer,
  TripTrails,
} from "./trip-renderer";

interface ShaderDependencies {
  canvas: HTMLCanvasElement;
  getBurning: () => TripTrails[];
  getFrame: (now: number, offset: number) => TripFrame | undefined;
  getPixelRatio: () => number;
  getRenderer: () => TripRenderer | undefined;
  height: number;
  igniteAt: number;
  width: number;
}

export const createChargeShader = ({
  canvas,
  getBurning,
  getFrame,
  getPixelRatio,
  getRenderer,
  height,
  igniteAt,
  width,
}: ShaderDependencies) => {
  let drawn = false;
  let boundsKey = "";
  let returnReserved = false;
  const getScale = (bounds: TripBounds) =>
    Math.min(
      getPixelRatio() * SHADER_DENSITY,
      MAX_SHADER_PX / bounds.width,
      MAX_SHADER_PX / bounds.height
    );
  const reserveReturn = (departure?: TripFrame) => {
    const bounds = getChargeBounds(
      width,
      height,
      igniteAt,
      getBurning(),
      true,
      false
    );
    const scale = getScale(bounds);
    getRenderer()?.reserve(
      Math.round(
        Math.max(
          bounds.width * scale,
          departure ? departure.bounds.width * departure.scale : 0
        )
      ),
      Math.round(
        Math.max(
          bounds.height * scale,
          departure ? departure.bounds.height * departure.scale : 0
        )
      )
    );
  };
  const place = (frame: TripFrame, backing: BackingSize) => {
    const { bounds, scale } = frame;
    const cssWidth = backing.width / scale;
    const cssHeight = backing.height / scale;
    const top =
      bounds.y - (backing.height - Math.round(bounds.height * scale)) / scale;
    const key = `${bounds.x},${top},${cssWidth},${cssHeight}`;
    if (key === boundsKey) {
      return;
    }
    boundsKey = key;
    canvas.style.left = `${bounds.x}px`;
    canvas.style.top = `${top}px`;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
  };
  const clear = () => {
    if (drawn) {
      canvas.width = 0;
      canvas.height = 0;
      boundsKey = "";
      drawn = false;
    }
  };
  const render = (
    now: number,
    offset: number,
    trip: Trip,
    departedAt: number
  ) => {
    const renderer = getRenderer();
    const frame = renderer ? getFrame(now, offset) : undefined;
    if (renderer && frame) {
      frame.scale = getScale(frame.bounds);
      if (
        !returnReserved &&
        trip === "departing" &&
        now - departedAt >= igniteAt - 30
      ) {
        reserveReturn(frame);
        returnReserved = true;
      }
      place(frame, renderer.render(frame));
      drawn = true;
      return true;
    }
    clear();
    return false;
  };
  return {
    clear,
    render,
    reserveReturn,
    resetReservation: () => {
      returnReserved = false;
    },
  };
};
