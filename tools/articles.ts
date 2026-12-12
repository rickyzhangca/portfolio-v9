import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ArticleLocale,
  ArticleMetadata,
  ArticlePreviews,
} from "../src/types/article.ts";
import { collectPreviewImageAssets } from "./article-preview-images.ts";
import {
  type ValidatedTranslation,
  record,
  translation,
} from "./article-translation.ts";
import { writeChanged } from "./files.ts";

export { processor, text } from "./article-text.ts";
export { describeParagraphs } from "./article-translation.ts";

export const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));
export const ARTICLE_DIRECTORY = path.join(
  PROJECT_ROOT,
  "src/content/articles"
);
export const GENERATED_DIRECTORY = path.join(
  PROJECT_ROOT,
  "src/content/generated"
);
const LOCALES: readonly ArticleLocale[] = ["en", "cn"];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

interface ValidatedArticle extends ArticleMetadata {
  translations: Partial<Record<ArticleLocale, ValidatedTranslation>>;
}

export function discoverArticles(
  directory = ARTICLE_DIRECTORY
): ValidatedArticle[] {
  const articles: ValidatedArticle[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) {
      continue;
    }
    const slug = entry.name;
    const file = path.join(directory, slug, "meta.json");
    if (!SLUG_PATTERN.test(slug)) {
      throw new Error(`${file}: invalid article slug ${slug}`);
    }
    const meta = record(JSON.parse(readFileSync(file, "utf8")), file);
    const titles = record(meta.title, `${file}: title`);
    for (const locale of Object.keys(titles)) {
      if (!LOCALES.some((supported) => supported === locale)) {
        throw new Error(`${file}: unsupported language ${locale}`);
      }
    }
    const { published } = meta;
    if (
      typeof published !== "string" ||
      !DATE_PATTERN.test(published) ||
      Number.isNaN(Date.parse(published)) ||
      new Date(published).toISOString().slice(0, 10) !== published
    ) {
      throw new Error(`${file}: published must be a valid YYYY-MM-DD date`);
    }
    if (meta.draft !== undefined && typeof meta.draft !== "boolean") {
      throw new Error(`${file}: draft must be a boolean`);
    }
    const translations: ValidatedArticle["translations"] = {};
    for (const locale of LOCALES) {
      const body = path.join(directory, slug, `${locale}.mdx`);
      if (existsSync(body)) {
        translations[locale] = translation(body, meta, locale);
      } else if (titles[locale] !== undefined) {
        throw new Error(
          `${file}: missing ${locale}.mdx for declared translation`
        );
      }
    }
    if (!Object.keys(translations).length) {
      throw new Error(`${file}: no article translations`);
    }
    if (!meta.draft) {
      articles.push({ published, slug, translations });
    }
  }
  return articles.sort(
    (a, b) =>
      b.published.localeCompare(a.published) || a.slug.localeCompare(b.slug)
  );
}

export function generateArticles(
  directory = ARTICLE_DIRECTORY,
  generatedDirectory = GENERATED_DIRECTORY
): ValidatedArticle[] {
  const articles = discoverArticles(directory);
  const catalogue: ArticleMetadata[] = [];
  // Previews are only drawn on canvas cards, so they live in their own module
  // and stay out of the root bundle that every route loads.
  const previews: ArticlePreviews = {};
  for (const article of articles) {
    const translations: ArticleMetadata["translations"] = {};
    const localizedPreviews: ArticlePreviews[string] = {};
    for (const locale of LOCALES) {
      const value = article.translations[locale];
      if (value) {
        translations[locale] = {
          description: value.description,
          readingMinutes: value.readingMinutes,
          title: value.title,
        };
        localizedPreviews[locale] = value.preview;
      }
    }
    catalogue.push({
      published: article.published,
      slug: article.slug,
      translations,
    });
    previews[article.slug] = localizedPreviews;
  }
  const previewImages = new Map<string, string>();
  for (const localized of Object.values(previews)) {
    for (const blocks of Object.values(localized)) {
      if (blocks) {
        collectPreviewImageAssets(blocks, previewImages);
      }
    }
  }
  const imageImports = [...previewImages]
    .map(([file, name]) => {
      const relative = path
        .relative(generatedDirectory, file)
        .split(path.sep)
        .join("/");
      const specifier = relative.startsWith(".") ? relative : `./${relative}`;
      return `import ${name} from ${JSON.stringify(`${specifier}?no-inline`)};`;
    })
    .join("\n");
  const previewSource = JSON.stringify(
    previews,
    (key: string, value: unknown) =>
      key === "src" && typeof value === "string" && previewImages.has(value)
        ? previewImages.get(value)
        : value,
    2
  ).replace(/"src": "(articlePreviewImage\d+)"/gu, '"src": $1');
  mkdirSync(generatedDirectory, { recursive: true });
  writeChanged(
    path.join(generatedDirectory, "catalogue.ts"),
    `// Generated by tools/articles.ts; do not edit.\nimport type { ArticleMetadata } from "@/types/article";\nexport const articles: ArticleMetadata[] = ${JSON.stringify(catalogue, null, 2)};\n`
  );
  writeChanged(
    path.join(generatedDirectory, "previews.ts"),
    `// Generated by tools/articles.ts; do not edit.\nimport type { ArticlePreviews } from "@/types/article";\n${imageImports}\nexport const articlePreviews: ArticlePreviews = ${previewSource};\n`
  );
  const loaders = articles
    .map(
      (article) =>
        `${JSON.stringify(article.slug)}: {${Object.keys(article.translations)
          .map(
            (locale) =>
              `${locale}: () => import(${JSON.stringify(`@/content/articles/${article.slug}/${locale}.mdx`)})`
          )
          .join(",")}}`
    )
    .join(",\n");
  writeChanged(
    path.join(generatedDirectory, "loaders.ts"),
    `// Generated by tools/articles.ts; do not edit.\nimport type { ArticleLocale, ArticleModule } from "@/types/article";\nexport const articleLoaders: Record<string, Partial<Record<ArticleLocale, () => Promise<ArticleModule>>>> = {${loaders}};\n`
  );
  return articles;
}
