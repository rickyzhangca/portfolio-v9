import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatVersionDate, getTimelineGeometry } from "@/lib/time-machine";
import { TimeMachine } from "./time-machine";
import { TIMELINE, WINDOW_COUNT } from "./time-machine-constants";

const SCALE_PATTERN = /scale\(([\d.]+)\)/u;

vi.mock("@/components/lighting/desk-lamp", () => ({ pauseLamp: vi.fn() }));
vi.mock("@/components/liquid-glass/engine", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/components/liquid-glass/engine")>();
  return { ...original, getGlassEngine: () => null };
});

beforeEach(() => {
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: vi.fn(),
  });
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
  } as MediaQueryList);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, "animate");
  vi.restoreAllMocks();
});

describe("time machine", () => {
  it("mounts frames only on open and retains them after returning", () => {
    const { setAttribute } = HTMLIFrameElement.prototype;
    vi.spyOn(HTMLIFrameElement.prototype, "setAttribute").mockImplementation(
      function (this: HTMLIFrameElement, name, value) {
        if (name === "src") {
          setAttribute.call(this, "srcdoc", "");
        }
        setAttribute.call(this, name, value);
      }
    );
    const canvas = document.createElement("div");
    const onClosed = vi.fn();
    const { container } = render(
      <TimeMachine
        canvasWindow={{ current: canvas }}
        onApproaching={vi.fn()}
        onClosed={onClosed}
        onLanding={vi.fn()}
      />
    );
    expect(container.querySelectorAll("iframe")).toHaveLength(0);

    const [version] = TIMELINE;
    fireEvent.click(
      screen.getByRole("button", {
        name: `Open the portfolio from ${formatVersionDate(version.date)}`,
      })
    );
    const iframe = container.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toBe(version.url);
    expect(container.querySelectorAll("iframe")).toHaveLength(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector("iframe")).toBe(iframe);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClosed).toHaveBeenCalledOnce();
  });

  it("does not restart the frame writer on a parent rerender", () => {
    const canvas = document.createElement("div");
    canvas.style.color = "red";
    const canvasWindow = { current: canvas };
    const props = {
      canvasWindow,
      onApproaching: vi.fn(),
      onClosed: vi.fn(),
      onLanding: vi.fn(),
    };
    const { rerender, unmount } = render(<TimeMachine {...props} />);
    canvas.style.transform = "translateX(42px)";

    const nextOnClosed = vi.fn();
    rerender(<TimeMachine {...props} onClosed={nextOnClosed} />);
    expect(canvas.style.transform).toBe("translateX(42px)");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(nextOnClosed).toHaveBeenCalledOnce();
    expect(props.onClosed).not.toHaveBeenCalled();
    unmount();
    expect(canvas.getAttribute("style")).toBe("color: red;");
  });

  it("completes both camera flights across parent rerenders", async () => {
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: false,
    } as MediaQueryList);
    const canvas = document.createElement("div");
    const canvasWindow = { current: canvas };
    const events: string[] = [];
    const props = {
      canvasWindow,
      onApproaching: () => events.push("approaching"),
      onClosed: () => events.push("closed"),
      onLanding: () => events.push("landing"),
    };
    const { rerender } = render(<TimeMachine {...props} />);
    const scale = () =>
      Number(SCALE_PATTERN.exec(canvas.style.transform)?.[1] ?? 1);
    const target = getTimelineGeometry(
      { height: window.innerHeight, width: window.innerWidth },
      WINDOW_COUNT
    ).timelineScale;
    await waitFor(() => expect(scale()).toBeLessThan(0.95));
    const onClosed = () => events.push("closed");
    rerender(<TimeMachine {...props} onClosed={onClosed} />);
    await waitFor(() => expect(scale()).toBeCloseTo(target, 3), {
      timeout: 5000,
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(events).toContain("closed"), { timeout: 5000 });
    expect(events).toEqual(["approaching", "landing", "closed"]);
  }, 12_000);
});
