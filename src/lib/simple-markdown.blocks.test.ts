import { describe, expect, it } from "vitest";
import aboutContent from "@/content/about.md?raw";
import { parseSimpleMarkdown } from "@/lib/simple-markdown";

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
