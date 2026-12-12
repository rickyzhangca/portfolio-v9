import { render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it } from "vitest";
import { lightingModeAtom } from "@/context/atoms";
import { DEFAULT_LAMP_CONFIG } from "@/lib/lamp-config";
import {
  createCamera,
  createCaster,
  DeskLampRoom,
  lamp,
  setupRoomTests,
  stepFrame,
} from "./desk-lamp-room-test-helpers";
import {
  getDeskProxies,
  LAMP_CAUSTIC_ATTRIBUTE,
  setDeskShadowPlaneReady,
} from "./desk-proxies";
import { LAMP_SHADOW_ATTRIBUTE } from "./lamp-shadows";

describe("DeskLampRoom appearance", () => {
  setupRoomTests();

  it("smoothly fades stack card shadows as cards tuck behind their folder cover and hides tucked shadows above DOF", () => {
    const camera = createCamera();
    const wrapper = document.createElement("div");
    wrapper.className = "canvas-entrance-item";
    wrapper.style.zIndex = "20";
    const cover = document.createElement("div");
    cover.setAttribute(LAMP_SHADOW_ATTRIBUTE, "12");
    cover.setAttribute("data-lamp-shape", "folder");
    Object.defineProperties(cover, {
      offsetHeight: { configurable: true, value: 340 },
      offsetWidth: { configurable: true, value: 240 },
    });
    cover.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 340, width: 240, x: 100, y: 100 });
    let cardX = 420;
    const cardSlot = document.createElement("div");
    cardSlot.setAttribute("data-lamp-stack-card", "");
    const cardCaster = document.createElement("div");
    cardCaster.setAttribute(LAMP_SHADOW_ATTRIBUTE, "12");
    Object.defineProperties(cardCaster, {
      offsetHeight: { configurable: true, value: 240 },
      offsetWidth: { configurable: true, value: 240 },
    });
    cardCaster.getBoundingClientRect = () =>
      DOMRect.fromRect({ height: 240, width: 240, x: cardX, y: 120 });
    cardSlot.appendChild(cardCaster);
    wrapper.append(cover, cardSlot);
    document.body.appendChild(wrapper);
    const backdrop = document.createElement("div");
    backdrop.setAttribute("data-dof-backdrop", "");
    backdrop.style.zIndex = "19";
    document.body.appendChild(backdrop);
    setDeskShadowPlaneReady(true);
    const { unmount } = render(<DeskLampRoom />);
    stepFrame();
    const fannedProxy = getDeskProxies().find((p) => p.element === cardCaster);
    expect(fannedProxy?.opacity).toBe(1);
    expect(cardCaster.style.filter).not.toBe("none");
    cardX = 154;
    stepFrame();
    const midProxy = getDeskProxies().find((p) => p.element === cardCaster);
    expect(midProxy?.opacity).toBeGreaterThan(0.1);
    expect(midProxy?.opacity).toBeLessThan(0.9);
    cardX = 112;
    stepFrame();
    expect(
      getDeskProxies().find((p) => p.element === cardCaster)
    ).toBeUndefined();
    expect(cardCaster.style.filter).toBe("none");
    unmount();
    backdrop.remove();
    camera.remove();
    wrapper.remove();
  });

  it("syncs .dark class, data-lighting, caustic proxies, and hides the 2D room overlay in Nocturne mode", () => {
    const camera = createCamera();
    const { caster, wrapper } = createCaster({ zIndex: 10 });
    caster.setAttribute(LAMP_CAUSTIC_ATTRIBUTE, "#10b981");
    const store = createStore();
    store.set(lightingModeAtom, "nocturne");
    lamp.nocturneMix = 1;
    lamp.heightPx = DEFAULT_LAMP_CONFIG.nocturneElevationPx;
    const { container, unmount } = render(
      <Provider store={store}>
        <DeskLampRoom />
      </Provider>
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.lighting).toBe("nocturne");
    expect(lamp.setLightingMode).toHaveBeenCalledWith("nocturne");
    stepFrame();
    const proxy = getDeskProxies().find((entry) => entry.element === caster);
    expect(proxy?.causticR).toBeCloseTo(16 / 255, 4);
    expect(proxy?.causticG).toBeCloseTo(185 / 255, 4);
    expect(proxy?.causticB).toBeCloseTo(129 / 255, 4);
    const overlayCanvas = container.querySelector("canvas");
    expect(overlayCanvas?.style.display).toBe("none");
    expect(overlayCanvas?.style.opacity).toBe("0");
    unmount();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.lighting).toBe("off");
    camera.remove();
    wrapper.remove();
  });
});
