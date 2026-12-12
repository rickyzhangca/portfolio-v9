import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";

/**
 * Gives each test a fresh articles directory. `onCreate` receives it, and the
 * returned helpers write articles into whichever directory is current.
 */
export function createArticleDirectory(onCreate: (directory: string) => void) {
  let directory = "";
  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "portfolio-articles-"));
    onCreate(directory);
  });
  afterEach(() => rmSync(directory, { force: true, recursive: true }));

  function article(
    slug: string,
    options: {
      published?: string;
      draft?: unknown;
      body?: string;
      description?: unknown;
      chinese?: boolean;
    } = {}
  ) {
    const folder = path.join(directory, slug);
    mkdirSync(folder);
    writeFileSync(
      path.join(folder, "meta.json"),
      JSON.stringify({
        description: options.description,
        draft: options.draft,
        published: options.published ?? "2026-02-23",
        title: {
          en: "An essay",
          ...(options.chinese ? { cn: "一篇文章" } : {}),
        },
      })
    );
    writeFileSync(
      path.join(folder, "en.mdx"),
      options.body ?? "A paragraph.\n\n## Section\n\nAnother paragraph."
    );
    return folder;
  }

  const IMAGE_IMPORTS = `import { ArticleImage as Picture } from "@/components/articles/article-image";
  import diagram from "./assets/diagram.svg";

  `;
  const IMAGE =
    '<Picture src={diagram} alt="A diagram" width={734} height={412} />';

  function imageArticle(slug: string, body: string, chinese = false) {
    const folder = article(slug, {
      body: `${IMAGE_IMPORTS}${body}`,
      chinese,
    });
    mkdirSync(path.join(folder, "assets"));
    writeFileSync(
      path.join(folder, "assets/diagram.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="734" height="412" />'
    );
    if (chinese) {
      writeFileSync(path.join(folder, "cn.mdx"), `${IMAGE_IMPORTS}${body}`);
    }
    return folder;
  }

  return { IMAGE, article, imageArticle };
}
