// Assemble a distributable Kivo build under .dist\Kivo-win64\.
//
// Why this exists instead of `electron-builder --win`: electron-builder's module
// collector shells out to a helper process, and the environment this project is
// built in denies every spawn with EPERM, so the normal packaging path cannot
// run at all. Everything below reproduces what it would have produced, using only
// file copies plus resedit (pure JS) and makensis (a plain console exe).
//
// Layout invariants that matter:
//   * resources/app/ holds out/ (main+preload+renderer), package.json and the
//     runtime node_modules. `externalizeDepsPlugin()` leaves bare requires in
//     out/main/index.js, so node_modules must be real files, not bundled.
//   * resources/skills/ ships beside app/ so skills stay readable on disk.
//   * Every Electron runtime file keeps its exact name; only the launcher is
//     renamed to Kivo.exe and given the product icon.
//
// Usage: node scripts/package/stage.mjs

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { embedIcon } = require("./embed-icon.cjs");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const OUT = path.join(ROOT, ".dist");
const STAGE = path.join(OUT, "Kivo-win64");
const RUNTIME = path.join(ROOT, "release", "win-unpacked");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const log = (msg) => console.log(msg);

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function copyDir(from, to, shouldSkip) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (shouldSkip && shouldSkip(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst, shouldSkip);
    else fs.copyFileSync(src, dst);
  }
}

// node_modules is shipped for the module *loader*, never for the compiler, so
// type declarations, source maps, docs and test fixtures are dead weight. In the
// current dependency tree they are roughly a third of the bytes.
const RUNTIME_JUNK_FILE = /(?:\.map|\.d\.ts|\.d\.mts|\.d\.cts|\.markdown|\.md)$/i;
const RUNTIME_JUNK_DIR = /^(?:\.github|__tests__|test|tests|docs?|example|examples|coverage)$/i;
const skipRuntimeFile = (name) => RUNTIME_JUNK_FILE.test(name) || RUNTIME_JUNK_DIR.test(name);

function dirSize(p) {
  let total = 0;
  const stack = [p];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) stack.push(full);
      else {
        try {
          total += fs.statSync(full).size;
        } catch {
          /* ignore */
        }
      }
    }
  }
  return total;
}

// The runtime Electron tree is produced by electron-builder once (it only needs
// to unpack the Electron zip, which does not involve spawning anything). Fail
// with a readable message rather than a stack trace if it is missing.
if (!fs.existsSync(RUNTIME)) {
  console.error(`missing ${RUNTIME}`);
  console.error(
    "Run the one-time runtime unpack first, or copy the Electron distribution there.",
  );
  process.exit(1);
}

// The bundle must exist before staging, otherwise we would ship an empty app.
if (!fs.existsSync(path.join(ROOT, "out", "main", "index.js"))) {
  console.error("out/main/index.js is missing — run `npm run build` first.");
  process.exit(1);
}

log("== cleaning .dist");
rmrf(OUT);
fs.mkdirSync(STAGE, { recursive: true });

log("== copying Electron runtime");
// A stale launcher left in the runtime folder under
// the old product name. Copying it would ship a second 235 MB executable, and the
// one Explorer shows would be the stale one.
const SKIP = new Set(["resources", "Kivo.exe", "electron.exe"]);
for (const entry of fs.readdirSync(RUNTIME, { withFileTypes: true })) {
  if (SKIP.has(entry.name)) continue;
  const src = path.join(RUNTIME, entry.name);
  const dst = path.join(STAGE, entry.name);
  if (entry.isDirectory()) copyDir(src, dst);
  else fs.copyFileSync(src, dst);
}

// The launcher is electron.exe verbatim; it finds app code via resources/app.
// Naming it Kivo.exe and embedding the product icon is what makes it look like a
// real application in Explorer, the taskbar and the title bar.
log("== placing launcher");
const launcher = path.join(STAGE, "Kivo.exe");
const electronLauncher = ["electron.exe", "Kivo.exe"]
  .map((name) => path.join(RUNTIME, name))
  .find((candidate) => fs.existsSync(candidate));
if (!electronLauncher) {
  console.error(`no Electron launcher found in ${RUNTIME} (expected electron.exe or Kivo.exe)`);
  process.exit(1);
}
fs.copyFileSync(electronLauncher, launcher);

// The icon/version rewrite used to be a documented manual step that no script
// ran, so every build shipped electron.exe's icon and "Electron" in its file
// properties. Doing it here is what keeps the two in sync.
log("== embedding icon and version");
embedIcon(launcher);
// The backup is only useful while debugging the rewrite itself; keeping it here
// would ship a second 235 MB exe inside the installer.
fs.rmSync(launcher + ".orig", { force: true });

log("== staging app payload");
const appDir = path.join(STAGE, "resources", "app");
fs.mkdirSync(appDir, { recursive: true });
copyDir(path.join(ROOT, "out"), path.join(appDir, "out"));

// package.json must keep `main` pointing at out/main/index.js. The dependency
// lists are informational at runtime (everything the renderer needs is already
// bundled) but are kept for tooling that inspects the package.
const appPkg = {
  name: pkg.name,
  productName: "Kivo",
  version: pkg.version,
  description: pkg.description,
  main: pkg.main,
  license: pkg.license,
  private: true,
};
fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify(appPkg, null, 2), "utf8");

// Copy exactly what out/main/index.js needs at runtime, transitively.
//
// A hardcoded list was the previous version and it drifted the moment the chat
// runtime started loading the agent kernel with a dynamic `import()`: the bundle
// named `@earendil-works/pi-agent-core`, the list did not, and the packaged app
// opened fine but every send failed with
//
//   Cannot find package '@earendil-works/pi-agent-core' imported from
//   ...\resources\app\out\main\index.js
//
// So the list is derived from the bundle instead. Every bare specifier the
// bundle mentions is a root, and each root contributes its own `dependencies`
// recursively. `externalizeDepsPlugin()` guarantees nothing else is reachable.
const MAIN_BUNDLE = path.join(ROOT, "out", "main", "index.js");
const bundleSource = fs.readFileSync(MAIN_BUNDLE, "utf8");
const SPECIFIER_RE = /(?:require|import)\(\s*["']([^"']+)["']\s*\)/g;

const bareSpecifiers = [
  ...new Set([...bundleSource.matchAll(SPECIFIER_RE)].map((m) => m[1])),
].filter((s) => !s.startsWith(".") && !s.startsWith("node:") && s !== "electron");

const packageNameOf = (specifier) =>
  specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : specifier.split("/")[0];

const RUNTIME_DEPS = [];
const missing = [];
const seen = new Set(bareSpecifiers.map(packageNameOf));
const queue = [...seen];

while (queue.length) {
  const name = queue.shift();
  RUNTIME_DEPS.push(name);
  const manifest = path.join(ROOT, "node_modules", name, "package.json");
  if (!fs.existsSync(manifest)) {
    missing.push(name);
    continue;
  }
  const dep = JSON.parse(fs.readFileSync(manifest, "utf8"));
  for (const child of Object.keys(dep.dependencies ?? {})) {
    if (seen.has(child)) continue;
    seen.add(child);
    queue.push(child);
  }
}

// A package that the bundle names but that is not installed means the build
// environment is inconsistent — stop before shipping a half-populated tree.
if (missing.length) {
  console.error(`runtime dependency not installed: ${missing.join(", ")}`);
  console.error("run `npm ci` and rebuild before staging.");
  process.exit(1);
}

log(`== copying ${RUNTIME_DEPS.length} runtime packages`);
const nm = path.join(appDir, "node_modules");
for (const name of RUNTIME_DEPS) {
  copyDir(path.join(ROOT, "node_modules", name), path.join(nm, name), skipRuntimeFile);
}

// Resolve every specifier the way Electron will: from a file inside the staged
// app, so `node_modules` above resources/app is out of reach. Resolution that
// lands outside the staged tree counts as a failure — without that check this
// guard would pass by finding the project's own node_modules while walking up.
log("== verifying module resolution");
const checkFile = path.join(appDir, ".runtime-check.mjs");
fs.writeFileSync(
  checkFile,
  [
    "const specs = " + JSON.stringify(bareSpecifiers) + ";",
    "export const resolved = specs.map((spec) => {",
    "  try {",
    "    return { spec, url: import.meta.resolve(spec) };",
    "  } catch (error) {",
    "    return { spec, error: String(error && error.code ? error.code : error) };",
    "  }",
    "});",
  ].join("\n"),
  "utf8",
);

const nmPrefix = pathToFileURL(nm + path.sep).href;
const { resolved } = await import(pathToFileURL(checkFile).href);
fs.rmSync(checkFile, { force: true });

const unresolved = resolved.filter((r) => r.error || !r.url.startsWith(nmPrefix));
if (unresolved.length) {
  for (const r of unresolved) {
    console.error(`  ${r.spec} -> ${r.error ?? r.url}`);
  }
  console.error("staged app cannot resolve the specifiers its main bundle needs.");
  process.exit(1);
}
log(`   ${resolved.length} specifiers resolve inside resources/app/node_modules`);

log("== copying skills");
copyDir(path.join(ROOT, "skills"), path.join(STAGE, "resources", "skills"));
// The window icon, not the in-app mark: the renderer draws build/icon.png itself
// (transparent glyph, inverted on dark themes), while the shell needs an opaque
// plate that survives a dark taskbar.
fs.copyFileSync(
  path.join(ROOT, "build", "app-icon.png"),
  path.join(STAGE, "resources", "icon.png"),
);

const stageSize = dirSize(STAGE);
log("");
log(`staged ${STAGE}`);
log(`  total ${(stageSize / 1048576).toFixed(1)} MB`);
for (const sub of ["resources/app/out", "resources/app/node_modules", "resources/skills"]) {
  log(`  ${sub.padEnd(30)} ${(dirSize(path.join(STAGE, sub)) / 1048576).toFixed(2)} MB`);
}
