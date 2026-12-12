import { screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LAMP_LIFT } from "@/components/lighting/lamp-shadows";
import { deskLampAtom } from "@/context/atoms";
import { renderWithDesktopCanvas } from "@/test-utils/render-desktop-canvas";
import { createMockFunStack } from "@/test-utils/test-helpers";
import { FunProjectGroup } from "./fun-project-group";

vi.mock("../markdown-renderer", () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

const baseProps = {
  scale: 1,
  dragDisabled: false,
  repulsionOffset: { x: 0, y: 0 },
  onBringToFront: vi.fn(),
  onToggleExpanded: vi.fn(),
  onPositionUpdate: vi.fn(),
};

describe("fun project content", () => {
  afterEach(() => vi.restoreAllMocks());

  it("cancels pending layout reports when collapsed", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(500);
    const onContentLayoutMeasured = vi.fn();
    const item = createMockFunStack("fun-1");
    const { rerender } = renderWithDesktopCanvas(
      <FunProjectGroup
        {...baseProps}
        isExpanded
        item={item}
        onContentLayoutMeasured={onContentLayoutMeasured}
      />
    );
    await screen.findByText("A test fun project");
    rerender(
      <FunProjectGroup
        {...baseProps}
        isExpanded={false}
        item={item}
        onContentLayoutMeasured={onContentLayoutMeasured}
      />
    );
    expect(onContentLayoutMeasured).not.toHaveBeenCalled();
  });

  it("does not mount detail cards while collapsed", () => {
    const item = createMockFunStack("fun-1", 0, 0);
    renderWithDesktopCanvas(
      <FunProjectGroup {...baseProps} isExpanded={false} item={item} />
    );
    expect(screen.queryByText("Test Project")).toBeNull();
  });

  it("mounts detail cards when expanded", async () => {
    const item = createMockFunStack("fun-1", 0, 0);
    renderWithDesktopCanvas(
      <FunProjectGroup {...baseProps} isExpanded item={item} />
    );
    await screen.findByText("A test fun project");
    expect(screen.getByText("Test Project")).not.toBeNull();
  });

  it("lays detail cards on the desk under the lamp", async () => {
    const store = createStore();
    store.set(deskLampAtom, true);
    const { container } = renderWithDesktopCanvas(
      <Provider store={store}>
        <FunProjectGroup
          {...baseProps}
          isExpanded
          item={createMockFunStack("fun-1")}
        />
      </Provider>
    );
    await screen.findByText("A test fun project");
    expect(
      container
        .querySelector("[data-fun-content-card-index]")
        ?.getAttribute("data-lamp-shadow")
    ).toBe(String(LAMP_LIFT.card));
  });
});
