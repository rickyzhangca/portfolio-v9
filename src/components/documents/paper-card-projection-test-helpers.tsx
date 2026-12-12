import type { CSSProperties, ReactNode } from "react";
import { vi } from "vitest";

export const reducedMotion = vi.fn(() => false);
export const paperLayout = {
  complete: undefined as (() => void) | undefined,
  start: undefined as (() => void) | undefined,
};
export const frameLoop = {
  cancelled: [] as (() => void)[],
  postRender: [] as (() => void)[],
};

export const createFramerMotionMock = () => ({
  cancelFrame: (callback: () => void) => frameLoop.cancelled.push(callback),
  frame: {
    postRender: (callback: () => void) => frameLoop.postRender.push(callback),
  },
  motion: {
    div: ({
      animate,
      children,
      layoutDependency,
      layoutId,
      onLayoutAnimationComplete,
      onLayoutAnimationStart,
      transition,
      ...elementProps
    }: {
      animate?: { opacity?: number };
      children?: ReactNode;
      layoutDependency?: boolean;
      layoutId?: string;
      onLayoutAnimationComplete?: () => void;
      onLayoutAnimationStart?: () => void;
      style?: CSSProperties;
      transition?: { duration?: number };
    }) => {
      if (onLayoutAnimationStart) {
        paperLayout.start = onLayoutAnimationStart;
        paperLayout.complete = onLayoutAnimationComplete;
      }
      return (
        <div
          data-fade-duration={
            transition?.duration === undefined
              ? undefined
              : String(transition.duration)
          }
          data-fade-opacity={
            animate?.opacity === undefined ? undefined : String(animate.opacity)
          }
          data-layout-dependency={
            layoutDependency === undefined
              ? undefined
              : String(layoutDependency)
          }
          data-layout-id={layoutId}
          {...elementProps}
        >
          {children}
        </div>
      );
    },
  },
  useReducedMotion: reducedMotion,
});

export const props = {
  inset: 16,
  layoutId: "document:writing:essay",
  size: { height: 360, width: 240 },
};
