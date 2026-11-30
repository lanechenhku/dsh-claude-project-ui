import { addDoc, removeDoc } from "./kb.js";
import { oneLine } from "./util.js";

/**
 * Project conventions: the one thing this plugin injects into every session.
 *
 * There is exactly one store. A convention *is* a knowledge-base document
 * (src/kb.js), the same file the `kb_add` tool and `/hub add` write, and the
 * same one `kbIndexText()` reads for the injected section. The panel's editor
 * therefore only shapes one document per convention; it never opens a second
 * file, and a convention written from the panel shows up in `kb_list` / `kb_search`
 * as well — because it is that document.
 *
 * hub_note is a different feature: it records progress notes for the digest, not
 * conventions, and it is not read by `kbSectionText()`.
 */

/** A convention is injected into every session, so it stays one short line. */
export const CONVENTION_MAX_CHARS = 200;

function updatedKey(entry) {
  return String(entry.updatedAt ?? "");
}

/** The list the panel draws: ids, titles, a preview and a size — never full text. */
export function conventionsOf(kb) {
  const docs = Array.isArray(kb?.docs) ? kb.docs : [];
  return [...docs]
    .sort((a, b) => updatedKey(b).localeCompare(updatedKey(a)))
    .map((doc) => ({
      id: String(doc.id ?? ""),
      title: oneLine(doc.title, 80),
      preview: oneLine(doc.text, 120),
      chars: String(doc.text ?? "").length,
      updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : null
    }));
}

/**
 * Write one convention through the knowledge base.
 *
 * The title is the convention itself, so the injected index line reads as the
 * rule ("- [k-3] 提交前先跑 npm test") instead of a document name plus a body.
 * Adding a line that already exists replaces that document instead of growing
 * the index with a near-duplicate.
 */
export async function addConvention(store, projectId, config, text) {
  const line = oneLine(text, CONVENTION_MAX_CHARS).trim();
  if (line.length === 0) throw new Error("约定不能为空 / a convention cannot be empty");
  const { doc, replaced } = await addDoc(store, projectId, config, { title: line, text: line });
  return { doc, replaced };
}

export async function removeConvention(store, projectId, docId) {
  const id = String(docId ?? "").trim();
  if (id.length === 0) throw new Error("缺少约定 id / missing convention id");
  return removeDoc(store, projectId, id);
}
