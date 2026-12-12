// Card images are encoded for 3x screens, which most visitors do not have.
// Each one in these folders has a "-2x" sibling sized for its card at 2x
// (720px project screenshots, 480px covers) at about a third of the bytes.
const VARIANT_SUFFIX = "-2x.webp";
const WEBP_EXTENSION = /\.webp$/u;

const urls = import.meta.glob<string>(
  [
    "../assets/{covers,github,mintlify,mosaic,rbc,wealthsimple}/*.webp",
    "!../assets/**/*-preview.webp",
  ],
  { eager: true, import: "default" }
);
const previews = import.meta.glob<string>(
  "../assets/{github,mintlify,mosaic,rbc,wealthsimple}/*-preview.webp",
  { eager: true, import: "default", query: "?no-inline" }
);

const smallUrlByFullUrl = new Map<string, string>();
const previewUrlByFullUrl = new Map<string, string>();
for (const [path, url] of Object.entries(urls)) {
  const small = path.endsWith(VARIANT_SUFFIX)
    ? undefined
    : urls[path.replace(WEBP_EXTENSION, VARIANT_SUFFIX)];
  if (small) {
    smallUrlByFullUrl.set(url, small);
    const preview = previews[path.replace(WEBP_EXTENSION, "-preview.webp")];
    if (preview) {
      previewUrlByFullUrl.set(url, preview);
    }
  }
}

export interface ResponsiveImageSources {
  src: string;
  srcSet?: string;
}

/** Picks the 2x copy for 1x and 2x screens when the image has one. */
export const getResponsiveImageSources = (
  image: string,
  allow3x = true
): ResponsiveImageSources => {
  const small = smallUrlByFullUrl.get(image);
  return small
    ? { src: small, srcSet: allow3x ? `${small} 2x, ${image} 3x` : undefined }
    : { src: image };
};

/** Folded folders show only a sliver of each print, including in the cover's frost. */
export const getProjectPreview = (image: string) =>
  previewUrlByFullUrl.get(image) ?? smallUrlByFullUrl.get(image) ?? image;
