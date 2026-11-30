import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { AGENTS } from "../src/core/agents";

const SKILL_ROOT = path.resolve(__dirname, "../skills");

function skillBody(id: string): string | null {
  const file = path.join(SKILL_ROOT, id, "SKILL.md");
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, "utf8");
}

describe("skill files", () => {
  it("every skill referenced by an agent exists on disk", () => {
    for (const agent of AGENTS) {
      for (const skill of agent.skills) {
        expect(skillBody(skill), `missing skill: ${skill}`).not.toBeNull();
      }
    }
  });

  it("every skill file is non-trivial", () => {
    for (const agent of AGENTS) {
      for (const skill of agent.skills) {
        const body = skillBody(skill)!;
        expect(body.trim().length).toBeGreaterThan(80);
      }
    }
  });

  it("no orphan skill directories", () => {
    const referenced = new Set(AGENTS.flatMap((a) => a.skills));
    const onDisk = fs
      .readdirSync(SKILL_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    for (const dir of onDisk) {
      expect(referenced.has(dir), `orphan skill: ${dir}`).toBe(true);
    }
  });

  it("ics skill documents the CRLF and folding requirements", () => {
    const body = skillBody("ics-export")!;
    expect(body).toMatch(/CRLF/);
    expect(body).toMatch(/75/);
  });

  it("documents root-relative paths for figure writes and workspace-relative script runs", () => {
    const body = skillBody("figure-design")!;
    expect(body).toContain("不要重复加 `figures/` 前缀");
    expect(body).toContain("工作区相对路径（如 `figures/plot.py`）");
  });

  it("documents that ICS writes are already rooted in calendar/", () => {
    const body = skillBody("ics-export")!;
    expect(body).toContain("只传文件名（如 `schedule.ics`）");
    expect(body).toContain("不要重复加 `calendar/` 前缀");
  });
});
