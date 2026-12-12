import { ASCII_CELL_H, ASCII_CELL_W } from "@/lib/ascii-meadow";
import {
  hitTestMossIpadScreen,
  MOSS_FLOOR,
  viewportToWorld,
} from "@/lib/moss-floor";
import { createMossBlurTargets } from "./moss-renderer-blur";
import type {
  BlurTargets,
  CloudTargets,
  SceneTarget,
  SharedMossGpu,
} from "./moss-renderer-gpu-types";
import { createCloudTargets, createSceneTarget } from "./moss-renderer-targets";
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
  let cloud: CloudTargets | null = null;
  let scene: SceneTarget | null = null;
  let blur: BlurTargets | null = null;
  let cssWidth = Math.max(1, canvas.clientWidth || window.innerWidth);
  let cssHeight = Math.max(1, canvas.clientHeight || window.innerHeight);
  let dpr = 1;
  const destroyScene = () => {
    blur?.destroy();
    blur = null;
    scene?.sceneTex.destroy();
    scene = null;
  };
  const ensureScene = () => {
    const width = Math.max(1, canvas.width);
    const height = Math.max(1, canvas.height);
    if (scene?.sceneTex.width !== width || scene.sceneTex.height !== height) {
      destroyScene();
      scene = createSceneTarget(shared, frameBuffer, width, height);
    }
    return scene;
  };
  const ensureCloud = (quality: number) => {
    const nominalWidth = Math.min(
      MAX_CLOUD_TEX_W,
      Math.round(cssWidth * CLOUD_RENDER_SCALE)
    );
    const cloudWidth = Math.max(240, Math.round(nominalWidth * quality));
    const cloudHeight = Math.max(
      160,
      Math.round((cloudWidth * cssHeight) / Math.max(1, cssWidth))
    );
    const cellCols = Math.max(1, Math.ceil(cssWidth / ASCII_CELL_W));
    const cellRows = Math.max(1, Math.ceil(cssHeight / ASCII_CELL_H));
    if (
      cloud?.cloudWidth === cloudWidth &&
      cloud.cloudHeight === cloudHeight &&
      cloud.cellCols === cellCols &&
      cloud.cellRows === cellRows
    ) {
      return cloud;
    }
    cloud?.destroy();
    cloud = createCloudTargets(shared, frameBuffer, {
      cellCols,
      cellRows,
      cloudHeight,
      cloudWidth,
    });
    onTargetsChanged();
    return cloud;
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
  };
  return {
    blur(active: boolean) {
      if (active) {
        const { sceneTex, sceneView } = ensureScene();
        blur ??= createMossBlurTargets(
          shared,
          frameBuffer,
          sceneTex,
          sceneView
        );
      } else {
        blur?.destroy();
        blur = null;
      }
      return blur;
    },
    destroy() {
      cloud?.destroy();
      destroyScene();
    },
    ensureCloud,
    ensureScene,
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
