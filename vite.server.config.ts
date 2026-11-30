import { defineConfig } from "vite";
import path from "node:path";

/**
 * Server bundle.
 *
 * The web server reuses `src/core` and `src/main/chat` verbatim, so those need to
 * be compiled once and imported by `server/index.mjs`. Vite's SSR build does that
 * with the same resolver and target the app already uses — pulling in esbuild
 * separately would be a second toolchain to keep in sync.
 *
 * Output is ESM in `server/.build/`; the server imports it at runtime.
 */
export default defineConfig({
  resolve: {
    alias: { "@core": path.resolve(__dirname, "src/core") },
  },
  build: {
    ssr: path.resolve(__dirname, "server/core-entry.ts"),
    outDir: path.resolve(__dirname, "server/.build"),
    emptyOutDir: true,
    target: "node20",
    minify: false,
    sourcemap: false,
    rollupOptions: {
      output: { entryFileNames: "core.mjs", format: "esm" },
      // Electron is not present in the web build; chat.ts only imports types from
      // it indirectly, so leaving it external is safe.
      external: ["electron"],
    },
  },
});
