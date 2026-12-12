import { render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ARTICLE_COMPONENTS } from "./article-typography";

const Heading = ARTICLE_COMPONENTS.h2 as ComponentType<{
  children: ReactNode;
  id: string;
}>;
const Anchor = ARTICLE_COMPONENTS.a as ComponentType<{
  children: ReactNode;
  href: string;
}>;

describe("article in-page links", () => {
  it.each([
    "/writing/cn/ephemeral-design",
    // The path prerendering renders the article at.
    "/writing/cn/ephemeral-design/",
  ])("point at the article's own path from %s", (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Heading id="两份真相">两份真相</Heading>
        <Anchor href="#notes">notes</Anchor>
      </MemoryRouter>
    );
    const href = (name: string) =>
      decodeURI(screen.getByRole("link", { name }).getAttribute("href") ?? "");
    expect(href("两份真相")).toBe("/writing/cn/ephemeral-design#两份真相");
    expect(href("notes")).toBe("/writing/cn/ephemeral-design#notes");
  });
});
