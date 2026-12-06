import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { ArticleMetadata } from "@/types/article";
import { ArticleLanguageSwitch } from "./article-language-switch";

const translation = { description: "", readingMinutes: 1, title: "Title" };

const renderSwitch = (article: ArticleMetadata) =>
  render(
    <MemoryRouter>
      <ArticleLanguageSwitch article={article} locale="cn" />
    </MemoryRouter>
  );

afterEach(cleanup);

describe("ArticleLanguageSwitch", () => {
  it("links each language from one glass button group", () => {
    renderSwitch({
      published: "2026-01-01",
      slug: "sample",
      translations: { cn: translation, en: translation },
    });

    const group = screen.getByRole("toolbar", { name: "Article language" });
    expect(group.hasAttribute("data-glass-host")).toBe(true);
    const links = within(group).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["EN", "中文"]);
    expect(links[1].getAttribute("aria-current")).toBe("page");
    expect(links[0].getAttribute("aria-current")).toBeNull();
    expect(links[1].getAttribute("lang")).toBe("zh-CN");
  });

  it("offers only the languages the article is written in", () => {
    renderSwitch({
      published: "2026-01-01",
      slug: "sample",
      translations: { cn: translation },
    });

    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["中文"]
    );
  });
});
