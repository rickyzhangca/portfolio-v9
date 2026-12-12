import type { MossRenderFrameState } from "./moss-renderer-types";

export const captureMossFrame = async (
  canvas: HTMLCanvasElement,
  state: MossRenderFrameState,
  render: (state: MossRenderFrameState) => void,
  destroyed: boolean
): Promise<ImageBitmap | null> => {
  if (destroyed) {
    return null;
  }
  try {
    render(state);
    return await createImageBitmap(canvas);
  } catch {
    return null;
  }
};
