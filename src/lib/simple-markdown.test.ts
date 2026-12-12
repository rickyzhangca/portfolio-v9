import { describe, expect, it } from "vitest";
import aboutContent from "@/content/about.md?raw";
import {
  isSafeHref,
  parseSimpleMarkdown,
  parseSimpleMarkdownInline,
} from "@/lib/simple-markdown";

describe("isSafeHref", () => {
  it("allows http, https, mailto, and root-relative paths", () => {
    expect(isSafeHref("https://example.com/path?a=1#top")).toBe(true);
    expect(isSafeHref("http://example.com")).toBe(true);
    expect(isSafeHref("mailto:ricky@example.com")).toBe(true);
    expect(isSafeHref("/writing/hello")).toBe(true);
    expect(isSafeHref("  https://example.com  ")).toBe(true);
  });

  it("rejects unsafe schemes, protocol-relative URLs, and invalid paths", () => {
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHref("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHref("//evil.example/phish")).toBe(false);
    expect(isSafeHref("/\\evil.example")).toBe(false);
    expect(isSafeHref("relative/path")).toBe(false);
    expect(isSafeHref("")).toBe(false);
    expect(isSafeHref("   ")).toBe(false);
  });
});

describe("parseSimpleMarkdownInline", () => {
  it("parses bold, italic, code, and links", () => {
    expect(
      parseSimpleMarkdownInline(
        "Read [the guide](https://example.com) with **bold**, *italic*, and `code`."
      )
    ).toEqual([
      { type: "text", value: "Read " },
      {
        children: [{ type: "text", value: "the guide" }],
        href: "https://example.com",
        type: "link",
      },
      { type: "text", value: " with " },
      { children: [{ type: "text", value: "bold" }], type: "strong" },
      { type: "text", value: ", " },
      { children: [{ type: "text", value: "italic" }], type: "em" },
      { type: "text", value: ", and " },
      { type: "code", value: "code" },
      { type: "text", value: "." },
    ]);
  });

  it("supports nested inline formatting and parentheses inside URLs", () => {
    expect(
      parseSimpleMarkdownInline(
        "***both*** and **bold *italic*** and *italic **bold*** and [`code` link](https://en.wikipedia.org/wiki/Foo_(bar))"
      )
    ).toEqual([
      {
        children: [{ children: [{ type: "text", value: "both" }], type: "em" }],
        type: "strong",
      },
      { type: "text", value: " and " },
      {
        children: [
          { type: "text", value: "bold " },
          { children: [{ type: "text", value: "italic" }], type: "em" },
        ],
        type: "strong",
      },
      { type: "text", value: " and " },
      {
        children: [
          { type: "text", value: "italic " },
          { children: [{ type: "text", value: "bold" }], type: "strong" },
        ],
        type: "em",
      },
      { type: "text", value: " and " },
      {
        children: [
          { type: "code", value: "code" },
          { type: "text", value: " link" },
        ],
        href: "https://en.wikipedia.org/wiki/Foo_(bar)",
        type: "link",
      },
    ]);
  });

  it("keeps formatting syntax literal inside code spans", () => {
    expect(
      parseSimpleMarkdownInline("Use `**not bold** and *not italic*` here.")
    ).toEqual([
      { type: "text", value: "Use " },
      { type: "code", value: "**not bold** and *not italic*" },
      { type: "text", value: " here." },
    ]);
  });

  it("strips unsafe links while preserving their label text", () => {
    expect(
      parseSimpleMarkdownInline(
        "Click [here](javascript:alert(1)) or [**now**](//evil.example)!"
      )
    ).toEqual([
      { type: "text", value: "Click here or " },
      { children: [{ type: "text", value: "now" }], type: "strong" },
      { type: "text", value: "!" },
    ]);
  });

  it("handles unclosed delimiters and spaced asterisks as plain text", () => {
    expect(
      parseSimpleMarkdownInline(
        "2 * 3 * 4, **unclosed, *still open, `no end, [broken](https://example.com"
      )
    ).toEqual([
      {
        type: "text",
        value:
          "2 * 3 * 4, **unclosed, *still open, `no end, [broken](https://example.com",
      },
    ]);
  });
});

describe("parseSimpleMarkdown", () => {
  it("returns an empty list for empty or whitespace-only input", () => {
    expect(parseSimpleMarkdown("")).toEqual([]);
    expect(parseSimpleMarkdown("   \n\r\n\t  ")).toEqual([]);
  });

  it("parses h1-h3 headings, wrapped paragraphs, and bullet lists", () => {
    const markdown = [
      "# Heading 1",
      "",
      "First line of a paragraph",
      "continued on the next line.",
      "",
      "## Heading **2** ##",
      "",
      "### Heading 3",
      "",
      "- **One**: first item",
      "- *Two*: second item with [link](/about)",
      "",
      "#NoSpace stays paragraph",
    ].join("\r\n");

    expect(parseSimpleMarkdown(markdown)).toEqual([
      {
        children: [{ type: "text", value: "Heading 1" }],
        level: 1,
        type: "heading",
      },
      {
        children: [
          {
            type: "text",
            value: "First line of a paragraph continued on the next line.",
          },
        ],
        type: "paragraph",
      },
      {
        children: [
          { type: "text", value: "Heading " },
          { children: [{ type: "text", value: "2" }], type: "strong" },
        ],
        level: 2,
        type: "heading",
      },
      {
        children: [{ type: "text", value: "Heading 3" }],
        level: 3,
        type: "heading",
      },
      {
        items: [
          [
            { children: [{ type: "text", value: "One" }], type: "strong" },
            { type: "text", value: ": first item" },
          ],
          [
            { children: [{ type: "text", value: "Two" }], type: "em" },
            { type: "text", value: ": second item with " },
            {
              children: [{ type: "text", value: "link" }],
              href: "/about",
              type: "link",
            },
          ],
        ],
        type: "list",
      },
      {
        children: [{ type: "text", value: "#NoSpace stays paragraph" }],
        type: "paragraph",
      },
    ]);
  });

  it("parses src/content/about.md into the expected prose structure", () => {
    const blocks = parseSimpleMarkdown(aboutContent);

    expect(blocks[0]).toEqual({
      children: [{ type: "text", value: "Make designs happen" }],
      level: 1,
      type: "heading",
    });

    const headings = blocks.filter((block) => block.type === "heading");
    expect(headings).toHaveLength(5);

    const list = blocks.find((block) => block.type === "list");
    expect(list?.type).toBe("list");
    if (list?.type === "list") {
      expect(list.items).toHaveLength(4);
      expect(list.items[0][0]).toEqual({
        children: [{ type: "text", value: "Iterate in small steps" }],
        type: "strong",
      });
    }

    const linkParagraph = blocks.find(
      (block) =>
        block.type === "paragraph" &&
        block.children.some((child) => child.type === "link")
    );
    expect(linkParagraph).toBeDefined();
    if (linkParagraph?.type === "paragraph") {
      const link = linkParagraph.children.find(
        (child) => child.type === "link"
      );
      expect(link).toEqual({
        children: [{ type: "text", value: "Prototyping a Smoother Map" }],
        href: "https://medium.com/google-design/google-maps-cb0326d165f5",
        type: "link",
      });
    }
  });
});
