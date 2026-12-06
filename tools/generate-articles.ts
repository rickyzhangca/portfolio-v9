import { GENERATED_DIRECTORY, generateArticles } from "./articles.ts";
import { generateSharing } from "./generate-sharing.ts";
import { generateDraftModules } from "./translation-drafts.ts";

const articles = generateArticles();
generateSharing(articles);
generateDraftModules(
  articles.map((article) => article.slug),
  GENERATED_DIRECTORY
);
console.info(
  `Validated ${articles.length} articles (${articles.reduce((count, article) => count + Object.keys(article.translations).length, 0)} translations).`
);
