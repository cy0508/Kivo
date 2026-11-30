#!/usr/bin/env node
/**
 * Local web server for Kivo.
 *
 * Same core modules as the desktop build, exposed over HTTP + SSE instead of
 * Electron IPC. The renderer talks to one adapter (`window.unix`) either way, so
 * the UI code is shared verbatim — that is the point of putting all the logic in
 * `src/core` rather than in IPC handlers.
 *
 * Binds to 127.0.0.1 only: this process can read and write the user's files, so
 * it must never be reachable from the network.
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

const PORT = Number(process.env.UNIX_PORT ?? 5178);
const HOST = "127.0.0.1";
const ALLOWED_ORIGINS = new Set([`http://${HOST}:${PORT}`, `http://${HOST}:5179`]);
const MAX_SEND_BODY_BYTES = 176 * 1024 * 1024;

// Data lives under the same product directory the desktop build uses, so a user
// can switch between the two without losing sessions.
const DATA_DIR =
  process.env.UNIX_DATA_DIR ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), ".config"), "Kivo");

fs.mkdirSync(DATA_DIR, { recursive: true });
process.env.UNIX_DATA_DIR = DATA_DIR;

/**
 * The core modules are TypeScript. `npm run build:server` compiles them into
 * `server/.build/core.mjs`; the error here is explicit because a missing build is
 * the most likely first-run failure.
 */
async function loadCore() {
  const built = path.join(here, ".build", "core.mjs");
  if (!fs.existsSync(built)) {
    throw new Error("服务端未构建，先运行 npm run build:server");
  }
  return import("file://" + built.replace(/\\/g, "/"));
}

// ---------------------------------------------------------------- json helpers

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

async function readJson(req, maxBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // A local client never needs to send more than this; refusing early keeps a
    // runaway body from filling memory.
    if (size > maxBytes) throw new Error("请求体过大");
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

// ---------------------------------------------------------------- static files

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function serveStatic(res, urlPath) {
  // In dev the renderer is served by Vite; this path is for a built bundle.
  const dist = path.join(root, "dist-web");
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const target = path.resolve(dist, rel);

  // Static serving is the one place a traversal would matter even on loopback.
  if (!target.startsWith(path.resolve(dist) + path.sep) && target !== path.resolve(dist, "index.html")) {
    res.writeHead(403).end("forbidden");
    return;
  }
  fs.readFile(target, (error, data) => {
    if (error) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(target)] ?? "application/octet-stream" });
    res.end(data);
  });
}

// ---------------------------------------------------------------- SSE plumbing

/** sessionId -> Set of response streams. */
const streams = new Map();

function push(sessionId, event, payload) {
  const set = streams.get(sessionId);
  if (!set) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    // A tab can close between the request completing and this synchronous
    // broadcast. Never write to a dead response: on Node that can emit an
    // unhandled stream error and take down the local web server.
    if (res.destroyed || res.writableEnded) {
      set.delete(res);
      continue;
    }
    try {
      res.write(frame);
    } catch {
      set.delete(res);
    }
  }
  if (set.size === 0) streams.delete(sessionId);
}

// ---------------------------------------------------------------- routes

const routes = {
  "GET /api/agents": async () => ({ data: (await loadCore()).agents() }),
  "GET /api/skills": async () => ({ data: (await loadCore()).skills() }),
  "GET /api/settings": async () => ({ data: (await loadCore()).settings() }),
  "GET /api/model-status": async () => ({ data: await (await loadCore()).modelStatus() }),
  "GET /api/pi-providers": async () => ({ data: await (await loadCore()).piProviderCatalog() }),
  "GET /api/credential-status": async () => ({ data: (await loadCore()).credentialStatus() }),
  // The web build has no host key store, so this is always false there — which is
  // the honest answer, not a missing feature.
  "GET /api/credential-encryption": async () => ({ data: false }),

  // Deleted files are moved, not unlinked, so the UI has to be able to show and
  // restore them — a safety net nobody can reach is not a safety net.
  // The POST variants live in the switch below, because this table calls its
  // handlers with no arguments and a body-taking route would silently get {}.
  "GET /api/trash": async () => ({ data: (await loadCore()).trashList() }),
  "GET /api/figure-library": async () => ({ data: (await loadCore()).figureLibrary() }),
  "GET /api/sessions": async () => ({ data: (await loadCore()).sessions() }),
  "GET /api/app-info": async () => ({
    data: {
      version: "0.1.0",
      mode: "web",
      dataDir: DATA_DIR,
      // The browser has no native folder picker; expose the workspace the server
      // was started in so the UI has something concrete to show.
      workspace: process.env.UNIX_WORKSPACE ?? process.cwd(),
    },
  }),
};

async function handleApi(req, res, url) {
  const c = await loadCore();
  const key = `${req.method} ${url.pathname}`;

  if (routes[key]) {
    const result = await routes[key]();
    sendJson(res, 200, result.data);
    return true;
  }

  // POST routes take a body; each one delegates to a core function that already
  // validates its arguments (the same guards the IPC layer uses).
  if (req.method === "POST") {
    const bodyLimit = url.pathname === "/api/generate-image" ? 18 * 1024 * 1024
      : url.pathname === "/api/figure-image-save" ? 18 * 1024 * 1024
      : url.pathname === "/api/send" ? MAX_SEND_BODY_BYTES
      : undefined;
    const body = await readJson(req, bodyLimit);

    switch (url.pathname) {
      case "/api/send":
        sendJson(res, 200, await c.send(body, (event, payload) => push(body.sessionId, event, payload)));
        return true;

      case "/api/compact":
        sendJson(res, 200, await c.compact(body));
        return true;

      case "/api/abort":
        sendJson(res, 200, { ok: c.abort(body.sessionId) });
        return true;

      case "/api/trash/restore":
        sendJson(res, 200, c.trashRestore(body.name, body.destination));
        return true;

      case "/api/trash/purge":
        sendJson(res, 200, c.trashPurge());
        return true;

      case "/api/session-create":
        sendJson(res, 200, c.createSession(body));
        return true;

      case "/api/session-messages":
        sendJson(res, 200, c.sessionMessages(body.id));
        return true;

      case "/api/session-search":
        sendJson(res, 200, c.searchSessionText(body.query));
        return true;

      case "/api/usage-stats":
        sendJson(res, 200, c.usageStats());
        return true;

      case "/api/session-channel":
        sendJson(res, 200, c.setSessionChannel(body.sessionId, body.channelId));
        return true;

      case "/api/session-reasoning":
        sendJson(res, 200, c.setSessionReasoning(body.sessionId, body.reasoningLevel));
        return true;

      case "/api/session-context-window":
        sendJson(res, 200, c.setSessionContextWindow(body.sessionId, body.contextWindow));
        return true;

      case "/api/schedule-step":
        sendJson(res, 200, c.setScheduleStep(body.sessionId, body.stepId, body.completed));
        return true;

      case "/api/schedule-feedback":
        sendJson(res, 200, c.submitScheduleFeedback(body.sessionId, body.rating, body.note));
        return true;

      case "/api/session-rename":
        sendJson(res, 200, c.renameSession(body.id, body.title));
        return true;

      case "/api/session-delete":
        sendJson(res, 200, c.deleteSession(body.id));
        return true;

      case "/api/sessions-view":
        sendJson(res, 200, c.sessionsView(body.mode));
        return true;

      case "/api/session-archive":
        sendJson(res, 200, c.archiveSession(body.id, body.archived));
        return true;

      case "/api/session-pin":
        sendJson(res, 200, c.pinSession(body.id, body.pinned));
        return true;

      case "/api/session-restore-archive":
        sendJson(res, 200, c.restoreArchivedSession(body.id));
        return true;

      case "/api/session-restore-deleted":
        sendJson(res, 200, c.restoreDeletedSession(body.id));
        return true;

      case "/api/session-truncate":
        sendJson(res, 200, c.truncateSession(body.id, body.keep));
        return true;

      case "/api/settings":
        sendJson(res, 200, c.saveSettings(body));
        return true;

      case "/api/set-credential":
        sendJson(res, 200, c.setCredential(body.key, body.value));
        return true;

      case "/api/generate-image":
        sendJson(res, 200, await c.generateImageRequest(body));
        return true;

      case "/api/agent-channel":
        sendJson(res, 200, await c.saveAgentChannel(body.agentId, body.channelId));
        return true;

      case "/api/channel-models":
        sendJson(res, 200, await c.channelModels(body.id));
        return true;

      case "/api/pi-provider-models":
        sendJson(res, 200, await c.piProviderModels(body.providerId));
        return true;

      case "/api/pi-provider-auth-status":
        sendJson(res, 200, await c.piProviderAuthStatus(body.providerId));
        return true;

      case "/api/pi-auth-start":
        sendJson(res, 200, { id: await c.piAuthStart(body.providerId, body.type) });
        return true;

      case "/api/pi-auth-read":
        sendJson(res, 200, c.piAuthRead(body.id, body.cursor));
        return true;

      case "/api/pi-auth-answer":
        sendJson(res, 200, { accepted: c.piAuthAnswer(body.id, body.promptId, body.value) });
        return true;

      case "/api/pi-auth-cancel":
        sendJson(res, 200, { ok: c.piAuthCancel(body.id) });
        return true;

      case "/api/pi-auth-logout":
        sendJson(res, 200, { ok: await c.piAuthLogout(body.providerId) });
        return true;

      case "/api/active-channel":
        sendJson(res, 200, c.setActiveChannel(body.channelId));
        return true;

      case "/api/context-usage":
        sendJson(res, 200, c.contextUsage(body));
        return true;

      case "/api/probe-channel":
        sendJson(res, 200, await c.probeChannel(body.id));
        return true;

      case "/api/export-ics":
        sendJson(res, 200, c.exportIcs(body));
        return true;

      case "/api/list-files":
        sendJson(res, 200, c.listFiles(body.workspace, body.query));
        return true;

      case "/api/list-dir":
        // One directory, for the file tree. Loading per directory rather than
        // walking the tree keeps opening a large workspace instant.
        sendJson(res, 200, c.listDir(body.workspace, body.path ?? ""));
        return true;

      case "/api/read-workspace-file":
        sendJson(res, 200, c.readWorkspaceFile(
          body.workspace,
          body.path,
          body.purpose === "preview" ? "preview" : "download",
        ));
        return true;

      case "/api/read-generated-artifact":
        sendJson(res, 200, c.generatedArtifact(body.filename));
        return true;

      case "/api/figure-folder-create":
        sendJson(res, 200, c.figureFolderCreate(body.name));
        return true;

      case "/api/figure-folder-rename":
        sendJson(res, 200, c.figureFolderRename(body.id, body.name));
        return true;

      case "/api/figure-folder-delete":
        sendJson(res, 200, c.figureFolderDelete(body.id));
        return true;

      case "/api/figure-image-save":
        sendJson(res, 200, c.figureImageSave(body.folderId, body.input));
        return true;

      case "/api/figure-image-read":
        sendJson(res, 200, c.figureImageRead(body.folderId, body.imageId));
        return true;

      case "/api/figure-image-delete":
        sendJson(res, 200, c.figureImageDelete(body.folderId, body.imageId));
        return true;

      case "/api/prompt-preview":
        sendJson(res, 200, c.promptPreview(body.agentId, body.workspace));
        return true;

      case "/api/tool-manifest":
        sendJson(res, 200, c.toolManifest(body.agentId, body.workspace));
        return true;

      case "/api/pick-workspace":
        // A browser cannot open a native folder picker for the server's filesystem;
        // the client sends a path and the shared core validates it as a directory.
        sendJson(res, 200, { path: c.pickWorkspace(body) });
        return true;

      default:
        return false;
    }
  }

  return false;
}

function isTrustedBrowserApiRequest(req) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return false;
  if (req.headers["sec-fetch-site"] === "cross-site") return false;

  if (req.method === "POST") {
    const mediaType = String(req.headers["content-type"] ?? "")
      .split(";", 1)[0]
      .trim()
      .toLowerCase();
    if (mediaType !== "application/json") return false;
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  // Loopback-only, but also reject a mismatched Host header: a browser page on
  // another origin can still reach 127.0.0.1, and this stops the simplest
  // DNS-rebinding shape.
  const host = req.headers.host ?? "";
  if (!host.startsWith(HOST + ":") && host !== HOST) {
    res.writeHead(403).end("forbidden host");
    return;
  }

  try {
    if (url.pathname.startsWith("/api/")) {
      if (!isTrustedBrowserApiRequest(req)) {
        res.writeHead(403).end("forbidden origin");
        return;
      }
      const handled = await handleApi(req, res, url);
      if (!handled) sendJson(res, 404, { error: "unknown endpoint" });
      return;
    }

    // Server-sent events: one stream per session, carrying deltas and tool calls.
    if (url.pathname === "/events") {
      if (!isTrustedBrowserApiRequest(req)) {
        res.writeHead(403).end("forbidden origin");
        return;
      }
      const sessionId = url.searchParams.get("sessionId") ?? "";
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(sessionId)) {
        res.writeHead(400).end("invalid session id");
        return;
      }
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      res.write(": connected\n\n");

      if (!streams.has(sessionId)) streams.set(sessionId, new Set());
      streams.get(sessionId).add(res);

      let closed = false;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        streams.get(sessionId)?.delete(res);
        if (streams.get(sessionId)?.size === 0) streams.delete(sessionId);
      };
      const heartbeat = setInterval(() => {
        if (res.destroyed || res.writableEnded) {
          cleanup();
          return;
        }
        try {
          res.write(": ping\n\n");
        } catch {
          cleanup();
        }
      }, 20_000);
      req.on("close", cleanup);
      res.on("error", cleanup);
      /*
       * `close` can fire before the first heartbeat on a fast disconnect. The
       * cleanup function is idempotent so both paths are safe.
       */
      req.on("aborted", cleanup);
      return;
    }

    serveStatic(res, url.pathname);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!res.headersSent) sendJson(res, 500, { error: message });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Kivo web  http://${HOST}:${PORT}`);
  console.log(`数据目录  ${DATA_DIR}`);
});
