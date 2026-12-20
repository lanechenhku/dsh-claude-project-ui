import { fit } from "./kb.js";

export const GOAL_SECTION = "project-hub/goal";
export const KB_SECTION = "project-hub/knowledge";
export const FOLDERS_SECTION = "project-hub/folders";
export const MEMORY_SECTION = "project-hub/memory";
export const BOARD_CONTEXT = "project-hub/board";
export const DIGEST_CONTEXT = "project-hub/digest";

export const GOAL_ORDER = 2850;
export const SECTION_ORDER = 2851;
export const FOLDERS_ORDER = 2852;
export const MEMORY_ORDER = 2853;
export const CONTEXT_ORDER = 231;
export const DIGEST_ORDER = 232;

/**
 * The project's goal, as the user wrote it in the board — THREADS ONLY.
 *
 * It is the same field dsh-threads keeps on its project record (the field
 * `context_brief` already prints as "目标："), so the panel never grows a second
 * goal. dsh-threads itself injects that goal into the MAIN conversation
 * (`projectPrompt`, its `project-hub`-style section, order 2849, `goal: role ===
 * "dispatcher"`), and does NOT pass it to threads. Returning "" for the main
 * role is therefore deliberate: two sections with the same goal in one prompt
 * would be noise, and the main conversation already has the upstream one. Here
 * we only fill the gap upstream leaves — one short direction line per thread.
 */
export function goalSectionText(goal, roleKind) {
  if (roleKind !== "thread") return "";
  const text = String(goal ?? "").trim();
  if (text.length === 0) return "";
  return fit("本项目目标（用户在看板里写的；主对话按它协调，你按它对齐）：" + "\n" + text, 800);
}

/**
 * The project's own auto memory (P0-2), injected into the main conversation and
 * every thread. The index (MEMORY.md) is short and always carried; full files
 * are read on demand with project_memory_read. Empty when no memory exists.
 */
export function memorySectionText(memoryIndex, roleKind) {
  if (typeof memoryIndex !== "string" || memoryIndex.trim().length === 0) return "";
  const lead =
    roleKind === "thread"
      ? "本项目的项目级自动记忆（主对话与所有讨论串共享；读全文用 project_memory_read，新增/更新用 project_memory_write）："
      : "本项目的项目级自动记忆（所有讨论串共享；读全文用 project_memory_read，新增/更新用 project_memory_write）：";
  return lead + "\n" + memoryIndex;
}

export function kbSectionText(kbIndex, roleKind) {
  if (kbIndex.length === 0) return "";
  return (roleKind === "thread" ? "本项目共享的短约定（所有会话可见）。" : "本项目短约定（所有讨论串也可见）。") + "\n" + kbIndex;
}

/**
 * The one thing our four injections never told a thread: what status to report
 * when the work stops on the user.
 *
 * Without it, `needs_decision` is never emitted, so the sidebar's "waiting for
 * you" section has nothing real to show. One sentence per language on purpose:
 * the project's own copy is bilingual, and the prompt budget stays tiny.
 *
 * The status itself is already carried end to end and needs no change here:
 * dsh-threads accepts it in thread_report, src/project.js keeps lastReport
 * verbatim and maps it to "waiting", src/board.js converges it into a `waiting`
 * task, and the panel's waiting section reads exactly that status.
 */
export const THREAD_DECISION_RULE = [
  "回报状态：需要用户拍板、或需要用户补上信息才能继续时，thread_report 的 status 用 `needs_decision`，并用一句话说清要用户选什么；已经做完、不需要用户做什么时保持 `done`。",
  "Report status: when you need the user to decide something or to give you information before you can continue, use `needs_decision` in thread_report and say in one line what they must choose; when the work is done and needs nothing from them, keep `done`."
].join("\n");

/**
 * Board snapshot + the thread's reporting discipline.
 *
 * A thread's board section is its one always-on coordination text, so the
 * decision rule rides here and cannot be skipped: a fresh project has no board
 * yet, and the instruction must still reach its threads.
 */
export function boardSectionText(boardContext, roleKind) {
  if (roleKind === "thread") {
    const parts = [];
    if (boardContext.length > 0) {
      parts.push("看板由主对话维护；你完成或受阻时用 board_update 更新对应任务，再用 hub_note 留一句进展。");
      parts.push(boardContext);
    }
    parts.push(THREAD_DECISION_RULE);
    return parts.join("\n");
  }
  if (boardContext.length === 0) return "";
  return "看板是项目级视图：讨论串状态自动同步，你只维护手动任务。\n" + boardContext;
}

export function digestSectionText(digestContext, roleKind) {
  if (digestContext.length === 0) return "";
  return roleKind === "thread"
    ? "下面是本项目其它会话最近的进展，避免重复劳动。" + "\n" + digestContext
    : digestContext;
}

/**
 * The auxiliary folders a project mounts. Model-facing: it must say the paths
 * are absolute and what the sandbox does with them, or the model treats them
 * as ordinary (and, under workspace-write, refused) directories.
 */
export function foldersSectionText(folders, maxChars) {
  if (!Array.isArray(folders) || folders.length === 0) return "";
  const text = [
    "本项目除了主文件夹，还挂载了这些辅助文件夹（用绝对路径访问；本项目每个会话都已登记为沙箱可写根，read-only 模式不授予写权限）：",
    ...folders.map((folder) => "- " + folder)
  ].join("\n");
  return fit(text, maxChars);
}

export function ensureBudget(text, maxChars) {
  return text.length === 0 ? "" : fit(text, maxChars);
}
