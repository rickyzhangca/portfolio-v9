import path from "node:path";
import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vite";
import { articlesPlugin } from "./tools/articles-plugin.ts";

const ARTICLE_MDX_PATTERN = /\.mdx$/u;

// https://vite.dev/config/
export default defineConfig({
  build: {
    manifest: true,
  },
  // The glass controls' lazy playground imports these; pre-bundled up front,
  // a first dev visit does not re-optimize mid-session and reject the chunk.
  optimizeDeps: {
    include: [
      "@ui-sdk/react/button",
      "@ui-sdk/react/field",
      "@ui-sdk/react/popover",
      "@ui-sdk/react/segmented-control",
      "@ui-sdk/react/slider",
    ],
  },
  plugins: [
    articlesPlugin(),
    {
      enforce: "pre",
      ...mdx({
        include: ARTICLE_MDX_PATTERN,
        rehypePlugins: [rehypeSlug],
        remarkPlugins: [remarkGfm],
      }),
    },
    reactRouter(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    open: true,
  },
});
