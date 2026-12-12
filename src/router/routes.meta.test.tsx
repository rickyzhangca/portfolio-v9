import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { meta as articleMeta } from "./article";
import { meta as homeMeta } from "./home";
import { meta as notFoundMeta } from "./not-found";
import { meta as rootMeta } from "./root";
import { metaArgs, setup } from "./routes-test-helpers";

vi.mock("@/app", async () => {
  const { TestCanvas } = await import("./routes-test-helpers");
  return { App: TestCanvas };
});
vi.mock("@/components/articles/article-content", () => ({
  ArticleContent: () => <p>Loaded article body</p>,
  loadArticle: vi.fn(() => Promise.resolve({})),
}));
afterEach(cleanup);

describe("writing route and canvas session", () => {
  it.each(["/writing/xx/ephemeral-design", "/writing/en/missing"])(
    "shows a safe 404 for %s",
    async (path) => {
      setup(path);
      await screen.findByRole("heading", { name: "Article not found" });
      expect(screen.queryByTestId("canvas")).toBeNull();
      expect(
        screen
          .getByRole("link", { name: "Return to portfolio" })
          .getAttribute("href")
      ).toBe("/");
    }
  );
  it.each(["/writing", "/missing"])(
    "provides a 404 for removed or unmatched route %s",
    async (path) => {
      setup(path);
      await screen.findByRole("heading", { level: 1, name: "Page not found" });
      expect(screen.queryByTestId("canvas")).toBeNull();
      expect(
        screen
          .getByRole("link", { name: "Return to portfolio" })
          .getAttribute("href")
      ).toBe("/");
    }
  );
  it("provides published and localized sharing metadata", () => {
    const args = {
      data: undefined,
      error: undefined,
      loaderData: undefined,
      location: {
        hash: "",
        key: "default",
        pathname: "/",
        search: "",
        state: null,
      },
      matches: [],
      params: { locale: "cn", slug: "ephemeral-design" },
    };
    const metadata = articleMeta(args) ?? [];
    expect(metadata).toContainEqual({ title: "瞬时设计 - Ricky Zhang" });
    expect(metadata).toContainEqual({
      href: "https://rickyzhang.me/writing/cn/ephemeral-design",
      rel: "canonical",
      tagName: "link",
    });
    expect(metadata).toContainEqual({
      content: "https://rickyzhang.me/writing/og/ephemeral-design-cn.png",
      property: "og:image",
    });
    expect(metadata).toContainEqual({
      href: "https://rickyzhang.me/writing/en/ephemeral-design",
      hrefLang: "x-default",
      rel: "alternate",
      tagName: "link",
    });
    expect(metadata).toContainEqual({
      content: "zh_CN",
      property: "og:locale",
    });
    const description = metadata.find(
      (tag) => tag && "name" in tag && tag.name === "description"
    );
    expect(description).toMatchObject({ content: expect.any(String) });
    expect(
      metadata.find(
        (tag) => tag && "property" in tag && tag.property === "og:description"
      )
    ).toMatchObject({ content: (description as { content: string }).content });
    expect(
      metadata.find((tag) => tag && "script:ld+json" in tag)
    ).toMatchObject({
      "script:ld+json": {
        "@type": "BlogPosting",
        datePublished: "2026-02-20",
        headline: "瞬时设计",
        inLanguage: "zh-CN",
      },
    });
    expect(
      articleMeta({ ...args, params: { locale: "xx", slug: "missing" } })
    ).toEqual([
      { title: "Article not found - Ricky Zhang" },
      { content: "noindex", name: "robots" },
    ]);
    expect(rootMeta()).toContainEqual({
      title: "Ricky Zhang - Design Engineer",
    });
  });
  it("gives the home page sharing metadata and a document title", async () => {
    const metadata = homeMeta(metaArgs("/"));
    expect(metadata).toContainEqual({
      href: "https://rickyzhang.me/",
      rel: "canonical",
      tagName: "link",
    });
    expect(metadata).toContainEqual({
      content: "https://rickyzhang.me/og.webp",
      property: "og:image",
    });
    expect(notFoundMeta(metaArgs("/missing"))).toContainEqual({
      content: "noindex",
      name: "robots",
    });
    setup("/");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Ricky Zhang - Design Engineer",
      })
    ).toBeTruthy();
  });
});
