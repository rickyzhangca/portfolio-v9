// @vitest-environment node
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  describeParagraphs,
  discoverArticles,
  generateArticles,
} from "./articles.ts";
import { createArticleDirectory } from "./articles.test-support.ts";

let directory: string;
const { IMAGE, article, imageArticle } = createArticleDirectory((created) => {
  directory = created;
});

describe("article content validation", () => {
  it("keeps draft titles and import paths out of browser manifests", () => {
    article("published-essay");
    article("secret-draft", { draft: true });
    const output = path.join(directory, ".generated");
    generateArticles(directory, output);
    expect(readFileSync(path.join(output, "loaders.ts"), "utf8")).not.toContain(
      "secret-draft"
    );
    expect(
      readFileSync(path.join(output, "catalogue.ts"), "utf8")
    ).not.toContain("secret-draft");
    expect(readFileSync(path.join(output, "loaders.ts"), "utf8")).toContain(
      "published-essay/en.mdx"
    );
    expect(
      readFileSync(path.join(output, "catalogue.ts"), "utf8")
    ).not.toContain("headings");
    expect(
      readFileSync(path.join(output, "previews.ts"), "utf8")
    ).not.toContain("secret-draft");
  });
  it("keeps previews and their images out of the catalogue every route loads", () => {
    imageArticle("published-essay", `Before.\n\n${IMAGE}`);
    const output = path.join(directory, ".generated");
    generateArticles(directory, output);
    const catalogue = readFileSync(path.join(output, "catalogue.ts"), "utf8");
    const previews = readFileSync(path.join(output, "previews.ts"), "utf8");
    expect(catalogue).toContain('"title"');
    expect(catalogue).not.toContain('"preview"');
    expect(catalogue).not.toContain("articlePreviewImage");
    expect(previews).toContain('"published-essay": {');
    expect(previews).toContain('"src": articlePreviewImage0');
  });
  it("orders published articles deterministically and excludes drafts", () => {
    article("older", { published: "2025-01-01" });
    article("z-last");
    article("a-first");
    article("secret-draft", { draft: true });
    expect(discoverArticles(directory).map(({ slug }) => slug)).toEqual([
      "a-first",
      "z-last",
      "older",
    ]);
  });
  it("supports a single language without inventing translations", () => {
    article("one-language");
    expect(Object.keys(discoverArticles(directory)[0].translations)).toEqual([
      "en",
    ]);
  });
  it("rejects a declared translation without a body", () => {
    article("missing-language", { chinese: true });
    expect(() => discoverArticles(directory)).toThrow("missing cn.mdx");
  });
  it.each(["2026-02-30", "2026-2-01", "not-a-date"])(
    "rejects invalid published date %s",
    (published) => {
      article("bad-date", { published });
      expect(() => discoverArticles(directory)).toThrow("valid YYYY-MM-DD");
    }
  );
  it("rejects string draft flags", () => {
    article("bad-draft", { draft: "true" });
    expect(() => discoverArticles(directory)).toThrow(
      "draft must be a boolean"
    );
  });
});

describe("article descriptions", () => {
  it("uses short opening prose as is and joins paragraphs up to the limit", () => {
    expect(describeParagraphs(["Short  opening\nline."], "en")).toBe(
      "Short opening line."
    );
    expect(describeParagraphs(["One.", "Two."], "en")).toBe("One. Two.");
  });
  it("ends on a sentence when one fits, otherwise on a word with an ellipsis", () => {
    const sentence = `${"word ".repeat(20).trim()}.`;
    expect(
      describeParagraphs([`${sentence} ${"more ".repeat(30)}`], "en")
    ).toBe(sentence);
    const run = describeParagraphs(["alpha ".repeat(60)], "en");
    expect(run.endsWith("alpha…")).toBe(true);
    expect(Array.from(run).length).toBeLessThanOrEqual(155);
  });
  it("cuts Chinese prose by character", () => {
    const description = describeParagraphs(["设计".repeat(60)], "cn");
    expect(Array.from(description)).toHaveLength(80);
    expect(description.endsWith("…")).toBe(true);
  });
  it("derives a description from the body and honours a localized override", () => {
    article("derived", { body: "Opening paragraph.\n\n## Section\n\nMore." });
    article("override", { description: { en: "Hand-written summary." } });
    article("invalid", { description: { en: " " } });
    expect(() => discoverArticles(directory)).toThrow(
      "description.en must be a non-empty string"
    );
    rmSync(path.join(directory, "invalid"), { recursive: true });
    const [derived, override] = discoverArticles(directory).sort((a, b) =>
      a.slug.localeCompare(b.slug)
    );
    expect(derived?.translations.en?.description).toBe("Opening paragraph.");
    expect(override?.translations.en?.description).toBe(
      "Hand-written summary."
    );
  });
});
