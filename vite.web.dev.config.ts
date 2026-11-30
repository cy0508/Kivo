import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/**
 * Web dev server.
 *
 * The API and the SSE stream live in `server/index.mjs`; this proxies them so the
 * browser sees one origin. Without the proxy the EventSource would be
 * cross-origin and the browser would block it.
 *
 * `strictPort` is on so a stale instance fails loudly instead of silently moving
 * to another port and leaving the proxy pointing at nothing.
 */
const API_PORT = Number(process.env.UNIX_PORT ?? 5178);

export default defineConfig({
  root: path.resolve(__dirname, "src/renderer"),
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5179,
    strictPort: true,
    proxy: {
      "/api": { target: `http://127.0.0.1:${API_PORT}`, changeOrigin: false },
      "/events": { target: `http://127.0.0.1:${API_PORT}`, changeOrigin: false },
    },
  },
});
