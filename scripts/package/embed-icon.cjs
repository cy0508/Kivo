// Rewrite the icon and version resource inside UniX.exe.
//
// Why this is needed at all: electron-builder.yml sets `signAndEditExecutable:
// false`, because signing needs a certificate and the sign tool download fails in
// this environment. That flag also skips the resource edit, so without this step
// the shipped UniX.exe is a byte-for-byte copy of electron.exe — default Electron
// icon, and "Electron" in the file properties.
//
// resedit does the same job locally, with no certificate and no network. It only
// replaces bytes inside the resource section; the PE structure is untouched, so
// the file size does not change and there is no risk of a partially rewritten
// header.
//
// A failed rewrite can still leave an unlaunchable binary, and there is no signing
// step afterwards to catch that, so the original is kept as `<exe>.orig` and the
// caller should delete it once the build is verified.
//
// Usage (CLI):  node scripts/package/embed-icon.cjs <path-to-exe>
// Usage (build): const { embedIcon } = require("./embed-icon.cjs"); embedIcon(exe)

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const RESEDIT = path.join(ROOT, "node_modules", "resedit");
const ICON = path.join(ROOT, "build", "icon.ico");

function embedIcon(exePath) {
  const EXE = exePath;
  if (!EXE || !fs.existsSync(EXE)) {
    throw new Error(`usage: embed-icon <path-to-exe> (missing ${EXE})`);
  }
  if (!fs.existsSync(ICON)) {
    throw new Error(`missing icon: ${ICON} — regenerate it from build/icon.png first`);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

  const ResEdit = require(RESEDIT);

  const EXE_LABEL = path.basename(EXE);
  const backup = EXE + ".orig";
  if (!fs.existsSync(backup)) {
    fs.copyFileSync(EXE, backup);
    console.log(`backup kept at ${path.basename(backup)}`);
  }

  const data = fs.readFileSync(EXE);

  // ResEdit.Data.IconFile parses the .ico container; the exe then gets an
  // RT_GROUP_ICON whose members are the individual images, which is what Explorer
  // reads.
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ICON));

  const exe = ResEdit.NtExecutable.from(data, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((item) => item.data),
  );

  // Version strings. Windows shows these in the file's Properties dialog and in
  // Task Manager; leaving them as "Electron" is the other half of looking like an
  // unpackaged app.
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const vi = viList[0];
  if (!vi) {
    throw new Error("no version resource found in the exe");
  }
  const [maj, min, patch] = (pkg.version || "0.0.0").split(".").map(Number);
  vi.setFileVersion(maj || 0, min || 0, patch || 0, 0, 1033);
  vi.setProductVersion(maj || 0, min || 0, patch || 0, 0, 1033);
  vi.setStringValues(
    { lang: 1033, codepage: 1200 },
    {
      ProductName: "Kivo",
      FileDescription: "Kivo",
      CompanyName: pkg.author || "Kivo contributors",
      LegalCopyright: pkg.author || "Kivo contributors",
      InternalName: "Kivo",
      OriginalFilename: EXE_LABEL,
    },
  );
  vi.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  const out = Buffer.from(exe.generate());
  fs.writeFileSync(EXE, out);

  console.log(`rewrote ${EXE_LABEL}: ${data.length} -> ${out.length} bytes`);
  console.log(`version ${maj}.${min}.${patch}, icon ${iconFile.icons.length} image(s)`);
}

module.exports = { embedIcon };

if (require.main === module) {
  try {
    embedIcon(process.argv[2]);
  } catch (error) {
    console.error(String(error && error.message ? error.message : error));
    process.exit(1);
  }
}
