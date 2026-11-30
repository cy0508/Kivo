const DEFAULT_EXPORT_NAME = "kivo-calendar.ics";

/** Keep a user-provided download name as a single portable filename. */
export function safeExportFilename(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  let name = (raw.split(/[\\/]/).filter(Boolean).pop() ?? "")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "-")
    .replace(/[. ]+$/g, "");

  if (!name || name === "." || name === "..") return DEFAULT_EXPORT_NAME;

  const extension = /\.ics$/i.test(name) ? name.slice(-4) : ".ics";
  const stem = /\.ics$/i.test(name) ? name.slice(0, -4) : name;
  const boundedStem = stem.slice(0, 116).replace(/[. ]+$/g, "");
  return boundedStem ? `${boundedStem}${extension}` : DEFAULT_EXPORT_NAME;
}
