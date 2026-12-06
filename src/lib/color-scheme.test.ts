import { expect, it } from "vitest";
import { isColorScheme, lightingModeForScheme } from "./color-scheme";

it("follows the system only in auto", () => {
  expect(lightingModeForScheme("auto", true)).toBe("nocturne");
  expect(lightingModeForScheme("auto", false)).toBe("lamp");
  expect(lightingModeForScheme("light", true)).toBe("lamp");
  expect(lightingModeForScheme("dark", false)).toBe("nocturne");
});

it("accepts only known schemes from storage", () => {
  expect(isColorScheme("dark")).toBe(true);
  expect(isColorScheme("sepia")).toBe(false);
  expect(isColorScheme(null)).toBe(false);
});
