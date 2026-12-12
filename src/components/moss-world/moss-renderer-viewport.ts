import { ASCII_CELL_H, ASCII_CELL_W } from "@/lib/ascii-meadow";
import {
  hitTestMossIpadScreen,
  MOSS_FLOOR,
  viewportToWorld,
} from "@/lib/moss-floor";
import type { RenderTargets, SharedMossGpu } from "./moss-renderer-gpu-types";
import {
  createRenderTargets,
  destroyRenderTargets,
} from "./moss-renderer-targets";
import type { MossRenderFrameState } from "./moss-renderer-types";

const MAX_RENDER_DPR = 2;
const CLOUD_RENDER_SCALE = 0.85;
const MAX_CLOUD_TEX_W = 1280;

export const createMossViewport = (
  canvas: HTMLCanvasElement,
  shared: SharedMossGpu,
  frameBuffer: GPUBuffer,
  onTargetsChanged: () => void
) => {
  let targets: RenderTargets | null = null;
  let cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
  let cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
  let dpr = 1;
  const destroyTargets = () => {
    if (!targets) {
      return;
    }
    destroyRenderTargets(targets);
    targets = null;
  };
  const ensure = (): RenderTargets => {
    const width = Math.max(1, canvas.width);
    const height = Math.max(1, canvas.height);
    const cloudWidth = Math.min(
      MAX_CLOUD_TEX_W,
      Math.max(240, Math.round(cssWidth * CLOUD_RENDER_SCALE))
    );
    const cloudHeight = Math.max(
      160,
      Math.round((cloudWidth * cssHeight) / Math.max(1, cssWidth))
    );
    const cellCols = Math.max(1, Math.ceil(cssWidth / ASCII_CELL_W));
    const cellRows = Math.max(1, Math.ceil(cssHeight / ASCII_CELL_H));
    if (
      targets &&
      targets.width === width &&
      targets.height === height &&
      targets.cloudWidth === cloudWidth &&
      targets.cloudHeight === cloudHeight &&
      targets.cellCols === cellCols &&
      targets.cellRows === cellRows
    ) {
      return targets;
    }
    destroyTargets();
    targets = createRenderTargets(shared, frameBuffer, {
      cellCols,
      cellRows,
      cloudHeight,
      cloudWidth,
      height,
      width,
    });
    onTargetsChanged();
    return targets;
  };
  const resize = (widthCss: number, heightCss: number, nextDpr: number) => {
    cssWidth = Math.max(1, widthCss);
    cssHeight = Math.max(1, heightCss);
    dpr = Math.min(MAX_RENDER_DPR, Math.max(1, nextDpr));
    const width = Math.max(1, Math.round(cssWidth * dpr));
    const height = Math.max(1, Math.round(cssHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ensure();
  };
  return {
    destroy: destroyTargets,
    ensure,
    get cssHeight() {
      return cssHeight;
    },
    get cssWidth() {
      return cssWidth;
    },
    get dpr() {
      return dpr;
    },
    hitTestScreen: (
      xNorm: number,
      yNorm: number,
      state: MossRenderFrameState
    ) => {
      const world = viewportToWorld(
        xNorm * cssWidth,
        yNorm * cssHeight,
        state.camera,
        cssWidth,
        cssHeight,
        MOSS_FLOOR
      );
      return hitTestMossIpadScreen(world.x, world.y, MOSS_FLOOR);
    },
    resize,
  };
};
