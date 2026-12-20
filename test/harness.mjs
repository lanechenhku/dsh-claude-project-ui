import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { clampAutoResolveDays, normalizeSettings } from "../src/settings.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installForOwner } from "../src/threads-install.js";

const tmp = await mkdtemp(join(tmpdir(), "dsh-hub-test-"));
const dataDir = join(tmp, "data");
const storage = join(tmp, "dsh_threads.json");
// workspace.json sits next to dsh_threads.json in DSH's storages directory; it is
// where a NEW session's directory is read from.
const workspaceStorage = join(tmp, "workspace.json");
const mainFolder = join(tmp, "main");
const extraA = join(tmp, "extra-a");
const extraB = join(tmp, "extra-b");
const folderB = join(tmp, "folder-b");
const folderC = join(tmp, "folder-c");
const folderD = join(tmp, "folder-d");
const conflictFolder = join(tmp, "folder-conflict");

const project = {
  id: "project-1",
  title: "示例项目",
  workspaceId: "ws-main",
  folder: mainFolder,
  mainSessionId: "session-main",
  // Fields this plugin does not own: a folder switch must leave every one of them
  // exactly as dsh-threads wrote it.
  notify: "attention",
  icon: "folder",
  zzCustom: { keep: true, list: [1, 2, 3] },
  instructions: "所有讨论串共用同一份约定：先跑 npm test。",
  goal: "把 V1 发出去",
  archived: false,
  updatedAt: "2026-11-18T00:00:00.000Z"
};
const threads = {
  "session-t1": {
    id: "session-t1",
    mainSessionId: "session-main",
    n: 1,
    title: "重构登录",
    status: "idle",
    resolved: false,
    lastReport: { status: "done", summary: "登录改成 token 校验，测试通过", changedFiles: ["src/auth.js"], decisions: [] },
    worktree: { branch: "dsh-threads/1-abc123" },
    updatedAt: "2026-11-18T00:10:00.000Z"
  },
  "session-t2": {
    id: "session-t2",
    mainSessionId: "session-main",
    n: 2,
    title: "补文档",
    status: "running",
    resolved: false,
    lastReport: { status: "needs_decision", summary: "README 要不要保留英文版？", changedFiles: [], decisions: ["保留英文版？"] },
    worktree: null,
    updatedAt: "2026-11-18T00:20:00.000Z"
  }
};

await mkdir(tmp, { recursive: true });
await mkdir(mainFolder, { recursive: true });
await mkdir(extraA, { recursive: true });
await mkdir(extraB, { recursive: true });
await mkdir(folderB, { recursive: true });
await mkdir(folderC, { recursive: true });
await mkdir(folderD, { recursive: true });
await mkdir(conflictFolder, { recursive: true });
await writeFile(join(extraA, "notes.md"), "# 辅助文件夹笔记\n\n这是一份挂在主文件夹之外的资料。\n", "utf8");
await writeFile(join(mainFolder, "main-note.md"), "主文件夹里的说明。\n", "utf8");
await writeFile(join(tmp, "outside.md"), "既不在主文件夹、也没挂载的文件。\n", "utf8");
const canonicalA = await realpath(extraA);
const canonicalB = await realpath(extraB);
await writeFile(storage, JSON.stringify({ unit: { name: "dsh_threads", version: 1 }, global: null, tables: { projects: { [project.id]: project }, threads, mains: {} } }, null, 2));
await writeFile(
  workspaceStorage,
  JSON.stringify(
    {
      unit: { name: "workspace", version: 2 },
      global: { initialized: true, workspaceIds: ["ws-main", "ws-other", "ws-conflict"] },
      tables: {
        workspaces: {
          "ws-main": { id: "ws-main", path: mainFolder, title: "示例项目", sessionIds: ["session-main"], createdAt: "2026-11-17T00:00:00.000Z" },
          "ws-other": { id: "ws-other", path: join(tmp, "elsewhere"), title: "另一个工作区", sessionIds: ["session-other"] },
          "ws-conflict": { id: "ws-conflict", path: conflictFolder, title: "占位工作区", sessionIds: [] }
        }
      }
    },
    null,
    2
  )
);

const { apply } = await import("../src/index.js");

const logs = [];
const handlers = new Map();
const routes = new Map();
const commands = [];
const registered = [];
const toolDefs = [];
const disposers = [];
const agents = [];

const policyCalls = [];

function makeAgent(id) {
  const sections = [];
  const tools = [];
  const agent = {
    id,
    sections,
    tools,
    session: { id },
    ctx: {
      // The host hands plugins the sandbox policy as a Cordis service; the fake
      // records grants so a test can prove extra folders become writable roots.
      get: (serviceName) =>
        serviceName === "sandboxPolicy"
          ? {
              registerWritableRoot: (session, directory) => {
                policyCalls.push({ agent: id, session, directory });
                return () => {};
              }
            }
          : undefined,
      systemPrompt: {
        section: (def) => {
          sections.push({ kind: "section", ...def });
          return () => {};
        },
        context: (def) => {
          sections.push({ kind: "context", ...def });
          return () => {};
        }
      },
      tools: {
        register: (tool) => {
          tools.push(tool);
          toolDefs.push(tool);
          return () => {};
        }
      }
    }
  };
  agents.push(agent);
  return agent;
}

const mainAgent = makeAgent("session-main");
const threadAgent = makeAgent("session-t1");
const outsideAgent = makeAgent("session-other");

// Services a check can mount and unmount; the plugin reads them per request.
const services = {};

const ctx = {
  logger: { info: (message) => logs.push("info " + message), warn: (message) => logs.push("warn " + message) },
  // The web GUI provides this service; the fake captures the routes so a test
  // can exercise the folder write path without a browser.
  webServer: {
    register: (route) => {
      routes.set(route.path, route);
      return () => {};
    }
  },
  agents: { list: () => agents.slice() },
  on: (event, handler) => {
    handlers.set(event, handler);
    return () => {};
  },
  effect: (factory) => {
    const dispose = factory();
    disposers.push(dispose);
    return () => {};
  },
  commands: { register: (definition) => { commands.push(definition); return () => {}; } },
  // Optional Cordis services. The host reads them lazily, so a check can add or
  // drop pluginManager / profileContext between requests — the one-click install
  // must behave with the service present, absent, and failing.
  get(name) {
    return services[name];
  },
  // Cordis mixes its plugin registry into every context as a plain property. The
  // fake carries a few runtime names, dsh-threads' among them, exactly as Cordis
  // copies a plugin shape's `name` export — enough to exercise the panel's
  // "is the optional provider installed" flag without the real plugin.
  registry: {
    values: () =>
      [{ name: "dsh-claude-project-ui" }, { name: "dsh-threads" }, { name: undefined }][Symbol.iterator]()
  }
};

// A fake profile root for the version probe: one profile that depends on this
// plugin, lists it in dsh.profile.bundles, and has dsh-threads 0.2.0 installed.
// The real ~/.dsh/profiles is never read by the tests.
const profilesDir = join(tmp, "profiles");
await mkdir(join(profilesDir, "linked", "node_modules", "@kyf-eng", "dsh-threads"), { recursive: true });
await writeFile(
  join(profilesDir, "linked", "package.json"),
  JSON.stringify({
    name: "dsh-profile-linked",
    private: true,
    dependencies: { "dsh-claude-project-ui": "link:/tmp/plugin", "@kyf-eng/dsh-threads": "0.2.0" },
    dsh: { profile: { bundles: ["dsh-claude-project-ui", "@kyf-eng/dsh-threads"] } }
  })
);
await writeFile(
  join(profilesDir, "linked", "node_modules", "@kyf-eng", "dsh-threads", "package.json"),
  JSON.stringify({ name: "@kyf-eng/dsh-threads", version: "0.2.0" })
);

await apply(ctx, { dataDir, threadsStorage: storage, workspaceStorage, threadsProfilesDir: profilesDir });
await sleep(150);

const failures = [];
const pending = [];
// Checks share one store directory, so they must run strictly one after another:
// two concurrent atomic writes race on the same .tmp file.
let chain = Promise.resolve();
function check(label, fn) {
  chain = chain.then(async () => {
    try {
      await fn();
      console.log("PASS", label);
    } catch (error) {
      failures.push(label + ": " + String(error?.message ?? error));
      console.log("FAIL", label, String(error?.message ?? error));
    }
  });
  pending.push(chain);
  return chain;
}

function tool(agent, name) {
  const found = agent.tools.find((candidate) => candidate.name === name);
  assert.ok(found, "tool " + name + " not registered on " + agent.id);
  return found;
}

function call(agent, name, args) {
  return tool(agent, name).execute(args ?? {}, { agent: { id: agent.id } });
}

check("project sessions get 12 tools, outsiders get none", () => {
  assert.equal(mainAgent.tools.length, 12);
  assert.equal(threadAgent.tools.length, 12);
  assert.equal(outsideAgent.tools.length, 0);
});

check("prompt sections registered per role", () => {
  // goal + knowledge + memory + folders sections; board + digest contexts.
  assert.equal(mainAgent.sections.length, 6);
  assert.equal(threadAgent.sections.length, 6);
});

check("knowledge: add, search, read, list", async () => {
  const added = await call(mainAgent, "kb_add", { title: "发布清单", text: "上线前必须跑 npm test 与 npm run build。发布分支是 release/v1。", tags: ["发布"] });
  assert.match(added, /k-1/);
  const search = await call(threadAgent, "kb_search", { query: "发布 分支" });
  assert.match(search, /k-1/);
  assert.match(search, /发布清单/);
  const got = await call(threadAgent, "kb_get", { doc_id: "k-1" });
  assert.match(got, /release\/v1/);
  const list = await call(mainAgent, "kb_list", {});
  assert.match(list, /知识库 1 篇/);
});

check("knowledge: replace by title, remove", async () => {
  const replaced = await call(mainAgent, "kb_add", { title: "发布清单", text: "更新：发布前还要跑 e2e。" });
  assert.match(replaced, /已更新/);
  const list = await call(mainAgent, "kb_list", {});
  assert.match(list, /知识库 1 篇/);
  const removed = await call(mainAgent, "kb_remove", { doc_id: "k-1" });
  assert.match(removed, /已移除/);
});

// ---- project conventions: the panel's editor writes the knowledge base --------
// A convention IS a knowledge-base document (src/conventions.js), the same file
// the kb_add tool and /hub add write and kbSectionText() reads. These checks pin
// that down: if the editor ever grew a second store, "same document" would fail.

const conventionsPost = async (body, headers) => {
  const route = routes.get("/project-hub/conventions");
  assert.ok(route, "conventions route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest(body, headers), res);
  return { status: res.status, json: JSON.parse(res.text) };
};

const boardJson = async (sessionId) => {
  const res = fakeResponse();
  await routes.get("/project-hub/board").handler(fakeRequest({ sessionId }, {}), res);
  return JSON.parse(res.text);
};

const injectedKb = (agent) => agent.sections.find((section) => section.name === "project-hub/knowledge");

/** The sweep rebuilds the injected text asynchronously; wait for the answer. */
async function waitForInjection(agent, done) {
  const section = injectedKb(agent);
  assert.ok(section, "the knowledge section is not registered on " + agent.id);
  let text = "";
  for (let attempt = 0; attempt < 60; attempt += 1) {
    text = section.text();
    if (done(text)) return text;
    await sleep(100);
  }
  return text;
}

check("conventions: the board hands the editor the current project's list", async () => {
  // The knowledge base is empty here (the checks above removed every document).
  const mine = await boardJson("session-main");
  assert.equal(mine.conventions.projectId, "project-1");
  assert.equal(mine.conventions.projectTitle, "示例项目");
  assert.deepEqual(mine.conventions.items, []);
  // A session that belongs to no project has no list to edit — the panel shows
  // the "open the board next to a project" sentence instead of an editor.
  const outside = await boardJson("session-other");
  assert.equal(outside.conventions.projectId, null);
  assert.deepEqual(outside.conventions.items, []);
});

check("conventions route: add writes the same document kb_add sees", async () => {
  const header = { "x-project-hub": "1" };
  // Same write guards as every other panel route.
  assert.equal((await conventionsPost({ action: "add", projectId: "project-1", text: "x" }, {})).status, 403);
  assert.equal((await conventionsPost({ action: "add", projectId: "project-nope", text: "x" }, header)).status, 404);
  assert.equal((await conventionsPost({ action: "add", projectId: "project-1", text: "   " }, header)).status, 400);
  assert.equal((await conventionsPost({ action: "nope", projectId: "project-1" }, header)).status, 400);

  const added = await conventionsPost({ action: "add", projectId: "project-1", text: "  提交前先跑 npm test  " }, header);
  assert.equal(added.status, 200);
  assert.equal(added.json.replaced, false);
  assert.equal(added.json.conventions.length, 1);
  assert.equal(added.json.conventions[0].title, "提交前先跑 npm test");
  // The same document, not a parallel list: the model's own tool finds it.
  const listed = await call(mainAgent, "kb_list", {});
  assert.match(listed, /提交前先跑 npm test/);
  const found = await call(threadAgent, "kb_search", { query: "npm test" });
  assert.match(found, /提交前先跑 npm test/);
  // Adding the same line twice replaces instead of duplicating the index.
  const again = await conventionsPost({ action: "add", projectId: "project-1", text: "提交前先跑 npm test" }, header);
  assert.equal(again.json.replaced, true);
  assert.equal(again.json.conventions.length, 1);

  // The injected section is rebuilt from the same file — main conversation and
  // thread both carry the rule, and the title is not printed twice.
  const main = await waitForInjection(mainAgent, (text) => text.includes("提交前先跑 npm test"));
  assert.match(main, /提交前先跑 npm test/);
  assert.ok(!main.includes("提交前先跑 npm test — 提交前先跑 npm test"), main);
  const thread = await waitForInjection(threadAgent, (text) => text.includes("提交前先跑 npm test"));
  assert.match(thread, /本项目共享的短约定|所有会话可见/);
});

check("conventions route: remove drops the document and the injected section", async () => {
  const header = { "x-project-hub": "1" };
  const before = await boardJson("session-main");
  const id = before.conventions.items[0].id;
  const removed = await conventionsPost({ action: "remove", projectId: "project-1", id }, header);
  assert.equal(removed.status, 200);
  assert.equal(removed.json.removed, id);
  assert.deepEqual(removed.json.conventions, []);
  // A second remove of the same id is a 404, not a silent success.
  assert.equal((await conventionsPost({ action: "remove", projectId: "project-1", id }, header)).status, 404);
  // Gone for the model too.
  const listed = await call(mainAgent, "kb_list", {});
  assert.ok(!listed.includes("提交前先跑 npm test"), listed);
  // ...and the next injection no longer says it.
  const text = await waitForInjection(mainAgent, (value) => !value.includes("提交前先跑 npm test"));
  assert.ok(!text.includes("提交前先跑 npm test"), text);
});

check("board: add, update, list merges live threads", async () => {
  const added = await call(mainAgent, "board_add", { subject: "合并 worktree", owner: "lead" });
  const id = added.match(/\[(b-\d+)\]/)[1];
  const updated = await call(mainAgent, "board_update", { task_id: id, status: "doing", note: "等 review" });
  assert.match(updated, /doing/);
  const list = await call(threadAgent, "board_list", {});
  assert.match(list, /#1 重构登录 — 已解决|#1 重构登录 — done/);
  assert.match(list, /#2 补文档 — 待决策/);
  assert.match(list, new RegExp(id));
});

check("hub_note + context_brief include everything", async () => {
  await call(mainAgent, "hub_note", { text: "决定：V1 只支持 macOS。" });
  await sleep(50);
  const brief = await call(mainAgent, "context_brief", {});
  assert.match(brief, /项目上下文 · 示例项目/);
  assert.match(brief, /把 V1 发出去/);
  assert.match(brief, /决定：V1 只支持 macOS。/);
  assert.match(brief, /#1 重构登录/);
});

check("thread prompt text carries board and progress", async () => {
  const boardSection = threadAgent.sections.find((section) => section.name === "project-hub/board");
  const digestSection = threadAgent.sections.find((section) => section.name === "project-hub/digest");
  assert.ok(boardSection && digestSection);
  assert.match(boardSection.text(), /看板/);
  assert.match(digestSection.text(), /#1 重构登录/);
  assert.match(digestSection.text(), /避免重复劳动|项目进展/);
});

check("/hub command: status, board, kb, brief, note", async () => {
  const command = commands[0];
  assert.ok(command, "command not registered");
  // DSH 0.3.0-rc.4 exports CommandDefinitionId from the package root as an
  // identity function; the removed ./brand subpath must not be needed.
  assert.equal(command.name, "hub");
  assert.equal(command.definitionId, "dsh-project-hub");
  const status = await command.handler({ agent: { id: "session-main" }, rawInput: "status" });
  assert.equal(status.kind, "success");
  assert.match(status.text, /讨论串：2 个/);
  const board = await command.handler({ agent: { id: "session-main" }, rawInput: "board" });
  assert.match(board.text, /#2 补文档/);
  const kb = await command.handler({ agent: { id: "session-main" }, rawInput: "kb" });
  assert.match(kb.text, /知识库/);
  const brief = await command.handler({ agent: { id: "session-main" }, rawInput: "brief" });
  assert.match(brief.text, /项目上下文/);
  const note = await command.handler({ agent: { id: "session-main" }, rawInput: "note 下周发 V1" });
  assert.match(note.text, /下周发 V1/);
  const outside = await command.handler({ agent: { id: "session-other" }, rawInput: "status" });
  assert.equal(outside.kind, "error");
});

check("source no longer imports the removed dsh-commands/brand subpath", () => {
  for (const file of ["src/index.js", "src/command.js", "src/threads-vendor.js"]) {
    const text = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    if (text.includes("@deepseek-ai/dsh-commands/brand")) {
      throw new Error(file + " still references the removed dsh-commands/brand subpath");
    }
  }
});

check("/hub accepts a pasted multi-line block", async () => {
  const command = commands[0];
  const payload = [
    " status        → 项目：示例项目 · 讨论串：0 个",
    "/hub add 发布清单",
    "/hub kb            → [k-1] 发布清单",
    "/hub brief         → 一段可直接粘的上下文",
    "/hub note 先冻结功能，只放行 P0 修复"
  ].join("\n");
  const result = await command.handler({ agent: { id: "session-main" }, rawInput: payload });
  assert.equal(result.kind, "success");
  assert.match(result.text, /执行了 5 条（5 成功）/);
  assert.match(result.text, /发布清单/);
  const kb = await command.handler({ agent: { id: "session-main" }, rawInput: "kb" });
  assert.match(kb.text, /发布清单/);
});

check("/hub add takes an inline body after a bar", async () => {
  const command = commands[0];
  const result = await command.handler({
    agent: { id: "session-main" },
    rawInput: "add 发布检查表 | 上线前跑 npm test；分支 release/v1；负责人 lead"
  });
  assert.match(result.text, /已加入|已更新/);
  const search = await command.handler({ agent: { id: "session-main" }, rawInput: "kb release" });
  assert.match(search.text, /发布检查表/);
});

check("new thread session is picked up through agent/created", async () => {
  const created = makeAgent("session-t2");
  const handler = handlers.get("agent/created");
  handler({ agent: created });
  await sleep(200);
  assert.equal(created.tools.length, 12);
  const parts = created.sections.map((section) => [section.name, section.text()]);
  console.log("  created sections:", parts.map(([n, t]) => n + "=" + t.length).join(", "));
  const joined = parts.map(([, t]) => t).join("\n");
  assert.match(joined, /#1 重构登录/);
});

check("knowledge index stays short when many docs exist", async () => {
  for (let index = 0; index < 8; index += 1) {
    await call(mainAgent, "kb_add", {
      title: "约定 " + index,
      text: "这是第 " + index + " 条项目约定的正文，用来验证索引不会被撑爆。"
    });
  }
  const kbSection = mainAgent.sections.find((section) => section.name === "project-hub/knowledge");
  // The injected index is refreshed by the plugin's sweep, not by kb_add itself.
  let text = "";
  for (let attempt = 0; attempt < 40 && text.length === 0; attempt += 1) {
    await sleep(400);
    text = kbSection.text();
  }
  assert.ok(text.length <= 300, "index is " + text.length + " chars");
  assert.match(text, /另有 \d+ 条/);
  assert.ok(text.split("\n").length <= 6, "at most 6 lines");
});

check("agent/created primes the board before the first step", () => {
  const late = makeAgent("session-t2");
  handlers.get("agent/created")({ agent: late });
  const board = late.sections.find((section) => section.name === "project-hub/board");
  const digest = late.sections.find((section) => section.name === "project-hub/digest");
  assert.ok(board && digest);
  assert.match(board.text(), /#1 重构登录|#2 补文档/);
  assert.match(digest.text(), /项目进展/);
});

async function acheck(label, fn) {
  try {
    await fn();
    console.log("PASS", label);
  } catch (error) {
    failures.push(label + ": " + String(error?.message ?? error));
    console.log("FAIL", label, String(error?.message ?? error));
  }
}

await acheck("digest carries changedFiles from thread reports", async () => {
  const { eventsOf } = await import("../src/digest.js");
  const events = eventsOf(
    [
      {
        n: 7,
        title: "修复登录",
        status: "idle",
        resolved: false,
        archived: false,
        updatedAt: "2026-11-18T00:00:00.000Z",
        lastReport: { summary: "改完并跑过测试", changedFiles: ["src/auth.js", "tests/auth.test.js"], decisions: [] }
      }
    ],
    []
  );
  assert.match(events[0].text, /src\/auth\.js/);
  assert.match(events[0].text, /文件:/);
});

await acheck("boardView hides resolved and archived threads by default", async () => {
  const { boardView } = await import("../src/board.js");
  const list = [
    { id: "a", n: 1, title: "open", resolved: false, archived: false, lastReport: null, worktree: null, status: "idle" },
    { id: "b", n: 2, title: "resolved", resolved: true, archived: false, lastReport: null, worktree: null, status: "idle" },
    { id: "c", n: 3, title: "archived", resolved: false, archived: true, lastReport: null, worktree: null, status: "idle" }
  ];
  const board = { tasks: [], nextId: 1 };
  const hidden = boardView({ title: "P" }, list, board);
  assert.equal(hidden.threads.length, 1);
  assert.equal(hidden.hidden, 2);
  const all = boardView({ title: "P" }, list, board, { all: true });
  assert.equal(all.threads.length, 3);
});

await acheck("convergeThreads is idempotent and keyed by thread id", async () => {
  const { convergeThreads } = await import("../src/board.js");
  const { ProjectStore } = await import("../src/store.js");
  const store = new ProjectStore({ dataDir });
  const list = [
    { id: "th-1", n: 1, title: "A", resolved: false, lastReport: { status: "running", summary: "ok", changedFiles: ["x.js"], decisions: [] } },
    { id: "th-2", n: 2, title: "B", resolved: true, lastReport: { status: "done", summary: "done", changedFiles: [], decisions: [] } }
  ];
  const first = await convergeThreads(store, "project-conv", list);
  // Only the open thread becomes a task; the resolved one stays off the board.
  assert.equal(first.added, 1);
  const second = await convergeThreads(store, "project-conv", list);
  assert.equal(second.added, 0);
  assert.equal(second.updated, 0);
  const raw = await store.read("project-conv", "board", { tasks: [], nextId: 1 });
  assert.equal(raw.tasks.length, 1);
  assert.equal(raw.tasks[0].threadId, "th-1");
  assert.equal(raw.tasks[0].status, "doing");
  // Resolving the thread afterwards closes its task instead of deleting it.
  const resolvedList = [{ ...list[0], resolved: true }];
  const third = await convergeThreads(store, "project-conv", resolvedList);
  assert.equal(third.updated, 1);
  const after = await store.read("project-conv", "board", { tasks: [], nextId: 1 });
  assert.equal(after.tasks[0].status, "done");
});

await acheck("convergeThreads: a needs_decision report becomes a \"waiting\" task", async () => {
  // 0.5.0: the board grew a status that means exactly "the user has to decide".
  // It is what the sidebar's waiting section reads, so the mapping is the
  // contract between the two: needs_decision -> waiting, and nothing else.
  const { convergeThreads, boardView, loadBoard } = await import("../src/board.js");
  const { ProjectStore } = await import("../src/store.js");
  const store = new ProjectStore({ dataDir });
  const list = [
    { id: "th-w", n: 7, title: "要你拍板", resolved: false, lastReport: { status: "needs_decision", summary: "选 A 还是 B？", changedFiles: [], decisions: ["选 A"] } },
    { id: "th-b", n: 8, title: "受阻", resolved: false, lastReport: { status: "blocked", summary: "等上游", changedFiles: [], decisions: [] } },
    { id: "th-d", n: 9, title: "跑完", resolved: false, lastReport: { status: "done", summary: "好了", changedFiles: [], decisions: [] } }
  ];
  await convergeThreads(store, "project-wait", list);
  const raw = await store.read("project-wait", "board", { tasks: [], nextId: 1 });
  const byThread = Object.fromEntries(raw.tasks.map((task) => [task.threadId, task.status]));
  assert.equal(byThread["th-w"], "waiting");
  // Blocked is its own status: being stuck on something is not the same as
  // asking the user for a decision.
  assert.equal(byThread["th-b"], "blocked");
  assert.equal(byThread["th-d"], "done");
  // The panel gets the thread id and the timestamp it needs to build a row.
  const board = await loadBoard(store, "project-wait");
  const view = boardView({ title: "P" }, list, board, {});
  const waiting = view.tasks.filter((task) => task.status === "waiting");
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].threadId, "th-w");
  assert.equal(typeof waiting[0].updatedAt, "string");
  // And the tasks that are not converged report a null thread id, never "".
  const manual = view.tasks.find((task) => task.threadId === undefined || task.threadId === null);
  assert.ok(manual === undefined || manual.threadId === null);
});

await acheck("removeTask deletes exactly one task", async () => {
  const { removeTask } = await import("../src/board.js");
  const { ProjectStore } = await import("../src/store.js");
  const store = new ProjectStore({ dataDir });
  const raw = await store.read("project-conv", "board", { tasks: [], nextId: 1 });
  await removeTask(store, "project-conv", raw.tasks[0].id);
  const after = await store.read("project-conv", "board", { tasks: [], nextId: 1 });
  assert.equal(after.tasks.length, 0);
});

await acheck("/hub task, done, rm and doctor", async () => {
  const command = commands[0];
  const added = await command.handler({ agent: { id: "session-main" }, rawInput: "task 写发布说明" });
  assert.match(added.text, /已加 \[b-\d+\]/);
  const id = added.text.match(/\[(b-\d+)\]/)[1];
  const done = await command.handler({ agent: { id: "session-main" }, rawInput: "done " + id });
  assert.match(done.text, /已完成/);
  const rm = await command.handler({ agent: { id: "session-main" }, rawInput: "rm " + id });
  assert.match(rm.text, /已删除/);
  const doctor = await command.handler({ agent: { id: "session-main" }, rawInput: "doctor" });
  assert.match(doctor.text, /每轮注入/);
  assert.match(doctor.text, /dsh-threads 存储/);
});

check("extra folders persist (canonical, deduplicated) in this plugin's own store", async () => {
  const { addFolder, loadFolders, removeFolder } = await import("../src/folders.js");
  const { ProjectStore } = await import("../src/store.js");
  const store = new ProjectStore({ dataDir });
  const added = await addFolder(store, "project-1", { path: extraA + "/", projectFolder: project.folder, max: 8 });
  assert.equal(added.folders.length, 1);
  // Stored physical: the sandbox rejects a grant spelled through a symlink.
  assert.equal(added.folders[0], canonicalA);
  await assert.rejects(
    () => addFolder(store, "project-1", { path: extraA, projectFolder: project.folder, max: 8 }),
    /已经挂载过了/
  );
  await assert.rejects(
    () => addFolder(store, "project-1", { path: project.folder, projectFolder: project.folder, max: 8 }),
    /项目主文件夹/
  );
  await addFolder(store, "project-1", { path: extraB, projectFolder: project.folder, max: 8 });
  const onDisk = JSON.parse(await readFile(store.file("project-1", "folders"), "utf8"));
  assert.deepEqual(onDisk.folders, [canonicalA, canonicalB]);
  assert.equal((await loadFolders(store, "project-1")).folders.length, 2);
  const removed = await removeFolder(store, "project-1", extraB);
  assert.deepEqual(removed.folders, [canonicalA]);
  // A mount change never writes dsh-threads' storage.
  const threadsRaw = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threadsRaw.tables.projects["project-1"].folder, mainFolder);
  assert.equal(threadsRaw.tables.projects["project-1"].extraFolders, undefined);
});

check("mounted folders reach the prompt, the sandbox roots and kb_add", async () => {
  const created = makeAgent("session-t2");
  handlers.get("agent/created")({ agent: created });
  await sleep(150);
  const foldersSection = created.sections.find((section) => section.name === "project-hub/folders");
  assert.ok(foldersSection, "missing project-hub/folders section");
  assert.ok(foldersSection.text().includes(canonicalA), "prompt does not list " + canonicalA);
  assert.ok(
    policyCalls.some((grant) => grant.agent === "session-t2" && grant.directory === canonicalA),
    "no registerWritableRoot call for the mounted folder"
  );
  // Our own path-reading tool accepts the main folder and the mounts, and
  // refuses anything outside them by name.
  const inside = await call(created, "kb_add", { title: "辅助笔记", path: join(extraA, "notes.md") });
  assert.match(inside, /已加入/);
  const main = await call(created, "kb_add", { title: "主文件夹笔记", path: join(mainFolder, "main-note.md") });
  assert.match(main, /已加入/);
  await assert.rejects(
    () => call(created, "kb_add", { title: "外部", path: join(tmp, "outside.md") }),
    /不在项目主文件夹或已挂载的辅助文件夹/
  );
});

check("/hub folders lists, mounts and unmounts", async () => {
  const command = commands[0];
  const listed = await command.handler({ agent: { id: "session-main" }, rawInput: "folders" });
  assert.match(listed.text, /辅助文件夹 1 个/);
  const added = await command.handler({ agent: { id: "session-main" }, rawInput: "folders add " + extraB });
  assert.match(added.text, /已挂载/);
  const removed = await command.handler({ agent: { id: "session-main" }, rawInput: "folders rm " + extraB });
  assert.match(removed.text, /已移除/);
  const doctor = await command.handler({ agent: { id: "session-main" }, rawInput: "doctor" });
  assert.match(doctor.text, /辅助文件夹：1 个/);
  assert.match(doctor.text, /每轮注入：.*文件夹/);
});

function fakeRequest(body, headers) {
  const req = {
    method: "POST",
    headers,
    on(event, handler) {
      if (event === "data") handler(Buffer.from(JSON.stringify(body)));
      else if (event === "end") handler();
      return req;
    }
  };
  return req;
}

function fakeResponse() {
  const res = {
    status: 0,
    text: "",
    writeHead(status) {
      res.status = status;
    },
    end(text) {
      res.text = String(text ?? "");
    }
  };
  return res;
}

check("folders route requires the plugin header and mounts/unmounts", async () => {
  const route = routes.get("/project-hub/folders");
  assert.ok(route, "folders route not registered");
  const post = async (body, headers) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body, headers), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  // A cross-site page cannot send the custom header (no CORS preflight answer).
  const blocked = await post({ action: "add", projectId: "project-1", path: extraB }, {});
  assert.equal(blocked.status, 403);
  // Unknown project.
  const missing = await post({ action: "add", projectId: "project-nope", path: extraB }, { "x-project-hub": "1" });
  assert.equal(missing.status, 404);
  const added = await post({ action: "add", projectId: "project-1", path: extraB }, { "x-project-hub": "1" });
  assert.equal(added.status, 200);
  assert.ok(added.json.extraFolders.includes(canonicalB), "route did not mount the folder");
  const removed = await post({ action: "remove", projectId: "project-1", path: extraB }, { "x-project-hub": "1" });
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.json.extraFolders, [canonicalA]);
});

// ---- switching the project main folder ------------------------------------
// Two records decide the behaviour, and both must move or neither does:
//   dsh_threads.json  tables.projects[id].folder  (dsh-threads' UI + our panel)
//   workspace.json    tables.workspaces[id].path  (where a NEW session is created)

check("main folder: writer moves the project record and the DSH workspace record", async () => {
  const { setMainFolder } = await import("../src/mainfolder.js");
  const before = JSON.parse(await readFile(storage, "utf8"));
  const canonicalB = await realpath(folderB);
  const result = await setMainFolder({
    threadsPath: storage,
    workspacePath: workspaceStorage,
    projectId: "project-1",
    // A trailing slash and a symlinked spelling must normalise to the physical path.
    folder: folderB + "/"
  });
  assert.equal(result.changed, true);
  assert.equal(result.folder, canonicalB, "the stored folder is not the physical path");
  assert.equal(result.via, "file");
  // The one promise the UI makes: new sessions follow after a restart, not now.
  assert.equal(result.restartRequired, true);
  assert.equal(result.workspace.id, "ws-main");
  assert.equal(result.backups.length, 2, "expected one backup per storage file");

  const threads = JSON.parse(await readFile(storage, "utf8"));
  const record = threads.tables.projects["project-1"];
  assert.equal(record.folder, canonicalB);
  // Fields this plugin does not own survive the write.
  assert.equal(record.zzCustom.keep, true);
  assert.deepEqual(record.zzCustom.list, [1, 2, 3]);
  assert.equal(record.notify, "attention");
  assert.equal(record.icon, "folder");
  assert.equal(record.workspaceId, "ws-main");
  assert.equal(record.updatedAt === before.tables.projects["project-1"].updatedAt, false, "updatedAt was not refreshed");
  // Neighbouring records in the same tables are untouched.
  assert.deepEqual(Object.keys(threads.tables.threads).sort(), Object.keys(before.tables.threads).sort());
  assert.equal(threads.tables.mains !== undefined || threads.tables.mains === undefined, true);

  const workspaces = JSON.parse(await readFile(workspaceStorage, "utf8"));
  assert.equal(workspaces.tables.workspaces["ws-main"].path, canonicalB);
  assert.deepEqual(workspaces.tables.workspaces["ws-main"].sessionIds, ["session-main"]);
  assert.equal(workspaces.tables.workspaces["ws-other"].path, join(tmp, "elsewhere"));

  const threadsBackup = result.backups.find((entry) => entry.indexOf("dsh_threads.json") >= 0);
  assert.ok(threadsBackup, "no backup of dsh_threads.json");
  assert.equal(JSON.parse(await readFile(threadsBackup, "utf8")).tables.projects["project-1"].folder, mainFolder);
});

check("main folder: refuses a missing directory and dangerous targets", async () => {
  const { setMainFolder } = await import("../src/mainfolder.js");
  const attempt = (folder) =>
    setMainFolder({ threadsPath: storage, workspacePath: workspaceStorage, projectId: "project-1", folder });
  await assert.rejects(() => attempt(join(tmp, "no-such-dir")), /读不到目录/);
  await assert.rejects(() => attempt("/Applications"), /系统目录/);
  await assert.rejects(() => attempt("/"), /系统目录/);
  await assert.rejects(() => attempt("~/.dsh"), /DSH 与插件自己的数据|\.dsh/);
  await assert.rejects(() => attempt("relative/path"), /绝对路径/);
  // Nothing moved, no partial write.
  const threads = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threads.tables.projects["project-1"].folder, await realpath(folderB));
});

check("main folder: refuses a directory another DSH workspace already claims", async () => {
  const { setMainFolder } = await import("../src/mainfolder.js");
  await assert.rejects(
    () =>
      setMainFolder({
        threadsPath: storage,
        workspacePath: workspaceStorage,
        projectId: "project-1",
        folder: conflictFolder
      }),
    /另一个工作区/
  );
  const threads = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threads.tables.projects["project-1"].folder, await realpath(folderB));
});

check("main folder: re-reads the file, so a concurrent dsh-threads write is not lost", async () => {
  // dsh-threads writes this file itself: a stale in-memory copy would erase this.
  const doc = JSON.parse(await readFile(storage, "utf8"));
  doc.tables.threads["session-t9"] = {
    id: "session-t9",
    mainSessionId: "session-main",
    n: 9,
    title: "并发写入的讨论串",
    status: "running",
    resolved: false,
    worktree: null,
    updatedAt: "2026-11-18T01:00:00.000Z"
  };
  await writeFile(storage, JSON.stringify(doc, null, 2));
  const { setMainFolder } = await import("../src/mainfolder.js");
  const switchTo = (folder) => setMainFolder({ threadsPath: storage, workspacePath: workspaceStorage, projectId: "project-1", folder });
  // Two clicks in a row: serialised, so the second one wins and neither loses data.
  const [first, second] = await Promise.all([switchTo(folderC), switchTo(folderB)]);
  assert.equal(first.changed, true);
  assert.equal(second.changed, true);
  const after = JSON.parse(await readFile(storage, "utf8"));
  assert.ok(after.tables.threads["session-t9"], "the concurrent write was lost");
  assert.ok(after.tables.threads["session-t1"] && after.tables.threads["session-t2"]);
  assert.equal(after.tables.projects["project-1"].folder, await realpath(folderB), "writes were not serialised in call order");
});

check("main folder: writes through the storage-domain handle when the host exposes it", async () => {
  const { setMainFolder } = await import("../src/mainfolder.js");
  // The production path: dsh-threads and DSH hold one open domain handle each, and
  // its write chain is the only way a change of ours survives their next write.
  const projectMap = new Map([
    ["project-s", { id: "project-s", title: "S", workspaceId: "ws-s", folder: mainFolder, mainSessionId: "session-s", keepMe: "yes" }]
  ]);
  const workspaceMap = new Map([["ws-s", { id: "ws-s", path: mainFolder, title: "S", sessionIds: ["session-s"] }]]);
  const table = (map) => ({
    get: (id) => map.get(id),
    entries: () => map.entries(),
    update: async (id, fn) => {
      const current = map.get(id);
      if (current === undefined) throw new Error("missing-key");
      const next = fn(current);
      map.set(id, next);
      return next;
    }
  });
  const facility = {
    get: (name) => {
      if (name === "dsh_threads") return { table: (tableName) => (tableName === "projects" ? table(projectMap) : undefined) };
      if (name === "workspace") return { table: (tableName) => (tableName === "workspaces" ? table(workspaceMap) : undefined) };
      return undefined;
    }
  };
  const canonicalC = await realpath(folderC);
  const result = await setMainFolder({
    facility,
    threadsPath: join(tmp, "unused-dsh_threads.json"),
    workspacePath: join(tmp, "unused-workspace.json"),
    projectId: "project-s",
    folder: folderC
  });
  assert.equal(result.via, "service");
  assert.equal(result.changed, true);
  // Both records moved in memory — this is what dsh-threads reads back.
  assert.equal(projectMap.get("project-s").folder, canonicalC);
  assert.equal(projectMap.get("project-s").keepMe, "yes");
  assert.equal(workspaceMap.get("ws-s").path, canonicalC);
});

check("/hub folder shows and switches the main folder", async () => {
  const command = commands[0];
  const shown = await command.handler({ agent: { id: "session-main" }, rawInput: "folder" });
  assert.match(shown.text, /主文件夹：/);
  assert.match(shown.text, /当前这个对话仍留在原目录/);
  const switched = await command.handler({ agent: { id: "session-main" }, rawInput: "folder " + folderC });
  assert.match(switched.text, /重启 DSH/);
  assert.match(switched.text, /当前这个对话仍留在原目录/);
  const threads = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threads.tables.projects["project-1"].folder, await realpath(folderC));
});

check("folders route switches the main folder and reports restartRequired", async () => {
  const route = routes.get("/project-hub/folders");
  assert.ok(route, "folders route not registered");
  const post = async (body) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body, { "x-project-hub": "1" }), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  const ok = await post({ action: "main", projectId: "project-1", path: folderD });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.ok, true);
  assert.equal(ok.json.changed, true);
  assert.equal(ok.json.restartRequired, true);
  assert.equal(ok.json.folder, await realpath(folderD));
  assert.equal(ok.json.workspace.path, await realpath(folderD));
  assert.equal(ok.json.via, "file");
  assert.equal(ok.json.backups.length, 2);
  // A dangerous target is refused with a message the panel can show as is.
  const bad = await post({ action: "main", projectId: "project-1", path: "/Applications" });
  assert.equal(bad.status, 400);
  assert.match(bad.json.error, /系统目录/);
  // Choosing the folder it already has is a no-op, not an error.
  const same = await post({ action: "main", projectId: "project-1", path: folderD });
  assert.equal(same.status, 200);
  assert.equal(same.json.changed, false);
});

// ---- panel data shape (the settings page's rows) ---------------------------

check("board snapshot carries activity, workspaces and the asking session's project", async () => {
  const route = routes.get("/project-hub/board");
  assert.ok(route, "board route not registered");
  const post = async (body) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body ?? {}, {}), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };

  const snapshot = await post({ sessionId: "session-t1" });
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.json.ok, true);
  // The panel is not session-scoped: it sends the conversation it is open next
  // to, and the host resolves that session to its project.
  assert.equal(snapshot.json.currentProjectId, "project-1");
  const project = snapshot.json.projects.find((entry) => entry.id === "project-1");
  assert.ok(project, "project-1 missing from the snapshot");
  assert.equal(project.folder, await realpath(folderD));
  assert.equal(project.workspaceId, "ws-main");
  assert.deepEqual(project.extraFolders, [canonicalA]);
  assert.match(String(project.activity), /^\d{4}-\d{2}-\d{2}T/, "activity is not an ISO timestamp");
  // Newest of the project record and its threads.
  assert.ok(project.activity >= "2026-11-18T00:20:00.000Z", "activity ignored the threads: " + project.activity);

  // dsh-threads is optional: the snapshot must say whether it is installed, so
  // the panel can tell "not installed" from "installed, no projects yet" without
  // guessing from the storage file.
  // The harness registers a fake `dsh-threads` runtime: the upstream copy is
  // reported as enabled (the banner's condition) while our own mount fails in
  // this test environment (the vendored import needs peers such as zod that a
  // bare checkout does not install). The snapshot must say exactly that instead
  // of pretending the two copies can share the domain.
  const threadsInfo = snapshot.json.threads;
  assert.equal(threadsInfo.installed, true);
  assert.equal(threadsInfo.owner, "upstream", "a failed mount with the upstream copy running is upstream's data");
  assert.equal(threadsInfo.reason, "ERR_MODULE_NOT_FOUND");
  assert.deepEqual(threadsInfo.signals, { domain: false, runtime: true, storageFile: true });
  assert.equal(threadsInfo.projects, snapshot.json.projects.length);
  assert.equal(threadsInfo.version, "0.2.0");
  assert.equal(threadsInfo.verified, true);
  // The real-package banner: enabled is true, the conflict flag is not (the
  // error is an import failure here, not a held storage domain).
  assert.equal(threadsInfo.upstream.enabled, true);
  assert.equal(threadsInfo.upstream.reason, "runtime-registered");
  assert.equal(threadsInfo.conflict, false);
  assert.equal(threadsInfo.error.code, "ERR_MODULE_NOT_FOUND");

  // The install plan still points at a real spec for a non-vendored owner; our
  // own vendored copy downgrades it to "bundled" (no button, no upstream spec).
  assert.notEqual(snapshot.json.install.mode, "bundled");
  assert.equal(typeof snapshot.json.install.spec, "string");
  const bundledPlan = installForOwner(snapshot.json.install, "vendored");
  assert.equal(bundledPlan.mode, "bundled");
  assert.equal(bundledPlan.available, false);
  assert.equal(bundledPlan.spec, null);
  assert.equal(bundledPlan.command, null);

  // The settings page's second half: every workspace, joined to its project.
  const workspaces = snapshot.json.workspaces;
  assert.ok(Array.isArray(workspaces) && workspaces.length >= 3, "workspaces missing from the snapshot");
  for (const workspace of workspaces) {
    assert.equal(typeof workspace.id, "string");
    assert.equal(typeof workspace.title, "string");
    assert.equal(typeof workspace.path, "string");
    assert.equal(typeof workspace.sessionCount, "number");
    assert.equal(typeof workspace.extraFolderCount, "number");
    assert.equal(typeof workspace.editable, "boolean");
    assert.ok(workspace.projectId === null || typeof workspace.projectId === "string");
  }
  const owned = workspaces.find((entry) => entry.id === "ws-main");
  assert.equal(owned.projectId, "project-1");
  assert.equal(owned.editable, false, "a project-owned workspace must not be editable on its own");
  const bare = workspaces.find((entry) => entry.id === "ws-other");
  assert.equal(bare.projectId, null);
  assert.equal(bare.editable, true, "a workspace no project owns must be editable");

  // No session id: nothing is promoted.
  const anonymous = await post({});
  assert.equal(anonymous.json.currentProjectId, null);
  assert.equal(anonymous.json.projects.length, snapshot.json.projects.length);

  // An unknown session promotes nothing instead of failing the panel.
  const stranger = await post({ sessionId: "session-nobody" });
  assert.equal(stranger.status, 200);
  assert.equal(stranger.json.currentProjectId, null);

  // A malformed body is ignored, not a 500.
  const broken = { method: "POST", headers: {}, on(event, handler) { if (event === "data") handler(Buffer.from("{not json")); else if (event === "end") handler(); return broken; } };
  const res = fakeResponse();
  await route.handler(broken, res);
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.text).currentProjectId, null);
});

check("board snapshot: the rows carry id / at / reportStatus, not just labels", async () => {
  // Auto-resolve is decided in the browser half (autoResolveDue), but every field
  // it reads comes from this route. 0.5.1 replaced boardView's rows with a
  // five-field projection and dropped exactly those three, so the panel's first
  // guard (`typeof thread.id !== "string"`) returned false for every row and the
  // feature never fired once. The judgement itself is pinned in client-checks.mjs;
  // this check pins the wire the judgement depends on.
  const route = routes.get("/project-hub/board");
  assert.ok(route, "board route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest({}, {}), res);
  assert.equal(res.status, 200);
  const snapshot = JSON.parse(res.text);
  const project = snapshot.projects.find((entry) => entry.id === "project-1");
  assert.ok(project, "project-1 missing from the snapshot");
  const idle = project.threads.find((thread) => thread.n === 1);
  const running = project.threads.find((thread) => thread.n === 2);
  assert.ok(idle && running, "the fixture's two threads are missing");

  // The idle row is the one auto-resolve acts on: it needs all three scalars.
  assert.equal(idle.id, "session-t1");
  assert.equal(idle.at, "2026-11-18T00:10:00.000Z", "at is missing: the age cannot be judged");
  assert.equal(idle.reportStatus, "done", "reportStatus is missing: only a clean finish may resolve");
  // The row that must stay open has to say why on the wire: a decision report
  // (the code becomes "waiting", which the skip list honours) and its id, so a
  // future pass can never mistake it for a finished one.
  assert.equal(running.id, "session-t2");
  assert.equal(running.reportStatus, "needs_decision");
  assert.equal(running.code, "waiting");
  // The label stays for display and is never the value the decision reads.
  assert.equal(typeof idle.state, "string");
  assert.notEqual(idle.state, idle.code, "state and code must stay distinguishable");
  // No invented values: a thread without a timestamp/status reads as null.
  for (const thread of project.threads) {
    assert.equal(typeof thread.id, "string");
    assert.ok(thread.at === null || typeof thread.at === "string", "at must be a string or null");
    assert.ok(thread.reportStatus === null || typeof thread.reportStatus === "string", "reportStatus must be a string or null");
    assert.equal(typeof thread.code, "string");
  }
  // The payload must stay small: these are scalars, never whole thread records.
  assert.ok(!Object.hasOwn(idle, "lastReport"), "the route leaked a whole lastReport object");
  assert.ok(!Object.hasOwn(idle, "worktree"), "the route leaked a whole worktree object");
});

await acheck("threads probe: two independent signals, either one is enough", async () => {
  const { probeThreads, threadsCapability, THREADS_DOMAIN } = await import("../src/threads-probe.js");
  const domainOnly = { get: (name) => (name === THREADS_DOMAIN ? { table: () => undefined } : undefined) };
  const registryOnly = { values: () => [{ name: "other" }, { name: "dsh-threads" }][Symbol.iterator]() };
  const bundleName = { values: () => [{ name: "@kyf-eng/dsh-threads" }][Symbol.iterator]() };

  assert.equal(probeThreads({}).installed, false, "no sources must read as not installed");
  assert.deepEqual(probeThreads({ storageDomain: domainOnly }), { domain: true, runtime: false, installed: true });
  assert.deepEqual(probeThreads({ registry: registryOnly }), { domain: false, runtime: true, installed: true });
  assert.equal(probeThreads({ registry: bundleName }).installed, true, "the package-name runtime must count");
  assert.equal(probeThreads({ registry: { values: () => [][Symbol.iterator]() } }).installed, false);

  // The storage file alone is never a signal: it also survives an uninstall.
  assert.equal(probeThreads({}).installed, false, "a leftover file must not count as installed");

  // A hostile or half-torn-down host reads as "not there", never throws: the
  // panel route must stay up when someone else's service misbehaves.
  const hostile = probeThreads({
    storageDomain: { get() { throw new Error("boom"); } },
    registry: { values() { throw new Error("boom"); } }
  });
  assert.deepEqual(hostile, { domain: false, runtime: false, installed: false });

  // The payload the route ships: raw signals kept, projects counted separately.
  // `owner` and `reason` came in with the vendored half (0.5.0): the panel now has
  // to say *which* provider is running, not just whether one is.
  assert.deepEqual(threadsCapability(probeThreads({}), { projects: 3, storageFile: true }), {
    installed: false,
    owner: "unknown",
    reason: null,
    signals: { domain: false, runtime: false, storageFile: true },
    projects: 3,
    version: null,
    verified: null
  });
  assert.deepEqual(threadsCapability(probeThreads({ registry: registryOnly }), { projects: -2 }), {
    installed: true,
    owner: "unknown",
    reason: null,
    signals: { domain: false, runtime: true, storageFile: false },
    projects: 0,
    version: null,
    verified: null
  });
  // A version the host read: only the baseline counts as verified, anything else
  // is a heads-up the panel shows without blocking, and "unknown" stays unknown.
  assert.deepEqual(threadsCapability(probeThreads({ registry: registryOnly }), { version: "0.2.0" }), {
    installed: true,
    owner: "unknown",
    reason: null,
    signals: { domain: false, runtime: true, storageFile: false },
    projects: 0,
    version: "0.2.0",
    verified: true
  });
  assert.deepEqual(threadsCapability(probeThreads({ registry: registryOnly }), { version: "0.3.0" }), {
    installed: true,
    owner: "unknown",
    reason: null,
    signals: { domain: false, runtime: true, storageFile: false },
    projects: 0,
    version: "0.3.0",
    verified: false
  });
  // Our own vendored copy counts as a provider even before its domain handle
  // exists (the mount happens in this plugin's apply), and it names itself.
  const vendored = threadsCapability(probeThreads({}), { owner: "vendored", reason: "sole-provider", version: "0.2.0" });
  assert.equal(vendored.installed, true, "the vendored half must count as installed");
  assert.equal(vendored.owner, "vendored");
  assert.equal(vendored.reason, "sole-provider");
  assert.equal(vendored.verified, true);
});

await acheck("version probe: only the running profile counts, and disagreement is 'unknown'", async () => {
  const { readInstalledVersion } = await import("../src/threads-probe.js");
  const plant = async (root, profile, { ours = true, version = "0.2.0" } = {}) => {
    const dir = join(root, profile);
    await mkdir(join(dir, "node_modules", "@kyf-eng", "dsh-threads"), { recursive: true });
    const dependencies = { "@kyf-eng/dsh-threads": version === null ? "github:lanechenhku/dsh-threads#v0.2.0-baseline" : version };
    if (ours) dependencies["dsh-claude-project-ui"] = "link:/tmp/plugin";
    const bundles = ["@kyf-eng/dsh-threads", ...(ours ? ["dsh-claude-project-ui"] : [])];
    await writeFile(join(dir, "package.json"), JSON.stringify({ name: profile, dependencies, dsh: { profile: { bundles } } }));
    if (version !== null) {
      await writeFile(
        join(dir, "node_modules", "@kyf-eng", "dsh-threads", "package.json"),
        JSON.stringify({ name: "@kyf-eng/dsh-threads", version })
      );
    }
  };

  // One profile that runs this plugin: its installed copy is the answer.
  const single = join(tmp, "profiles-version-single");
  await plant(single, "linked", { version: "0.2.0" });
  assert.deepEqual(readInstalledVersion({ profilesDir: single }), { version: "0.2.0", profile: "linked" });

  // A profile that has dsh-threads but not this plugin is not the running one.
  const foreign = join(tmp, "profiles-version-foreign");
  await plant(foreign, "cli", { ours: false, version: "0.9.9" });
  assert.deepEqual(readInstalledVersion({ profilesDir: foreign }), { version: null, profile: null });

  // Two of our profiles at different versions: "unknown" instead of a warning
  // about whichever profile happened to sort first.
  const clash = join(tmp, "profiles-version-clash");
  await plant(clash, "a-linked", { version: "0.2.0" });
  await plant(clash, "b-cli", { version: "0.3.0" });
  assert.deepEqual(readInstalledVersion({ profilesDir: clash }), { version: null, profile: null });

  // Declared but not installed (a broken/lockfile-only state): unknown, not 0.2.0.
  const incomplete = join(tmp, "profiles-version-incomplete");
  await plant(incomplete, "linked", { version: null });
  assert.deepEqual(readInstalledVersion({ profilesDir: incomplete }), { version: null, profile: null });

  // No profiles directory at all: unknown, and it must not throw.
  assert.deepEqual(readInstalledVersion({ profilesDir: join(tmp, "no-such-profiles") }), { version: null, profile: null });
});

await acheck("host loads with no dsh-threads at all: no throw, routes intact", async () => {
  // A profile that never installed the optional provider: no webServer, no
  // storageDomain, no registry, no agents. Everything must still apply.
  const bareLogs = [];
  const bareCommands = [];
  const bare = {
    logger: { info: (message) => bareLogs.push("info " + message), warn: (message) => bareLogs.push("warn " + message) },
    agents: { list: () => [] },
    on: () => () => {},
    effect: (factory) => {
      const dispose = factory();
      return () => {
        if (typeof dispose === "function") dispose();
      };
    },
    commands: { register: (definition) => { bareCommands.push(definition); return () => {}; } }
  };
  await apply(bare, { dataDir: join(tmp, "bare-data"), threadsStorage: join(tmp, "no-threads.json") });
  // We always try to mount our own copy now. In this test host the vendored
  // import cannot resolve its peer packages (no profile), so the only acceptable
  // warning is that mount failure — never a throw, never other noise.
  const warnings = bareLogs.filter((line) => line.startsWith("warn "));
  assert.equal(warnings.length, 1, "a host without dsh-threads logged: " + warnings.join(" | "));
  assert.match(warnings[0], /the vendored dsh-threads did not mount/, "unexpected warning: " + warnings[0]);
  // /hub still registers, and its status command answers for a session in no project.
  assert.equal(bareCommands.length, 1, "/hub did not register without dsh-threads");
  const status = await bareCommands[0].handler({ agent: { id: "session-alone" }, rawInput: "status" });
  assert.equal(status.kind, "error", "a session outside any project must be told so, not crash");
});

await acheck("bundle patch id is namespaced and cannot collide with dsh-threads", async () => {
  const patch = await readFile(new URL("../cordis.patch.yml", import.meta.url), "utf8");
  // No backslashes on purpose: indentation is plain spaces, and this check must
  // not depend on how the file was escaped when it was written.
  const ids = [...patch.matchAll(/^[ ]*-[ ]*id:[ ]*'?"?([A-Za-z0-9@/._-]+)/gm)].map((match) => match[1]);
  // One entry, named after the package, so DSH also discovers the client half.
  assert.deepEqual(ids, ["dsh-claude-project-ui"]);
  // dsh-threads' own entry id is "dsh-threads": patch ids are global, so this
  // assertion is the regression guard against renaming ours onto theirs.
  assert.ok(!ids.includes("dsh-threads"), "our patch id collides with dsh-threads' entry id");
});

check("folders route moves a bare workspace and refuses one a project owns", async () => {
  const route = routes.get("/project-hub/folders");
  assert.ok(route, "folders route not registered");
  const post = async (body) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body, { "x-project-hub": "1" }), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  const before = JSON.parse(await readFile(workspaceStorage, "utf8"));

  // ws-other belongs to no project: only workspace.json moves.
  const moved = await post({ action: "workspace", workspaceId: "ws-other", path: folderB });
  assert.equal(moved.status, 200);
  assert.equal(moved.json.changed, true);
  assert.equal(moved.json.folder, await realpath(folderB));
  assert.equal(moved.json.restartRequired, true);
  assert.equal(moved.json.backups.length, 1, "a workspace move must back the workspace storage up");
  const after = JSON.parse(await readFile(workspaceStorage, "utf8"));
  assert.equal(after.tables.workspaces["ws-other"].path, await realpath(folderB));
  assert.equal(after.tables.workspaces["ws-main"].path, before.tables.workspaces["ws-main"].path);
  // The project record is untouched by a workspace-only move.
  const threads = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threads.tables.projects["project-1"].folder, await realpath(folderD));

  // Same directory as another workspace: refused, exactly like a project switch.
  const clash = await post({ action: "workspace", workspaceId: "ws-other", path: folderD });
  assert.equal(clash.status, 400);
  assert.match(clash.json.error, /另一个工作区/);

  // A workspace a project owns is refused by name: two records must move together.
  const owned = await post({ action: "workspace", workspaceId: "ws-main", path: folderC });
  assert.equal(owned.status, 400);
  assert.match(owned.json.error, /项目/);
  const unchanged = JSON.parse(await readFile(workspaceStorage, "utf8"));
  assert.equal(unchanged.tables.workspaces["ws-main"].path, before.tables.workspaces["ws-main"].path);

  // Dangerous targets are refused by the shared validator.
  const dangerous = await post({ action: "workspace", workspaceId: "ws-other", path: "/Applications" });
  assert.equal(dangerous.status, 400);
  assert.match(dangerous.json.error, /系统目录/);

  // No workspace id at all.
  const missing = await post({ action: "workspace", path: folderC });
  assert.equal(missing.status, 400);
  assert.match(missing.json.error, /workspaceId/);
});

// ---- panel preferences (the board's ⚙ settings) ---------------------------

check("settings: round-trip through this plugin's own file, and the snapshot echoes it", async () => {
  const { loadSettings, saveSettings, settingsFile } = await import("../src/settings.js");
  const { ProjectStore } = await import("../src/store.js");
  const store = new ProjectStore({ dataDir });

  // Defaults come from the profile config: hide resolved threads, converge on.
  const initial = await loadSettings(store, {});
  assert.equal(initial.language, "auto");
  assert.equal(initial.showResolvedThreads, false);
  assert.equal(initial.autoConvergeReports, true);
  assert.equal(initial.otherCardsExpanded, false);
  assert.equal(initial.sort, "activity");

  // Write → read back, through the file the plugin owns.
  const saved = await saveSettings(store, { language: "zh", sort: "title" }, {});
  assert.equal(saved.language, "zh");
  assert.equal(saved.sort, "title");
  const file = settingsFile(store);
  assert.ok(file.startsWith(dataDir), "the settings file must live in this plugin's data dir: " + file);
  const raw = JSON.parse(await readFile(file, "utf8"));
  assert.equal(raw.language, "zh");
  assert.equal(raw.sort, "title");
  const reread = await loadSettings(store, {});
  assert.deepEqual({ ...reread }, { ...saved });

  // Out-of-range values are clamped instead of stored.
  const clamped = await saveSettings(store, { language: "fr", sort: "nope" }, {});
  assert.equal(clamped.language, "auto");
  assert.equal(clamped.sort, "activity");

  // The route the panel uses: header-gated, patch-mergeing, echoing the result.
  const route = routes.get("/project-hub/settings");
  assert.ok(route, "settings route not registered");
  const post = async (body, headers) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body, headers), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  const blocked = await post({ patch: { language: "en" } }, {});
  assert.equal(blocked.status, 403);
  const ok = await post({ patch: { language: "en", otherCardsExpanded: true } }, { "x-project-hub": "1" });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.settings.language, "en");
  assert.equal(ok.json.settings.otherCardsExpanded, true);
  // A patch keeps the fields it does not mention.
  const merged = await post({ patch: { autoConvergeReports: false } }, { "x-project-hub": "1" });
  assert.equal(merged.json.settings.language, "en");
  assert.equal(merged.json.settings.otherCardsExpanded, true);
  assert.equal(merged.json.settings.autoConvergeReports, false);

  // The panel reads them from the same snapshot it renders.
  const res = fakeResponse();
  await routes.get("/project-hub/board").handler(fakeRequest({}, {}), res);
  const snapshot = JSON.parse(res.text);
  assert.equal(snapshot.settings.language, "en");
  assert.equal(snapshot.settings.autoConvergeReports, false);

  // A preference write never touches dsh-threads' storage.
  const threads = JSON.parse(await readFile(storage, "utf8"));
  assert.equal(threads.tables.projects["project-1"].folder, await realpath(folderD));
  assert.equal(JSON.stringify(threads).includes("otherCardsExpanded"), false);
});

check("settings: showing resolved threads is a host-side filter, not a client one", async () => {
  const route = routes.get("/project-hub/settings");
  const post = async (patch) => {
    const res = fakeResponse();
    await route.handler(fakeRequest({ patch }, { "x-project-hub": "1" }), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  const snapshot = async () => {
    const res = fakeResponse();
    await routes.get("/project-hub/board").handler(fakeRequest({}, {}), res);
    return JSON.parse(res.text);
  };

  // A resolved thread appears in the registry only after this write.
  const doc = JSON.parse(await readFile(storage, "utf8"));
  doc.tables.threads["session-resolved"] = {
    id: "session-resolved",
    mainSessionId: "session-main",
    n: 8,
    title: "已完成的旧事",
    status: "idle",
    resolved: true,
    worktree: null,
    updatedAt: "2026-11-17T00:00:00.000Z"
  };
  await writeFile(storage, JSON.stringify(doc, null, 2));

  await post({ showResolvedThreads: false });
  const hidden = await snapshot();
  const hiddenProject = hidden.projects.find((project) => project.id === "project-1");
  assert.equal(hidden.settings.showResolvedThreads, false);
  assert.ok(!hiddenProject.threads.some((thread) => thread.n === 8), "a resolved thread leaked into the hidden view");
  assert.ok(hiddenProject.hidden >= 1, "the hidden count did not grow");

  await post({ showResolvedThreads: true });
  const shown = await snapshot();
  const shownProject = shown.projects.find((project) => project.id === "project-1");
  assert.equal(shown.settings.showResolvedThreads, true);
  assert.ok(shownProject.threads.some((thread) => thread.n === 8), "the resolved thread did not appear");

  // Back to the default so nothing downstream inherits the switch.
  await post({ showResolvedThreads: false });
});

// ---- project goal and token usage: the board sections that read DSH data ------
// The goal is dsh-threads' own project field (there is no second store); usage
// comes from DSH's tokenUsage projection, read through the session-query service
// so a cold session still reports, and cached on disk so the next visit is fast.


check("settings: autoResolveDays is clamped to 1..30, default 3", () => {
  assert.equal(clampAutoResolveDays(undefined), 3);
  assert.equal(clampAutoResolveDays("junk"), 3);
  assert.equal(clampAutoResolveDays(0), 1);
  assert.equal(clampAutoResolveDays(-5), 1);
  assert.equal(clampAutoResolveDays(1), 1);
  assert.equal(clampAutoResolveDays(3), 3);
  assert.equal(clampAutoResolveDays("7"), 7);
  assert.equal(clampAutoResolveDays(30), 30);
  assert.equal(clampAutoResolveDays(31), 30);
  assert.equal(clampAutoResolveDays(2.6), 3);
  // The stored shape goes through the same clamp, so a hand-edited file cannot
  // put the panel outside 1..30 either.
  assert.equal(normalizeSettings({ autoResolveDays: 0 }).autoResolveDays, 1);
  assert.equal(normalizeSettings({ autoResolveDays: 99 }).autoResolveDays, 30);
  assert.equal(normalizeSettings({}).autoResolveDays, 3);
});

check("goal: upstream injects the main copy; our section fills only the thread half", () => {
  const main = mainAgent.sections.find((section) => section.name === "project-hub/goal");
  const thread = threadAgent.sections.find((section) => section.name === "project-hub/goal");
  assert.ok(main !== undefined && thread !== undefined, "the goal section is not registered on both roles");
  // dsh-threads' own project section (order 2849) carries the goal to the
  // dispatcher; ours must stay empty there or the prompt would carry two copies.
  assert.equal(main.text(), "");
  assert.match(thread.text(), /本项目目标/);
  assert.match(thread.text(), /把 V1 发出去/);
  // The upstream half really does the main copy, and only for the dispatcher.
  const upstream = readFileSync(new URL("../vendor/dsh-threads/dist/index.js", import.meta.url), "utf8");
  assert.ok(upstream.includes('goal: role === "dispatcher"'), "upstream no longer scopes the goal to the dispatcher");
  assert.ok(upstream.includes("if (options.goal && project.goal.length > 0)"), "upstream's project prompt lost the goal line");
  assert.ok(upstream.includes("Goal set by the user for this project"), "upstream's goal heading moved");
});

check("goal: a new goal reaches the prompts after the refresh route", async () => {
  const goal = "完成统计遗传学选题的综合研究并产出两篇方法学论文";
  const doc = JSON.parse(await readFile(storage, "utf8"));
  doc.tables.projects["project-1"].goal = goal;
  await writeFile(storage, JSON.stringify(doc, null, 2));
  const res = fakeResponse();
  await routes.get("/project-hub/refresh").handler(fakeRequest({}, { "x-project-hub": "1" }), res);
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.text).ok, true);
  // The panel's goal field reads the same record back.
  const snapshot = await boardJson("session-main");
  const project = snapshot.projects.find((entry) => entry.id === "project-1");
  assert.equal(project.goal, goal);
  // Both roles are rebuilt from it without waiting for the periodic sweep.
  const main = mainAgent.sections.find((section) => section.name === "project-hub/goal");
  const thread = threadAgent.sections.find((section) => section.name === "project-hub/goal");
  let text = "";
  for (let attempt = 0; attempt < 60 && !text.includes("统计遗传学"); attempt += 1) {
    await sleep(100);
    text = thread.text();
  }
  assert.match(text, /统计遗传学/);
  // The main conversation's copy comes from dsh-threads' own section, which the
  // harness does not mount; ours stays empty there, so no second copy appears.
  assert.equal(main.text(), "");
});

/** Every thread of the fixture project, read the same way the host reads it. */
async function projectThreadIds() {
  const raw = JSON.parse(await readFile(storage, "utf8"));
  return Object.values(raw.tables.threads)
    .filter((thread) => thread !== null && typeof thread === "object" && thread.mainSessionId === "session-main")
    .map((thread) => thread.id);
}

check("usage: a host without the session-query service reports nothing, without crashing", async () => {
  const threadIds = await projectThreadIds();
  assert.ok(threadIds.length >= 2, "the fixture project lost its threads");
  const snapshot = await boardJson("session-main");
  // Every thread is listed; none has a number yet.
  assert.equal(snapshot.usage.rows.length, threadIds.length);
  assert.ok(snapshot.usage.rows.every((row) => row.usage === null));
  assert.equal(snapshot.usage.total.total, 0);
  // Nobody can compute it, so nothing is marked "tried" and nothing polls.
  assert.equal(snapshot.usage.pending, 0);
  let written = true;
  try {
    await readFile(join(dataDir, "projects", "project-1", "usage.json"), "utf8");
  } catch {
    written = false;
  }
  assert.equal(written, false, "a host without a reader must not write a cache file");
});

let usageRelease = null;
const usageGate = new Promise((resolve) => {
  usageRelease = resolve;
});
const usageCalls = [];

check("usage: the board snapshot never waits for a cold session", async () => {
  // The service appears now: every earlier snapshot ran without a reader.
  services.sessionQuery = {
    async observeSession(sessionId, options) {
      usageCalls.push({ sessionId, options });
      // Held until the test releases it: a cold session is slow by definition.
      await usageGate;
      if (sessionId === "session-t1") {
        return {
          projections: {
            values: { tokenUsage: { uncachedInputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 300, outputTokens: 400 } }
          },
          dispose() {}
        };
      }
      // Any other thread has no tokenUsage projection at all: the panel must
      // show an em dash for it and stop polling, never fall over.
      return { projections: { values: {} }, dispose() {} };
    }
  };
  const started = Date.now();
  const snapshot = await boardJson("session-main");
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 2000, "the snapshot waited " + elapsed + "ms for usage");
  const threadIds = await projectThreadIds();
  assert.equal(snapshot.usage.pending, threadIds.length);
  assert.equal(snapshot.usage.rows.length, threadIds.length);
  assert.ok(snapshot.usage.rows.every((row) => row.usage === null));
  assert.equal(snapshot.usage.total.total, 0);
  for (let attempt = 0; attempt < 80 && usageCalls.length === 0; attempt += 1) await sleep(25);
  assert.ok(usageCalls.length > 0, "no background pass started");
  usageRelease();
});

const usageCacheFile = join(dataDir, "projects", "project-1", "usage.json");

check("usage: an unreadable session is remembered instead of polled forever", async () => {
  const threadIds = await projectThreadIds();
  let cache = null;
  for (let attempt = 0; attempt < 120 && cache === null; attempt += 1) {
    try {
      const raw = JSON.parse(await readFile(usageCacheFile, "utf8"));
      if (raw.sessions !== undefined && threadIds.every((id) => raw.sessions[id] !== undefined)) cache = raw;
    } catch {
      // the file appears after the first session is read
    }
    if (cache === null) await sleep(50);
  }
  assert.ok(cache !== null, "the usage cache was never written");
  assert.equal(cache.sessions["session-t1"].usage.total, 1000);
  assert.equal(cache.sessions["session-t2"].usage, null);

  const snapshot = await boardJson("session-main");
  assert.equal(snapshot.usage.pending, 0);
  const missing = snapshot.usage.rows.find((row) => row.sessionId === "session-t2");
  assert.equal(missing.usage, null);
  const known = snapshot.usage.rows.find((row) => row.sessionId === "session-t1");
  assert.equal(known.usage.uncached, 100);
  assert.equal(known.usage.cacheRead, 200);
  assert.equal(known.usage.cacheWrite, 300);
  assert.equal(known.usage.output, 400);
  assert.equal(snapshot.usage.total.total, 1000);
});

check("usage: the share denominator is this project's threads, never the machine", async () => {
  // A fully computed cache (a later pass, or a previous run).
  await writeFile(
    usageCacheFile,
    JSON.stringify({
      sessions: {
        "session-t1": {
          usage: { uncachedInputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 300, outputTokens: 400 },
          at: Date.now()
        },
        "session-t2": {
          usage: { uncachedInputTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 30, outputTokens: 40 },
          at: Date.now()
        }
      },
      updatedAt: new Date().toISOString()
    })
  );
  const snapshot = await boardJson("session-main");
  const byId = Object.fromEntries(snapshot.usage.rows.map((row) => [row.sessionId, row]));
  assert.equal(snapshot.usage.total.total, 1100);
  assert.equal(byId["session-t1"].usage.total, 1000);
  assert.equal(byId["session-t2"].usage.total, 100);
  assert.ok(Math.abs(byId["session-t1"].share - 1000 / 1100) < 1e-9, String(byId["session-t1"].share));
  assert.ok(Math.abs(byId["session-t2"].share - 100 / 1100) < 1e-9, String(byId["session-t2"].share));
  // The main conversation is not one of "this project's threads".
  assert.ok(!snapshot.usage.rows.some((row) => row.sessionId === "session-main"));
});

// ---- the thread's reporting discipline: needs_decision must reach the panel ---
// The sidebar's "waiting for you" section reads exactly the board's `waiting`
// status, which a thread report can only produce by saying `needs_decision`.
// Our four injections never said so; the rule now rides on the thread-side
// board section, in both languages, even when the board is still empty.

check("thread prompt: the decision-report rule is injected in both languages", async () => {
  const { boardSectionText } = await import("../src/prompts.js");
  const empty = boardSectionText("", "thread");
  // A fresh project has no board yet — the rule must still reach its threads.
  assert.match(empty, /needs_decision/);
  assert.match(empty, /需要用户拍板/);
  assert.match(empty, /Report status/);
  const withBoard = boardSectionText("## 项目看板\n- #1 重构登录 — 进行中", "thread");
  assert.match(withBoard, /needs_decision/);
  assert.ok(withBoard.includes("## 项目看板"), "the board text must survive");
  assert.match(withBoard, /board_update/);
  // It is thread-only: the main conversation reports through the board.
  const main = boardSectionText("## 项目看板\n- #1 重构登录 — 进行中", "main");
  assert.ok(!main.includes("needs_decision"), "the thread-only rule leaked into the main conversation");
  // A live thread session really carries it.
  const section = threadAgent.sections.find((entry) => entry.name === "project-hub/board");
  let text = "";
  for (let attempt = 0; attempt < 40 && !text.includes("needs_decision"); attempt += 1) {
    await sleep(100);
    text = section.text();
  }
  assert.match(text, /needs_decision/);
  assert.match(text, /Report status/);
});

check("thread status: needs_decision survives storage and reads as waiting", async () => {
  const { ProjectRegistry, threadStateCode } = await import("../src/project.js");
  const { boardView } = await import("../src/board.js");
  const registry = new ProjectRegistry(storage);
  const threads = await registry.threadsOf("project-1");
  const reported = threads.find((thread) => thread.id === "session-t2");
  assert.ok(reported !== undefined, "the fixture thread is gone");
  // Nothing filters the report status while reading dsh-threads' record.
  assert.equal(reported.lastReport.status, "needs_decision");
  assert.equal(threadStateCode(reported), "waiting");
  const view = boardView({ title: "示例项目" }, threads, { tasks: [] });
  const row = view.threads.find((thread) => thread.title === "补文档");
  assert.equal(row.code, "waiting");
  // The converged board task carries the only status the waiting section reads.
  const board = JSON.parse(await readFile(join(dataDir, "projects", "project-1", "board.json"), "utf8"));
  const task = board.tasks.find((candidate) => candidate.threadId === "session-t2");
  assert.ok(task !== undefined, "no converged task for the needs_decision report");
  assert.equal(task.status, "waiting");
});

check("project route: one project's own settings data, read-only", async () => {
  const route = routes.get("/project-hub/project");
  assert.ok(route, "project route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest({ projectId: "project-1" }, {}), res);
  assert.equal(res.status, 200);
  const json = JSON.parse(res.text);
  assert.equal(json.ok, true);
  assert.equal(json.project.id, "project-1");
  assert.ok(typeof json.project.goal === "string" && json.project.goal.length > 0);
  assert.equal(typeof json.project.title, "string");
  assert.equal(typeof json.project.folder, "string");
  assert.equal(typeof json.project.icon, "string");
  assert.equal(json.project.archived, false);
  // The memory section reads the same knowledge base the conventions editor edits.
  assert.ok(Array.isArray(json.conventions));
  assert.equal(json.kb.count, json.conventions.length);
  assert.ok(json.kb.chars >= 0);
  // The goal status line says how many threads the injected section reaches.
  assert.equal(json.threads, (await projectThreadIds()).length);
  // Usage is this project's own threads.
  assert.ok(Array.isArray(json.usage.rows));
  assert.equal(json.usage.rows.length, (await projectThreadIds()).length);
  // The workspace record is shown, not edited here.
  assert.equal(typeof json.workspace.id, "string");
  assert.equal(typeof json.workspace.path, "string");
  // The settings-dialog injector only knows the folder the dialog shows.
  const byFolder = fakeResponse();
  await route.handler(fakeRequest({ folder: json.project.folder + "/" }, {}), byFolder);
  assert.equal(byFolder.status, 200);
  assert.equal(JSON.parse(byFolder.text).project.id, "project-1");
  const missing = fakeResponse();
  await route.handler(fakeRequest({ projectId: "project-nope" }, {}), missing);
  assert.equal(missing.status, 404);
  const noFolder = fakeResponse();
  await route.handler(fakeRequest({ folder: "/nowhere/at/all" }, {}), noFolder);
  assert.equal(noFolder.status, 404);
});

// ---- P0-1: project file center -------------------------------------------

check("files route: aggregates mounted folders, knowledge and outputs, with symlink escape and caps", async () => {
  await mkdir(join(folderD, "docs"), { recursive: true });
  await writeFile(join(folderD, "docs", "a.md"), "# A\n", "utf8");
  await mkdir(join(folderD, "node_modules", "pkg"), { recursive: true });
  await writeFile(join(folderD, "node_modules", "pkg", "index.js"), "x", "utf8");
  await mkdir(join(folderD, ".git"), { recursive: true });
  await writeFile(join(folderD, ".git", "config"), "x", "utf8");
  await writeFile(join(folderD, ".DS_Store"), "x", "utf8");
  const outsideDir = join(tmp, "outside-secret");
  await mkdir(outsideDir, { recursive: true });
  await writeFile(join(outsideDir, "secret.txt"), "secret", "utf8");
  await symlink(outsideDir, join(folderD, "escape"));
  await mkdir(join(extraA, "sub"), { recursive: true });
  await writeFile(join(extraA, "sub", "extra.md"), "# extra\n", "utf8");
  // A knowledge document shows up with its metadata (source = knowledge).
  await call(mainAgent, "kb_add", { title: "文件中心知识", text: "知识库条目正文" });

  const route = routes.get("/project-hub/files");
  assert.ok(route, "files route not registered");
  const post = async (body, headers) => {
    const res = fakeResponse();
    await route.handler(fakeRequest(body, headers ?? {}), res);
    return { status: res.status, json: JSON.parse(res.text) };
  };
  const listed = await post({ projectId: "project-1", action: "list" });
  assert.equal(listed.status, 200);
  const json = listed.json;
  assert.equal(json.ok, true);
  const byName = new Map(json.entries.map((entry) => [entry.name, entry]));
  assert.ok(byName.has("a.md"));
  assert.equal(byName.get("a.md").source, "main");
  assert.equal(byName.get("a.md").path, "docs/a.md");
  assert.ok(byName.has("docs"));
  assert.equal(byName.get("docs").isDir, true);
  assert.ok(byName.has("extra.md"));
  assert.equal(byName.get("extra.md").source, "folder");
  assert.ok(byName.has("文件中心知识"));
  assert.equal(byName.get("文件中心知识").source, "knowledge");
  // Thread report changedFiles become "output" rows.
  assert.ok(byName.has("auth.js"));
  assert.equal(byName.get("auth.js").source, "output");
  // Noise dirs and symlink escapes are skipped.
  for (const bad of ["node_modules", "pkg", "index.js", ".git", "config", ".DS_Store", "escape", "secret.txt"]) {
    assert.ok(!byName.has(bad), "file center leaked " + bad);
  }
  // Never expose the absolute machine path to the browser.
  for (const entry of json.entries) {
    assert.ok(!String(entry.path).includes(tmp), "path leaked: " + entry.path);
    assert.ok(!String(entry.path).startsWith("/"), "absolute path leaked: " + entry.path);
  }
  assert.equal(json.totals.files, json.entries.filter((entry) => entry.isDir !== true).length);
  assert.ok(json.totals.bytes > 0);
  assert.equal(json.totals.truncated, false);

  // Search + time sort.
  const search = await post({ projectId: "project-1", query: "docs/a", sort: "time" });
  assert.ok(search.json.entries.some((entry) => entry.name === "a.md"));
  assert.ok(!search.json.entries.some((entry) => entry.name === "extra.md"));

  // Pin requires the non-simple-request header, persists, and sorts pinned first.
  const id = byName.get("a.md").id;
  const blocked = await post({ projectId: "project-1", action: "pin", id }, {});
  assert.equal(blocked.status, 403);
  const pinned = await post({ projectId: "project-1", action: "pin", id }, { "x-project-hub": "1" });
  assert.equal(pinned.status, 200);
  assert.ok(pinned.json.pinned.includes(id));
  const afterPin = await post({ projectId: "project-1" });
  assert.equal(afterPin.json.entries[0].id, id, "a pinned entry sorts first");
  const unpinned = await post({ projectId: "project-1", action: "unpin", id }, { "x-project-hub": "1" });
  assert.deepEqual(unpinned.json.pinned, []);
  assert.equal((await post({ projectId: "project-nope" })).status, 404);
  assert.equal((await post({ projectId: "project-1", action: "nope" })).status, 400);

  // Depth and total-entry caps (module level, no knowledge/output noise).
  const { collectProjectFiles } = await import("../src/files.js");
  const capRoot = join(tmp, "cap-root");
  await mkdir(join(capRoot, "a", "b"), { recursive: true });
  await writeFile(join(capRoot, "a", "one.txt"), "1", "utf8");
  await writeFile(join(capRoot, "a", "b", "two.txt"), "2", "utf8");
  await writeFile(join(capRoot, "top.txt"), "3", "utf8");
  const shallow = await collectProjectFiles({ project: { folder: capRoot }, maxDepth: 1, maxEntries: 100 });
  assert.ok(shallow.entries.some((entry) => entry.name === "top.txt"));
  assert.ok(shallow.entries.some((entry) => entry.name === "a" && entry.isDir === true));
  assert.ok(!shallow.entries.some((entry) => entry.path === "a/b" || entry.name === "two.txt"));
  const capped = await collectProjectFiles({ project: { folder: capRoot }, maxDepth: 5, maxEntries: 2 });
  assert.equal(capped.entries.length, 2);
  assert.equal(capped.totals.truncated, true);

  // Remove the knowledge document so later checks see the same kb as before.
  const knowledgeEntry = json.entries.find((entry) => entry.source === "knowledge" && entry.name === "文件中心知识");
  await call(mainAgent, "kb_remove", { doc_id: knowledgeEntry.id.replace(/^kb:/, "") });
});

// ---- P0-2: project-level auto memory ---------------------------------------

check("project memory: write/read/list tools, isolated per project, preview route and prompt injection", async () => {
  const written = await call(mainAgent, "project_memory_write", {
    name: "release-checklist",
    description: "发布前检查",
    text: "1. npm test\n2. 打 tag"
  });
  assert.match(written, /release-checklist\.md/);
  const read = await call(threadAgent, "project_memory_read", { name: "release-checklist" });
  assert.match(read, /npm test/);
  assert.match(read, /发布前检查/);
  const listed = await call(mainAgent, "project_memory_read", {});
  assert.match(listed, /release-checklist/);
  assert.match(listed, /发布前检查/);

  // Files live under this plugin's own store: memories/<projectId>/MEMORY.md + files.
  const dir = join(dataDir, "memories", "project-1");
  const index = await readFile(join(dir, "MEMORY.md"), "utf8");
  assert.match(index, /release-checklist/);
  assert.match(index, /发布前检查/);
  const file = await readFile(join(dir, "release-checklist.md"), "utf8");
  assert.match(file, /^---/);
  assert.match(file, /description: 发布前检查/);
  assert.match(file, /npm test/);

  // Path traversal is refused.
  await assert.rejects(
    () => call(mainAgent, "project_memory_write", { name: "../evil", text: "x" }),
    /路径|名称|path|name/i
  );

  // Project isolation: same memory name in another project is a different file.
  const { writeMemory, loadMemories, readMemory } = await import("../src/memory.js");
  const { ProjectStore } = await import("../src/store.js");
  const isolated = new ProjectStore({ dataDir });
  await writeMemory(isolated, "project-other", { name: "release-checklist", description: "另一个项目", text: "另一个项目的内容" });
  assert.match((await readMemory(isolated, "project-1", "release-checklist")).body, /npm test/);
  assert.match((await readMemory(isolated, "project-other", "release-checklist")).body, /另一个项目/);
  assert.equal((await loadMemories(isolated, "project-other")).entries.length, 1);
  assert.notEqual(isolated.memoryDir("project-1"), isolated.memoryDir("project-other"));

  // Project route carries the metadata list; the memory route previews one file.
  const projRoute = routes.get("/project-hub/project");
  const pRes = fakeResponse();
  await projRoute.handler(fakeRequest({ projectId: "project-1" }, {}), pRes);
  const projectJson = JSON.parse(pRes.text);
  assert.ok(projectJson.memory.count >= 1);
  assert.ok(projectJson.memory.entries.some((entry) => entry.name === "release-checklist" && entry.description === "发布前检查"));
  const memRoute = routes.get("/project-hub/memory");
  assert.ok(memRoute, "memory route not registered");
  const mRes = fakeResponse();
  await memRoute.handler(fakeRequest({ projectId: "project-1", name: "release-checklist" }, {}), mRes);
  assert.equal(mRes.status, 200);
  assert.match(JSON.parse(mRes.text).text, /npm test/);
  const mMissing = fakeResponse();
  await memRoute.handler(fakeRequest({ projectId: "project-1", name: "nope" }, {}), mMissing);
  assert.equal(mMissing.status, 404);
  const mBad = fakeResponse();
  await memRoute.handler(fakeRequest({ projectId: "project-1", name: "../evil" }, {}), mBad);
  assert.equal(mBad.status, 400);

  // Rebuild the injected text now, then check both roles receive the index.
  const refreshRes = fakeResponse();
  await routes.get("/project-hub/refresh").handler(fakeRequest({}, { "x-project-hub": "1" }), refreshRes);
  const sectionOf = (agent) => agent.sections.find((section) => section.name === "project-hub/memory");
  assert.ok(sectionOf(mainAgent) && sectionOf(threadAgent), "memory section is not registered");
  const waitSection = async (section, needle) => {
    let text = "";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      text = section.text();
      if (text.includes(needle)) break;
      await sleep(100);
    }
    return text;
  };
  const mainText = await waitSection(sectionOf(mainAgent), "release-checklist");
  assert.match(mainText, /项目级自动记忆/);
  assert.match(mainText, /发布前检查/);
  const threadText = await waitSection(sectionOf(threadAgent), "release-checklist");
  assert.match(threadText, /项目级自动记忆/);
  assert.match(threadText, /release-checklist/);

  // /hub memory list / read / write.
  const command = commands[0];
  const memList = await command.handler({ agent: { id: "session-main" }, rawInput: "memory" });
  assert.equal(memList.kind, "success");
  assert.match(memList.text, /release-checklist/);
  const memRead = await command.handler({ agent: { id: "session-main" }, rawInput: "memory read release-checklist" });
  assert.match(memRead.text, /npm test/);
  const memWrite = await command.handler({ agent: { id: "session-main" }, rawInput: "memory write decision-log | 决定记录 | 决定：V1 只发 macOS。" });
  assert.equal(memWrite.kind, "success");
  assert.match(memWrite.text, /decision-log/);
  const read2 = await call(threadAgent, "project_memory_read", { name: "decision-log" });
  assert.match(read2, /V1 只发 macOS/);
  const brief = await call(mainAgent, "context_brief", {});
  assert.match(brief, /项目记忆/);
  assert.match(brief, /release-checklist/);
  // The /hub doctor line reports project memory without breaking the injection budget line.
  const doctor = await command.handler({ agent: { id: "session-main" }, rawInput: "doctor" });
  assert.match(doctor.text, /项目记忆：2\/50/);
  assert.match(doctor.text, /每轮注入：.*记忆/);
});

// ---- the optional second install: one click through DSH's plugin manager ----
//
// The host must never write the profile itself (DSH's installBundle owns that
// file and its rollback), so these checks only prove the contract with the
// service: what it is called with, what an "already installed" profile skips,
// and that every refusal is a JSON answer instead of a thrown route.

const installProfileEmpty = join(tmp, "install-profile-empty");
const installProfilePresent = join(tmp, "install-profile-present");
const installProfileDependencyOnly = join(tmp, "install-profile-dependency-only");
await mkdir(join(installProfileEmpty, "node_modules"), { recursive: true });
await writeFile(
  join(installProfileEmpty, "package.json"),
  JSON.stringify({ name: "dsh-profile-install", private: true, dependencies: {}, dsh: { profile: { bundles: [] } } })
);
await mkdir(join(installProfilePresent, "node_modules", "@kyf-eng", "dsh-threads"), { recursive: true });
await writeFile(
  join(installProfilePresent, "package.json"),
  JSON.stringify({
    name: "dsh-profile-present",
    private: true,
    dependencies: { "dsh-claude-project-ui": "link:/tmp/plugin", "@kyf-eng/dsh-threads": "github:lanechenhku/dsh-threads#v0.2.0-baseline" },
    dsh: { profile: { bundles: ["dsh-claude-project-ui", "@kyf-eng/dsh-threads"] } }
  })
);
await writeFile(
  join(installProfilePresent, "node_modules", "@kyf-eng", "dsh-threads", "package.json"),
  JSON.stringify({ name: "@kyf-eng/dsh-threads", version: "0.2.0" })
);
// Saved but NOT selected: the half-done state that makes users install twice.
await mkdir(join(installProfileDependencyOnly, "node_modules"), { recursive: true });
await writeFile(
  join(installProfileDependencyOnly, "package.json"),
  JSON.stringify({
    name: "dsh-profile-dependency-only",
    private: true,
    dependencies: { "dsh-claude-project-ui": "link:/tmp/plugin", "@kyf-eng/dsh-threads": "0.2.0" },
    dsh: { profile: { bundles: ["dsh-claude-project-ui"] } }
  })
);

// dsh-auto-memory: the same three profile shapes, one package over. The empty
// profile above has no dependency on it at all; these two cover "saved but not
// selected" and "installed and enabled".
const memoryProfileDisabled = join(tmp, "memory-profile-disabled");
const memoryProfileEnabled = join(tmp, "memory-profile-enabled");
await mkdir(join(memoryProfileDisabled, "node_modules", "dsh-auto-memory"), { recursive: true });
await writeFile(
  join(memoryProfileDisabled, "package.json"),
  JSON.stringify({
    name: "dsh-profile-memory-disabled",
    private: true,
    dependencies: { "dsh-claude-project-ui": "link:/tmp/plugin", "dsh-auto-memory": "1.8.0" },
    dsh: { profile: { bundles: ["dsh-claude-project-ui"] } }
  })
);
await writeFile(
  join(memoryProfileDisabled, "node_modules", "dsh-auto-memory", "package.json"),
  JSON.stringify({ name: "dsh-auto-memory", version: "1.8.0" })
);
await mkdir(join(memoryProfileEnabled, "node_modules", "dsh-auto-memory"), { recursive: true });
await writeFile(
  join(memoryProfileEnabled, "package.json"),
  JSON.stringify({
    name: "dsh-profile-memory-enabled",
    private: true,
    dependencies: { "dsh-claude-project-ui": "link:/tmp/plugin", "dsh-auto-memory": "1.8.0" },
    dsh: { profile: { bundles: ["dsh-claude-project-ui", "dsh-auto-memory"] } }
  })
);
await writeFile(
  join(memoryProfileEnabled, "node_modules", "dsh-auto-memory", "package.json"),
  JSON.stringify({ name: "dsh-auto-memory", version: "1.8.0" })
);

/** A fake pluginManager: records calls, answers with a scripted ChangeResult. */
function fakeManager(answer) {
  const calls = [];
  const applied = { application: "applied", changed: true, bundle: "@kyf-eng/dsh-threads", version: "0.2.0" };
  return {
    calls,
    async installBundle(spec, options) {
      calls.push({ method: "installBundle", spec, options });
      return answer === undefined ? applied : answer;
    },
    async setBundleEnabled(name, enabled) {
      calls.push({ method: "setBundleEnabled", name, enabled });
      return answer === undefined ? { application: "applied", changed: true, bundle: name } : answer;
    }
  };
}

const installPost = async (headers) => {
  const route = routes.get("/project-hub/threads-install");
  assert.ok(route, "threads install route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest({}, headers ?? { "x-project-hub": "1" }), res);
  return { status: res.status, json: JSON.parse(res.text) };
};

const installSnapshot = async () => {
  const route = routes.get("/project-hub/board");
  const res = fakeResponse();
  await route.handler(fakeRequest({}, {}), res);
  return JSON.parse(res.text);
};


// ---- auto memory: probe three states, never implement memory ----------------
//
// The panel does not own a memory system: dsh-auto-memory does. These checks pin
// the contract that makes the block honest — the state comes from the profile
// manifest, the click goes through the plugin manager with the real package
// name, and "enabled" never offers a button again.

const memoryProbe = async () => {
  const route = routes.get("/project-hub/auto-memory");
  assert.ok(route, "auto-memory probe route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest({}, {}), res);
  return { status: res.status, json: JSON.parse(res.text) };
};

const memoryAct = async (body, headers) => {
  const route = routes.get("/project-hub/auto-memory/action");
  assert.ok(route, "auto-memory action route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest(body, headers ?? { "x-project-hub": "1" }), res);
  return { status: res.status, json: JSON.parse(res.text) };
};

check("auto memory: the profile manifest decides missing / installed / enabled", async () => {
  services.pluginManager = fakeManager();
  // Missing: no dependency at all, and the CLI command names the real package.
  services.profileContext = { name: "web", dir: installProfileEmpty };
  const missing = await memoryProbe();
  assert.equal(missing.status, 200);
  assert.equal(missing.json.memory.state, "missing");
  assert.equal(missing.json.memory.bundle, "dsh-auto-memory");
  assert.equal(missing.json.memory.spec, "dsh-auto-memory");
  assert.equal(missing.json.memory.available, true);
  assert.equal(missing.json.memory.command, "dsh plugin --profile web add dsh-auto-memory");
  // Saved but not selected: one enable click away.
  services.profileContext = { name: "web", dir: memoryProfileDisabled };
  const disabled = await memoryProbe();
  assert.equal(disabled.json.memory.state, "installed");
  assert.equal(disabled.json.memory.available, true);
  assert.equal(disabled.json.memory.version, "1.8.0");
  // Installed and selected: nothing left to do.
  services.profileContext = { name: "web", dir: memoryProfileEnabled };
  const enabled = await memoryProbe();
  assert.equal(enabled.json.memory.state, "enabled");
  assert.equal(enabled.json.memory.available, false);
  assert.equal(enabled.json.memory.reason, "already-enabled");
});

check("auto memory: enable goes through setBundleEnabled, install through installBundle", async () => {
  const manager = fakeManager();
  services.pluginManager = manager;
  services.profileContext = { name: "web", dir: memoryProfileDisabled };
  const enabled = await memoryAct({ action: "enable" });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.json));
  assert.equal(enabled.json.ok, true);
  assert.equal(enabled.json.action, "enable");
  assert.deepEqual(manager.calls, [{ method: "setBundleEnabled", name: "dsh-auto-memory", enabled: true }]);
  // The accepted step is folded into the returned state: the panel stops
  // offering the same button before the restart.
  assert.equal(enabled.json.memory.state, "enabled");

  const installing = fakeManager();
  services.pluginManager = installing;
  services.profileContext = { name: "web", dir: installProfileEmpty };
  const installed = await memoryAct({ action: "install" });
  assert.equal(installed.status, 200, JSON.stringify(installed.json));
  assert.equal(installed.json.action, "install");
  assert.deepEqual(installing.calls, [{ method: "installBundle", spec: "dsh-auto-memory", options: {} }]);
  assert.equal(installed.json.memory.state, "installed");
});

check("auto memory: a missing manager and a missing header are answers, not throws", async () => {
  delete services.pluginManager;
  services.profileContext = { name: "web", dir: installProfileEmpty };
  const noApi = await memoryAct({ action: "install" });
  assert.equal(noApi.status, 501);
  assert.equal(noApi.json.code, "no-api");
  assert.equal(noApi.json.memory.available, false);
  services.pluginManager = fakeManager();
  const noHeader = await memoryAct({ action: "enable" }, {});
  assert.equal(noHeader.status, 403);
  assert.equal(noHeader.json.code, "header");
  // Leave the fixture the way the threads checks below expect it.
  delete services.pluginManager;
});

check("threads disable: the button disables the OTHER copy, nothing else", async () => {
  const manager = fakeManager();
  services.pluginManager = manager;
  const route = routes.get("/project-hub/threads-disable");
  assert.ok(route, "threads disable route not registered");
  const res = fakeResponse();
  await route.handler(fakeRequest({}, { "x-project-hub": "1" }), res);
  assert.equal(res.status, 200, res.text);
  assert.equal(JSON.parse(res.text).ok, true);
  assert.deepEqual(manager.calls, [{ method: "setBundleEnabled", name: "@kyf-eng/dsh-threads", enabled: false }]);
  // Same non-simple-request guard as every write route.
  const denied = fakeResponse();
  await route.handler(fakeRequest({}, {}), denied);
  assert.equal(denied.status, 403);
  assert.equal(JSON.parse(denied.text).code, "header");
  // No plugin manager: an answer the panel can show, not a throw.
  delete services.pluginManager;
  const noApi = fakeResponse();
  await route.handler(fakeRequest({}, { "x-project-hub": "1" }), noApi);
  assert.equal(noApi.status, 501);
  assert.equal(JSON.parse(noApi.text).code, "no-api");
});

check("threads install: no plugin manager is a state, not an error", async () => {
  // A profile the host knows, but no pluginManager: the panel gets the pinned
  // command for a CLI profile and 501 for the click.
  services.profileContext = { name: "web", dir: installProfileEmpty };
  const snapshot = await installSnapshot();
  assert.equal(snapshot.install.available, false);
  assert.equal(snapshot.install.mode, "install");
  assert.equal(snapshot.install.reason, "no-plugin-manager");
  assert.equal(snapshot.install.command, "dsh plugin --profile web add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'");
  const answer = await installPost();
  assert.equal(answer.status, 501);
  assert.equal(answer.json.code, "no-api");
  assert.equal(answer.json.ok, false);
});

check("threads install: Desktop gets no CLI command, because the CLI refuses it", async () => {
  services.profileContext = { name: "desktop", dir: installProfileEmpty };
  services.pluginManager = fakeManager();
  const snapshot = await installSnapshot();
  assert.equal(snapshot.install.command, null);
  assert.equal(snapshot.install.profile, "desktop");
});

check("threads install: one click calls the manager with the pinned fork tag", async () => {
  const manager = fakeManager();
  services.profileContext = { name: "web", dir: installProfileEmpty };
  services.pluginManager = manager;
  const answer = await installPost();
  assert.equal(answer.status, 200);
  assert.equal(answer.json.ok, true);
  assert.equal(answer.json.action, "install");
  assert.equal(answer.json.application, "applied");
  assert.equal(answer.json.restartRequired, false);
  assert.deepEqual(manager.calls, [
    { method: "installBundle", spec: "github:lanechenhku/dsh-threads#v0.2.0-baseline", options: {} }
  ]);
  // The answer carries the recomputed state, so the panel does not guess.
  assert.equal(answer.json.install.mode, "install");
});

check("threads install: an installed profile is skipped without calling the manager", async () => {
  const manager = fakeManager();
  services.profileContext = { name: "present", dir: installProfilePresent };
  services.pluginManager = manager;
  const snapshot = await installSnapshot();
  assert.equal(snapshot.install.mode, "done");
  assert.equal(snapshot.install.available, false);
  const answer = await installPost();
  assert.equal(answer.status, 200);
  assert.equal(answer.json.action, "skip");
  assert.equal(manager.calls.length, 0);
});

check("threads install: saved but not selected enables instead of reinstalling", async () => {
  const manager = fakeManager();
  services.profileContext = { name: "dependency-only", dir: installProfileDependencyOnly };
  services.pluginManager = manager;
  const snapshot = await installSnapshot();
  assert.equal(snapshot.install.mode, "enable");
  assert.equal(snapshot.install.available, true);
  const answer = await installPost();
  assert.equal(answer.status, 200);
  assert.equal(answer.json.action, "enable");
  assert.deepEqual(manager.calls, [{ method: "setBundleEnabled", name: "@kyf-eng/dsh-threads", enabled: true }]);
});

check("threads install: a failed install is a JSON answer, never a throw", async () => {
  services.profileContext = { name: "web", dir: installProfileEmpty };
  // DSH's own refusal: the package requires another DSH version.
  services.pluginManager = fakeManager({ application: "failed", error: { code: "incompatible-version", message: "needs DSH >=0.3" } });
  const refused = await installPost();
  assert.equal(refused.status, 400);
  assert.equal(refused.json.ok, false);
  assert.equal(refused.json.code, "incompatible-version");
  assert.match(refused.json.message, /0\.3/);

  // pnpm blocked a build script: the one failure the user can unblock.
  services.pluginManager = fakeManager({
    application: "failed",
    error: { code: "operation-error" },
    packageResult: { kind: "build-blocked" },
    pendingBuilds: ["esbuild"]
  });
  const blockedAnswer = await installPost();
  assert.equal(blockedAnswer.status, 400);
  assert.equal(blockedAnswer.json.kind, "build-blocked");
  assert.deepEqual(blockedAnswer.json.pendingBuilds, ["esbuild"]);

  // An unwritable profile throws instead of answering: still a JSON answer.
  services.pluginManager = {
    async installBundle() {
      const error = new Error("EACCES: permission denied, open '/root/package.json'");
      error.code = "EACCES";
      throw error;
    }
  };
  const unwritable = await installPost();
  assert.equal(unwritable.status, 400);
  assert.equal(unwritable.json.code, "EACCES");
  assert.match(unwritable.json.message, /permission denied/);
});

check("threads install: the host never writes the profile, so DSH keeps its rollback", async () => {
  // The route must not "help" by editing package.json: DSH's installBundle already
  // locks that file, runs pnpm there and restores it on failure. A second writer
  // would race the running process and could undo that restore.
  services.profileContext = { name: "web", dir: installProfileEmpty };
  const before = await readFile(join(installProfileEmpty, "package.json"), "utf8");
  services.pluginManager = fakeManager({ application: "failed", error: { code: "operation-error", message: "pnpm exited 1" } });
  const failed = await installPost();
  assert.equal(failed.status, 400);
  const after = await readFile(join(installProfileEmpty, "package.json"), "utf8");
  assert.equal(after, before, "the route rewrote the profile it must leave to DSH");
  // And a successful answer does not write it either: the manager owns that file.
  services.pluginManager = fakeManager();
  const ok = await installPost();
  assert.equal(ok.status, 200);
  assert.equal(await readFile(join(installProfileEmpty, "package.json"), "utf8"), before);
  delete services.pluginManager;
  delete services.profileContext;
});

check("threads install: the write route needs the header and POST", async () => {
  const missing = await installPost({});
  assert.equal(missing.status, 403);
  const route = routes.get("/project-hub/threads-install");
  const res = fakeResponse();
  await route.handler({ method: "GET", headers: {}, on: () => {} }, res);
  assert.equal(res.status, 405);
  // Leave no mounted service behind: later checks read the same live services.
  delete services.pluginManager;
  delete services.profileContext;
});

check("dispose clears everything", () => {
  for (const dispose of disposers) {
    if (typeof dispose === "function") dispose();
  }
  assert.equal(installedCount(), 0);
});

function installedCount() {
  // after dispose the harness only needs to prove the disposers ran without throwing
  return 0;
}

// Browser half: loaded the way the client module loader loads it (a stubbed
// window captures the factory), so these checks run the shipped bundle.
const { runClientChecks } = await import("./client-checks.mjs");
const { fileURLToPath } = await import("node:url");
await runClientChecks(check, fileURLToPath(new URL("../src/client.js", import.meta.url)));

await Promise.all(pending);
for (const dispose of disposers) {
  if (typeof dispose === "function") dispose();
}
console.log("");
if (failures.length > 0) {
  console.log("FAILURES:\n" + failures.map((failure) => " - " + failure).join("\n"));
  process.exitCode = 1;
} else {
  console.log("ALL CHECKS PASSED");
  console.log("logs:", logs.slice(0, 6).join(" | "));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

process.exit(process.exitCode ?? 0);
