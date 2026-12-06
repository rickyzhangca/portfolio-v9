const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Whether a page's hostname is a local development host (`pnpm dev`,
 * `pnpm preview`), where debugging aids such as the lamp switch may show.
 * The deployed site never matches.
 */
export const isLocalDevHost = (hostname: string) =>
  LOCAL_HOSTS.has(hostname) || hostname.endsWith(".localhost");
