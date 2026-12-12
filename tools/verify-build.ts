import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { discoverArticles, PROJECT_ROOT } from "./articles.ts";
import { getCanvasPreloads } from "./canvas-preloads.ts";

const output = path.join(PROJECT_ROOT, "dist/client");
const sitemap = readFileSync(path.join(output, "sitemap.xml"), "utf8");
assert.ok(
  !existsSync(path.join(output, "writing.html")),
  "Writing index must not be published"
);
assert.ok(
  !sitemap.includes("<loc>https://rickyzhang.me/writing</loc>"),
  "Writing index must not appear in sitemap"
);
const articles = discoverArticles();
let translations = 0;
for (const article of articles) {
  for (const [locale, translation] of Object.entries(article.translations)) {
    if (!translation) {
      continue;
    }
    const route = `/writing/${locale}/${article.slug}`;
    const html = readFileSync(path.join(output, `${route}.html`), "utf8");
    assert.equal(
      (html.match(/<h1(?:\s|>)/gu) ?? []).length,
      1,
      `${route}: expected a single h1`
    );
    assert.ok(
      html.includes('class="article-prose"'),
      `${route}: prerendered body is missing`
    );
    assert.ok(
      html.includes(
        `<link href="https://rickyzhang.me${route}" rel="canonical"/>`
      ),
      `${route}: canonical URL is missing`
    );
    assert.ok(
      !html.includes('<template id="B:'),
      `${route}: body must be inline, not a streamed Suspense segment`
    );
    for (const tag of [
      'name="description"',
      'property="og:description"',
      'hrefLang="x-default"',
      '<script type="application/ld+json">',
    ]) {
      assert.ok(html.includes(tag), `${route}: missing ${tag}`);
    }
    assert.ok(
      html.includes(`lang="${locale === "cn" ? "zh-CN" : "en"}"`),
      `${route}: language is missing`
    );
    assert.ok(
      sitemap.includes(`<loc>https://rickyzhang.me${route}</loc>`),
      `${route}: missing from sitemap`
    );
    for (const heading of translation.headings) {
      assert.ok(
        html.includes(`id="${heading.id}"`),
        `${route}: missing section ID ${heading.id}`
      );
    }
    for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/gu)) {
      assert.ok(
        existsSync(path.join(output, match[1])),
        `${route}: missing deployed asset ${match[1]}`
      );
    }
    const image = readFileSync(
      path.join(output, "writing/og", `${article.slug}-${locale}.png`)
    );
    assert.equal(
      image.subarray(1, 4).toString(),
      "PNG",
      `${route}: invalid sharing image`
    );
    assert.equal(image.readUInt32BE(16), 1200);
    assert.equal(image.readUInt32BE(20), 630);
    translations += 1;
  }
}
const manifest = JSON.parse(
  readFileSync(path.join(output, ".vite/manifest.json"), "utf8")
);
const retiredFunProjectAsset =
  /(?:^|\/)(?:fun-project-card|fun-project-keycaps|lit-keycaps|markdown-renderer|code-highlighter|react-shiki|engine-oniguruma)(?:[./-]|$)/u;
for (const name of [
  ...Object.keys(manifest),
  ...readdirSync(path.join(output, "assets")),
]) {
  assert.ok(
    !retiredFunProjectAsset.test(name),
    `Retired fun-project asset must not be published: ${name}`
  );
}
const homeHtml = readFileSync(path.join(output, "index.html"), "utf8");
const canvasPreloads = getCanvasPreloads(manifest);
assert.ok(canvasPreloads.shared.length > 0, "Expected shared canvas chunks");
for (const file of canvasPreloads.shared) {
  assert.ok(homeHtml.includes(`href="/${file}"`), `Home must preload ${file}`);
}
for (const file of canvasPreloads.viewportOnly) {
  assert.ok(
    !homeHtml.includes(`href="/${file}"`),
    `Home must not preload ${file}`
  );
}
for (const tag of [
  '<link href="https://rickyzhang.me/" rel="canonical"/>',
  'property="og:image"',
  '<script type="application/ld+json">',
  '<h1 class="sr-only">',
]) {
  assert.ok(homeHtml.includes(tag), `Home: missing ${tag}`);
}
for (const article of articles) {
  assert.ok(
    homeHtml.includes(`href="/writing/`) && homeHtml.includes(article.slug),
    `Home: static HTML must link to ${article.slug}`
  );
}
for (const file of ["og.webp", "toronto-og.webp", "apple-touch-icon.png"]) {
  assert.ok(existsSync(path.join(output, file)), `Missing ${file}`);
}
assert.ok(
  existsSync(path.join(output, "404.html")),
  "Static 404 page is missing"
);
assert.ok(
  readFileSync(path.join(output, "404.html"), "utf8").includes(
    '<meta content="noindex" name="robots"/>'
  ),
  "404 page must not be indexed"
);
assert.ok(
  !existsSync(path.join(output, "tools/fonts")),
  "Build fonts must not be published"
);
console.log(
  `Verified ${translations} static article pages, headings, assets, sitemap and sharing images.`
);
