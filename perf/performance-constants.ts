export const MAX_HEAP_SAMPLES = 1000;
export const MAX_REQUEST_EVENTS = 1000;
export const HEAP_SAMPLE_INTERVAL_MS = 250;
export const MEDIA_FILE_EXTENSIONS = [
  ".mp4",
  ".m4v",
  ".mov",
  ".webm",
  ".m3u8",
  ".mpd",
];
export const BLOCKED_EXTERNAL_ORIGINS = [
  "https://fonts.googleapis.com",
  "https://fonts.gstatic.com",
  "https://portfolio-umami.haoyuzhangca2973.workers.dev",
] as const;
export const BLOCKED_EXTERNAL_ORIGIN_SET = new Set<string>(
  BLOCKED_EXTERNAL_ORIGINS
);
export const BLOCKED_EXTERNAL_URL_PATTERNS = BLOCKED_EXTERNAL_ORIGINS.map(
  (origin) => `${origin}/*`
);
