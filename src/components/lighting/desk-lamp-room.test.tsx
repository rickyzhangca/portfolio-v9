import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  createCamera,
  createCaster,
  DeskLampRoom,
  lamp,
  setupRoomTests,
  stepFrame,
} from "./desk-lamp-room-test-helpers";
import { getDeskProxies, setDeskShadowPlaneReady } from "./desk-proxies";
import { LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";
import { claimLampShadow, isClaimedPlaneOwned } from "./lit-shadow";

describe("DeskLampRoom shadow loop", () => {
  setupRoomTests();

  it("caches casters and metadata across steady frames and refreshes on DOM mutations", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 10 });
    const onShadowsCast = vi.fn();

    const { unmount } = render(<DeskLampRoom onShadowsCast={onShadowsCast} />);

    const queryAllSpy = vi.spyOn(document, "querySelectorAll");
    const querySpy = vi.spyOn(document, "querySelector");
    const closestSpy = vi.spyOn(caster, "closest");
    const matchesSpy = vi.spyOn(caster, "matches");
    const casterQueries = () =>
      queryAllSpy.mock.calls.filter(
        ([selector]) => selector === `[${LAMP_SHADOW_ATTRIBUTE}]`
      ).length;

    // First frame populates caches and reports first cast.
    stepFrame();
    expect(onShadowsCast).toHaveBeenCalledTimes(1);
    expect(casterQueries()).toBe(1);
    const initialQueryCount = querySpy.mock.calls.length;
    const initialClosests = closestSpy.mock.calls.length;
    expect(matchesSpy).not.toHaveBeenCalled();

    // Steady frames skip querySelectorAll, querySelector and per-element closest() calls.
    stepFrame();
    stepFrame();
    expect(casterQueries()).toBe(1);
    expect(querySpy).toHaveBeenCalledTimes(initialQueryCount);
    expect(closestSpy).toHaveBeenCalledTimes(initialClosests);
    expect(matchesSpy).not.toHaveBeenCalled();
    expect(onShadowsCast).toHaveBeenCalledTimes(1);

    // Mutating an observed attribute invalidates the cache on the next frame.
    wrapper.setAttribute("data-lamp-dragging", "");
    stepFrame();
    expect(casterQueries()).toBe(2);
    expect(closestSpy.mock.calls.length).toBeGreaterThan(initialClosests);

    // Subsequent steady frame does not re-query.
    stepFrame();
    expect(casterQueries()).toBe(2);

    unmount();
    camera.remove();
    wrapper.remove();
  });

  it("reports the first cast only after the shadow plane settles and restores caster styles", async () => {
    const { startLampShadows } = await import("./desk-lamp-shadows");
    const { caster } = createCaster();
    caster.style.filter = "blur(2px)";
    caster.style.transition = "opacity 1s";
    caster.style.willChange = "transform";
    let settled = false;
    const onCast = vi.fn();
    const stop = startLampShadows(
      onCast,
      () => undefined,
      () => settled
    );

    stepFrame();
    expect(onCast).not.toHaveBeenCalled();
    expect(caster.style.filter).not.toBe("blur(2px)");
    settled = true;
    stepFrame();
    stepFrame();
    expect(onCast).toHaveBeenCalledTimes(1);
    stop();
    expect(caster.style.filter).toBe("blur(2px)");
    expect(caster.style.transition).toBe("opacity 1s");
    expect(caster.style.willChange).toBe("transform");
  });

  it("brings an initially distant folder's shadow into view on a pan during the entrance", () => {
    const camera = createCamera();
    const { caster } = createCaster({ y: 4000 });
    caster.setAttribute("data-lamp-shape", "folder");
    setDeskShadowPlaneReady(true);
    lamp.hidden = true;
    render(<DeskLampRoom />);
    stepFrame();
    stepFrame();
    expect(caster.style.filter).toBe("none");
    expect(getDeskProxies()[0]).toMatchObject({ cy: 4040, planeOwned: true });

    lamp.hidden = false;
    lamp.held = true;
    camera.getBoundingClientRect = () => DOMRect.fromRect({ y: -3900 });
    stepFrame();
    expect(getDeskProxies()[0]).toMatchObject({ cy: 140, planeOwned: true });

    lamp.held = false;
    camera.getBoundingClientRect = () => DOMRect.fromRect({ y: 0 });
    stepFrame();
    expect(getDeskProxies()).toHaveLength(0);
  });

  it("hands planeOwned state to claimed sprites and flips it when above a DOF backdrop", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 20 });
    const release = claimLampShadow(caster, { inside: false, ready: true });
    setDeskShadowPlaneReady(true);

    const { unmount } = render(<DeskLampRoom />);

    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(true);
    expect(getDeskProxies()).toHaveLength(1);
    expect(getDeskProxies()[0]?.planeOwned).toBe(true);

    // Adding a DOF backdrop below zIndex=20 hands shadow ownership back to the sprite.
    const backdrop = document.createElement("div");
    backdrop.setAttribute("data-dof-backdrop", "");
    backdrop.style.zIndex = "15";
    document.body.appendChild(backdrop);

    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(false);
    expect(getDeskProxies()[0]?.planeOwned).toBe(false);

    // Removing the DOF backdrop returns shadow ownership to DeskShadowPlane.
    backdrop.remove();
    stepFrame();
    expect(isClaimedPlaneOwned(caster)).toBe(true);
    expect(getDeskProxies()[0]?.planeOwned).toBe(true);

    unmount();
    release();
    camera.remove();
    wrapper.remove();
  });
});
