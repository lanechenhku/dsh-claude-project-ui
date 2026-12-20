import { lstat, readdir, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, extname, isAbsolute, relative, sep } from "node:path";
import { nowIso, oneLine } from "./util.js";

/**
 * Project file center (P0-1): a read-only, bounded aggregation of the files a
 * project already has.
 *
 * Sources:
 *   - the project main folder (dsh-threads' project record),
 *   - our own auxiliary folders (folders.json) and the upstream extra folders,
 *   - the project knowledge base (knowledge.json, metadata only),
 *   - files named in thread reports (lastReport.changedFiles).
 *
 * Safety: only mounted roots are walked; symlinks are never followed (so a
 * link pointing outside the root cannot escape it); depth and total entries are
 * capped; noise directories (.git, node_modules, …) are skipped; file contents
 * are never read. Paths handed to the browser are relative to a mount root —
 * the full user-home path never leaves this module.
 */

const FILE = "files";

/** Names never listed (and never descended into). */
export const SKIP_NAMES = new Set([
  "node_modules",
  ".git",
  ".svn",
  ".hg",
  ".DS_Store",
  "Thumbs.db",
  "__pycache__",
  ".cache",
  ".venv",
  "venv",
  ".next",
  ".turbo"
]);

export const FILE_SOURCES = Object.freeze(["main", "folder", "upstream", "knowledge", "output"]);

export function emptyFilesState() {
  return { pinned: [], updatedAt: null };
}

export function normalizeFilesState(raw) {
  const list = Array.isArray(raw?.pinned) ? raw.pinned : [];
  const pinned = [];
  for (const entry of list) {
    if (typeof entry !== "string" || entry.length === 0 || entry.length > 400) continue;
    if (!pinned.includes(entry)) pinned.push(entry);
    if (pinned.length >= 500) break;
  }
  return { pinned, updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : null };
}

export async function loadFilesState(store, projectId) {
  return normalizeFilesState(await store.read(projectId, FILE, emptyFilesState()));
}

export function loadFilesStateSync(store, projectId) {
  return normalizeFilesState(store.readSync(projectId, FILE, emptyFilesState()));
}

const chains = new Map();

function queued(projectId, task) {
  const previous = chains.get(projectId) ?? Promise.resolve();
  const run = previous.then(task, task);
  chains.set(
    projectId,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}

/**
 * Pin / unpin one entry id for a project. Idempotent; the state file lives in
 * this plugin's own project store (like board.json / folders.json).
 */
export function setFilePinned(store, projectId, id, pinned) {
  return queued(projectId, async () => {
    const key = String(id ?? "").trim();
    if (key.length === 0 || key.length > 400) throw new Error("缺少文件 id / missing file id");
    const state = await loadFilesState(store, projectId);
    const has = state.pinned.includes(key);
    const want = pinned === true;
    if (has === want) return state;
    const list = want ? [...state.pinned, key].slice(-500) : state.pinned.filter((entry) => entry !== key);
    const next = { pinned: list, updatedAt: nowIso() };
    await store.write(projectId, FILE, next);
    return next;
  });
}

function within(root, target) {
  if (target === root) return true;
  const rel = relative(root, target);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

function isoOrNull(value) {
  if (typeof value === "string" && value.length > 0) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return null;
}

function posixPath(path) {
  return String(path).split(sep).join("/");
}

/**
 * Walk one mounted root. Symlinks are skipped entirely: a symlink that stays
 * inside the root is not needed for the file center, and one that points out
 * would be a sandbox escape.
 */
async function walkRoot(root, kind, index, acc, limits) {
  let realRoot;
  try {
    realRoot = await realpath(root);
  } catch {
    acc.errors += 1;
    return;
  }
  const queue = [{ dir: realRoot, rel: "", depth: 1 }];
  while (queue.length > 0) {
    if (acc.entries.length >= limits.maxEntries) {
      acc.truncated = true;
      return;
    }
    const current = queue.shift();
    let dirents;
    try {
      dirents = await readdir(current.dir, { withFileTypes: true });
    } catch {
      acc.errors += 1;
      continue;
    }
    dirents.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    for (const dirent of dirents) {
      if (acc.entries.length >= limits.maxEntries) {
        acc.truncated = true;
        return;
      }
      const name = String(dirent.name ?? "");
      if (name.length === 0 || SKIP_NAMES.has(name)) continue;
      const full = current.dir + sep + name;
      if (!within(realRoot, full)) continue;
      let info;
      try {
        info = await lstat(full);
      } catch {
        acc.errors += 1;
        continue;
      }
      if (info.isSymbolicLink()) continue;
      const rel = current.rel.length === 0 ? name : current.rel + "/" + name;
      if (info.isDirectory()) {
        acc.entries.push({
          id: "fs:" + kind + ":" + index + ":" + rel,
          name,
          path: rel,
          isDir: true,
          size: null,
          mtime: isoOrNull(info.mtime),
          source: kind,
          ext: null
        });
        if (current.depth < limits.maxDepth) queue.push({ dir: full, rel, depth: current.depth + 1 });
        continue;
      }
      if (!info.isFile()) continue;
      const ext = extname(name).slice(1).toLowerCase();
      acc.entries.push({
        id: "fs:" + kind + ":" + index + ":" + rel,
        name,
        path: rel,
        isDir: false,
        size: Number(info.size) || 0,
        mtime: isoOrNull(info.mtime),
        source: kind,
        ext: ext.length > 0 ? ext : null
      });
    }
  }
}

function displayPathFor(raw, roots) {
  const text = String(raw ?? "").trim().replace(/\\/g, "/");
  if (text.length === 0) return "";
  if (!isAbsolute(text)) return posixPath(text);
  const normalized = text.replace(/\/+$/, "");
  for (const root of roots) {
    const clean = String(root ?? "").replace(/\\/g, "/").replace(/\/$/, "");
    if (clean.length > 0 && normalized.startsWith(clean + "/")) {
      return normalized.slice(clean.length + 1);
    }
  }
  // Never hand an absolute home path to the browser for a reported output.
  return basename(normalized);
}

function outputId(path) {
  return "out:" + createHash("sha256").update(String(path)).digest("hex").slice(0, 20);
}

/**
 * Aggregate one project's files.
 *
 * @param input.project         normalised dsh-threads project ({ folder, ... })
 * @param input.extraFolders    our folders.json list
 * @param input.upstreamFolders project.extraFolders (upstream feature)
 * @param input.kb              loadKb() result
 * @param input.threads         normalised threads (for changedFiles)
 * @param input.maxDepth        depth limit, root children = 1
 * @param input.maxEntries      total entry cap
 */
export async function collectProjectFiles(input = {}) {
  const project = input.project !== null && typeof input.project === "object" ? input.project : {};
  const maxDepth = Number.isFinite(input.maxDepth) ? Math.max(1, Math.trunc(input.maxDepth)) : 4;
  const maxEntries = Number.isFinite(input.maxEntries) ? Math.max(1, Math.trunc(input.maxEntries)) : 500;
  const limits = { maxDepth, maxEntries };
  const acc = { entries: [], truncated: false, errors: 0 };
  const seenRoots = new Set();
  const roots = [];

  const addRoot = (path, kind) => {
    const text = typeof path === "string" ? path.trim() : "";
    if (text.length === 0) return;
    roots.push([text, kind]);
  };
  addRoot(project.folder, "main");
  for (const folder of Array.isArray(input.extraFolders) ? input.extraFolders : []) addRoot(folder, "folder");
  for (const folder of Array.isArray(input.upstreamFolders) ? input.upstreamFolders : []) addRoot(folder, "upstream");

  const rootList = [];
  const rootIndex = { main: 0, folder: 0, upstream: 0 };
  for (const [path, kind] of roots) {
    let canonical;
    try {
      canonical = await realpath(path);
    } catch {
      acc.errors += 1;
      continue;
    }
    if (seenRoots.has(canonical)) continue;
    seenRoots.add(canonical);
    rootList.push(canonical);
    const index = rootIndex[kind] ?? 0;
    rootIndex[kind] = index + 1;
    await walkRoot(canonical, kind, index, acc, limits);
    if (acc.truncated) break;
  }

  // Knowledge base entries: metadata only, no file content.
  const kb = input.kb !== null && typeof input.kb === "object" ? input.kb : { docs: [] };
  for (const doc of Array.isArray(kb.docs) ? kb.docs : []) {
    if (doc === null || typeof doc !== "object") continue;
    const id = String(doc.id ?? "");
    if (id.length === 0) continue;
    acc.entries.push({
      id: "kb:" + id,
      name: oneLine(doc.title ?? id, 120),
      path: "knowledge/" + id,
      isDir: false,
      size: typeof doc.text === "string" ? doc.text.length : 0,
      mtime: isoOrNull(doc.updatedAt) ?? isoOrNull(doc.addedAt),
      source: "knowledge",
      ext: "md"
    });
  }

  // Outputs mentioned by thread reports (best effort, never parsed out of text).
  const outputs = new Map();
  for (const thread of Array.isArray(input.threads) ? input.threads : []) {
    const changed = Array.isArray(thread?.lastReport?.changedFiles) ? thread.lastReport.changedFiles : [];
    for (const raw of changed) {
      if (typeof raw !== "string") continue;
      const original = raw.trim();
      if (original.length === 0) continue;
      const id = outputId(original);
      if (outputs.has(id)) continue;
      const path = displayPathFor(original, rootList);
      const name = basename(original.replace(/\\/g, "/"));
      if (name.length === 0) continue;
      outputs.set(id, {
        id,
        name,
        path: path.length > 0 ? path : name,
        isDir: false,
        size: null,
        mtime: isoOrNull(thread.updatedAt),
        source: "output",
        ext: null,
        threadId: typeof thread.id === "string" ? thread.id : null,
        threadN: Number.isFinite(thread.n) ? thread.n : null
      });
    }
  }
  for (const entry of outputs.values()) acc.entries.push(entry);

  // The cap is on the whole projection, not only on the directory walk.
  if (acc.entries.length > maxEntries) {
    acc.entries = acc.entries.slice(0, maxEntries);
    acc.truncated = true;
  }
  acc.entries.sort((a, b) => a.path.localeCompare(b.path));
  const files = acc.entries.filter((entry) => entry.isDir !== true);
  const totals = {
    entries: acc.entries.length,
    files: files.length,
    dirs: acc.entries.length - files.length,
    bytes: files.reduce((sum, entry) => sum + (Number.isFinite(entry.size) ? entry.size : 0), 0),
    truncated: acc.truncated,
    errors: acc.errors
  };
  return { entries: acc.entries, totals };
}

/** Apply the optional query / sort to a listed snapshot (used by the route). */
export function filterProjectFiles(entries, options = {}) {
  const query = String(options.query ?? "").trim().toLowerCase();
  const sort = options.sort === "time" ? "time" : "name";
  const pinned = new Set(Array.isArray(options.pinned) ? options.pinned : []);
  const filtered = (Array.isArray(entries) ? entries : []).filter((entry) => {
    if (entry === null || typeof entry !== "object") return false;
    if (query.length === 0) return true;
    return String(entry.name ?? "").toLowerCase().includes(query) || String(entry.path ?? "").toLowerCase().includes(query);
  });
  filtered.sort((a, b) => {
    const pa = pinned.has(a.id) ? 0 : 1;
    const pb = pinned.has(b.id) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (sort === "time") {
      const ta = typeof a.mtime === "string" ? a.mtime : "";
      const tb = typeof b.mtime === "string" ? b.mtime : "";
      if (ta !== tb) return tb.localeCompare(ta);
    }
    return String(a.name ?? "").localeCompare(String(b.name ?? "")) || String(a.path ?? "").localeCompare(String(b.path ?? ""));
  });
  return filtered;
}
