const CLOUD_BUDGET_MS = 9;
const RECOVERY_MS = 4.7;
const SLOW_SAMPLES = 8;
const FAST_SAMPLES = 16;
const REDUCED_SCALE = 70 / 85;

export const requestsMossAdaptiveQuality = (search: string) =>
  new URLSearchParams(search).get("moss-quality") === "adaptive";

export const createMossCloudQuality = () => {
  let scale = 1;
  let consecutive = 0;
  return {
    get scale() {
      return scale;
    },
    resetSamples() {
      consecutive = 0;
    },
    sample(ms: number) {
      if (!Number.isFinite(ms) || ms <= 0) {
        return;
      }
      const full = scale === 1;
      const shouldChange = full ? ms > CLOUD_BUDGET_MS : ms < RECOVERY_MS;
      consecutive = shouldChange ? consecutive + 1 : 0;
      if (consecutive >= (full ? SLOW_SAMPLES : FAST_SAMPLES)) {
        scale = full ? REDUCED_SCALE : 1;
        consecutive = 0;
      }
    },
  };
};
