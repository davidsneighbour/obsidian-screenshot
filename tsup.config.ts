import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["main.ts"],
  format: ["esm"],
  platform: "browser",
  target: "es2022",
  sourcemap: true,
  external: ["obsidian"],
  // Option A: write to root safely
  outDir: ".",
  clean: false,          // never clean the plugin root
  // Option B (preferred): set outDir: "dist" and copy afterward (see deploy.mjs)
});
