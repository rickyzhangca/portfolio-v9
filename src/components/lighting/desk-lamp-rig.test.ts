import { describe, expect, it } from "vitest";
import {
  cleanups,
  frames,
  lamp,
  settle,
  setupLampTests,
  step,
} from "./desk-lamp-test-helpers";

describe("lamp rig and entrance", () => {
  setupLampTests();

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

    const countBeforeMove = observed.length;
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 1100, clientY: 120 })
    );
    expect(frames.size).toBe(0);
    expect(observed.length).toBe(countBeforeMove);

    lamp.setLampConfig({
      ...lamp.getLampConfig(),
      nocturneAngleDeg: 200,
    });
    expect(frames.size).toBe(1);
    settle();
    expect(observed.length).toBeGreaterThan(countBeforeMove);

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
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 720, clientY: 840 })
    );
    const countBeforeSync = seen.length;
    lamp.syncPausedLampNow(true);
    expect(seen.length).toBe(countBeforeSync + 1);
    expect(seen.at(-1)).toEqual({ x: 720, y: 840 });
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
