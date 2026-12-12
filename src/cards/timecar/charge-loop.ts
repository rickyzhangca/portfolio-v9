interface ChargeLoopOptions {
  isDisposed: () => boolean;
  requestOutline: () => void;
  resize: () => void;
  run: (now: number, dt: number) => boolean;
}

export const createChargeLoop = ({
  isDisposed,
  requestOutline,
  resize,
  run,
}: ChargeLoopOptions) => {
  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    frame = 0;
    if (isDisposed()) {
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (run(now, dt)) {
      frame = requestAnimationFrame(tick);
    }
  };
  return {
    cancel: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    start: () => {
      requestOutline();
      if (frame || isDisposed()) {
        return;
      }
      resize();
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
  };
};
