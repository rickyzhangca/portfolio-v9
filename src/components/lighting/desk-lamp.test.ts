import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let lamp: typeof import("./desk-lamp");
let frames: Map<number, FrameRequestCallback>;
let clock = 0;
const cleanups: (() => void)[] = [];

const step = () => {
  clock += 1000 / 60;
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) {
    callback(clock);
  }
};

const settle = () => {
  for (let count = 0; frames.size && count < 300; count += 1) {
    step();
  }
  expect(frames.size).toBe(0);
};

describe("demand-driven lamp", () => {
  beforeEach(async () => {
    vi.resetModules();
    frames = new Map();
    clock = 0;
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      id += 1;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (frame: number) =>
      frames.delete(frame)
    );
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    lamp = await import("./desk-lamp");
  });

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
      cleanup();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("runs all reads before writes, then sleeps without another frame", () => {
    const order: string[] = [];
    cleanups.push(
      lamp.subscribeLamp(() => {
        order.push("read first");
        return () => order.push("write first");
      }),
      lamp.subscribeLamp(() => {
        order.push("read second");
        return () => order.push("write second");
      })
    );
    expect(frames.size).toBe(1);
    step();
    expect(order).toEqual([
      "read first",
      "read second",
      "write first",
      "write second",
    ]);
    expect(frames.size).toBe(0);
  });

  it("runs early, normal, and late phases in deterministic order regardless of registration order", () => {
    const order: string[] = [];
    cleanups.push(
      lamp.subscribeLamp(() => {
        order.push("late");
      }, "late"),
      lamp.subscribeLamp(() => {
        order.push("normal");
      }),
      lamp.subscribeLamp(() => {
        order.push("early");
      }, "early")
    );
    step();
    expect(order).toEqual(["early", "normal", "late"]);
  });

  it("follows the pointer to convergence and sleeps again", () => {
    const read = vi.fn();
    cleanups.push(lamp.subscribeLamp(read));
    settle();
    clock += 10_000;
    const before = { ...lamp.getLampPointer() };
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 800, clientY: 500 })
    );
    step();
    expect(read.mock.calls.at(-1)?.[2]).toBeCloseTo(1 / 60);
    expect(lamp.getLampPointer().x).toBeGreaterThan(before.x);
    expect(lamp.getLampPointer().x).toBeLessThan(800);
    settle();
    expect(lamp.getLampPointer()).toEqual({ x: 800, y: 500 });
  });

  it.each([
    "wheel",
    "keydown",
    "keyup",
    "pointerout",
    "resize",
    "click",
    "focusin",
  ])("wakes for %s and stops once idle", (event) => {
    cleanups.push(lamp.subscribeLamp(() => undefined));
    settle();
    window.dispatchEvent(new Event(event));
    expect(frames.size).toBe(1);
    settle();
  });

  it("wakes for new subscribers, settings, shadow holds and flare changes", () => {
    cleanups.push(lamp.subscribeLamp(() => undefined));
    settle();
    cleanups.push(lamp.subscribeLamp(() => undefined));
    expect(frames.size).toBe(1);
    settle();
    lamp.setLampConfig({ ...lamp.getLampConfig(), heightPx: 300 });
    expect(frames.size).toBe(1);
    settle();
    lamp.holdLampShadows(true);
    expect(frames.size).toBe(1);
    settle();
    lamp.holdLampShadows(false);
    expect(frames.size).toBe(1);
    settle();
    const flare = { brightness: 1, weight: 1, x: 100, y: 200 };
    lamp.setLampFlare(flare);
    settle();
    expect(lamp.getLampIntensity()).toBe(3);
    lamp.setLampFlare({ ...flare });
    expect(frames.size).toBe(0);
    lamp.setLampFlare(null);
    expect(frames.size).toBe(1);
    settle();
    expect(lamp.getLampIntensity()).toBe(1);
  });

  it("stays awake while a listener has pending animation or drawing work", () => {
    let remaining = 20;
    cleanups.push(
      lamp.subscribeLamp(() => {
        remaining -= 1;
        if (remaining > 0) {
          return lamp.wakeLamp;
        }
      })
    );
    settle();
    expect(remaining).toBe(0);
  });

  it("cancels paused frames and resumes only after every pause is released", () => {
    const read = vi.fn();
    cleanups.push(lamp.subscribeLamp(read));
    lamp.pauseLamp(true);
    lamp.pauseLamp(true, "reader");
    expect(frames.size).toBe(0);
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 900, clientY: 600 })
    );
    expect(frames.size).toBe(0);
    lamp.pauseLamp(false);
    expect(frames.size).toBe(0);
    lamp.pauseLamp(false, "reader");
    expect(frames.size).toBe(1);
    settle();
    expect(lamp.getLampPointer()).toEqual({ x: 900, y: 600 });
    expect(lamp.isLampCatchingUp()).toBe(false);
  });

  it("sleeps in a hidden tab and wakes on return", () => {
    cleanups.push(lamp.subscribeLamp(() => undefined));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(0);
    lamp.wakeLamp();
    expect(frames.size).toBe(0);
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.size).toBe(1);
    settle();
  });

  it("removes wake listeners with the last subscriber", () => {
    const stop = lamp.subscribeLamp(() => undefined);
    stop();
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 100, clientY: 100 })
    );
    window.dispatchEvent(new Event("wheel"));
    lamp.wakeLamp();
    expect(frames.size).toBe(0);
  });

  it("eases into stationary Nocturne mode and ignores idle pointer moves once settled", () => {
    const observed: { x: number; y: number }[] = [];
    cleanups.push(
      lamp.subscribeLamp((pos) => {
        observed.push({ ...pos });
      })
    );
    settle();
    expect(lamp.getNocturneMix()).toBe(0);
    expect(lamp.getEffectiveLampHeight()).toBe(240);

    lamp.setLightingMode("nocturne");
    expect(frames.size).toBe(1);
    step();
    expect(lamp.getNocturneMix()).toBeGreaterThan(0);
    expect(lamp.getNocturneMix()).toBeLessThan(1);
    expect(lamp.isLampCatchingUp()).toBe(true);

    settle();
    expect(lamp.getNocturneMix()).toBe(1);
    expect(lamp.getEffectiveLampHeight()).toBe(66);
    expect(lamp.isLampCatchingUp()).toBe(false);

    // Moving the pointer in settled Nocturne mode must not schedule any frame.
    const countBeforeMove = observed.length;
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 1100, clientY: 120 })
    );
    expect(frames.size).toBe(0);
    expect(observed.length).toBe(countBeforeMove);

    // Tuning Nocturne config still wakes the loop for one update, then sleeps.
    lamp.setLampConfig({
      ...lamp.getLampConfig(),
      nocturneAngleDeg: 200,
    });
    expect(frames.size).toBe(1);
    settle();
    expect(observed.length).toBeGreaterThan(countBeforeMove);

    // Switching back to Desk Lamp glides nocturneMix back to 0.
    lamp.setLightingMode("lamp");
    settle();
    expect(lamp.getNocturneMix()).toBe(0);
    expect(lamp.getEffectiveLampHeight()).toBe(240);
  });

  it("publishes the day-to-night glide as --night variables", () => {
    const root = document.documentElement;
    lamp.setLightingMode("lamp");
    cleanups.push(lamp.subscribeLamp(() => undefined));
    step();
    expect(root.style.getPropertyValue("--night")).toBe("0");

    lamp.setLightingMode("nocturne");
    step();
    const midway = Number(root.style.getPropertyValue("--night"));
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(1);
    // Ink crosses its surface late, around the middle of the glide.
    expect(Number(root.style.getPropertyValue("--night-ink"))).toBeLessThan(
      Number(root.style.getPropertyValue("--night-surface")) + 1e-6
    );
    settle();
    expect(root.style.getPropertyValue("--night")).toBe("1");
    expect(root.style.getPropertyValue("--night-ink")).toBe("1.000");

    lamp.setLightingMode("off");
    expect(root.style.getPropertyValue("--night")).toBe("");
  });

  it("snaps directly into Nocturne when enabled before subscribers attach", () => {
    lamp.setLightingMode("nocturne");
    expect(lamp.getNocturneMix()).toBe(1);
    expect(lamp.getEffectiveLampHeight()).toBe(66);
    cleanups.push(lamp.subscribeLamp(() => undefined));
    step();
    expect(lamp.getNocturneMix()).toBe(1);
    expect(frames.size).toBe(0);
  });

  it("publishes an authoritative screen-space StudioRig with horizon strip endpoints and unit softbox", () => {
    cleanups.push(lamp.subscribeLamp(() => undefined));
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 600, clientY: 320 })
    );
    settle();

    const lampRig = lamp.getStudioRig();
    expect(lampRig.nocturne).toBe(0);
    expect(lampRig.lamp).toEqual({ x: 600, y: 320, z: 240 });
    expect(lampRig.horizon.z).toBe(66);
    expect(
      Math.hypot(
        lampRig.softboxDir.x,
        lampRig.softboxDir.y,
        lampRig.softboxDir.z
      )
    ).toBeCloseTo(1, 5);
    const stripHalf =
      Math.hypot(
        lampRig.horizon.bx - lampRig.horizon.ax,
        lampRig.horizon.by - lampRig.horizon.ay
      ) / 2;
    const expectedHalf =
      Math.max(window.innerWidth || 1440, window.innerHeight || 900) * 0.48;
    expect(stripHalf).toBeCloseTo(expectedHalf, 3);

    lamp.setLightingMode("nocturne");
    step();
    const midRig = lamp.getStudioRig();
    expect(midRig.nocturne).toBeGreaterThan(0);
    expect(midRig.nocturne).toBeLessThan(1);
    // Handheld lamp keeps tracking the pointer even during Nocturne transition.
    expect(midRig.lamp).toEqual({ x: 600, y: 320, z: 240 });

    settle();
    const nocturneRig = lamp.getStudioRig();
    expect(nocturneRig.nocturne).toBe(1);
    expect(nocturneRig.horizon.cx).toBeCloseTo(
      (nocturneRig.horizon.ax + nocturneRig.horizon.bx) / 2,
      4
    );
    expect(nocturneRig.horizon.cy).toBeCloseTo(
      (nocturneRig.horizon.ay + nocturneRig.horizon.by) / 2,
      4
    );
  });

  it("tracks the entrance start timestamp across hide and hold transitions", () => {
    lamp.hideLampScene(true);
    expect(lamp.getLampEntranceStart()).toBeNull();
    lamp.hideLampScene(false);
    lamp.holdLampShadows(true);
    const started = lamp.getLampEntranceStart();
    expect(started).not.toBeNull();
    // Releasing the hold preserves the start timestamp so shadows finish deepening.
    lamp.holdLampShadows(false);
    expect(lamp.getLampEntranceStart()).toBe(started);
    lamp.hideLampScene(true);
    expect(lamp.getLampEntranceStart()).toBeNull();
    lamp.hideLampScene(false);
  });

  it("pre-syncs paused listeners via syncPausedLampNow and glides smoothly on resume", () => {
    const seen: { x: number; y: number }[] = [];
    cleanups.push(
      lamp.subscribeLamp((pos) => {
        seen.push({ ...pos });
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 200, clientY: 150 })
    );
    settle();

    lamp.pauseLamp(true, "moss-world");
    // Cursor moves to a close button while paused.
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 720, clientY: 840 })
    );
    const countBeforeSync = seen.length;
    lamp.syncPausedLampNow(true);
    expect(seen.length).toBe(countBeforeSync + 1);
    expect(seen.at(-1)).toEqual({ x: 720, y: 840 });

    // Cursor drifts slightly before landing; unpausing glides instead of teleporting.
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 900, clientY: 840 })
    );
    lamp.pauseLamp(false, "moss-world");
    step();
    const afterFirstResume = seen.at(-1);
    expect(afterFirstResume?.x).toBeGreaterThan(720);
    expect(afterFirstResume?.x).toBeLessThan(900);
  });
});

const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const FIREFOX_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0";
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

describe("isDeskLampSupported", () => {
  let isDeskLampSupported: typeof import("./desk-lamp").isDeskLampSupported;

  beforeEach(async () => {
    ({ isDeskLampSupported } = await import("./desk-lamp"));
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
  });

  it("skips browsers without WebGPU", () => {
    expect(isDeskLampSupported()).toBe(false);
  });

  it.each([
    ["Chrome on a phone", ["Chromium", "Google Chrome"], "Android", true],
    [
      "Chrome on an Android tablet",
      ["Chromium", "Google Chrome"],
      "Android",
      false,
    ],
    ["a browser with no Chromium brand", ["Google Chrome"], "macOS", false],
  ])("skips %s", (_, brands, platform, mobile) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      userAgentData: {
        brands: brands.map((brand) => ({ brand })),
        mobile,
        platform,
      },
    });
    expect(isDeskLampSupported()).toBe(false);
  });

  it.each([
    ["Firefox on a Mac", FIREFOX_MAC, 0],
    ["Chrome without client hints", CHROME_MAC, 0],
    ["an iPad asking for the desktop site", SAFARI_MAC, 5],
  ])("skips %s", (_, userAgent, maxTouchPoints) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      maxTouchPoints,
      userAgent,
    });
    expect(isDeskLampSupported()).toBe(false);
  });

  it("runs in Safari on a Mac", () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      maxTouchPoints: 0,
      userAgent: SAFARI_MAC,
    });
    expect(isDeskLampSupported()).toBe(true);
  });

  it("runs without client hints when forced", () => {
    vi.stubGlobal("navigator", { ...navigator, gpu: {} });
    window.history.replaceState(null, "", "/?lamp=force");
    expect(isDeskLampSupported()).toBe(true);
  });

  it.each([
    ["Google Chrome", "macOS"],
    ["Microsoft Edge", "Windows"],
    ["Brave", "Linux"],
    ["Not?A_Brand", "Chrome OS"],
  ])("runs in desktop %s on %s", (brand, platform) => {
    vi.stubGlobal("navigator", {
      ...navigator,
      gpu: {},
      userAgentData: {
        brands: [{ brand: "Chromium" }, { brand }],
        mobile: false,
        platform,
      },
    });
    expect(isDeskLampSupported()).toBe(true);
  });
});
