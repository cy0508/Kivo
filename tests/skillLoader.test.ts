import { describe, it, expect } from "vitest";
import path from "node:path";
import { loadSkillBodies, listSkillIds, resolveSkillRoot } from "../src/core/skillLoader";
import { getAgent } from "../src/core/agents";

const ROOT = path.resolve(__dirname, "../skills");

describe("resolveSkillRoot", () => {
  it("uses resources/skills when packaged", () => {
    expect(resolveSkillRoot(true, "C:/app/resources", "C:/app")).toBe(
      path.join("C:/app/resources", "skills"),
    );
  });

  it("uses the repo skills directory in development", () => {
    expect(resolveSkillRoot(false, "ignored", "C:/repo")).toBe(path.join("C:/repo", "skills"));
  });
});

describe("loadSkillBodies", () => {
  it("loads every skill an agent declares", () => {
    const bodies = loadSkillBodies(ROOT, getAgent("figure"));
    expect(Object.keys(bodies).sort()).toEqual(["cjk-font", "figure-design", "mpl-style"]);
    for (const body of Object.values(bodies)) expect(body!.length).toBeGreaterThan(50);
  });

  it("records a missing skill as undefined instead of throwing", () => {
    const bodies = loadSkillBodies(ROOT, { ...getAgent("figure"), skills: ["does-not-exist"] });
    expect(bodies["does-not-exist"]).toBeUndefined();
  });
});

describe("listSkillIds", () => {
  it("finds every skill directory on disk", () => {
    const ids = listSkillIds(ROOT);
    expect(ids).toContain("humanize-zh");
    expect(ids).toContain("ics-export");
    expect(ids.length).toBeGreaterThanOrEqual(9);
  });

  it("returns an empty list for a missing root", () => {
    expect(listSkillIds(path.join(ROOT, "nope"))).toEqual([]);
  });
});
