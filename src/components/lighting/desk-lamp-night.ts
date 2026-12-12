const NIGHT_VARIABLES = ["--night", "--night-surface", "--night-ink"];
let writtenNight = -1;

const rampBetween = (value: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Mirrors the lighting blend into document tokens after listeners read the
 * DOM. Surface and ink ramps cross quickly enough to keep text readable.
 */
export const writeNightVariable = (nocturneMix: number) => {
  if (typeof document === "undefined") {
    return;
  }
  const value = Math.round(nocturneMix * 1000) / 1000;
  if (value === writtenNight) {
    return;
  }
  writtenNight = value;
  const { style } = document.documentElement;
  style.setProperty("--night", String(value));
  style.setProperty("--night-surface", rampBetween(value, 0.2, 0.8).toFixed(3));
  style.setProperty("--night-ink", rampBetween(value, 0.4, 0.6).toFixed(3));
};

export const clearNightVariable = () => {
  if (typeof document === "undefined") {
    return;
  }
  writtenNight = -1;
  for (const name of NIGHT_VARIABLES) {
    document.documentElement.style.removeProperty(name);
  }
};
