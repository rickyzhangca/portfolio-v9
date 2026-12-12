import { Link } from "react-router";
import {
  READER_BUTTON_GROUP_CLASS,
  READER_BUTTON_GROUP_ITEM_CLASS,
  READER_GLASS_MATERIAL,
} from "@/components/documents/reader-toolbar";
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
} from "@/components/liquid-glass/glass-button-group";
import { tw } from "@/lib/utils";
import {
  type ArticleLanguageLinksProps,
  useArticleLanguageLinks,
} from "./article-language-links";

/**
 * Language links for the reader toolbar: one glass button group, the page's
 * own language marked current and drawn at full strength.
 */
export function ArticleLanguageSwitch({
  article,
  locale,
}: ArticleLanguageLinksProps) {
  const links = useArticleLanguageLinks({ article, locale });
  return (
    <GlassButtonGroup
      aria-label="Article language"
      className={READER_BUTTON_GROUP_CLASS}
      material={READER_GLASS_MATERIAL}
      size="lg"
    >
      {links.map(({ children, language, props }) => (
        <GlassButtonGroupItem
          asChild
          className={tw(
            READER_BUTTON_GROUP_ITEM_CLASS,
            "transition-[opacity,background-color]",
            locale === language
              ? "bg-current/10"
              : "opacity-55 hover:opacity-100"
          )}
          key={language}
        >
          <Link {...props}>{children}</Link>
        </GlassButtonGroupItem>
      ))}
    </GlassButtonGroup>
  );
}
