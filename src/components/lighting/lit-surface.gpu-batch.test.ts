import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createElement,
  createMockGpu,
  ctx,
  frame,
  PAUSE_MS,
  settle,
  startSurface,
} from "./lit-surface-test-helpers";
import { lamp } from "./lit-surface-test-lamp";

vi.mock(
  "./desk-lamp",
  async () => (await import("./lit-surface-test-lamp")).deskLampMock
);

describe("resolution cap, pacing and GPU batching", () => {
  type GpuModule = typeof import("./gpu");
  let gpuModule: GpuModule;

  beforeEach(async () => {
    vi.resetModules();
    gpuModule = await import("./gpu");
    ctx.litSurface = await import("./lit-surface");
    ctx.clock = 0;
    lamp.wake.mockClear();
    vi.spyOn(performance, "now").mockImplementation(() => ctx.clock);
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(3);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    lamp.listeners.clear();
    lamp.heightPx = 240;
    lamp.nocturne = 0;
    lamp.nocturneAngleDeg = 125;
    lamp.nocturneElevationPx = 66;
    lamp.nocturneGlow = 1.15;
    document.body.replaceChildren();
  });

  it("batches multiple surface draws in a frame into one encoder and one queue submit", async () => {
    const mock = createMockGpu();
    const pipeline = {} as GPURenderPipeline;
    const bindGroup = {} as GPUBindGroup;
    const drawIntoMock = () => {
      gpuModule.drawQuad(
        mock.gpu,
        document.createElement("canvas"),
        mock.context,
        pipeline,
        bindGroup,
        { height: 64, width: 64 }
      );
    };

    // Outside a batch, each draw creates and submits its own encoder.
    expect(gpuModule.getFrameEncoder(mock.device)).toBeNull();
    drawIntoMock();
    expect(mock.device.createCommandEncoder).toHaveBeenCalledTimes(1);
    expect(mock.device.queue.submit).toHaveBeenCalledTimes(1);

    // Inside runLitSurface's flushDraws, surfaces share one encoder + submit.
    vi.mocked(mock.device.createCommandEncoder).mockClear();
    vi.mocked(mock.device.queue.submit).mockClear();
    mock.encoder.beginRenderPass.mockClear();

    const first = ctx.litSurface.runLitSurface({
      attach: () => Promise.resolve({ destroy: vi.fn() }),
      draw: drawIntoMock,
      element: createElement(0, 0),
      label: "First",
      onReady: vi.fn(),
    });
    const second = ctx.litSurface.runLitSurface({
      attach: () => Promise.resolve({ destroy: vi.fn() }),
      draw: drawIntoMock,
      element: createElement(120, 0),
      label: "Second",
      onReady: vi.fn(),
    });
    await settle();

    await frame({ x: 50, y: 50 }, PAUSE_MS);

    expect(mock.encoder.beginRenderPass).toHaveBeenCalledTimes(2);
    expect(mock.device.createCommandEncoder).toHaveBeenCalledTimes(1);
    expect(mock.device.queue.submit).toHaveBeenCalledTimes(1);
    expect(gpuModule.getFrameEncoder(mock.device)).toBeNull();
    first();
    second();
  });

  it("does not poison frameInterval on sub-vsync wake steps or halve budget on normal 60Hz jitter", async () => {
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(5);
    const surfaces = Array.from({ length: 12 }, () => startSurface());
    await settle();
    const drawsDuring = async (lampX: number, at: number) => {
      const before = surfaces.reduce(
        (sum, { draw }) => sum + draw.mock.calls.length,
        0
      );
      await frame({ x: lampX, y: 50 }, at);
      return (
        surfaces.reduce((sum, { draw }) => sum + draw.mock.calls.length, 0) -
        before
      );
    };

    let time = PAUSE_MS;
    let x = 50;
    const swing = () => (x === 50 ? 70 : 50);
    await drawsDuring(x, time);
    for (let index = 0; index < 80; index += 1) {
      time += 16;
      x = swing();
      // biome-ignore lint/performance/noAwaitInLoops: sequential frame pacing
      await drawsDuring(x, time);
    }
    time += 16;
    x = swing();
    expect(await drawsDuring(x, time)).toBe(12);

    // Simulate an idle sleep (88ms) followed by a 4.1ms sub-vsync wake step,
    // then steady 60Hz frames (~15-17ms): budget must remain intact at 12.
    time += 88;
    x += 20;
    await drawsDuring(x, time);
    time += 4.1;
    x += 20;
    await drawsDuring(x, time);
    for (const dt of [17.4, 15.8, 16.9, 15.2, 16.7]) {
      time += dt;
      x += 20;
      // biome-ignore lint/performance/noAwaitInLoops: sequential frame pacing
      expect(await drawsDuring(x, time)).toBe(12);
    }
  });
});
