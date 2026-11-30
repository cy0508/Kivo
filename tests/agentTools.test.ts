import { describe, it, expect } from "vitest";
import { buildTools } from "../src/core/agentTools";
import { AGENTS, getAgent } from "../src/core/agents";
import type { ToolContext } from "../src/core/tools";
import { visibleTools } from "../src/core/capability";
import { normalizeSchedulePlan } from "../src/core/schedule";
import { createFigureImageGenerator } from "../src/core/figureImageTool";
import type { Channel } from "../src/core/models";

const ctx: ToolContext = { workspace: process.cwd(), roots: [] };

describe("buildTools", () => {
  it("registers exactly the tools the agent declares", () => {
    const tools = buildTools(getAgent("figure"), ctx).map((t) => t.name).sort();
    expect(tools).toEqual(["attach_file", "export_file", "generate_image", "ls", "read", "run_script", "write"]);
  });

  it("registers the native presentation exporter for the slides agent", () => {
    const agent = AGENTS.find((item) => item.id === "slides");
    expect(agent).toBeTruthy();
    expect(agent?.tools).toContain("export_presentation");
    const names = buildTools(agent!, { ...ctx, artifactDir: "" }).map((tool) => tool.name);
    expect(names).toContain("export_presentation");
  });

  it("routes figure image generation through its configured callback and returns the artifact", async () => {
    let promptSeen = "";
    const artifact = {
      path: "generated-images/figure.png",
      name: "figure.png",
      mediaType: "image/png",
      size: 12,
      source: "workspace" as const,
      workspace: "C:/work",
    };
    const tool = buildTools(getAgent("figure"), {
      ...ctx,
      workspace: "C:/work",
      generateImage: async (prompt) => {
        promptSeen = prompt;
        return { ok: true, content: "已生成图片", artifact };
      },
    }).find((item) => item.name === "generate_image");

    expect(tool).toBeTruthy();
    const result = await tool!.execute("image-1", { prompt: "科研海报插画" });
    expect(promptSeen).toBe("科研海报插画");
    expect(result.isError).not.toBe(true);
    expect(result.details).toMatchObject({ artifact });
  });

  it("creates a workspace artifact from the configured image generator", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "unix-figure-image-"));
    const imageChannel: Channel = {
      id: "figure-channel",
      presetId: "custom",
      name: "Figure channel",
      baseUrl: "https://api.example.com/v1",
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:figure-channel",
      model: "text-model",
      image: { enabled: true, model: "image-model", protocol: "openai_images" },
    };
    try {
      const makeGenerator = createFigureImageGenerator({
        channel: imageChannel,
        workspace,
        apiKey: "image-secret",
        generate: async ({ prompt, workspace: root }) => {
          expect(prompt).toBe("科研配图");
          const relative = "generated-images/figure.png";
          fs.mkdirSync(path.join(root, "generated-images"), { recursive: true });
          fs.writeFileSync(path.join(root, relative), Buffer.from([137, 80, 78, 71]));
          return { path: relative, mediaType: "image/png", dataUrl: "data:image/png;base64,iVBORw==" };
        },
      });
      const result = await makeGenerator("科研配图");
      expect(result).toMatchObject({
        ok: true,
        artifact: {
          path: "generated-images/figure.png",
          name: "figure.png",
          mediaType: "image/png",
          size: 4,
          source: "workspace",
          workspace,
        },
      });
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("generates an image for a workspace-free agent into the app artifact directory", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-chat-image-"));
    const imageChannel: Channel = {
      id: "chat-channel",
      presetId: "custom",
      name: "Chat channel",
      baseUrl: "https://api.example.com/v1",
      apiFormat: "openai_chat",
      auth: "bearer",
      credentialKey: "channel:chat-channel",
      model: "text-model",
      image: { enabled: true, model: "image-model", protocol: "openai_images" },
    };
    try {
      const generator = createFigureImageGenerator({
        channel: imageChannel,
        outputDir,
        apiKey: "image-secret",
        generate: async ({ workspace, outputDir: target }) => {
          expect(workspace).toBe("");
          expect(target).toBe(outputDir);
          fs.writeFileSync(path.join(target!, "image-1.png"), Buffer.from([137, 80, 78, 71]));
          return { path: "image-1.png", mediaType: "image/png", dataUrl: "data:image/png;base64,iVBORw==" };
        },
      });
      const result = await generator("一张海报");
      expect(result).toMatchObject({
        ok: true,
        artifact: { path: "image-1.png", mediaType: "image/png", size: 4 },
      });
      expect((result as { artifact?: { source?: string } }).artifact?.source).toBeUndefined();
    } finally {
      fs.rmSync(outputDir, { recursive: true, force: true });
    }
  });

  it("never registers delete for agents that do not declare it", () => {
    for (const agent of AGENTS) {
      const names = buildTools(agent, ctx).map((t) => t.name);
      if (!agent.tools.includes("delete")) expect(names).not.toContain("delete");
    }
  });

  it("registers nothing for a tool-less agent", () => {
    const tools = buildTools({ ...getAgent("humanize"), tools: [] }, ctx);
    expect(tools).toEqual([]);
  });

  it("never registers a tool the agent denies, even when it is also listed", () => {
    const agent = { ...getAgent("files"), deny: ["delete"] as readonly string[] };
    const names = buildTools(agent, ctx).map((t) => t.name);
    expect(names).not.toContain("delete");
    expect(names.length).toBe(visibleTools(agent).length);
  });

  it("registration always matches the visible tool set", () => {
    for (const agent of AGENTS) {
      const denied = { ...agent, deny: [agent.tools[0]!] };
      expect(buildTools(denied, ctx).length).toBe(visibleTools(denied).length);
    }
  });

  it("every tool has a label, description and schema", () => {
    for (const agent of AGENTS) {
      for (const tool of buildTools(agent, ctx)) {
        expect(tool.label.length).toBeGreaterThan(0);
        expect(tool.description.length).toBeGreaterThan(0);
        expect(tool.parameters).toBeTruthy();
      }
    }
  });

  it("saves schedule nodes through the declared model tool", async () => {
    let savedTitle = "";
    const tool = buildTools(getAgent("schedule"), {
      ...ctx,
      saveSchedule: async (draft) => {
        const schedule = normalizeSchedulePlan(draft);
        savedTitle = schedule.title;
        return schedule;
      },
    }).find((item) => item.name === "save_schedule");
    expect(tool).toBeTruthy();
    const result = await tool!.execute("call-1", {
      title: "课程材料",
      steps: [{ id: "confirm", title: "确认资料", description: "核对通知", dueAt: null, source: "通知.pdf" }],
    });
    expect(savedTitle).toBe("课程材料");
    const text = result.content.find((block) => block.type === "text");
    expect(text?.type === "text" ? text.text : "").toContain("共 1 个节点");
  });

  it("exports a real DOCX and returns a downloadable artifact reference", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-agent-export-"));
    try {
      const tool = buildTools(getAgent("companion"), {
        workspace: "",
        roots: [],
        artifactDir,
      }).find((item) => item.name === "export_file");
      expect(tool).toBeTruthy();
      const result = await tool!.execute("export-1", {
        filename: "心情记录",
        format: "docx",
        content: "# 今天\n\n- 先休息\n- 再整理思路",
      });
      expect(result.isError).not.toBe(true);
      expect(JSON.stringify(result.details)).toContain("心情记录.docx");
      expect(fs.statSync(path.join(artifactDir, "心情记录.docx")).size).toBeGreaterThan(100);
    } finally {
      fs.rmSync(artifactDir, { recursive: true, force: true });
    }
  });

  it("attaches a workspace file using a scoped relative path", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "unix-agent-attach-"));
    fs.mkdirSync(path.join(workspace, "figures"));
    fs.writeFileSync(path.join(workspace, "figures", "plot.png"), "image");
    try {
      const tool = buildTools(getAgent("figure"), {
        workspace,
        roots: ["figures"],
      }).find((item) => item.name === "attach_file");
      expect(tool).toBeTruthy();
      const result = await tool!.execute("attach-1", { path: "plot.png" });
      expect(result.isError).not.toBe(true);
      expect(result.details).toMatchObject({
        artifact: { path: "figures/plot.png", name: "plot.png", source: "workspace", workspace, size: 5 },
      });
      const rejected = await tool!.execute("attach-2", { path: "../outside.txt" });
      expect(rejected.isError).toBe(true);
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});
