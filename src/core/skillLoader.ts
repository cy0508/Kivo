import fs from "node:fs";
import path from "node:path";
import type { AgentDef } from "./agents";
import type { SkillBodies } from "./prompt";

/**
 * Skill loading.
 *
 * Skills ship inside the packaged app (resources/skills) so a fresh install
 * works with no network. The same directory layout exists in the repo, which
 * keeps development and release identical.
 */
export function resolveSkillRoot(isPackaged: boolean, resourcesPath: string, appRoot: string): string {
  return isPackaged ? path.join(resourcesPath, "skills") : path.join(appRoot, "skills");
}

export function loadSkillBodies(root: string, agent: AgentDef): SkillBodies {
  const bodies: SkillBodies = {};
  for (const id of agent.skills) {
    const file = path.join(root, id, "SKILL.md");
    try {
      bodies[id] = fs.readFileSync(file, "utf8");
    } catch {
      bodies[id] = undefined;
    }
  }
  return bodies;
}

export function listSkillIds(root: string): string[] {
  try {
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, "SKILL.md")))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}
/**
 * One skill, with the title its own file declares.
 *
 * The title comes from the first `# ` line rather than a frontmatter block: the
 * skills were written as prose documents, and a parser that demanded frontmatter
 * would have meant editing nine files to add metadata they do not need. Reading
 * the heading gives the same result with no format change.
 *
 * `usedBy` is derived from the agents rather than stored on the skill: the agent
 * definitions are the source of truth for which skill belongs to whom, and a
 * second copy would drift.
 */
export type SkillInfo = {
  id: string;
  /** The `# ` heading, or the id when the file has none. */
  title: string;
  /** Agent ids that load this skill. */
  usedBy: string[];
};

function readSkillTitle(root: string, id: string): string {
  try {
    const text = fs.readFileSync(path.join(root, id, "SKILL.md"), "utf8");
    // The first heading wins; a skill whose first line is prose falls back to
    // its id, which is still a usable label.
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("# ")) return trimmed.slice(2).trim();
    }
  } catch {
    // A missing or unreadable file leaves the id as the label.
  }
  return id;
}

export function listSkills(root: string, agents: readonly AgentDef[]): SkillInfo[] {
  const ids = listSkillIds(root);
  return ids.map((id) => ({
    id,
    title: readSkillTitle(root, id),
    usedBy: agents.filter((a) => a.skills.includes(id)).map((a) => a.id),
  }));
}
