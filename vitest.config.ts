import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    coverage: {
      exclude: [
        "node_modules/",
        "src/test-utils/**",
        "src/assets/**",
        "src/content/**",
        "src/scenes/**",
        "src/types/**",
        "src/context/atoms.ts",
        "src/components/ui/**",
        // Vendored verbatim from Liquid Glass UI; never edited here.
        "src/components/liquid-glass/**",
        "src/cards/about/**",
        "src/cards/cover/**",
        "src/cards/email/**",
        "src/cards/macbook/**",
        "src/cards/profilepic/**",
        "src/cards/project/**",
        "src/cards/resume/**",
        "**/.DS_Store",
        "**/*.md",
        "**/*.d.ts",
        "**/*.config.*",
        "src/vite-env.d.ts",
      ],
      include: ["src/**/*.{ts,tsx}"],
      provider: "v8",
      reporter: ["text", "json", "html", "lcov"],
      // A ratchet just under the measured floor, so a drop fails CI. Most of
      // what stays uncovered draws with WebGPU/WebGL (lamp, Moss World, street
      // map, time machine); the visual suite checks those, not happy-dom.
      // Raise these as coverage grows; never lower them to pass.
      thresholds: {
        branches: 55,
        functions: 62,
        lines: 60,
        statements: 60,
      },
    },
    environment: "happy-dom",
    globals: true,
    include: ["src/**/*.test.{ts,tsx}", "tools/**/*.test.ts"],
    setupFiles: ["./src/test-utils/vitest.setup.ts"],
  },
});
