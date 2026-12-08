import { act, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Sv1ViewerProps } from "@/cards/sv1/sv1-viewer";
import { CanvasEnvironmentContext } from "@/context/canvas-layout";
import { DESKTOP_CANVAS_LAYOUT, getCanvasLayout } from "@/lib/canvas-layout";
import { getDeskFrame } from "@/lib/slide-layout";
import { createMockFunStack } from "@/test-utils/test-helpers";
import { FunProjectGroup } from "./fun-project-group";

const viewer = vi.hoisted(() => ({
  props: null as Sv1ViewerProps | null,
}));

// The viewer animates with real layout; the stand-in reports its props.
vi.mock("@/cards/sv1/sv1-viewer", () => ({
  Sv1Viewer: (props: Sv1ViewerProps) => {
    viewer.props = props;
    return <div data-testid="sv1-viewer" />;
  },
}));

const baseProps = {
  dragDisabled: false,
  onBringToFront: vi.fn(),
  onDragEnd: vi.fn(),
  onDragStart: vi.fn(),
  onPositionUpdate: vi.fn(),
  repulsionOffset: { x: 0, y: 0 },
  scale: 1,
};

const item = createMockFunStack("fun-1");
item.card.content.items.push({
  ...item.card.content.items[0],
  link: { type: "Site", url: "https://example.com/second" },
  title: "Second project",
});

const Wrapper = ({
  children,
  compact = false,
}: {
  children: ReactNode;
  compact?: boolean;
}) => (
  <Provider store={createStore()}>
    <CanvasEnvironmentContext.Provider
      value={{
        isCoarsePointer: compact,
        layout: compact ? getCanvasLayout(390) : DESKTOP_CANVAS_LAYOUT,
      }}
    >
      {children}
    </CanvasEnvironmentContext.Provider>
  </Provider>
);

const press = (element: Element, moveBy = 0) => {
  fireEvent.pointerDown(element, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(element, {
    button: 0,
    clientX: 10 + moveBy,
    clientY: 10,
  });
};

const SECOND_PROJECT = /Second project/u;

describe("FunProjectGroup", () => {
  it("expands when an envelope is tapped, but not when it is dragged", () => {
    const onToggleExpanded = vi.fn();
    render(
      <Wrapper>
        <FunProjectGroup
          {...baseProps}
          isExpanded={false}
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    const envelope = screen.getByRole("button", {
      name: "View Second project",
    });
    press(envelope, 20);
    expect(onToggleExpanded).not.toHaveBeenCalled();
    press(envelope);
    expect(onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("lifts the pressed slide into the viewer and lays it back down", async () => {
    const onToggleExpanded = vi.fn();
    const { container, rerender } = render(
      <Wrapper>
        <FunProjectGroup
          {...baseProps}
          isExpanded={false}
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    press(screen.getByRole("button", { name: "View Second project" }));
    rerender(
      <Wrapper>
        <FunProjectGroup
          {...baseProps}
          isExpanded
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    expect(await screen.findByTestId("sv1-viewer")).toBeTruthy();
    expect(viewer.props?.initialIndex).toBe(1);
    expect(viewer.props?.open).toBe(true);

    // The viewer's copy stands in for the desk once it is shown.
    act(() => viewer.props?.onShown());
    expect(
      container.querySelector("[data-sv1-desk]")?.hasAttribute("data-lifted")
    ).toBe(true);
    // It reads SV-1's frame on the desk for the hand-off.
    const frame = getDeskFrame(item.card.content.items.length);
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(10, 20, frame.width * 2, frame.height * 2));
    expect(viewer.props?.getDesk()).toEqual({
      origin: { x: 10 + frame.device.x * 2, y: 20 + frame.device.y * 2 },
      scale: 2,
    });
    rect.mockRestore();

    rerender(
      <Wrapper>
        <FunProjectGroup
          {...baseProps}
          isExpanded={false}
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    expect(viewer.props?.open).toBe(false);
    act(() => viewer.props?.onClosed());
    expect(screen.queryByTestId("sv1-viewer")).toBeNull();
    expect(
      container.querySelector("[data-sv1-desk]")?.hasAttribute("data-lifted")
    ).toBe(false);
  });

  it("collapses through the viewer's close request", async () => {
    const onToggleExpanded = vi.fn();
    render(
      <Wrapper>
        <FunProjectGroup
          {...baseProps}
          isExpanded
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    await screen.findByTestId("sv1-viewer");
    viewer.props?.onRequestClose();
    expect(onToggleExpanded).toHaveBeenCalledTimes(1);
  });

  it("lists the projects as plain links on phones, with no SV-1", () => {
    const onToggleExpanded = vi.fn();
    const { container } = render(
      <Wrapper compact>
        <FunProjectGroup
          {...baseProps}
          isExpanded={false}
          item={item}
          onToggleExpanded={onToggleExpanded}
        />
      </Wrapper>
    );
    expect(container.querySelector("[data-sv1]")).toBeNull();
    expect(
      screen.getByRole("link", { name: SECOND_PROJECT }).getAttribute("href")
    ).toBe("https://example.com/second");
  });
});
