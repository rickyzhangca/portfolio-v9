import {
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { getCanvasPreloads } from "./canvas-preloads.ts";

// Both Cloudflare Pages and Vite preview resolve /writing/... from .html.
// Keep Router's rendered HTML/data intact; only normalize its file layout.
const directory = path.resolve("dist/client");
function flattenHtml(folder: string) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== "assets") {
      flattenHtml(path.join(folder, entry.name));
    }
    if (entry.isFile() && entry.name === "index.html" && folder !== directory) {
      renameSync(path.join(folder, entry.name), `${folder}.html`);
    }
  }
  if (folder !== directory && readdirSync(folder).length === 0) {
    rmdirSync(folder);
  }
}
flattenHtml(directory);

// Only preload what both layouts need. The root chooses the rest at mount;
// preloading a desktop-only import would still download it on a phone.
function preloadCanvasApp() {
  const manifest = JSON.parse(
    readFileSync(path.join(directory, ".vite/manifest.json"), "utf8")
  );
  const { shared } = getCanvasPreloads(manifest);
  const homePath = path.join(directory, "index.html");
  const html = readFileSync(homePath, "utf8");
  const links = shared
    .filter((file) => !html.includes(`href="/${file}"`))
    .map((file) => `<link rel="modulepreload" href="/${file}"/>`)
    .join("");
  const anchor = html.indexOf('<link rel="stylesheet"');
  if (anchor === -1) {
    throw new Error("Home HTML has no stylesheet link to preload before");
  }
  writeFileSync(homePath, html.slice(0, anchor) + links + html.slice(anchor));
}
preloadCanvasApp();
