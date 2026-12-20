import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fit } from "./kb.js";
import { nowIso, oneLine, truncate } from "./util.js";

/**
 * Project-level memory (P0-2): one directory per dsh-threads project under
 * this plugin's own data directory:
 *
 *   <dataDir>/memories/<sanitized projectId>/
 *     MEMORY.md          the index (rebuilt whenever a memory is written)
 *     <slug>.md          one memory per file (frontmatter + Markdown body)
 *
 * dsh-auto-memory scopes its "project" layer by the session's cwd (projectKey),
 * not by a dsh-threads projectId, so a project with several mounted folders or
 * worktrees does not map onto that scope. This store is keyed by the project id
 * instead and is injected into the main conversation and every thread by this
 * plugin (src/prompts.js). The two systems stay independent: dsh-auto-memory's
 * own tools keep their names (memory_write …); ours are project_memory_*.
 */

export const MEMORY_INDEX_FILE = "MEMORY.md";
export const MEMORY_MAX_CHARS = 40000;
export const MEMORY_MAX_FILES_DEFAULT = 50;

export function memoryDir(store, projectId) {
  return store.memoryDir(projectId);
}

/** Normalise a user/model supplied memory name into a safe file stem. */
export function memorySlug(input) {
  const raw = String(input ?? "").trim();
  if (raw.length === 0) throw new Error("记忆名称不能为空 / a memory name is required");
  if (raw.includes("/") || raw.includes("\\") || raw.includes("\0") || raw.includes("..")) {
    throw new Error("记忆名称不能包含路径分隔符或 .. / a memory name cannot contain path separators or ..");
  }
  let name = raw.toLowerCase().endsWith(".md") ? raw.slice(0, -3) : raw;
  name = name
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  if (name.length === 0) throw new Error("记忆名称无效 / invalid memory name");
  if (name.length > 80) name = name.slice(0, 80);
  if (name.toUpperCase() === "MEMORY") throw new Error("MEMORY 是索引文件名，请换一个名称 / MEMORY is reserved for the index");
  return name;
}

function memoryFile(store, projectId, name) {
  return join(memoryDir(store, projectId), name + ".md");
}

function firstLine(text) {
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const clean = line.replace(/^#+\s*/, "").trim();
    if (clean.length > 0) return clean;
  }
  return "";
}

function parseFrontmatter(raw) {
  const text = String(raw ?? "");
  if (!text.startsWith("---")) {
    return { description: firstLine(text), updatedAt: null, body: text.trim() };
  }
  const end = text.indexOf("\n---", 3);
  if (end === -1) return { description: firstLine(text), updatedAt: null, body: text.trim() };
  const head = text.slice(3, end).split(/\r?\n/);
  const meta = {};
  for (const line of head) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key.length > 0) meta[key] = value;
  }
  const body = text.slice(end + 5).replace(/^\r?\n/, "").trim();
  return {
    description: typeof meta.description === "string" && meta.description.length > 0 ? meta.description : firstLine(body),
    updatedAt: typeof meta.updated === "string" && meta.updated.length > 0 ? meta.updated : null,
    body
  };
}

function serializeMemory(record) {
  const description = oneLine(record.description ?? "", 160) || oneLine(firstLine(record.text), 160) || record.name;
  return [
    "---",
    "name: " + record.name,
    "description: " + description,
    "updated: " + record.updatedAt,
    "---",
    "",
    String(record.text ?? "").trim(),
    ""
  ].join("\n");
}

async function writeTextAtomic(file, text) {
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}

function buildIndex(entries) {
  const sorted = [...entries].sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")) || a.name.localeCompare(b.name));
  const lines = [
    "# 项目记忆索引（项目级自动记忆）",
    "",
    "> 主对话与每个讨论串共享；用 project_memory_read 读全文，用 project_memory_write 新增或更新。本文件由工具自动重建，请勿手改。",
    ""
  ];
  if (sorted.length === 0) {
    lines.push("（还没有记忆）");
  } else {
    for (const entry of sorted) {
      lines.push("- [" + entry.name + "](" + entry.name + ".md) — " + truncate(entry.description ?? entry.name, 160));
    }
  }
  return lines.join("\n") + "\n";
}

/** List metadata of a project's memory files (never reads more than each file's head). */
export async function loadMemories(store, projectId) {
  let dirents;
  try {
    dirents = await readdir(memoryDir(store, projectId), { withFileTypes: true });
  } catch {
    return { entries: [] };
  }
  const entries = [];
  for (const dirent of dirents) {
    if (!dirent.isFile()) continue;
    const name = String(dirent.name ?? "");
    if (!name.toLowerCase().endsWith(".md")) continue;
    if (name.toLowerCase() === MEMORY_INDEX_FILE.toLowerCase()) continue;
    const full = join(memoryDir(store, projectId), name);
    let raw;
    let info;
    try {
      [raw, info] = await Promise.all([readFile(full, "utf8"), statSync(full)]);
    } catch {
      continue;
    }
    const parsed = parseFrontmatter(raw);
    entries.push({
      name: name.slice(0, -3),
      file: name,
      description: oneLine(parsed.description ?? "", 160) || name.slice(0, -3),
      updatedAt: parsed.updatedAt ?? new Date(info.mtimeMs).toISOString(),
      size: Buffer.byteLength(raw, "utf8")
    });
  }
  entries.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")) || a.name.localeCompare(b.name));
  return { entries };
}

/** Synchronous metadata read, for the project route / tests if needed. */
export function memoryMetaSync(store, projectId) {
  let names;
  try {
    names = readdirSync(memoryDir(store, projectId));
  } catch {
    return { entries: [], chars: 0 };
  }
  const entries = [];
  for (const file of names) {
    if (!file.toLowerCase().endsWith(".md") || file.toLowerCase() === MEMORY_INDEX_FILE.toLowerCase()) continue;
    let raw;
    try {
      raw = readFileSync(join(memoryDir(store, projectId), file), "utf8");
    } catch {
      continue;
    }
    const parsed = parseFrontmatter(raw);
    entries.push({
      name: file.slice(0, -3),
      file,
      description: oneLine(parsed.description ?? "", 160) || file.slice(0, -3),
      updatedAt: parsed.updatedAt ?? nowIso(),
      size: Buffer.byteLength(raw, "utf8")
    });
  }
  entries.sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")) || a.name.localeCompare(b.name));
  return { entries, chars: entries.reduce((sum, entry) => sum + entry.size, 0) };
}

async function rebuildIndex(store, projectId) {
  const { entries } = await loadMemories(store, projectId);
  await writeTextAtomic(join(memoryDir(store, projectId), MEMORY_INDEX_FILE), buildIndex(entries));
  return entries;
}

/** Create or replace one memory file, then rebuild MEMORY.md. */
export async function writeMemory(store, projectId, input, options = {}) {
  const name = memorySlug(input?.name);
  const text = String(input?.text ?? "").trim();
  if (text.length === 0) throw new Error("记忆正文不能为空 / memory text cannot be empty");
  if (text.length > MEMORY_MAX_CHARS) throw new Error("记忆正文超过 " + MEMORY_MAX_CHARS + " 字符上限 / memory text too long");
  const description = oneLine(input?.description ?? "", 160) || oneLine(firstLine(text), 160) || name;
  const dir = memoryDir(store, projectId);
  await mkdir(dir, { recursive: true });
  const file = memoryFile(store, projectId, name);
  let exists = false;
  try {
    const list = readdirSync(dir);
    exists = list.includes(name + ".md");
    const maxFiles = Number.isFinite(options.maxFiles) ? Math.max(1, Math.trunc(options.maxFiles)) : MEMORY_MAX_FILES_DEFAULT;
    if (!exists && list.filter((entry) => entry.toLowerCase().endsWith(".md") && entry.toLowerCase() !== MEMORY_INDEX_FILE.toLowerCase()).length >= maxFiles) {
      throw new Error("项目记忆文件已达上限 " + maxFiles + " 个 / project memory file limit reached");
    }
  } catch (error) {
    if (String(error?.message ?? "").includes("上限")) throw error;
  }
  const record = { name, description, updatedAt: nowIso(), text };
  await writeTextAtomic(file, serializeMemory(record));
  await rebuildIndex(store, projectId);
  return record;
}

/** Read one memory file by name. */
export async function readMemory(store, projectId, input) {
  const name = memorySlug(input);
  let raw;
  try {
    raw = await readFile(memoryFile(store, projectId, name), "utf8");
  } catch {
    throw new Error("没有这条项目记忆：" + name + " / no such project memory");
  }
  const parsed = parseFrontmatter(raw);
  return {
    name,
    description: parsed.description || name,
    updatedAt: parsed.updatedAt ?? null,
    size: Buffer.byteLength(raw, "utf8"),
    text: raw,
    body: parsed.body
  };
}

/** The MEMORY.md index text, trimmed to the injection budget. Empty when there are no memories. */
export async function memoryIndexText(store, projectId, maxChars) {
  const { entries } = await loadMemories(store, projectId);
  if (entries.length === 0) return "";
  let index;
  try {
    index = await readFile(join(memoryDir(store, projectId), MEMORY_INDEX_FILE), "utf8");
  } catch {
    index = buildIndex(entries);
  }
  if (typeof index !== "string" || index.trim().length === 0) index = buildIndex(entries);
  return fit(index.trim(), maxChars);
}

/** Synchronous variant used when priming a new session before its first step. */
export function memoryIndexTextSync(store, projectId, maxChars) {
  const dir = memoryDir(store, projectId);
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return "";
  }
  const hasMemory = names.some((file) => file.toLowerCase().endsWith(".md") && file.toLowerCase() !== MEMORY_INDEX_FILE.toLowerCase());
  if (!hasMemory) return "";
  try {
    const index = readFileSync(join(dir, MEMORY_INDEX_FILE), "utf8");
    if (index.trim().length > 0) return fit(index.trim(), maxChars);
  } catch {
    // fall through: rebuild the index text in memory
  }
  const entries = [];
  for (const file of names) {
    if (!file.toLowerCase().endsWith(".md") || file.toLowerCase() === MEMORY_INDEX_FILE.toLowerCase()) continue;
    try {
      const raw = readFileSync(join(dir, file), "utf8");
      const parsed = parseFrontmatter(raw);
      entries.push({
        name: file.slice(0, -3),
        description: parsed.description || file.slice(0, -3),
        updatedAt: parsed.updatedAt ?? ""
      });
    } catch {
      // skip unreadable files
    }
  }
  return entries.length === 0 ? "" : fit(buildIndex(entries).trim(), maxChars);
}
