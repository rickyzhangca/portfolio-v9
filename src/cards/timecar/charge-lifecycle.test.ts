import { afterEach, describe, expect, it, vi } from "vitest";
import { createChargeLifecycle } from "./charge-lifecycle";
import { createChargeState } from "./charge-state";

vi.mock("@/components/lighting/desk-lamp", () => ({
  setLampFlare: vi.fn(),
  wakeLamp: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
});

const setup = () => {
  const state = createChargeState("parked");
  const body = document.createElement("div");
  const canvas = document.createElement("canvas");
  const renderer = { destroy: vi.fn() };
  const assets = { disposed: false, renderer };
  const dim = { clear: vi.fn() };
  const dimLayer = { raise: vi.fn(), remove: vi.fn() };
  const plasmaLayer = { remove: vi.fn() };
  const loop = { cancel: vi.fn() };
  const scene = { shader: { clear: vi.fn() } };
  const context = {
    clearRect: vi.fn(),
    restore: vi.fn(),
    save: vi.fn(),
    setTransform: vi.fn(),
  };
  const startRef = { current: vi.fn() };
  const quenchRef = { current: vi.fn() };
  type Dependencies = Parameters<typeof createChargeLifecycle>[0];
  const lifecycle = createChargeLifecycle({
    assets: assets as unknown as Dependencies["assets"],
    body,
    canvas,
    context: context as unknown as Dependencies["context"],
    dim: dim as unknown as Dependencies["dim"],
    dimLayer: dimLayer as unknown as Dependencies["dimLayer"],
    glow: undefined,
    loop: loop as unknown as Dependencies["loop"],
    plasmaLayer: plasmaLayer as unknown as Dependencies["plasmaLayer"],
    quenchRef,
    scene: scene as unknown as Dependencies["scene"],
    startRef,
    state,
  });
  return {
    assets,
    body,
    canvas,
    context,
    dim,
    dimLayer,
    lifecycle,
    loop,
    plasmaLayer,
    quenchRef,
    renderer,
    scene,
    startRef,
    state,
  };
};

describe("charge lifecycle", () => {
  it("cancels the delayed steam upload and releases the runtime on disposal", () => {
    vi.useFakeTimers();
    const runtime = setup();
    const upload = vi.fn();
    runtime.state.steamTimer = window.setTimeout(upload, 100);
    runtime.body.style.transform = "translateX(10px)";
    runtime.canvas.style.transform = "translateX(10px)";
    const start = runtime.startRef.current;
    const quench = runtime.quenchRef.current;

    runtime.lifecycle.dispose();
    runtime.startRef.current();
    runtime.quenchRef.current();
    vi.runAllTimers();

    expect(upload).not.toHaveBeenCalled();
    expect(runtime.assets.disposed).toBe(true);
    expect(runtime.loop.cancel).toHaveBeenCalledOnce();
    expect(runtime.renderer.destroy).toHaveBeenCalledOnce();
    expect(runtime.dimLayer.remove).toHaveBeenCalledOnce();
    expect(runtime.plasmaLayer.remove).toHaveBeenCalledOnce();
    expect(runtime.body.style.transform).toBe("");
    expect(runtime.canvas.style.transform).toBe("");
    expect(start).not.toHaveBeenCalled();
    expect(quench).not.toHaveBeenCalled();
  });

  it("quenches a parked charge immediately and cancels its idle loop", () => {
    const runtime = setup();
    runtime.state.level = 1;
    runtime.state.fedOrb = 1;
    runtime.body.style.opacity = "0.5";

    runtime.lifecycle.quench();

    expect(runtime.state.level).toBe(0);
    expect(runtime.state.fedOrb).toBe(0);
    expect(runtime.dim.clear).toHaveBeenCalledOnce();
    expect(runtime.context.clearRect).toHaveBeenCalledOnce();
    expect(runtime.scene.shader.clear).toHaveBeenCalledOnce();
    expect(runtime.loop.cancel).toHaveBeenCalledOnce();
    expect(runtime.body.style.opacity).toBe("");
  });

  it("leaves an active trip running when the desk is obscured", () => {
    const runtime = setup();
    runtime.state.trip = "departing";
    runtime.state.level = 1;
    runtime.body.style.opacity = "0.5";

    runtime.lifecycle.quench();

    expect(runtime.state.level).toBe(1);
    expect(runtime.dim.clear).toHaveBeenCalledOnce();
    expect(runtime.context.clearRect).not.toHaveBeenCalled();
    expect(runtime.loop.cancel).not.toHaveBeenCalled();
    expect(runtime.body.style.opacity).toBe("0.5");
  });
});
