import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/**
 * Web build of the renderer.
 *
 * Same components as the desktop app; only the transport differs, and that is
 * chosen at runtime in `main.tsx`. Building it separately keeps the Electron
 * bundle free of the HTTP bridge and vice versa.
 *
 * `base: "./"` because the server may be mounted under a sub-path later.
 */
export default defineConfig({
  root: path.resolve(__dirname, "src/renderer"),
  base: "./",
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, "dist-web"),
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
  },
});
