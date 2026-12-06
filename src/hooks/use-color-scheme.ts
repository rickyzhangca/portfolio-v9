import { useStore } from "jotai";
import { useEffect, useSyncExternalStore } from "react";
import { colorSchemeAtom, lightingModeAtom } from "@/context/atoms";
import { type ColorScheme, lightingModeForScheme } from "@/lib/color-scheme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Whether the system asks for dark; false where it cannot be asked. */
export const prefersDarkScheme = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(DARK_QUERY).matches;

const subscribeToSystemScheme = (onChange: () => void) => {
  if (typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** The system's light or dark preference, as it changes. */
export const usePrefersDarkScheme = () =>
  useSyncExternalStore(subscribeToSystemScheme, prefersDarkScheme, () => false);

/** The lamp mode a scheme shows right now. */
export const resolveLightingMode = (scheme: ColorScheme) =>
  lightingModeForScheme(scheme, prefersDarkScheme());

/**
 * In auto, follows the system when it switches between light and dark while
 * the page is open. Only while the lamp runs: without it there is no dark desk.
 */
export const useSystemColorScheme = () => {
  const store = useStore();

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia(DARK_QUERY);
    const handleChange = () => {
      const mode = store.get(lightingModeAtom);
      if (mode === "off" || store.get(colorSchemeAtom) !== "auto") {
        return;
      }
      const next = lightingModeForScheme("auto", query.matches);
      if (next !== mode) {
        store.set(lightingModeAtom, next);
      }
    };
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, [store]);
};
