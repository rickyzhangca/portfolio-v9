import { act } from "@testing-library/react";
import type { ReactNode, Ref } from "react";
import { useImperativeHandle } from "react";
import { vi } from "vitest";
import type { CanvasItem, ViewportState } from "@/types/canvas";
import { createMockCard, createMockStack } from "@/test-utils/test-helpers";

/** Shared state behind the stand-in for the pan and zoom library. */
export const transform = {
  current: { positionX: 0, positionY: 0, scale: 1 },
  measureContent: undefined as
    | ((id: string, height: number) => void)
    | undefined,
  onPanningStop: undefined as
    | ((ref: { state: ViewportState }) => void)
    | undefined,
  onTransformed: undefined as
    | ((ref: { state: ViewportState }) => void)
    | undefined,
  lockAxisX: false as boolean | undefined,
  panDisabled: false,
  setTransform: vi.fn(),
};

/** Stands in for `react-zoom-pan-pinch`; mocked by each canvas test file. */
export const zoomPanMock = {
  TransformComponent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  TransformWrapper: ({
    children,
    ref,
    onTransform,
    onPanningStop,
    panning,
  }: {
    children: (controls: { resetTransform: () => void }) => ReactNode;
    ref: Ref<unknown>;
    onTransform: typeof transform.onTransformed;
    onPanningStop: typeof transform.onPanningStop;
    panning: { disabled: boolean; lockAxisX?: boolean };
  }) => {
    transform.onTransformed = onTransform;
    transform.onPanningStop = onPanningStop;
    transform.panDisabled = panning.disabled;
    transform.lockAxisX = panning.lockAxisX;
    useImperativeHandle(
      ref,
      () => ({
        instance: {
          get state() {
            return transform.current;
          },
        },
        setTransform: transform.setTransform,
        resetTransform: () => transform.setTransform(0, 0, 1),
      }),
      []
    );
    return children({ resetTransform: () => transform.setTransform(0, 0, 1) });
  },
};

/** Stands in for `CanvasItemRenderer`; mocked by each canvas test file. */
export const canvasItemMock = {
  CanvasItemRenderer: ({
    item,
    obscured,
    onActivate,
    onDragEnd,
    onDragStart,
    onToggleExpanded,
    setRootRef,
    isExpanded,
    isFocused,
    dragDisabled,
    onPositionUpdate,
    onContentLayoutMeasured,
  }: {
    item: CanvasItem;
    obscured?: boolean;
    onActivate: (id: string) => void;
    onDragEnd: () => void;
    onDragStart: (id: string) => void;
    onToggleExpanded: (id: string) => void;
    setRootRef: (id: string, element: HTMLDivElement | null) => void;
    isExpanded: boolean;
    isFocused: boolean;
    dragDisabled: boolean;
    onPositionUpdate: (id: string, position: { x: number; y: number }) => void;
    onContentLayoutMeasured: (id: string, height: number) => void;
  }) => {
    transform.measureContent = onContentLayoutMeasured;
    return (
      <div
        data-drag-disabled={dragDisabled}
        data-expanded={isExpanded}
        data-focused={isFocused}
        data-obscured={Boolean(obscured)}
        data-position={`${item.position.x},${item.position.y}`}
        data-testid={item.id}
        // biome-ignore lint/performance/noJsxPropsBind: test double rendered once per case
        ref={(el) => setRootRef(item.id, el)}
      >
        <button
          // biome-ignore lint/performance/noJsxPropsBind: test double rendered once per case
          onClick={() =>
            item.kind === "single"
              ? onActivate(item.id)
              : onToggleExpanded(item.id)
          }
          type="button"
        >
          {item.id}
        </button>
        <button
          // biome-ignore lint/performance/noJsxPropsBind: test double rendered once per case
          onMouseDown={() => onDragStart(item.id)}
          // biome-ignore lint/performance/noJsxPropsBind: test double rendered once per case
          onMouseUp={() => onDragEnd()}
          type="button"
        >
          Drag {item.id}
        </button>
        <button
          // biome-ignore lint/performance/noJsxPropsBind: test double rendered once per case
          onClick={() => onPositionUpdate(item.id, { x: 123, y: 456 })}
          type="button"
        >
          Move {item.id}
        </button>
      </div>
    );
  },
};

export const modalMocks = {
  AboutModal: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <button onClick={onClose} type="button">
        Close about
      </button>
    ) : null,
  ResumeModal: ({
    isOpen,
    onClose,
  }: {
    isOpen: boolean;
    onClose: () => void;
  }) =>
    isOpen ? (
      <button onClick={onClose} type="button">
        Close resume
      </button>
    ) : null,
  ArticleModal: () => null,
};

export const settle = () =>
  act(() => {
    vi.advanceTimersByTime(120);
  });
export const changedViewport = { positionX: 200, positionY: -100, scale: 1 };
export const pan = () =>
  act(() => {
    transform.current = changedViewport;
    transform.onPanningStop?.({ state: changedViewport });
  });
export const stack = () =>
  createMockStack("stack", 1800, 800, 1, undefined, [
    createMockCard("project"),
  ]);
