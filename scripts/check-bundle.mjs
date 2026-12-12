import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

const dist = path.resolve("dist/client");
const manifest = JSON.parse(
  await readFile(path.join(dist, ".vite/manifest.json"), "utf8")
);
const entries = Object.entries(manifest).filter(
  ([, chunk]) => chunk.isEntry && chunk.name === "entry.client"
);
assert(entries.length === 1, "Expected one Router client entry");
const [[clientEntry]] = entries;
const root = "src/router/root.tsx?__react-router-build-client-route";
const home = [
  clientEntry,
  root,
  "src/router/home.tsx?__react-router-build-client-route",
];
const profiles = [
  {
    deferred: [
      "app-compact",
      "document-modals",
      "fun-project-card",
      "markdown-renderer",
    ],
    entries: [...home, "src/app-desktop.tsx"],
    // Raised from 300 KB for the socials keyboard's lamp-only third stop and
    // the lamp hooks of the lit cards (their renderers load lazily), then to
    // 303 KB for the lit surfaces' adaptive redraw queue and the lamp's
    // playground settings, then to 323 KB (and 975 KB raw) for liquid-gooey,
    // which draws the canvas controls' merged glass and morphing panel, then
    // to 330 KB (990 KB raw) for the lamp shadow hand-offs that cards render
    // (shadow canvases and outline sprites; their renderers load lazily),
    // leaving room for further lamp work.
    gzipBudget: 330_000,
    name: "Desktop home",
    rawBudget: 990_000,
  },
  {
    deferred: ["app-desktop", "canvas-controls", "document-modals"],
    entries: [...home, "src/app-compact.tsx"],
    gzipBudget: 300_000,
    name: "Compact home",
    rawBudget: 900_000,
  },
  {
    deferred: ["glass-layer", "glass-button"],
    entries: [
      clientEntry,
      root,
      "src/router/article.tsx?__react-router-build-client-route",
      "src/router/article.tsx?route-chunk=clientLoader",
    ],
    gzipBudget: 170_000,
    name: "Article",
    rawBudget: 500_000,
  },
  {
    entries: [
      clientEntry,
      root,
      "src/router/not-found.tsx?__react-router-build-client-route",
    ],
    name: "Not found",
  },
];

const checkBudget = async (profile) => {
  const visited = new Set();
  const initialFiles = new Set();
  const collect = (key) => {
    if (visited.has(key)) {
      return;
    }
    visited.add(key);
    const chunk = manifest[key];
    assert(chunk, `Missing static import in manifest: ${key}`);
    initialFiles.add(chunk.file);
    for (const dependency of chunk.imports ?? []) {
      collect(dependency);
    }
  };
  for (const key of profile.entries) {
    collect(key);
  }
  for (const name of profile.deferred ?? []) {
    assert(
      ![...initialFiles].some((file) => file.startsWith(`assets/${name}-`)),
      `${profile.name} eagerly imports ${name}`
    );
  }
  const contents = await Promise.all(
    Array.from(initialFiles, (file) => readFile(path.join(dist, file)))
  );
  const rawBytes = contents.reduce(
    (total, content) => total + content.length,
    0
  );
  const gzipBytes = contents.reduce(
    (total, content) => total + gzipSync(content).length,
    0
  );
  console.log(
    `${profile.name} JS: ${rawBytes} bytes raw, ${gzipBytes} bytes gzip (${initialFiles.size} files)`
  );
  // The chosen home entry loads on every visit even though the root imports it dynamically.
  const rawBudget = profile.rawBudget ?? 950_000;
  assert(
    rawBytes <= rawBudget,
    `${profile.name} JS exceeds ${rawBudget / 1000} KB: ${rawBytes}`
  );
  const gzipBudget = profile.gzipBudget ?? 300_000;
  assert(
    gzipBytes <= gzipBudget,
    `${profile.name} JS exceeds ${gzipBudget / 1000} KB gzip: ${gzipBytes}`
  );
};
await Promise.all(profiles.map(checkBudget));
