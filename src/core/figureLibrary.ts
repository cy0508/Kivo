import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { atomicWriteFileSync } from "./atomicWrite";
import type { FigureFolder, FigureImage, FigureImageData, FigureImageUpload, ImageMimeType } from "./figureLibraryTypes";
export type { FigureFolder, FigureImage, FigureImageData, FigureImageUpload, ImageMimeType } from "./figureLibraryTypes";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_FOLDER_NAME = 64;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_FOLDERS = 200;
const MAX_IMAGES_PER_FOLDER = 500;

const IMAGE_TYPES = {
  "image/jpeg": { extension: "jpg", signature: (data: Buffer) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  "image/png": { extension: "png", signature: (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  "image/webp": { extension: "webp", signature: (data: Buffer) => data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP" },
  "image/gif": { extension: "gif", signature: (data: Buffer) => data.length >= 6 && ["GIF87a", "GIF89a"].includes(data.toString("ascii", 0, 6)) },
} as const;

type ImageType = ImageMimeType;

type FolderMeta = {
  id: string;
  name: string;
  createdAt: string;
};

type ImageMeta = {
  id: string;
  name: string;
  mediaType: ImageType;
  createdAt: string;
};

function fail(message: string): never {
  throw new Error(message);
}

function validateId(value: unknown): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) fail("素材编号无效");
  return value;
}

function normalizeFolderName(value: unknown): string {
  if (typeof value !== "string") fail("请输入文件夹名称");
  const name = value.trim();
  if (!name || name.length > MAX_FOLDER_NAME || /[\\/\u0000-\u001f\u007f]/.test(name) || name === "." || name === "..") {
    fail(`文件夹名称需为 1 至 ${MAX_FOLDER_NAME} 个字符，且不能包含斜杠`);
  }
  return name;
}

function imageName(value: unknown): string {
  if (typeof value !== "string") fail("图片名称无效");
  const name = value.split(/[\\/]/).pop()?.trim() ?? "";
  if (!name || name.length > 180 || /[\u0000-\u001f\u007f]/.test(name)) fail("图片名称无效");
  return name;
}

function ensureDirectory(target: string): void {
  try {
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail("素材库目录无效");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    fs.mkdirSync(target, { recursive: true });
  }
}

function libraryFolders(dataDir: string): string {
  if (typeof dataDir !== "string" || !dataDir.trim()) fail("应用数据目录无效");
  const root = path.join(path.resolve(dataDir), "figure-library");
  const folders = path.join(root, "folders");
  ensureDirectory(root);
  ensureDirectory(folders);
  return folders;
}

function folderDirectory(dataDir: string, id: unknown): string {
  const folderId = validateId(id);
  const parent = libraryFolders(dataDir);
  const target = path.join(parent, folderId);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") fail("图片文件夹不存在");
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail("图片文件夹无效");
  return target;
}

function readFolderMeta(directory: string): FolderMeta {
  let value: unknown;
  try {
    const target = path.join(directory, "folder.json");
    regularFile(target);
    value = JSON.parse(fs.readFileSync(target, "utf8"));
  } catch {
    fail("图片文件夹信息无法读取");
  }
  if (!value || typeof value !== "object") fail("图片文件夹信息无效");
  const meta = value as Partial<FolderMeta>;
  if (typeof meta.id !== "string" || meta.id !== path.basename(directory) || typeof meta.name !== "string" || typeof meta.createdAt !== "string") {
    fail("图片文件夹信息无效");
  }
  return { id: meta.id, name: normalizeFolderName(meta.name), createdAt: meta.createdAt };
}

function readImageMeta(directory: string, id: unknown): ImageMeta {
  const imageId = validateId(id);
  let value: unknown;
  try {
    const target = path.join(directory, "images", `${imageId}.json`);
    regularFile(target);
    value = JSON.parse(fs.readFileSync(target, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" || (error instanceof Error && error.message === "图片文件不存在")) fail("图片不存在");
    fail("图片信息无法读取");
  }
  if (!value || typeof value !== "object") fail("图片信息无效");
  const meta = value as Partial<ImageMeta>;
  if (meta.id !== imageId || typeof meta.name !== "string" || typeof meta.createdAt !== "string" || typeof meta.mediaType !== "string" || !Object.hasOwn(IMAGE_TYPES, meta.mediaType)) {
    fail("图片信息无效");
  }
  return { id: imageId, name: imageName(meta.name), mediaType: meta.mediaType as ImageType, createdAt: meta.createdAt };
}

function regularFile(target: string): fs.Stats {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") fail("图片文件不存在");
    throw error;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) fail("图片文件无效");
  return stat;
}

function writeJson(target: string, value: unknown): void {
  const result = atomicWriteFileSync(target, JSON.stringify(value, null, 2));
  if (!result.ok) fail(`无法保存素材信息：${result.error}`);
}

export function listFigureLibrary(dataDir: string): FigureFolder[] {
  const root = libraryFolders(dataDir);
  const entries = fs.readdirSync(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && UUID_PATTERN.test(entry.name))
    .map((entry) => {
      const directory = path.join(root, entry.name);
      try {
        const folder = readFolderMeta(directory);
        const imagesDirectory = path.join(directory, "images");
        ensureDirectory(imagesDirectory);
        const images = fs.readdirSync(imagesDirectory, { withFileTypes: true })
          .filter((imageEntry) => imageEntry.isFile() && imageEntry.name.endsWith(".json"))
          .flatMap((imageEntry): FigureImage[] => {
            try {
              const id = imageEntry.name.slice(0, -5);
              const meta = readImageMeta(directory, id);
              const imagePath = path.join(imagesDirectory, `${id}.${IMAGE_TYPES[meta.mediaType].extension}`);
              const stat = regularFile(imagePath);
              return [{ ...meta, size: stat.size, modified: stat.mtime.toISOString() }];
            } catch {
              return [];
            }
          })
          .sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified))
          .slice(0, MAX_IMAGES_PER_FOLDER);
        return [{ ...folder, images }];
      } catch {
        return [];
      }
    })
    .flat()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    .slice(0, MAX_FOLDERS);
}

export function createFigureFolder(dataDir: string, value: unknown): FigureFolder {
  const name = normalizeFolderName(value);
  const folders = listFigureLibrary(dataDir);
  if (folders.length >= MAX_FOLDERS) fail("图片文件夹数量已达到上限");
  if (folders.some((folder) => folder.name.localeCompare(name, undefined, { sensitivity: "base" }) === 0)) {
    fail("已存在同名文件夹");
  }

  const id = randomUUID();
  const directory = path.join(libraryFolders(dataDir), id);
  const createdAt = new Date().toISOString();
  try {
    fs.mkdirSync(path.join(directory, "images"), { recursive: true });
    writeJson(path.join(directory, "folder.json"), { id, name, createdAt } satisfies FolderMeta);
  } catch (error) {
    fs.rmSync(directory, { recursive: true, force: true });
    throw error;
  }
  return { id, name, createdAt, images: [] };
}

export function renameFigureFolder(dataDir: string, id: unknown, value: unknown): FigureFolder {
  const name = normalizeFolderName(value);
  const directory = folderDirectory(dataDir, id);
  const current = readFolderMeta(directory);
  if (listFigureLibrary(dataDir).some((folder) => folder.id !== current.id && folder.name.localeCompare(name, undefined, { sensitivity: "base" }) === 0)) {
    fail("已存在同名文件夹");
  }
  const next = { ...current, name };
  writeJson(path.join(directory, "folder.json"), next);
  const listed = listFigureLibrary(dataDir).find((folder) => folder.id === current.id);
  return listed ?? { ...next, images: [] };
}

export function deleteFigureFolder(dataDir: string, id: unknown): { deleted: true } {
  const directory = folderDirectory(dataDir, id);
  fs.rmSync(directory, { recursive: true, force: false });
  return { deleted: true };
}

export function saveFigureImage(dataDir: string, folderId: unknown, input: FigureImageUpload): FigureImage {
  const directory = folderDirectory(dataDir, folderId);
  const folder = readFolderMeta(directory);
  const imageRows = listFigureLibrary(dataDir).find((entry) => entry.id === folder.id)?.images ?? [];
  if (imageRows.length >= MAX_IMAGES_PER_FOLDER) fail("该文件夹图片数量已达到上限");
  const name = imageName(input?.name);
  if (typeof input?.mediaType !== "string" || !Object.hasOwn(IMAGE_TYPES, input.mediaType)) fail("仅支持 PNG、JPEG、WebP 和 GIF 图片");
  const mediaType = input.mediaType as ImageType;
  if (typeof input?.data !== "string" || input.data.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.data)) {
    fail("图片数据无效或超过 12 MB 限制");
  }
  const bytes = Buffer.from(input.data, "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) fail("图片数据无效或超过 12 MB 限制");
  if (!IMAGE_TYPES[mediaType].signature(bytes)) fail("图片内容与文件类型不匹配");

  const id = randomUUID();
  const imagesDirectory = path.join(directory, "images");
  ensureDirectory(imagesDirectory);
  const extension = IMAGE_TYPES[mediaType].extension;
  const imagePath = path.join(imagesDirectory, `${id}.${extension}`);
  const metaPath = path.join(imagesDirectory, `${id}.json`);
  const createdAt = new Date().toISOString();
  const meta: ImageMeta = { id, name, mediaType, createdAt };
  const temporaryPath = `${imagePath}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, bytes, { flag: "wx" });
    fs.renameSync(temporaryPath, imagePath);
    writeJson(metaPath, meta);
  } catch (error) {
    try { fs.unlinkSync(temporaryPath); } catch { /* no partial upload remains */ }
    try { fs.unlinkSync(imagePath); } catch { /* file may not have been created */ }
    throw error;
  }
  const stat = regularFile(imagePath);
  return { ...meta, size: stat.size, modified: stat.mtime.toISOString() };
}

export function readFigureImage(dataDir: string, folderId: unknown, imageId: unknown): FigureImageData {
  const directory = folderDirectory(dataDir, folderId);
  const meta = readImageMeta(directory, imageId);
  const imagePath = path.join(directory, "images", `${meta.id}.${IMAGE_TYPES[meta.mediaType].extension}`);
  const stat = regularFile(imagePath);
  if (stat.size > MAX_IMAGE_BYTES) fail("图片超过 12 MB 读取限制");
  const bytes = fs.readFileSync(imagePath);
  return {
    ...meta,
    size: bytes.length,
    modified: stat.mtime.toISOString(),
    dataUrl: `data:${meta.mediaType};base64,${bytes.toString("base64")}`,
  };
}

export function deleteFigureImage(dataDir: string, folderId: unknown, imageId: unknown): { deleted: true } {
  const directory = folderDirectory(dataDir, folderId);
  const meta = readImageMeta(directory, imageId);
  const imagesDirectory = path.join(directory, "images");
  const imagePath = path.join(imagesDirectory, `${meta.id}.${IMAGE_TYPES[meta.mediaType].extension}`);
  regularFile(imagePath);
  fs.unlinkSync(imagePath);
  fs.unlinkSync(path.join(imagesDirectory, `${meta.id}.json`));
  return { deleted: true };
}
