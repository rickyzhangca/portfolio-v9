// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { discoverArticles } from "./articles.ts";
import { createArticleDirectory } from "./articles.test-support.ts";

let directory: string;
const { IMAGE, article, imageArticle } = createArticleDirectory((created) => {
  directory = created;
});

describe("article content validation", () => {
  it("keeps previews bounded and duplicate Unicode headings addressable", () => {
    article("unicode", {
      body: `${"word ".repeat(1000)}\n\n## 验证与设计\n\nText\n\n## 验证与设计\n\nText`,
    });
    const translation = discoverArticles(directory)[0].translations.en;
    expect(translation?.preview.length).toBeLessThanOrEqual(16);
    expect(
      translation?.preview.reduce(
        (length, block) => length + Array.from(block.text).length,
        0
      )
    ).toBeLessThanOrEqual(4000);
    expect(translation?.headings.map(({ id }) => id)).toEqual([
      "验证与设计",
      "验证与设计-1",
    ]);
    expect(translation?.readingMinutes).toBeGreaterThan(1);
  });
  it("preserves inline formatting and stops before media instead of rearranging the article", () => {
    article("continuous-preview", {
      body: 'export const credit = "Private credit";\n\nFirst **paragraph** with `code`.\n\n## Next section\n\nSecond paragraph.\n\n<img src="/hidden.svg" />\n\nThird paragraph with {"hidden expression"}.',
    });
    const preview = discoverArticles(directory)[0].translations.en?.preview;
    expect(preview?.map(({ text }) => text)).toEqual([
      "First paragraph with code.",
      "Next section",
      "Second paragraph.",
    ]);
    expect(preview?.[1]).toMatchObject({ depth: 2, kind: "heading" });
    expect(preview?.[0]).toMatchObject({
      content: expect.arrayContaining([
        expect.objectContaining({ kind: "strong" }),
        expect.objectContaining({ kind: "code", text: "code" }),
      ]),
    });
    expect(new Set(preview?.map(({ key }) => key)).size).toBe(preview?.length);
  });
  it("preserves local static ArticleImage blocks and the following content in order", () => {
    const folder = imageArticle(
      "with-image",
      `Before **the image**.\n\n${IMAGE}\n\nAfter the image.`
    );
    const preview = discoverArticles(directory)[0].translations.en?.preview;
    expect(preview?.map((block) => block.kind)).toEqual([
      "paragraph",
      "image",
      "paragraph",
    ]);
    expect(preview?.[1]).toMatchObject({
      alt: "A diagram",
      height: 412,
      src: path.join(folder, "assets/diagram.svg"),
      width: 734,
    });
    expect(preview?.[2].text).toBe("After the image.");
  });
  it("retains static image strings, dimensions and styling without evaluating expressions", () => {
    imageArticle(
      "image-attributes",
      'Before.\n\n<Picture src={diagram} alt={"A diagram"} width="734" height={412} className="object-contain" title={"Caption"} />'
    );
    expect(
      discoverArticles(directory)[0].translations.en?.preview[1]
    ).toMatchObject({
      alt: "A diagram",
      className: "object-contain",
      height: 412,
      title: "Caption",
      width: 734,
    });
  });
  it.each([
    "<Picture src={getImage()} width={734} height={412} />",
    "<Picture src={diagram} width={getWidth()} height={412} />",
    "<Picture src={diagram} width={734} height={412} {...props} />",
    "<Picture src={diagram} width={734} height={412} onLoad={run} />",
    "<Picture src={diagram} width={734} height={412} alt={getAlt()} />",
    "<Picture src={diagram} width={734} />",
    "<Unknown src={diagram} width={734} height={412} />",
    "<Picture src={diagram} width={734} height={412}>Content</Picture>",
  ])(
    "stops at unsupported image markup rather than evaluating or skipping it: %s",
    (markup) => {
      imageArticle("unsupported-image", `Before.\n\n${markup}\n\nAfter.`);
      expect(
        discoverArticles(directory)[0].translations.en?.preview.map(
          (block) => block.text
        )
      ).toEqual(["Before."]);
    }
  );
  it.each(["0", "-1", "1e309", '"100%"'])(
    "reports invalid static image dimensions %s",
    (width) => {
      imageArticle(
        "invalid-image",
        `Before.\n\n<Picture src={diagram} width={${width}} height={412} />`
      );
      expect(() => discoverArticles(directory)).toThrow(
        "en.mdx: preview image dimensions must be positive numbers"
      );
    }
  );
});
