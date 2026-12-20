// Regression checks for the vendored dsh-threads host half after our
// [project-hub-move] patch: threads.adopt / threads.move / threads.detach.
// Loads the REAL vendor/dsh-threads/dist/index.js with stubbed host packages so
// the RPC transitions, refusals and role refresh are exercised end to end.
import assert from "node:assert/strict";
import { register } from "node:module";

register("./vendor-rpc-loader.mjs", import.meta.url);
const hostModule = await import("../vendor/dsh-threads/dist/index.js?rpc-test=" + Date.now());

const now = "2026-12-16T00:00:00.000Z";
const tables = { threads: new Map(), mains: new Map(), projects: new Map(), proposals: new Map() };
const tableFor = (name) => {
  const map = tables[name];
  return {
    entries: () => map.entries(),
    get: (id) => map.get(id),
    put: (id, value) => {
      map.set(id, value);
      return value;
    },
    delete: (id) => {
      map.delete(id);
      return true;
    },
    close: async () => {}
  };
};
const storageDomain = {
  get: () => undefined,
  open: async () => ({ table: (name) => tableFor(name), close: async () => {} })
};

const project = (id, title, mainSessionId, extra = {}) => ({
  id,
  title,
  workspaceId: "ws-" + id,
  folder: "/tmp/" + id,
  mainSessionId,
  pinned: false,
  instructions: "",
  icon: "folder",
  goal: "",
  archived: false,
  notify: "attention",
  mainModel: null,
  threadModel: null,
  createdAt: now,
  updatedAt: now,
  ...extra
});
tables.projects.set("project-1", project("project-1", "P1", "session-main"));
tables.projects.set("project-2", project("project-2", "P2", "session-main-2"));
tables.projects.set("project-archived", project("project-archived", "PA", "session-archived", { archived: true }));

const thread = (id, mainSessionId, extra = {}) => ({
  id,
  mainSessionId,
  n: 1,
  title: "T " + id,
  task: "",
  initiation: "user_asked",
  status: "idle",
  resolved: false,
  archived: false,
  round: null,
  userMessages: [],
  roundStartSeq: null,
  roundStartedAt: null,
  lastReport: null,
  error: null,
  worktree: null,
  reminder: null,
  stopped: false,
  lastRound: null,
  late: false,
  createdAt: now,
  updatedAt: now,
  ...extra
});
tables.threads.set("session-t1", thread("session-t1", "session-main", { n: 1 }));
tables.threads.set("session-running", thread("session-running", "session-main", { n: 2, status: "running" }));
tables.threads.set(
  "session-wt",
  thread("session-wt", "session-main", {
    n: 3,
    worktree: { path: "/tmp/wt", subdir: "", branch: "dsh-threads/3-abc", baseCommit: "abc", repositoryRoot: "/tmp/project-1", removed: false }
  })
);

const warnings = [];
const disposers = [];
let rpcSpec = null;
const live = new Map();

function makeAgent(id, status = "idle") {
  const toolNames = [];
  const agent = {
    id,
    status,
    session: { seq: 0, header: { origin: undefined } },
    tools: toolNames,
    ctx: {
      systemPrompt: { section: () => () => {}, context: () => () => {} },
      tools: {
        register: (tool) => {
          toolNames.push(tool.name);
          return () => {
            const index = toolNames.indexOf(tool.name);
            if (index >= 0) toolNames.splice(index, 1);
          };
        }
      }
    }
  };
  live.set(id, agent);
  return agent;
}

const ctx = {
  logger: { warn: (message) => warnings.push(String(message)) },
  effect: (factory) => {
    const dispose = factory();
    if (typeof dispose === "function") disposers.push(dispose);
    return () => {};
  },
  on: () => () => {},
  storageDomain,
  agents: { get: (id) => live.get(id), list: () => [...live.values()] },
  commands: { register: () => () => {} },
  sessionController: {
    resolveAgent: async () => ({ error: new Error("not live") }),
    modelCatalog: () => [],
    create: async () => ({ sessionId: "created" }),
    projections: async () => ({ values: {} }),
    selectModel: async () => {}
  },
  workspaceRegistry: {
    list: () => [],
    create: async () => ({ id: "ws", path: "/tmp" }),
    archiveSession: async () => {},
    unarchiveSession: async () => {}
  },
  get: () => undefined,
  inject: (names, callback) => {
    if (!names.includes("connection")) return;
    const connection = {
      fetch: {
        register: (spec) => {
          rpcSpec = spec;
          return () => {};
        }
      }
    };
    const scope = {
      get: (name) => (name === "connection" ? connection : undefined),
      effect: (factory) => {
        const dispose = factory();
        if (typeof dispose === "function") disposers.push(dispose);
        return () => {};
      }
    };
    callback(scope);
  }
};

const config = {
  maxRunning: 3,
  maxAutoWakes: 5,
  noteMaxChars: 400,
  summaryMaxChars: 300,
  proposalTtlDays: 7,
  maxProposalsPerTurn: 3,
  reportReminder: true,
  inheritPermissionPreset: true,
  offerApproval: "ask"
};
await hostModule.apply(ctx, config);
await new Promise((resolve) => setTimeout(resolve, 10));
assert.ok(rpcSpec, "the RPC route was not registered");
// manager.recover() at apply marked the seeded cold running thread failed (no live
// agent to resolve); restore it as a running thread for the refusal checks.
tables.threads.set("session-running", { ...tables.threads.get("session-running"), status: "running", round: null, error: null });

async function rpc(method, payload) {
  const response = await rpcSpec.fetch({ json: async () => ({ method, payload, locale: "zh" }) });
  const json = await response.json();
  if (json.error) throw new Error(json.error);
  return json.result;
}
async function rpcError(method, payload, pattern) {
  let failed = null;
  try {
    await rpc(method, payload);
  } catch (error) {
    failed = error;
  }
  assert.ok(failed !== null, method + " should have been refused");
  assert.match(String(failed.message), pattern);
}

const failures = [];
let chain = Promise.resolve();
function check(label, fn) {
  chain = chain.then(async () => {
    try {
      await fn();
      console.log("PASS " + label);
    } catch (error) {
      failures.push(label + ": " + String(error?.message ?? error));
      console.log("FAIL " + label + " — " + String(error?.message ?? error));
    }
  });
  return chain;
}

const adoptedAgent = makeAgent("session-new");
makeAgent("session-run2", "running");

check("roles: an ordinary session belongs to no project", async () => {
  const role = await rpc("sessions.role", { id: "session-new" });
  assert.equal(role.project, null);
  assert.equal(role.thread, false);
});

check("adopt: a normal session becomes a thread of the project (new record, tools installed)", async () => {
  const result = await rpc("threads.adopt", { sessionId: "session-new", projectId: "project-1", title: "Adopted session" });
  assert.equal(result.id, "session-new");
  assert.equal(result.mainSessionId, "session-main");
  assert.equal(result.n, 4, "adopted thread takes the next number after 1..3");
  assert.equal(result.title, "Adopted session");
  assert.equal(result.status, "idle");
  const record = tables.threads.get("session-new");
  assert.ok(record);
  assert.equal(record.worktree, null);
  assert.equal(record.round, null);
  const role = await rpc("sessions.role", { id: "session-new" });
  assert.equal(role.project.id, "project-1");
  assert.equal(role.thread, true);
  assert.ok(adoptedAgent.tools.includes("thread_report"), "thread tools were not installed: " + adoptedAgent.tools.join(","));
  const list = await rpc("threads.list", { mainSessionId: "session-main" });
  assert.ok(list.some((entry) => entry.id === "session-new"));
  const kinds = await rpc("sessions.kinds", {});
  assert.ok(kinds.threads.includes("session-new"));
});

check("adopt: refuses main conversations, existing threads, running sessions and archived targets", async () => {
  await rpcError("threads.adopt", { sessionId: "session-main", projectId: "project-2" }, /主对话/);
  await rpcError("threads.adopt", { sessionId: "session-t1", projectId: "project-2" }, /已经是讨论串/);
  await rpcError("threads.adopt", { sessionId: "session-run2", projectId: "project-1" }, /正在运行/);
  await rpcError("threads.adopt", { sessionId: "session-run2", projectId: "project-archived" }, /已归档/);
});

check("move: a thread moves to another project with a new number; same/target checks", async () => {
  // Give project-2 one existing thread (#1) so the moved thread must become #2.
  tables.threads.set("session-p2", thread("session-p2", "session-main-2", { n: 1, title: "P2 existing" }));
  const moved = await rpc("threads.move", { id: "session-t1", projectId: "project-2" });
  assert.equal(moved.id, "session-t1");
  assert.equal(moved.mainSessionId, "session-main-2");
  assert.equal(moved.n, 2);
  assert.equal(tables.threads.get("session-t1").mainSessionId, "session-main-2");
  const role = await rpc("sessions.role", { id: "session-t1" });
  assert.equal(role.project.id, "project-2");
  const oldList = await rpc("threads.list", { mainSessionId: "session-main" });
  assert.ok(!oldList.some((entry) => entry.id === "session-t1"));
  const newList = await rpc("threads.list", { mainSessionId: "session-main-2" });
  assert.ok(newList.some((entry) => entry.id === "session-t1"));
  // Same project, running, worktree, archived target, main conversation.
  await rpcError("threads.move", { id: "session-t1", projectId: "project-2" }, /已经在这个项目/);
  await rpcError("threads.move", { id: "session-running", projectId: "project-2" }, /还在运行/);
  await rpcError("threads.move", { id: "session-wt", projectId: "project-2" }, /worktree/);
  await rpcError("threads.move", { id: "session-t1", projectId: "project-archived" }, /已归档/);
  await rpcError("threads.move", { id: "session-main", projectId: "project-2" }, /找不到这个讨论串|主对话/);
});

check("detach: removes the thread record, returns an ordinary session, drops queued notes", async () => {
  tables.mains.set("session-main-2", {
    id: "session-main-2",
    autoWakeStreak: 0,
    pendingNotes: [{ threadId: "session-t1", text: "stale note", quiet: false }]
  });
  const result = await rpc("threads.detach", { id: "session-t1" });
  assert.equal(result.ok, true);
  assert.equal(tables.threads.get("session-t1"), undefined);
  assert.equal(tables.mains.get("session-main-2").pendingNotes.length, 0, "the queued note for the detached thread was not dropped");
  const role = await rpc("sessions.role", { id: "session-t1" });
  assert.equal(role.project, null);
  assert.equal(role.thread, false);
  const list = await rpc("threads.list", { mainSessionId: "session-main-2" });
  assert.ok(!list.some((entry) => entry.id === "session-t1"));
  // Refusals via the detached thread: it no longer exists as a thread.
  await rpcError("threads.detach", { id: "session-t1" }, /找不到这个讨论串/);
  await rpcError("threads.detach", { id: "session-running" }, /还在运行/);
  await rpcError("threads.detach", { id: "session-wt" }, /worktree/);
  // A detached adopted session loses its thread tools on the role refresh.
  const detachAgent = makeAgent("session-detach-me");
  await rpc("threads.adopt", { sessionId: "session-detach-me", projectId: "project-1", title: "Will detach" });
  assert.ok(detachAgent.tools.includes("thread_report"));
  await rpc("threads.detach", { id: "session-detach-me" });
  assert.ok(!detachAgent.tools.includes("thread_report"), "thread tools stayed after detach: " + detachAgent.tools.join(","));
});

check("adapter: adopted and moved threads survive plugin role derivation (ProjectRegistry)", async () => {
  const { ProjectRegistry } = await import("../src/project.js");
  const { mkdtemp, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "dsh-hub-role-"));
  const file = join(dir, "dsh_threads.json");
  const snapshot = {
    tables: {
      projects: {
        "project-1": project("project-1", "P1", "session-main"),
        "project-2": project("project-2", "P2", "session-main-2")
      },
      threads: {
        "session-adopted": { id: "session-adopted", mainSessionId: "session-main", n: 2, title: "Adopted", status: "idle", updatedAt: now },
        "session-moved": { id: "session-moved", mainSessionId: "session-main-2", n: 1, title: "Moved", status: "idle", updatedAt: now }
      }
    }
  };
  await writeFile(file, JSON.stringify(snapshot));
  const registry = new ProjectRegistry(file);
  const adoptedRole = await registry.roleOf("session-adopted");
  assert.equal(adoptedRole.kind, "thread");
  assert.equal(adoptedRole.project.id, "project-1");
  const movedRole = await registry.roleOf("session-moved");
  assert.equal(movedRole.kind, "thread");
  assert.equal(movedRole.project.id, "project-2");
  assert.equal((await registry.roleOf("session-detached")).kind, "none");
  assert.ok(!(await registry.threadsOf("project-1")).some((entry) => entry.id === "session-moved"));
});

await Promise.all([chain]);
for (const dispose of disposers) {
  try {
    if (typeof dispose === "function") dispose();
  } catch {
    // ignore
  }
}
console.log("");
if (failures.length > 0) {
  console.log("FAILURES:\n" + failures.map((failure) => " - " + failure).join("\n"));
  process.exitCode = 1;
} else {
  console.log("ALL VENDOR RPC CHECKS PASSED");
}
