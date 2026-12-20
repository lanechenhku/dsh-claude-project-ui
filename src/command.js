import { existsSync, statSync } from "node:fs";
import { addNote, digestText, eventsOf, loadNotes } from "./digest.js";
import { addDoc, kbIndexText, loadKb, searchKb } from "./kb.js";
import { boardContextText, boardText, boardView, convergeThreads, loadBoard, addTask, removeTask, updateTask } from "./board.js";
import { addFolder, loadFolders, removeFolder } from "./folders.js";
import { loadMemories, memoryIndexText, readMemory, writeMemory } from "./memory.js";
import { defaultWorkspaceStorage, setMainFolder } from "./mainfolder.js";
import { composeBrief } from "./tools.js";
import { foldersSectionText } from "./prompts.js";
import { oneLine } from "./util.js";

const MAX_OPS = 12;

const USAGE = [
  "用法（一条一行，可一次粘多行）：",
  "  /hub status            我在哪个项目、有多少知识/任务",
  "  /hub board [--all]     看板：讨论串状态 + 任务（默认隐藏已解决/已归档的讨论串）",
  "  /hub task <标题>        加一条手动任务",
  "  /hub done <b-N>         把任务标记为完成",
  "  /hub rm <b-N>           删除任务",
  "  /hub doctor             自检：数据目录、讨论串存储、注入预算",
  "  /hub kb [关键词]        知识库列表，或直接检索",
  "  /hub brief             生成可直接粘进 thread_open.task 的项目上下文",
  "  /hub note <文本>        记一条项目级上下文（所有会话可见）",
  "  /hub folders           列出已挂载的辅助文件夹",
  "  /hub folders add <路径>  挂载一个辅助文件夹（绝对路径或 ~/ 开头）",
  "  /hub folders rm <路径>   移除一个辅助文件夹",
  "  /hub folder             看项目主文件夹；/hub folder <路径> 切换（当前对话不动，重启后新会话才用新目录）",
  "  /hub memory             列出本项目自动记忆；/hub memory read <名称> 读全文",
  "  /hub memory write <名称> | <描述> | <正文>  写或更新一条项目记忆",
  "  /hub add <标题> | <正文>  加一篇知识库文档（正文可省略，之后用 kb_add 补）"
].join("\n");

/**
 * Turn one raw command payload into a list of sub-operations.
 *
 * The payload is plain text, so a pasted block like
 *
 *   /hub status  → 0 讨论串
 *   /hub add 发布清单
 *
 * must run every line: dropping everything after the first verb is exactly the
 * bug users see as "nothing happened". Trailing "→ …" annotations are comments.
 */
export function splitOperations(rawInput) {
  const ops = [];
  for (const line of String(rawInput ?? "").split(/\r?\n/)) {
    const cleaned = line
      .replace(/^\s*\/hub\b\s*/i, "")
      .replace(/\s*→.*$/, "")
      .trim();
    if (cleaned.length > 0) ops.push(cleaned);
  }
  return ops.slice(0, MAX_OPS);
}

export function registerHubCommand(ctx, runtime) {
  ctx.commands.register({
    definitionId: "dsh-project-hub",
    name: "hub",
    description: "项目共享知识库、跨讨论串看板、项目自动记忆、文件夹（辅助挂载 + 主文件夹切换）与上下文简报：/hub status|board|task|done|rm|kb|memory|brief|note|folders|folder|add|doctor",
    input: { hint: "status | board [--all] | task <title> | done <id> | rm <id> | kb [query] | memory [read|write <name>] | brief | note <text> | folders [add|rm <path>] | folder [<path>] | add <title> | doctor" },
    handler: async ({ agent, rawInput }) => {
      const role = await runtime.registry.roleOf(agent.id).catch(() => null);
      if (role === null || role.project === null) {
        return { kind: "error", text: "这个会话不属于任何 dsh-threads 项目；先把它建成项目的主对话，或在讨论串里使用。" };
      }
      const ops = splitOperations(rawInput);
      if (ops.length === 0) return { kind: "success", text: USAGE };
      if (ops.length === 1) return run(runtime, role, ops[0]);

      const parts = [];
      let failed = 0;
      for (const op of ops) {
        const result = await run(runtime, role, op).catch((error) => ({ kind: "error", text: String(error?.message ?? error) }));
        if (result.kind === "error") failed += 1;
        parts.push((parts.length === 0 ? "" : "\n") + "▸ /hub " + op + "\n" + result.text);
      }
      return {
        kind: failed > 0 ? "error" : "success",
        text: `执行了 ${ops.length} 条（${ops.length - failed} 成功${failed > 0 ? "，" + failed + " 失败" : ""}）` + parts.join("\n")
      };
    }
  });
}

async function run(runtime, role, operation) {
  const project = role.project;
  const [verb, ...rest] = operation.split(/\s+/);
  const tail = rest.join(" ").trim();
  try {
    switch (verb.toLowerCase()) {
      case "status":
        return await status(runtime, role);
      case "board": {
        const all = /(^|\s)--all(\s|$)/.test(tail);
        const [threads, board] = await Promise.all([
          runtime.registry.threadsOf(project.id),
          loadBoard(runtime.store, project.id)
        ]);
        return {
          kind: "success",
          text: `项目：${project.title}\n` + boardText(boardView(project, threads, board, { all }))
        };
      }
      case "task": {
        if (tail.length === 0) return { kind: "error", text: "用法：/hub task <标题>" };
        const task = await addTask(runtime.store, project.id, { subject: tail });
        return { kind: "success", text: `已加 [${task.id}] ${task.subject} — ${task.status}` };
      }
      case "done": {
        if (!/^b-\d+$/.test(tail)) return { kind: "error", text: "用法：/hub done <b-N>" };
        const task = await updateTask(runtime.store, project.id, { task_id: tail, status: "done" });
        return { kind: "success", text: `已完成 [${task.id}] ${task.subject}` };
      }
      case "rm": {
        if (!/^b-\d+$/.test(tail)) return { kind: "error", text: "用法：/hub rm <b-N>" };
        await removeTask(runtime.store, project.id, tail);
        return { kind: "success", text: `已删除 [${tail}]` };
      }
      case "doctor":
        return { kind: "success", text: await doctor(runtime, role) };
      case "folders":
        return await folderCommand(runtime, project, tail);
      case "folder":
        return await mainFolderCommand(runtime, project, tail);
      case "kb": {
        const kb = await loadKb(runtime.store, project.id);
        if (tail.length > 0) {
          const hits = searchKb(kb, tail, 5);
          if (hits.length === 0) return { kind: "success", text: "没有命中「" + oneLine(tail, 40) + "」" };
          return { kind: "success", text: hits.map((hit) => `\n[${hit.id}] ${hit.title}\n${hit.snippet}`).join("\n") };
        }
        if (kb.docs.length === 0) return { kind: "success", text: "知识库还是空的：用 kb_add 工具或 /hub add <标题> 开始。" };
        return {
          kind: "success",
          text: [`知识库 ${kb.docs.length} 篇`].concat(kb.docs.map((doc) => `- [${doc.id}] ${doc.title} · ${doc.text.length} 字`)).join("\n")
        };
      }
      case "memory":
        return await memoryCommand(runtime, project, tail);
      case "brief":
        return { kind: "success", text: await composeBrief(runtime, project, role.kind) };
      case "note": {
        if (tail.length === 0) return { kind: "error", text: "用法：/hub note <文本>" };
        const note = await addNote(runtime.store, project.id, runtime.config, { text: tail }, "用户命令");
        return { kind: "success", text: `已记录 [${note.id}]：${note.text}` };
      }
      case "add": {
        if (tail.length === 0) return { kind: "error", text: "用法：/hub add <标题> | <正文>（正文可省略，之后用 kb_add 补）" };
        const bar = tail.indexOf("|");
        const title = (bar === -1 ? tail : tail.slice(0, bar)).trim();
        const body = bar === -1 ? "" : tail.slice(bar + 1).trim();
        if (title.length === 0) return { kind: "error", text: "用法：/hub add <标题> | <正文>" };
        const result = await addDoc(runtime.store, project.id, runtime.config, {
          title,
          text: body.length > 0 ? body : "（占位：用 kb_add 同名标题写入正文）"
        });
        return {
          kind: "success",
          text: `${result.replaced ? "已更新" : "已加入"} [${result.doc.id}] ${result.doc.title}（${result.doc.text.length} 字）`
        };
      }
      default:
        return { kind: "error", text: USAGE };
    }
  } catch (error) {
    return { kind: "error", text: `/hub ${verb} 失败：${String(error?.message ?? error)}` };
  }
}

/**
 * `/hub folder [<path>]`: show or switch the project's main folder. Same writer as
 * the panel button, including the backup / validation / rollback path.
 */
async function mainFolderCommand(runtime, project, tail) {
  const current = project.folder.length > 0 ? project.folder : "（未知）";
  const requested = tail.replace(/^set\s+/i, "").trim();
  if (requested.length === 0) {
    return {
      kind: "success",
      text: [
        "主文件夹：" + current,
        "切换：/hub folder <绝对路径>（也接受 ~/ 开头）",
        "语义：当前这个对话仍留在原目录；重启 DSH 之后新建的会话和讨论串才用新目录。"
      ].join("\n")
    };
  }
  const result = await setMainFolder({
    facility: runtime.storageDomain?.() ?? undefined,
    threadsPath: runtime.registry.path,
    workspacePath: runtime.config.workspaceStorage?.trim().length > 0
      ? runtime.config.workspaceStorage
      : defaultWorkspaceStorage(runtime.registry.path),
    projectId: project.id,
    folder: requested,
    protectedTrees: [runtime.store.root]
  });
  runtime.registry.invalidate?.();
  if (result.changed !== true) {
    return { kind: "success", text: "主文件夹已经是 " + result.folder + "，没有改。" };
  }
  const via = result.via === "service"
    ? "storage-domain 写链（dsh-threads / DSH 的内存状态同步更新）"
    : "文件直写（宿主没有暴露 storageDomain，重启前可能被覆盖）";
  return {
    kind: "success",
    text: [
      "主文件夹：" + (result.before.length > 0 ? result.before : "（未知）") + " → " + result.folder,
      "写入方式：" + via,
      "当前这个对话仍留在原目录；重启 DSH 之后新建的会话和讨论串才用新目录。",
      result.backups.length > 0 ? "备份：" + result.backups.join("、") : ""
    ].filter((line) => line.length > 0).join("\n")
  };
}

/** `/hub memory`: list project memories, read one, or write one (`name | description | text`). */
async function memoryCommand(runtime, project, tail) {
  const read = tail.match(/^read\s+([\s\S]+)$/i);
  if (read !== null) {
    const record = await readMemory(runtime.store, project.id, read[1].trim());
    return { kind: "success", text: `[${record.name}] ${record.description} · ${record.updatedAt ?? ""}\n\n${record.body}` };
  }
  const write = tail.match(/^write\s+([\s\S]+)$/i);
  if (write !== null) {
    const parts = write[1].split("|");
    const name = (parts[0] ?? "").trim();
    const description = parts.length >= 3 ? (parts[1] ?? "").trim() : "";
    const text = (parts.length >= 3 ? parts.slice(2).join("|") : parts.slice(1).join("|")).trim();
    const record = await writeMemory(runtime.store, project.id, { name, description, text }, { maxFiles: runtime.config.maxMemoryFiles });
    return { kind: "success", text: `已写入项目记忆 ${record.name}.md（${record.text.length} 字）；索引已更新。` };
  }
  if (tail.length > 0) return { kind: "error", text: "用法：/hub memory | /hub memory read <名称> | /hub memory write <名称> | <描述> | <正文>" };
  const { entries } = await loadMemories(runtime.store, project.id);
  if (entries.length === 0) {
    return { kind: "success", text: "本项目还没有自动记忆：用 project_memory_write 工具或 /hub memory write <名称> | <描述> | <正文> 写一条。" };
  }
  return {
    kind: "success",
    text: ["项目记忆 " + entries.length + " 条："]
      .concat(entries.map((entry) => `- ${entry.name} · ${entry.description} · ${entry.updatedAt ?? ""} · ${entry.size} B`))
      .concat(["用 /hub memory read <名称> 或 project_memory_read 读全文。"])
      .join("\n")
  };
}

/** `/hub folders`: list, mount or unmount one auxiliary folder. */
async function folderCommand(runtime, project, tail) {
  const add = tail.match(/^add\s+([\s\S]+)$/i);
  const remove = tail.match(/^(?:rm|remove)\s+([\s\S]+)$/i);
  if (add !== null) {
    const state = await addFolder(runtime.store, project.id, {
      path: add[1].trim(),
      projectFolder: project.folder,
      max: runtime.config.maxExtraFolders
    });
    return {
      kind: "success",
      text: "已挂载：" + state.folders[state.folders.length - 1] + "\n现在共 " + state.folders.length + " 个辅助文件夹；沙箱授权下一次刷新生效。"
    };
  }
  if (remove !== null) {
    const before = (await loadFolders(runtime.store, project.id)).folders.length;
    const state = await removeFolder(runtime.store, project.id, remove[1].trim());
    return { kind: "success", text: "已移除（" + before + " → " + state.folders.length + " 个辅助文件夹）。" };
  }
  const state = await loadFolders(runtime.store, project.id);
  if (state.folders.length === 0) {
    return { kind: "success", text: "还没有挂载辅助文件夹：/hub folders add <绝对路径>，或在右侧「▤ 项目看板」页签里添加。" };
  }
  return {
    kind: "success",
    text: ["辅助文件夹 " + state.folders.length + " 个："]
      .concat(state.folders.map((folder) => "- " + folder))
      .concat(["用 /hub folders rm <路径> 移除。"])
      .join("\n")
  };
}

async function status(runtime, role) {
  const project = role.project;
  const [threads, kb, board] = await Promise.all([
    runtime.registry.threadsOf(project.id),
    loadKb(runtime.store, project.id),
    loadBoard(runtime.store, project.id)
  ]);
  return {
    kind: "success",
    text: [
      `项目：${project.title}（${project.id}）`,
      `角色：${role.kind === "thread" ? "讨论串 #" + (role.thread?.n ?? "?") : "主对话"}`,
      `讨论串：${threads.length} 个 · 知识库：${kb.docs.length} 篇 / ${kb.docs.reduce((sum, doc) => sum + doc.text.length, 0)} 字 · 手动任务：${board.tasks.length} 条`,
      `数据目录：${runtime.store.root}`
    ].join("\n")
  };
}

/** `/hub doctor`: prove the pieces are wired without changing anything. */
async function doctor(runtime, role) {
  const project = role.project;
  const config = runtime.config;
  const mark = (value) => (value ? "✅" : "⚠️");
  const lines = [];

  lines.push(`项目：${project.title}（${project.id}）`);
  lines.push(`角色：${role.kind === "thread" ? "讨论串 #" + (role.thread?.n ?? "?") : "主对话"}`);

  const dataDir = runtime.store.root;
  lines.push(`数据目录：${dataDir} ${mark(existsSync(dataDir))}`);

  const storage = runtime.registry.path;
  let storageSize = 0;
  let storageOk = false;
  try {
    storageSize = statSync(storage).size;
    storageOk = storageSize > 0;
  } catch {
    storageOk = false;
  }
  lines.push(
    `dsh-threads 存储：${storage} ${mark(storageOk)}` + (storageOk ? ` (${(storageSize / 1024).toFixed(0)} KB)` : "（读不到）")
  );

  const [threads, kb, board, notes, folders, memory] = await Promise.all([
    runtime.registry.threadsOf(project.id),
    loadKb(runtime.store, project.id),
    loadBoard(runtime.store, project.id),
    loadNotes(runtime.store, project.id),
    loadFolders(runtime.store, project.id),
    loadMemories(runtime.store, project.id)
  ]);

  const open = threads.filter((thread) => thread.resolved !== true && thread.archived !== true).length;
  const auto = board.tasks.filter((task) => typeof task.threadId === "string").length;
  lines.push(`讨论串：${threads.length} 个（未解决 ${open}，已解决/归档 ${threads.length - open}）`);
  lines.push(`看板：手动 ${board.tasks.length - auto} 条 + 自动汇总 ${auto} 条`);

  const sandboxOk = typeof runtime.sandboxAvailable === "function" ? runtime.sandboxAvailable() : false;
  lines.push(
    `辅助文件夹：${folders.folders.length} 个 / ${config.maxExtraFolders}（沙箱可写根 ${mark(sandboxOk)}）` +
      (sandboxOk ? "" : "（宿主没有 sandboxPolicy：核心文件工具仍只允许主文件夹）")
  );

  const kbChars = kb.docs.reduce((sum, doc) => sum + doc.text.length, 0);
  const kbOk = kb.docs.length <= config.maxDocs && kbChars <= config.maxKnowledgeChars;
  lines.push(`知识库：${kb.docs.length}/${config.maxDocs} 篇 · ${kbChars}/${config.maxKnowledgeChars} 字 ${mark(kbOk)}`);
  lines.push(`项目记忆：${memory.entries.length}/${config.maxMemoryFiles} 个（memories/<projectId>/MEMORY.md）`);

  const kbInject = kbIndexText(kb, config.knowledgeIndexMaxChars, config.kbIndexMaxDocs ?? 3).length;
  const memoryInject = (await memoryIndexText(runtime.store, project.id, config.memoryContextMaxChars)).length;
  const boardInject = boardContextText(
    boardView(project, threads, board, { all: config.hideResolvedThreads !== true }),
    config.boardContextMaxChars
  ).length;
  const digestInject = digestText(eventsOf(threads, notes.notes), config.digestContextMaxChars).length;
  const foldersInject = foldersSectionText(folders.folders, config.foldersContextMaxChars).length;
  const total = kbInject + boardInject + digestInject + foldersInject + memoryInject;
  lines.push(
    `每轮注入：知识 ${kbInject} + 看板 ${boardInject} + 进展 ${digestInject} + 文件夹 ${foldersInject} + 记忆 ${memoryInject} = ${total} 字符 ${mark(total <= 2700)}`
  );
  lines.push(
    `开关：hideResolvedThreads=${config.hideResolvedThreads} · autoConvergeReports=${config.autoConvergeReports} · 笔记 ${notes.notes.length}/${config.maxNotes}`
  );
  if (threads.length > open && config.hideResolvedThreads !== true) {
    lines.push("提示：hideResolvedThreads 关着，已解决/归档的讨论串也会出现在看板和注入里。");
  }
  return lines.join("\n");
}

/** Unused re-exports kept lexical for tests. */
export const internals = { addTask, convergeThreads, digestText, doctor, eventsOf, loadNotes, kbIndexText, removeTask, updateTask };
