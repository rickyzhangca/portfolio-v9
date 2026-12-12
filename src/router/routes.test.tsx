import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setup } from "./routes-test-helpers";

vi.mock("@/app", async () => {
  const { TestCanvas } = await import("./routes-test-helpers");
  return { App: TestCanvas };
});
vi.mock("@/components/articles/article-content", () => ({
  ArticleContent: () => <p>Loaded article body</p>,
  loadArticle: vi.fn(() => Promise.resolve({})),
}));
afterEach(cleanup);

describe("toronto link", () => {
  it("lands on the canvas with the street map to open, then forgets it", async () => {
    const router = setup("/toronto");
    await screen.findByText("Opening streetmap-item");
    expect(router.state.location.pathname).toBe("/");
    fireEvent.click(screen.getByRole("button", { name: "Opened" }));
    await screen.findByText("Opening nothing");
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.location.state).toBeNull();
  });
});

describe("writing route and canvas session", () => {
  it("does not pop another history entry when close is pressed again during exit", async () => {
    const router = setup("/", ["/writing", "/"]);
    fireEvent.click(await screen.findByRole("button", { name: "Open essay" }));
    await screen.findByRole("dialog", { name: "Ephemeral Design" });
    const close = screen.getByRole("button", { name: "Close reader" });
    fireEvent.click(close);
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/");
    expect(document.activeElement?.id).toBe("article-trigger");
  });
  it("keeps the canvas mounted, replaces locale navigation and restores focus on close", async () => {
    const router = setup("/");
    fireEvent.click(await screen.findByRole("button", { name: "Increment" }));
    fireEvent.click(screen.getByRole("button", { name: "Open essay" }));
    await screen.findByRole("dialog", { name: "Ephemeral Design" });
    expect(screen.getByTestId("canvas").textContent).toContain("Count 1");
    fireEvent.click(screen.getByRole("link", { name: "中文" }));
    await screen.findByRole("dialog", { name: "瞬时设计" });
    expect(router.state.location.pathname).toBe("/writing/cn/ephemeral-design");
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    // Returning to the canvas must leave the reader mounted for its exit.
    expect(screen.getByRole("dialog", { name: "瞬时设计" })).toBeTruthy();
    await screen.findByRole("button", { name: "Open essay" });
    expect(router.state.location.pathname).toBe("/");
    expect(screen.getByText("Count 1")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement?.id).toBe("article-trigger")
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("renders a direct article without mounting the canvas or opening a dialog", async () => {
    setup("/writing/en/ephemeral-design");
    await screen.findByRole("heading", { level: 1, name: "Ephemeral Design" });
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Loaded article body")).toBeTruthy();
    const portfolio = screen.getByRole("link", { name: "Back to portfolio" });
    expect(portfolio.getAttribute("href")).toBe("/");
    fireEvent.click(portfolio);
    await screen.findByRole("button", { name: "Open essay" });
  });
  it("keeps the preview and reopened reader in the selected language", async () => {
    const router = setup("/");
    fireEvent.click(await screen.findByRole("button", { name: "Open essay" }));
    await screen.findByRole("dialog", { name: "Ephemeral Design" });
    fireEvent.click(screen.getByRole("link", { name: "中文" }));
    await screen.findByRole("dialog", { name: "瞬时设计" });
    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const preview = screen.getByRole("heading", { level: 2, name: "瞬时设计" });
    expect(preview.closest("article")?.getAttribute("lang")).toBe("zh-CN");
    fireEvent.click(screen.getByRole("button", { name: "Open essay" }));
    await screen.findByRole("dialog", { name: "瞬时设计" });
    expect(router.state.location.pathname).toBe("/writing/cn/ephemeral-design");
  });
});
