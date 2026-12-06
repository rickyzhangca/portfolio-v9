import { draftLoaders } from "@/content/generated/draft-loaders";
import {
  indexDrafts,
  type TranslationDraftBlock,
} from "@/lib/translation-drafts";

const loaded = new Map<string, Map<string, TranslationDraftBlock>>();
const pending = new Map<string, Promise<void>>();

/** Fetches an article's translation drafts; harmless to call repeatedly. */
export function preloadDrafts(slug: string) {
  const loader = draftLoaders[slug];
  if (!loader || loaded.has(slug) || pending.has(slug)) {
    return;
  }
  pending.set(
    slug,
    loader()
      .then((drafts) => {
        loaded.set(slug, indexDrafts(drafts));
      })
      .catch(() => {
        // Without drafts the switch scrambles, which is a fine fallback.
      })
      .finally(() => pending.delete(slug))
  );
}

/** Drafts already loaded for `slug`, or nothing yet. */
export function getDrafts(slug: string) {
  return loaded.get(slug);
}
