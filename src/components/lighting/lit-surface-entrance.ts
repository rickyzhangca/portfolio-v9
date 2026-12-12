const entranceDelayCache = new WeakMap<Element, number>();

export const readEntranceDelayMs = (itemRoot: Element | null) => {
  if (!itemRoot) {
    return 0;
  }
  const cached = entranceDelayCache.get(itemRoot);
  if (cached !== undefined) {
    return cached;
  }
  const ms =
    itemRoot instanceof HTMLElement
      ? Number.parseFloat(
          itemRoot.style.getPropertyValue("--entrance-delay")
        ) || 0
      : 0;
  entranceDelayCache.set(itemRoot, ms);
  return ms;
};

export const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
