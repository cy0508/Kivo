import { describe, expect, it } from "vitest";
import { safeExportFilename } from "../src/core/exportFilename";

describe("safeExportFilename", () => {
  it("keeps generated files inside the export directory", () => {
    expect(safeExportFilename("../../outside")).toBe("outside.ics");
    expect(safeExportFilename("C:\\temp\\calendar.ics")).toBe("calendar.ics");
  });

  it("uses a stable default for empty or dot-only names", () => {
    expect(safeExportFilename("../")).toBe("kivo-calendar.ics");
    expect(safeExportFilename("... ")).toBe("kivo-calendar.ics");
  });

  it("removes Windows-reserved characters and caps the name", () => {
    expect(safeExportFilename("course:plan?.ics")).toBe("course-plan-.ics");
    expect(safeExportFilename("x".repeat(400)).length).toBeLessThanOrEqual(120);
  });

  it("avoids Windows-reserved device names", () => {
    expect(safeExportFilename("CON")).toBe("kivo-calendar.ics");
    expect(safeExportFilename("nul.ics")).toBe("kivo-calendar.ics");
    expect(safeExportFilename("COM1.schedule.ics")).toBe("kivo-calendar.ics");
    expect(safeExportFilename("lpt9")).toBe("kivo-calendar.ics");
    expect(safeExportFilename("console.ics")).toBe("console.ics");
    expect(safeExportFilename("com10.ics")).toBe("com10.ics");
  });
});
