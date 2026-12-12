import { describe, expect, it } from "vitest";
import { isSafeHref, parseSimpleMarkdownInline } from "@/lib/simple-markdown";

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
