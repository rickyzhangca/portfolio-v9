// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { discoverArticles, generateArticles } from "./articles.ts";
import { createArticleDirectory } from "./articles.test-support.ts";

let directory: string;
const { IMAGE, article, imageArticle } = createArticleDirectory((created) => {
  directory = created;
});

describe("article content validation", () => {
  it("bounds image blocks and Unicode alt text with the existing preview budgets", () => {
    imageArticle("many-images", `Before.\n\n${`${IMAGE}\n\n`.repeat(40)}`);
    imageArticle(
      "unicode-image",
      `Before.\n\n<Picture src={diagram} alt="${"😀".repeat(5000)}" width={734} height={412} />\n\nAfter.`
    );
    const articles = discoverArticles(directory);
    expect(articles[0].translations.en?.preview).toHaveLength(16);
    const preview = articles[1].translations.en?.preview ?? [];
    expect(preview).toHaveLength(2);
    expect(
      preview.reduce((sum, block) => sum + Array.from(block.text).length, 0)
    ).toBe(4000);
  });
  it("deduplicates localized and nested image imports and emits URL references without inline assets or MDX", () => {
    imageArticle(
      "with-images",
      `Before \`{"src": "articlePreviewImage0"}\`.\n\n> ${IMAGE}\n\n- An item\n\n  ${IMAGE}\n`,
      true
    );
    const output = path.join(directory, ".generated");
    generateArticles(directory, output);
    const source = readFileSync(path.join(output, "previews.ts"), "utf8");
    expect(source.match(/import articlePreviewImage/gu)).toHaveLength(1);
    expect(source).toContain('assets/diagram.svg?no-inline"');
    expect(source).toContain('"src": articlePreviewImage0');
    expect(source).toContain('\\"src\\": \\"articlePreviewImage0\\"');
    expect(source).not.toContain(`${directory}/with-images`);
    expect(source).not.toContain(".mdx");
    expect(source).not.toContain("data:image");
  });
  it("does not publish image imports from drafts", () => {
    imageArticle("published", `Before.\n\n${IMAGE}`);
    const draft = imageArticle("secret-draft", `Before.\n\n${IMAGE}`);
    const meta = JSON.parse(
      readFileSync(path.join(draft, "meta.json"), "utf8")
    );
    writeFileSync(
      path.join(draft, "meta.json"),
      JSON.stringify({ ...meta, draft: true })
    );
    const output = path.join(directory, ".generated");
    generateArticles(directory, output);
    expect(
      readFileSync(path.join(output, "previews.ts"), "utf8")
    ).not.toContain("secret-draft");
  });
  it("retains separators, lists, quotes and hard breaks without evaluating MDX", () => {
    article("formatted-prefix", {
      body: 'First *paragraph* with [a link](https://example.com).\n\n---\n\n- One **item**\n- Two items\n\n> A quote.\n\nBefore  \na break and {"private expression"} after.',
    });
    const preview = discoverArticles(directory)[0].translations.en?.preview;
    expect(preview?.map(({ kind }) => kind)).toEqual([
      "paragraph",
      "divider",
      "list",
      "quote",
      "paragraph",
    ]);
    expect(preview?.[2]).toMatchObject({
      items: [
        {
          children: [expect.objectContaining({ text: "One item" })],
          loose: false,
        },
        {
          children: [expect.objectContaining({ text: "Two items" })],
          loose: false,
        },
      ],
    });
    expect(preview?.at(-1)?.text).toBe("Before\na break and ");
    expect(JSON.stringify(preview)).not.toContain("private expression");
  });
  it("bounds many small blocks and never splits a Unicode character", () => {
    article("many-paragraphs", { body: "A paragraph.\n\n".repeat(40) });
    expect(
      discoverArticles(directory)[0].translations.en?.preview
    ).toHaveLength(16);
    article("unicode-preview", { body: "😀".repeat(5000) });
    expect(
      discoverArticles(directory)[1].translations.en?.preview[0].text
    ).toBe("😀".repeat(4000));
  });
  it("rejects body h1 so the reader remains the only page title", () => {
    article("two-titles", { body: "# Title\n\nA paragraph." });
    expect(() => discoverArticles(directory)).toThrow(
      "reader supplies the article h1"
    );
  });
  it("identifies missing local imports by file and asset", () => {
    article("missing-image", {
      body: 'import image from "./missing.svg";\n\nA paragraph.',
    });
    expect(() => discoverArticles(directory)).toThrow(
      "missing imported asset ./missing.svg"
    );
  });
});
