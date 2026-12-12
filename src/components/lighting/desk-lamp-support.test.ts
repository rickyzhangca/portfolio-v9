import { afterEach, describe, expect, it, vi } from "vitest";
import { isDeskLampSupported } from "./desk-lamp";

const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const FIREFOX_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0";
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

describe("isDeskLampSupported", () => {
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
