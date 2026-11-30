import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createFigureFolder,
  deleteFigureFolder,
  deleteFigureImage,
  listFigureLibrary,
  readFigureImage,
  renameFigureFolder,
  saveFigureImage,
} from "../src/core/figureLibrary";

let dataDir: string;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-figure-library-"));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("figure library", () => {
  it("creates and renames folders while rejecting duplicate names", () => {
    const first = createFigureFolder(dataDir, "参考图");
    expect(first.images).toEqual([]);
    expect(renameFigureFolder(dataDir, first.id, "论文插图").name).toBe("论文插图");
    createFigureFolder(dataDir, "方法图");
    expect(() => createFigureFolder(dataDir, "方法图")).toThrow("已存在同名文件夹");
    expect(() => renameFigureFolder(dataDir, first.id, "方法图")).toThrow("已存在同名文件夹");
  });

  it("rejects folder path traversal and invalid names", () => {
    expect(() => createFigureFolder(dataDir, "../outside")).toThrow("文件夹名称");
    expect(() => renameFigureFolder(dataDir, "../outside", "x")).toThrow("素材编号无效");
  });

  it("stores, lists, reads and deletes a validated raster image", () => {
    const folder = createFigureFolder(dataDir, "数据图");
    const image = saveFigureImage(dataDir, folder.id, {
      name: "plot.png",
      mediaType: "image/png",
      data: png.toString("base64"),
    });

    const listed = listFigureLibrary(dataDir).find((entry) => entry.id === folder.id)!;
    expect(listed.images).toHaveLength(1);
    expect(listed.images[0]?.name).toBe("plot.png");
    expect(readFigureImage(dataDir, folder.id, image.id).dataUrl)
      .toBe(`data:image/png;base64,${png.toString("base64")}`);

    expect(deleteFigureImage(dataDir, folder.id, image.id)).toEqual({ deleted: true });
    expect(listFigureLibrary(dataDir).find((entry) => entry.id === folder.id)?.images).toEqual([]);
    expect(() => readFigureImage(dataDir, folder.id, image.id)).toThrow("图片不存在");
  });

  it("rejects a mismatched image signature and invalid image ids", () => {
    const folder = createFigureFolder(dataDir, "参考图");
    expect(() => saveFigureImage(dataDir, folder.id, {
      name: "fake.png",
      mediaType: "image/png",
      data: Buffer.from("not a png").toString("base64"),
    })).toThrow("图片内容与文件类型不匹配");
    expect(() => deleteFigureImage(dataDir, folder.id, "../outside")).toThrow("素材编号无效");
  });

  it("deletes a folder and its images without exposing its disk paths", () => {
    const folder = createFigureFolder(dataDir, "一次性");
    saveFigureImage(dataDir, folder.id, { name: "test.png", mediaType: "image/png", data: png.toString("base64") });
    expect(deleteFigureFolder(dataDir, folder.id)).toEqual({ deleted: true });
    expect(listFigureLibrary(dataDir)).toEqual([]);
    expect(() => deleteFigureFolder(dataDir, folder.id)).toThrow("图片文件夹不存在");
  });

  it("rejects symlinked folder paths", () => {
    const folder = createFigureFolder(dataDir, "安全检查");
    const foldersPath = path.join(dataDir, "figure-library", "folders");
    const actualPath = path.join(foldersPath, folder.id);
    const outsidePath = path.join(dataDir, "outside");
    fs.renameSync(actualPath, outsidePath);
    fs.symlinkSync(outsidePath, actualPath, "junction");
    expect(() => listFigureLibrary(dataDir)).not.toThrow();
    expect(() => renameFigureFolder(dataDir, folder.id, "替换")).toThrow("图片文件夹无效");
  });
});
