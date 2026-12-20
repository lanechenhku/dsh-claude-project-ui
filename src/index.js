import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveConfig } from "./config.js";
import { defaultThreadsStorage, projectActivity, ProjectRegistry } from "./project.js";
import { ProjectStore } from "./store.js";
import { createTools } from "./tools.js";
import { registerHubCommand } from "./command.js";
import {
  BOARD_CONTEXT,
  CONTEXT_ORDER,
  DIGEST_CONTEXT,
  DIGEST_ORDER,
  FOLDERS_ORDER,
  FOLDERS_SECTION,
  GOAL_ORDER,
  GOAL_SECTION,
  KB_SECTION,
  MEMORY_ORDER,
  MEMORY_SECTION,
  SECTION_ORDER,
  boardSectionText,
  digestSectionText,
  foldersSectionText,
  goalSectionText,
  kbSectionText,
  memorySectionText
} from "./prompts.js";
import { addFolder, grantFolders, loadFolders, loadFoldersSync, removeFolder } from "./folders.js";
import { defaultWorkspaceStorage, setMainFolder, setWorkspaceFolder } from "./mainfolder.js";
import { listWorkspaces, workspaceRows } from "./workspaces.js";
import { loadSettings, saveSettings } from "./settings.js";
import { kbChars, kbIndexText, loadKb, loadKbSync } from "./kb.js";
import { addConvention, conventionsOf, removeConvention } from "./conventions.js";
import { collectProjectFiles, filterProjectFiles, loadFilesState, setFilePinned } from "./files.js";
import { loadMemories, memoryIndexText, memoryIndexTextSync, readMemory } from "./memory.js";
import { usageSnapshot } from "./usage.js";
import { boardContextText, boardView, convergeThreads, loadBoard, loadBoardSync } from "./board.js";
import { digestText, eventsOf, loadNotes, loadNotesSync } from "./digest.js";
import { probeThreads, profileInstallState, readInstalledVersion, registrySignal, threadsCapability } from "./threads-probe.js";
import { installForOwner, installThreads, threadsInstallPlan } from "./threads-install.js";
import { AUTO_MEMORY_BUNDLE, AUTO_MEMORY_SPEC, autoMemoryAction, autoMemoryState } from "./auto-memory.js";
import {
  OWNER_UNKNOWN,
  OWNER_UPSTREAM,
  OWNER_VENDORED,
  VENDORED_THREADS_BUNDLE,
  VENDORED_THREADS_COMMIT,
  VENDORED_THREADS_CONFIG,
  VENDORED_THREADS_VERSION,
  loadVendoredThreads,
  profileDependencyState,
  vendorDecision
} from "./threads-vendor.js";

export const name = "dsh-claude-project-ui";
// webServer is declared because Cordis refuses `ctx.get("webServer")` / `ctx.webServer`
// unless the service is injected. Profiles without a web server (tui / headless) simply
// keep this plugin waiting, which is the same trade-off dsh-git-graph makes.
// storageDomain is declared for the same reason: switching a project's main folder has
// to write through the domain handle dsh-threads and DSH already opened, or their next
// write reverts the change (see src/mainfolder.js). It is a core DSH service.
export const inject = ["tools", "agents", "commands", "webServer", "storageDomain"];

// defineTool lives in the DSH host. Resolve it defensively so the module also
// loads outside the host (tests, tooling) instead of failing at import time.
let defineTool = (spec) => spec;
try {
  const mod = await import("@deepseek-ai/dsh-tools");
  if (typeof mod.defineTool === "function") defineTool = mod.defineTool;
} catch {
  // not running inside the host
}

// DSH 0.3.0-rc.4 removed the ./brand subpath of @deepseek-ai/dsh-commands. The
// root package still exports CommandDefinitionId, but it is a pure identity
// function (`return id`), so the command registers the plain string directly
// (same as the vendored dsh-threads host half). No host import is needed for a
// brand marker.

const REFRESH_MS = 10000;

/**
 * The reason a vendored dsh-threads mount failed, in the two fields the panel
 * shows. `already-open` means another owner holds the `dsh_threads` storage
 * domain — the one conflict that needs the user to disable the other copy.
 */
function describeMountError(error) {
  const message = String(error?.message ?? error);
  const code = typeof error?.code === "string" && error.code.length > 0 ? error.code : /already[-_ ]?open/i.test(message) ? "already-open" : "mount-failed";
  return { code, message, alreadyOpen: code === "already-open" || /already[-_ ]?open/i.test(message) };
}

// Startup breadcrumbs: DSH swallows plugin load errors, so write them to a file
// we can read after a restart instead of guessing why the plugin did not mount.
const LOAD_LOG = join(homedir(), ".dsh", "project-hub", "_load.log");

function breadcrumb(message) {
  try {
    mkdirSync(dirname(LOAD_LOG), { recursive: true });
    appendFileSync(LOAD_LOG, new Date().toISOString() + " " + message + "\n");
  } catch {
    // diagnostics must never break the plugin
  }
}

breadcrumb("module imported");

/**
 * Read an optional Cordis service without declaring it in `inject`: a profile
 * without the provider throws, and a missing service must never take the whole
 * plugin down (headless / tui profiles load this package too).
 */
function lookupService(scope, serviceName) {
  try {
    return typeof scope?.get === "function" ? scope.get(serviceName) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cordis mixes its plugin registry into every context as a plain property, so
 * this needs no `inject` entry and a host that does not expose it (tests, a
 * foreign runtime) simply yields `undefined` instead of keeping the plugin
 * pending.
 */
function lookupRegistry(scope) {
  try {
    return scope?.registry;
  } catch {
    return undefined;
  }
}

export async function apply(ctx, config) {
  breadcrumb("apply start");
  const resolved = resolveConfig(config);
  const registry = new ProjectRegistry(resolved.threadsStorage.trim().length > 0 ? resolved.threadsStorage : defaultThreadsStorage());
  const store = new ProjectStore(resolved);
  // Set once any session actually received a grant, so a service reachable
  // from a session scope but not from this plugin's scope still counts.
  let sandboxSeen = false;
  // The session-query service is asked for at runtime instead of being listed in
  // `inject`: a host without it (an older DSH, a stub) must still load this
  // plugin, and Cordis refuses ctx.get for a service the plugin did not inject.
  // The usage backfill reads cold sessions through this scope (src/usage.js).
  let sessionQueryScope = null;
  try {
    if (typeof ctx.inject === "function") {
      ctx.inject(["sessionQuery"], (scope) => {
        sessionQueryScope = scope;
      });
    }
  } catch (error) {
    warn("cannot ask for the session query service: " + String(error));
  }
  const runtime = {
    config: resolved,
    store,
    registry,
    // Surfaced to the panel so a host without the sandbox service says so
    // instead of showing folder chips that core tools cannot actually use.
    sandboxAvailable: () => sandboxSeen || lookupService(ctx, "sandboxPolicy") !== undefined,
    // The storage-domain facility (see src/mainfolder.js): a main-folder switch
    // must go through the domain handle dsh-threads and DSH already opened, or the
    // next write from either of them overwrites it. Absent => file fallback.
    storageDomain: () => lookupService(ctx, "storageDomain"),
    // dsh-threads is optional: the panel must be able to say "not installed"
    // instead of "no projects yet". Read lazily, on every snapshot, so a profile
    // that installs or disables it needs no reload of this plugin (src/threads-probe.js).
    threads: () =>
      probeThreads({
        storageDomain: lookupService(ctx, "storageDomain"),
        registry: lookupRegistry(ctx)
      }),
    // The DSH plugin manager (@deepseek-ai/dsh-plugin-manager): the service the in-app
    // plugin market and `dsh plugin add` both go through. Read lazily and never
    // injected — a host without it (headless, an older DSH) must keep loading this
    // plugin, and the panel shows the manual path instead of an install button.
    pluginManager: () => lookupService(ctx, "pluginManager"),
    // The running profile's directory and name: what the manager would write into.
    profileContext: () => lookupService(ctx, "profileContext"),
    // The service that can still read a cold session (src/usage.js): it is the
    // only way an old thread's tokenUsage projection gets computed, and the
    // panel must never wait for it.
    sessionQuery: () => {
      try {
        if (sessionQueryScope !== null && typeof sessionQueryScope.get === "function") {
          const found = sessionQueryScope.get("sessionQuery");
          if (found !== undefined && found !== null) return found;
        }
      } catch {
        // a disposed scope is not an error: fall through to the lazy lookup
      }
      return lookupService(ctx, "sessionQuery");
    },
    sessionController: () => lookupService(ctx, "sessionController")
  };

  // Panel preferences (this plugin's own file, never dsh-threads' storage). The
  // two behaviour switches start from the profile's config values, so a profile
  // that pinned them keeps its behaviour until someone flips the panel toggle.
  const settingsDefaults = {
    showResolvedThreads: resolved.hideResolvedThreads !== true,
    autoConvergeReports: resolved.autoConvergeReports === true
  };
  let preferences = await loadSettings(store, settingsDefaults);
  /** Read once per use: a route write must be visible to the very next snapshot. */
  const currentPreferences = () => preferences;

  const warn = (message) => {
    try {
      ctx.logger?.warn?.("dsh-claude-project-ui: " + message);
    } catch {
      // never let logging break the host
    }
  };
  const info = (message) => {
    try {
      ctx.logger?.info?.("dsh-claude-project-ui: " + message);
    } catch {
      // ignore
    }
  };

  // ---- the vendored discussion-thread half (vendor/dsh-threads) ----
  //
  // One package, a complete experience: this package carries
  // @kyf-eng/dsh-threads@0.2.0 itself instead of asking the user to install it.
  // We always mount our copy now — even when the real package is enabled — and
  // the panel offers a one-click "disable the other copy" instead of silently
  // yielding. Two owners of `dsh_threads` is still a hard error, so the mount is
  // guarded: a DomainError('already-open') becomes a readable state in the panel
  // (see threadsConflict below), never a blank page.
  const vendor = { decision: null, mounted: false, error: null, errorInfo: null, domainWasOpen: false };
  /** The running profile's directory; "" when it cannot be named (the decision still mounts, without an upstream signal). */
  const profileDir = () => {
    const known = runtime.profileContext();
    if (typeof known?.dir === "string" && known.dir.length > 0) return known.dir;
    // Fallback: the loader points baseUrl at the directory of the config file it
    // is running, which for a profile IS the profile directory.
    try {
      const base = ctx.baseUrl;
      if (typeof base === "string" && base.length > 0) return fileURLToPath(base);
    } catch {
      // still nothing: the decision mounts anyway, with no upstream signal
    }
    return "";
  };
  try {
    vendor.domainWasOpen = runtime.storageDomain()?.get?.("dsh_threads") !== undefined;
    vendor.decision = vendorDecision({
      profile: profileDependencyState(profileDir()),
      domainOpen: vendor.domainWasOpen,
      runtimeRegistered: registrySignal(lookupRegistry(ctx))
    });
  } catch (error) {
    // Even a broken probe mounts: the user asked for our UI, and the mount guard
    // below turns any real conflict into a state the panel can show.
    vendor.decision = { mount: true, owner: OWNER_VENDORED, reason: "probe-failed", upstream: { enabled: false, reason: null } };
    warn("cannot decide whether the upstream dsh-threads is enabled: " + String(error));
  }
  if (vendor.decision.mount === true) {
    // Lazy import: a profile that runs the real package never reads these bytes,
    // and a broken copy degrades to "no thread half" instead of failing us.
    try {
      ctx.plugin(await loadVendoredThreads(), VENDORED_THREADS_CONFIG);
      vendor.mounted = true;
      breadcrumb("vendored threads mounted: " + vendor.decision.reason);
    } catch (error) {
      vendor.error = error;
      vendor.errorInfo = describeMountError(error);
      warn("the vendored dsh-threads did not mount: " + describeMountError(error).message);
      breadcrumb("vendored threads failed: " + describeMountError(error).message);
    }
  }
  // The upstream copy may hold the storage domain before our apply even runs.
  // That is a conflict we can prove without waiting for a throw, and the panel
  // gets the same "already-open" state as a caught DomainError.
  if (vendor.errorInfo === null && vendor.decision?.upstream?.enabled === true && vendor.domainWasOpen) {
    vendor.errorInfo = {
      code: "already-open",
      message: "the dsh_threads storage domain was already open when this plugin mounted (the upstream dsh-threads owns it)",
      alreadyOpen: true
    };
    warn("dsh_threads is already open: the upstream dsh-threads owns it; disable it to use this copy");
    breadcrumb("vendored threads conflict: already-open");
  }
  if (vendor.mounted === true) info("vendored @kyf-eng/dsh-threads " + VENDORED_THREADS_VERSION + " mounted (" + vendor.decision.reason + ")");
  else if (vendor.decision?.upstream?.enabled === true) info("the upstream dsh-threads is also enabled (" + vendor.decision.upstream.reason + ")");
  else info("discussion threads come from this package (" + vendor.decision.reason + ")");
  /** Who owns the thread half right now — the board says this instead of guessing. */
  const threadsOwner = () => {
    if (vendor.mounted) return OWNER_VENDORED;
    // Our copy did not mount; if the upstream one is running, it owns the data.
    if (vendor.decision?.upstream?.enabled === true) return OWNER_UPSTREAM;
    // Mounted-to-be but the import failed: nothing owns it.
    return OWNER_UNKNOWN;
  };

  // ---- browser half: read-only JSON the board panel fetches ----
  // Registered on the web server when this profile has one (the web GUI does).
  // Optional on purpose: headless / tui profiles load this plugin too.
  const BOARD_ROUTE = "/project-hub/board";
  const FOLDERS_ROUTE = "/project-hub/folders";
  const SETTINGS_ROUTE = "/project-hub/settings";
  const CONVENTIONS_ROUTE = "/project-hub/conventions";
  const REFRESH_ROUTE = "/project-hub/refresh";
  // One project's own data for the settings dialog: the board snapshot only
  // carries the *current* project's conventions and usage, and the dialog can be
  // opened from any project's ⋮ menu.
  const PROJECT_ROUTE = "/project-hub/project";
  // P0-1: read-only project file center (list + pin state).
  const FILES_ROUTE = "/project-hub/files";
  // P0-2: project-level auto memory preview (read-only; writes go through tools).
  const MEMORY_ROUTE = "/project-hub/memory";
  const THREADS_INSTALL_ROUTE = "/project-hub/threads-install";
  // One click: disable the OTHER copy (never ours), through DSH's plugin manager.
  const THREADS_DISABLE_ROUTE = "/project-hub/threads-disable";
  // dsh-auto-memory is never implemented here: one read-only probe (three states)
  // and one action that goes through DSH's own plugin manager.
  const AUTO_MEMORY_ROUTE = "/project-hub/auto-memory";
  const AUTO_MEMORY_ACTION_ROUTE = "/project-hub/auto-memory/action";
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > 1_000_000) {
          reject(new Error("body too large"));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });

  const workspaceFile = () =>
    resolved.workspaceStorage.trim().length > 0 ? resolved.workspaceStorage : defaultWorkspaceStorage(registry.path);
  /**
   * What the panel's install button would do (src/threads-install.js).
   *
   * Computed on every snapshot and on every install response: the profile
   * manifest changes under us, and a cached answer would either hide the button
   * after a successful install or show it again after a manual one.
   */
  const threadsInstallSnapshot = () => {
    const profile = runtime.profileContext();
    return threadsInstallPlan({
      manager: runtime.pluginManager(),
      profile: typeof profile?.name === "string" ? profile.name : "",
      ...profileInstallState(typeof profile?.dir === "string" ? profile.dir : "")
    });
  };

  /** One POST per install; a second click while pnpm runs is a duplicate, not a retry. */
  let installInFlight = false;

  /**
   * The memory tab's "auto memory" block (src/auto-memory.js).
   *
   * Read fresh on every request: a click installs/enables through DSH's manager,
   * and a cached answer would show the wrong state right afterwards. Three states
   * only — the profile manifest decides them, exactly like the threads install.
   */
  const autoMemorySnapshot = () => {
    const profile = runtime.profileContext();
    return autoMemoryState({
      manager: runtime.pluginManager(),
      profile: typeof profile?.name === "string" ? profile.name : null,
      state: profileInstallState(typeof profile?.dir === "string" ? profile.dir : "", AUTO_MEMORY_BUNDLE)
    });
  };
  let autoMemoryBusy = false;

  /** The whole panel's data, plus which project the requesting session belongs to. */
  const boardSnapshot = async (sessionId) => {
    const projects = await registry.projects();
    const out = [];
    for (const project of projects) {
      const threads = await registry.threadsOf(project.id);
      const board = await loadBoard(store, project.id);
      const folders = await loadFolders(store, project.id);
      const view = boardView(project, threads, board, { all: currentPreferences().showResolvedThreads === true });
      out.push({
        id: project.id,
        title: project.title,
        folder: project.folder,
        // The goal and the icon live on dsh-threads' project record; the panel
        // edits them through that plugin's own API (api/dsh-threads), never by
        // rewriting its storage file.
        goal: project.goal,
        icon: project.icon,
        archived: project.archived === true,
        // Which workspace record places this project's new sessions; the
        // settings page pairs the two and refuses to edit them apart.
        workspaceId: project.workspaceId,
        // Newest of the project record and its threads: the panel's ordering key
        // and its "last active" label read this one value.
        activity: projectActivity(project, threads),
        // Ours (this plugin's record), and theirs (present only when the
        // installed dsh-threads has the upstream folder feature).
        extraFolders: folders.folders,
        upstreamFolders: project.extraFolders ?? [],
        hidden: view.hidden,
        // The panel does not just render these rows: it decides which finished
        // threads are idle long enough to mark resolved, and that judgement needs
        // the id to act on, the timestamp to compare and the report status to
        // allow only a clean finish. Dropping them here silently disabled
        // auto-resolve (fixed in 0.5.3) — keep them, they are small scalars.
        threads: view.threads.map((thread) => ({
          id: thread.id,
          n: thread.n,
          title: thread.title,
          at: thread.at,
          reportStatus: thread.reportStatus,
          state: thread.state,
          code: thread.code,
          branch: thread.branch
        })),
        tasks: view.tasks
      });
    }
    // "Current project" = the project the asking session belongs to. The panel
    // is not session-scoped, so it passes the session it was opened next to; an
    // unknown or absent id simply yields no current card.
    let currentProjectId = null;
    const asking = typeof sessionId === "string" ? sessionId.trim() : "";
    if (asking.length > 0) {
      try {
        currentProjectId = (await registry.roleOf(asking)).project?.id ?? null;
      } catch (error) {
        warn("cannot resolve the asking session " + asking + ": " + String(error));
      }
    }
    // The panel's convention editor edits the CURRENT project only: that is the
    // project a user means when they open ⚙ next to a conversation. The entries
    // are the knowledge base itself (src/conventions.js), so this list carries
    // ids, titles and previews — never the documents' full text.
    let conventions = { projectId: null, projectTitle: null, items: [] };
    if (currentProjectId !== null) {
      const current = out.find((project) => project.id === currentProjectId);
      if (current !== undefined) {
        conventions = {
          projectId: current.id,
          projectTitle: current.title,
          items: conventionsOf(await loadKb(store, current.id))
        };
      }
    }
    // Token usage for the CURRENT project's threads (the panel's "使用情况"
    // section). Cached rows come from this project's own store; anything still
    // unknown is filled in the background and the client polls while `pending`
    // is above zero — the snapshot itself never waits for a cold session.
    let usage = { projectId: null, rows: [], total: null, pending: 0, at: 0 };
    if (currentProjectId !== null) {
      const currentThreads = await registry.threadsOf(currentProjectId);
      usage = await usageSnapshot(store, currentProjectId, currentThreads, {
        query: runtime.sessionQuery(),
        controller: runtime.sessionController()
      });
    }
    const workspaces = workspaceRows(
      await listWorkspaces(workspaceFile()),
      out.map((project) => ({ ...project, extraFolderCount: project.extraFolders.length }))
    );
    // Whether the optional board provider is here at all. Three panel states hang
    // off this (see boardState() in src/client.js): "dsh-threads missing",
    // "installed but no projects", "normal board". A host without dsh-threads
    // still gets projects/settings/workspaces — nothing else in this route reads it.
    // Which release is installed, best effort: only the profile running this
    // plugin is considered, and an unreadable answer stays null (no remark).
    // Where the thread half comes from: our own vendored copy, the user's installed
    // package, or neither. The panel needs this to explain a missing board instead
    // of blaming the wrong package (see boardState() in src/client.js).
    const owner = threadsOwner();
    const installedVersion = readInstalledVersion({ profilesDir: resolved.threadsProfilesDir.trim() });
    const threads = {
      ...threadsCapability(runtime.threads(), {
        projects: out.length,
        // Corroboration only, never a signal: the file also survives an uninstall.
        storageFile: existsSync(registry.path),
        // A vendored copy has no npm record in the profile, so it reports its own
        // version — the panel then knows it was checked against the baseline.
        version: owner === OWNER_VENDORED ? VENDORED_THREADS_VERSION : installedVersion.version,
        owner,
        // The panel's "who" line: the winning signal, not our own attempt. When
        // the upstream copy is enabled it is the one that owns the data; when our
        // mount failed the error code says why.
        reason: vendor.errorInfo?.code ?? (vendor.decision?.upstream?.enabled === true ? vendor.decision.upstream.reason : vendor.decision?.reason ?? null)
      }),
      // The panel's conflict banner: the upstream package is enabled alongside us.
      upstream: vendor.decision?.upstream ?? { enabled: false, reason: null },
      // A conflict the host can prove (mount threw already-open, or the domain was
      // already held). The panel renders an error state, never a blank board.
      conflict: vendor.errorInfo?.alreadyOpen === true,
      error: vendor.errorInfo === null ? null : { code: vendor.errorInfo.code, message: vendor.errorInfo.message }
    };
    // The optional second install (src/threads-install.js), downgraded to
    // "bundled" when our own vendored copy provides the thread half.
    const install = installForOwner(threadsInstallSnapshot(), owner);
    return {
      projects: out,
      workspaces,
      currentProjectId,
      conventions,
      usage,
      threads,
      // The panel renders itself from these, so a toggle takes effect on the very
      // next snapshot without a restart.
      settings: currentPreferences(),
      sandbox: { available: runtime.sandboxAvailable() },
      install
    };
  };

  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: BOARD_ROUTE,
        handler: async (req, res) => {
          try {
            // The panel posts the session it is open next to, so the snapshot can
            // mark that session's project as the current one. A GET or a body
            // without a session id is valid too: there is simply no current card.
            let sessionId = "";
            if (req.method !== "GET") {
              const raw = await readBody(req);
              if (raw.trim().length > 0) {
                try {
                  const body = JSON.parse(raw);
                  if (typeof body?.sessionId === "string") sessionId = body.sessionId;
                } catch {
                  // a malformed body is not worth failing the whole panel over
                }
              }
            }
            const snapshot = await boardSnapshot(sessionId);
            res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: true, ...snapshot }));
          } catch (error) {
            res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: board route");
      info("board panel route at " + BOARD_ROUTE);
      breadcrumb("route registered at " + BOARD_ROUTE);
    } else {
      breadcrumb("no webServer service on ctx");
    }
  } catch (error) {
    warn("cannot register the board route: " + String(error));
    breadcrumb("route failed: " + String(error));
  }

  // ---- who owns the discussion threads (the browser half's gate) ----
  //
  // The client bundle carries both halves, so it has to ask before it mounts the
  // vendored one: "vendored" means mount, anything else means leave the thread
  // tabs to whoever owns them. A deliberately tiny route, because the panel asks
  // once at page load and must not pay for a full snapshot just to learn this.
  const RUNTIME_ROUTE = "/project-hub/runtime";
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: RUNTIME_ROUTE,
        handler: async (req, res) => {
          try {
            const owner = threadsOwner();
            const threads = runtime.threads();
            res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
            res.end(
              JSON.stringify({
                ok: true,
                threads: {
                  owner,
                  reason: vendor.decision?.reason ?? null,
                  // `installed` is the live probe: "a provider is running now". The
                  // board's own payload adds the project count and the storage
                  // corroboration on top of it.
                  installed: owner === OWNER_VENDORED || threads.installed === true,
                  version: owner === OWNER_VENDORED ? VENDORED_THREADS_VERSION : null
                },
                vendored: {
                  version: VENDORED_THREADS_VERSION,
                  commit: VENDORED_THREADS_COMMIT,
                  mounted: vendor.mounted,
                  error: vendor.error === null ? null : String(vendor.error?.message ?? vendor.error)
                }
              })
            );
          } catch (error) {
            res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: runtime route");
      breadcrumb("runtime route registered at " + RUNTIME_ROUTE);
    }
  } catch (error) {
    warn("cannot register the runtime route: " + String(error));
    breadcrumb("runtime route failed: " + String(error));
  }

  // ---- mounts: add / remove an auxiliary folder (the panel's only write path) ----
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: FOLDERS_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            // A custom header makes this a non-simple request: a cross-site page
            // cannot send it without a CORS preflight this route never answers.
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, error: "缺少 x-project-hub 请求头" });
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            const action = String(body.action ?? "");
            // A bare workspace belongs to no project, so it is the one action that
            // does not need a project id; every other action edits one project.
            if (action === "workspace") {
              const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
              if (workspaceId.length === 0) return reply(400, { ok: false, error: "缺少 workspaceId" });
              // A workspace a project owns is moved from the project row instead:
              // rewriting only the workspace would leave the project record pointing
              // at the old directory while new sessions open somewhere else.
              const owners = (await registry.projects()).filter((candidate) => candidate.workspaceId === workspaceId);
              if (owners.length > 0) {
                return reply(400, {
                  ok: false,
                  error:
                    "这个工作区属于项目「" + owners[0].title + "」：请在项目那一行改，两处记录要一起动，不能只改一边"
                });
              }
              const moved = await setWorkspaceFolder({
                facility: runtime.storageDomain(),
                workspacePath: workspaceFile(),
                workspaceId,
                folder: body.path,
                protectedTrees: [store.root]
              });
              return reply(200, {
                ok: true,
                workspaceId,
                folder: moved.folder,
                changed: moved.changed,
                before: moved.before,
                via: moved.via,
                backups: moved.backups,
                restartRequired: moved.restartRequired === true
              });
            }
            const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
            const projects = await registry.projects();
            const project = projects.find((candidate) => candidate.id === projectId);
            if (project === undefined) return reply(404, { ok: false, error: "没有这个项目" });
            let state;
            if (action === "add") {
              state = await addFolder(store, project.id, {
                path: body.path,
                projectFolder: project.folder,
                max: resolved.maxExtraFolders
              });
            } else if (action === "remove") {
              state = await removeFolder(store, project.id, body.path);
            } else if (action === "main") {
              // Switch the project's MAIN folder: dsh-threads' project record plus the
              // DSH workspace record new sessions are placed from. The current
              // conversation keeps its directory — only a DSH restart moves new ones.
              const switched = await setMainFolder({
                facility: runtime.storageDomain(),
                threadsPath: registry.path,
                workspacePath: workspaceFile(),
                projectId: project.id,
                folder: body.path,
                protectedTrees: [store.root]
              });
              // Our panel reads dsh_threads.json directly: drop the cached parse so
              // the very next snapshot shows the value that is on disk now.
              registry.invalidate();
              return reply(200, {
                ok: true,
                projectId: project.id,
                folder: switched.folder,
                changed: switched.changed,
                before: switched.before,
                workspace: switched.workspace,
                via: switched.via,
                backups: switched.backups,
                restartRequired: switched.changed === true,
                extraFolders: (await loadFolders(store, project.id)).folders,
                sandbox: { available: runtime.sandboxAvailable() }
              });
            } else {
              return reply(400, { ok: false, error: "action 只能是 add / remove / main / workspace" });
            }
            // Re-register the sandbox grants of live sessions right away instead
            // of waiting for the next sweep.
            syncAll();
            reply(200, {
              ok: true,
              projectId: project.id,
              folder: project.folder,
              extraFolders: state.folders,
              sandbox: { available: runtime.sandboxAvailable() }
            });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: folders route");
      info("folder mounts route at " + FOLDERS_ROUTE);
      breadcrumb("folders route registered at " + FOLDERS_ROUTE);
    }
  } catch (error) {
    warn("cannot register the folders route: " + String(error));
    breadcrumb("folders route failed: " + String(error));
  }


  // ---- panel preferences (the board's ⚙ settings) ----
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: SETTINGS_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, error: "缺少 x-project-hub 请求头" });
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            // Accept both { patch: {...} } and a bare field object.
            const patch = body !== null && typeof body.patch === "object" && body.patch !== null ? body.patch : body;
            preferences = await saveSettings(store, patch, settingsDefaults);
            // Section text and grants follow the next sweep anyway; asking now makes
            // the injected board react to the same click.
            syncAll();
            reply(200, { ok: true, settings: preferences });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: settings route");
      info("panel settings route at " + SETTINGS_ROUTE);
      breadcrumb("settings route registered at " + SETTINGS_ROUTE);
    }
  } catch (error) {
    warn("cannot register the settings route: " + String(error));
    breadcrumb("settings route failed: " + String(error));
  }

  // ---- project conventions: the panel's editor for the injected section ----
  //
  // A convention is a knowledge-base document (src/conventions.js) — the same
  // file `kb_add` and `/hub add` write and `kbSectionText` reads. Nothing here
  // keeps a second list: add/remove shape one document and the next injection,
  // plus the very next board snapshot, see it.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: CONVENTIONS_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            // Same non-simple-request guard as the other write routes.
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, error: "缺少 x-project-hub 请求头" });
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            const action = String(body.action ?? "");
            const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
            const projects = await registry.projects();
            const project = projects.find((candidate) => candidate.id === projectId);
            if (project === undefined) return reply(404, { ok: false, error: "没有这个项目" });
            let added = null;
            let replaced = false;
            let removed = null;
            if (action === "add") {
              const result = await addConvention(store, project.id, resolved, body.text);
              added = result.doc.id;
              replaced = result.replaced === true;
            } else if (action === "remove") {
              removed = await removeConvention(store, project.id, body.id);
              if (removed === null) return reply(404, { ok: false, error: "没有这条约定" });
            } else {
              return reply(400, { ok: false, error: "action 只能是 add / remove" });
            }
            // The injected section is built from this file: rebuild it now, so the
            // change reaches the next session without waiting for the sweep.
            syncAll();
            const kb = await loadKb(store, project.id);
            reply(200, {
              ok: true,
              projectId: project.id,
              added,
              replaced,
              removed: removed === null ? null : removed.id,
              conventions: conventionsOf(kb)
            });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: conventions route");
      info("project conventions route at " + CONVENTIONS_ROUTE);
      breadcrumb("conventions route at " + CONVENTIONS_ROUTE);
    }
  } catch (error) {
    warn("cannot register the conventions route: " + String(error));
    breadcrumb("conventions route failed: " + String(error));
  }

  // ---- one project, for the settings dialog (read-only) ----
  //
  // The board snapshot answers for the current project only; this route answers
  // for any project the user opened settings on. Read-only: every write still
  // goes through its own route (conventions / folders) or dsh-threads' RPC.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: PROJECT_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
            // The settings-dialog injector only knows the folder it renders, so a
            // folder path is accepted as the lookup key (folders are unique).
            const folder = typeof body.folder === "string" ? body.folder.trim().replace(/\/+$/, "") : "";
            const projects = await registry.projects();
            const project =
              projectId.length > 0
                ? projects.find((candidate) => candidate.id === projectId)
                : folder.length > 0
                  ? projects.find((candidate) => String(candidate.folder ?? "").trim().replace(/\/+$/, "") === folder)
                  : undefined;
            if (project === undefined) return reply(404, { ok: false, error: "没有这个项目" });
            const threads = await registry.threadsOf(project.id);
            const kb = await loadKb(store, project.id);
            const folders = await loadFolders(store, project.id);
            const memory = await loadMemories(store, project.id);
            const usage = await usageSnapshot(store, project.id, threads, {
              query: runtime.sessionQuery(),
              controller: runtime.sessionController()
            });
            // The workspace record places NEW sessions; the dialog only shows it.
            const workspace = (await listWorkspaces(workspaceFile())).find((entry) => entry.id === project.workspaceId) ?? null;
            reply(200, {
              ok: true,
              project: {
                id: project.id,
                title: project.title,
                folder: project.folder,
                goal: project.goal,
                icon: project.icon,
                archived: project.archived === true,
                workspaceId: project.workspaceId,
                extraFolders: folders.folders,
                upstreamFolders: project.extraFolders ?? []
              },
              conventions: conventionsOf(kb),
              kb: { count: kb.docs.length, chars: kbChars(kb) },
              // Project-level auto memory metadata (P0-2): files are read on preview.
              memory: { count: memory.entries.length, entries: memory.entries },
              // The goal status line says how many threads the section reaches.
              threads: threads.length,
              usage,
              workspace:
                project.workspaceId.length === 0
                  ? null
                  : workspace === null
                    ? { id: project.workspaceId, path: null, title: null, missing: true }
                    : { id: workspace.id, path: workspace.path, title: workspace.title, missing: false },
              sandbox: { available: runtime.sandboxAvailable() },
              // The settings dialog's "auto-resolve" block edits this value; the
              // boundary clamp lives in src/settings.js so both routes agree.
              settings: currentPreferences()
            });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: project route");
      breadcrumb("project route at " + PROJECT_ROUTE);
    }
  } catch (error) {
    warn("cannot register the project route: " + String(error));
    breadcrumb("project route failed: " + String(error));
  }

  // ---- P0-1: project file center (read-only listing + per-project pins) ----
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: FILES_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            const action = String(body.action ?? "");
            const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
            const projects = await registry.projects();
            const project = projects.find((candidate) => candidate.id === projectId);
            if (project === undefined) return reply(404, { ok: false, error: "没有这个项目" });
            if (action === "pin" || action === "unpin") {
              if (req.headers["x-project-hub"] !== "1") return reply(403, { ok: false, error: "缺少 x-project-hub 请求头" });
              const state = await setFilePinned(store, project.id, body.id, action === "pin");
              return reply(200, { ok: true, projectId: project.id, pinned: state.pinned });
            }
            if (action !== "" && action !== "list") return reply(400, { ok: false, error: "action 只能是 list / pin / unpin" });
            const [folders, kb, threads, state] = await Promise.all([
              loadFolders(store, project.id),
              loadKb(store, project.id),
              registry.threadsOf(project.id),
              loadFilesState(store, project.id)
            ]);
            const result = await collectProjectFiles({
              project,
              extraFolders: folders.folders,
              upstreamFolders: project.extraFolders ?? [],
              kb,
              threads,
              maxDepth: resolved.filesMaxDepth,
              maxEntries: resolved.filesMaxEntries
            });
            const query = typeof body.query === "string" ? body.query : "";
            const sort = body.sort === "time" ? "time" : "name";
            const entries = filterProjectFiles(result.entries, { query, sort, pinned: state.pinned });
            return reply(200, {
              ok: true,
              projectId: project.id,
              generatedAt: new Date().toISOString(),
              entries,
              pinned: state.pinned,
              totals: result.totals,
              matched: entries.length,
              query,
              sort
            });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: files route");
      info("project files route at " + FILES_ROUTE);
      breadcrumb("files route registered at " + FILES_ROUTE);
    }
  } catch (error) {
    warn("cannot register the files route: " + String(error));
    breadcrumb("files route failed: " + String(error));
  }

  // ---- P0-2: project-level auto memory (read-only preview route) ----
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: MEMORY_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
            const projects = await registry.projects();
            const project = projects.find((candidate) => candidate.id === projectId);
            if (project === undefined) return reply(404, { ok: false, error: "没有这个项目" });
            const name = typeof body.name === "string" ? body.name.trim() : "";
            if (name.length === 0) {
              const listed = await loadMemories(store, project.id);
              return reply(200, { ok: true, projectId: project.id, entries: listed.entries });
            }
            try {
              const record = await readMemory(store, project.id, name);
              return reply(200, { ok: true, projectId: project.id, ...record });
            } catch (error) {
              const message = String(error?.message ?? error);
              return reply(message.includes("没有这条项目记忆") ? 404 : 400, { ok: false, error: message });
            }
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: memory route");
      info("project memory route at " + MEMORY_ROUTE);
      breadcrumb("memory route registered at " + MEMORY_ROUTE);
    }
  } catch (error) {
    warn("cannot register the memory route: " + String(error));
    breadcrumb("memory route failed: " + String(error));
  }

  // ---- one click: disable the upstream copy (never ours) ----
  //
  // Only the user may do this: the panel shows the button, the host calls DSH's
  // plugin manager, and nothing here writes the profile. The copy that stays is
  // always this package's vendored one.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: THREADS_DISABLE_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, code: "method", error: "只支持 POST" });
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, code: "header", error: "缺少 x-project-hub 请求头" });
            }
            await readBody(req);
            const manager = runtime.pluginManager();
            if (manager === null || typeof manager !== "object" || typeof manager.setBundleEnabled !== "function") {
              return reply(501, { ok: false, code: "no-api", error: "no plugin manager in this host" });
            }
            const result = await manager.setBundleEnabled(VENDORED_THREADS_BUNDLE, false);
            const application = typeof result?.application === "string" ? result.application : "failed";
            const failed = application === "failed" || application === "cancelled";
            const payload = {
              ok: !failed,
              application,
              restartRequired: application === "restart-required",
              changed: result?.changed === true,
              code: typeof result?.error?.code === "string" ? result.error.code : null,
              message: typeof result?.error?.message === "string" ? result.error.message : null
            };
            if (failed) {
              warn("disabling the upstream dsh-threads failed: " + String(payload.code ?? "") + " " + String(payload.message ?? ""));
              return reply(400, payload);
            }
            info("upstream @kyf-eng/dsh-threads disabled (" + application + ")");
            breadcrumb("upstream dsh-threads disabled: " + application);
            return reply(200, payload);
          } catch (error) {
            reply(400, { ok: false, code: "operation-error", error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: threads disable route");
      breadcrumb("threads disable route at " + THREADS_DISABLE_ROUTE);
    }
  } catch (error) {
    warn("cannot register the threads disable route: " + String(error));
  }

  // ---- the memory tab's auto-memory block: probe + one click (no network) ----
  //
  // We do not implement memory. dsh-auto-memory already is the memory system; this
  // plugin only says which of the three states the profile is in and offers the
  // one step that fixes it. The install/enable call goes through DSH's plugin
  // manager (the same service the plugin market uses), never through this plugin
  // writing the profile: the manager owns pnpm, the bundle list and the rollback.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: AUTO_MEMORY_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            const raw = await readBody(req);
            JSON.parse(raw.length > 0 ? raw : "{}");
            reply(200, { ok: true, memory: autoMemorySnapshot() });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: auto-memory probe route");
      breadcrumb("auto-memory probe route at " + AUTO_MEMORY_ROUTE);

      const offAction = webServer.register({
        kind: "exact",
        path: AUTO_MEMORY_ACTION_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, code: "method", error: "只支持 POST" });
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, code: "header", error: "缺少 x-project-hub 请求头" });
            }
            const raw = await readBody(req);
            const body = JSON.parse(raw.length > 0 ? raw : "{}");
            if (autoMemoryBusy) return reply(409, { ok: false, code: "busy", error: "另一次操作正在进行", memory: autoMemorySnapshot() });
            autoMemoryBusy = true;
            let outcome;
            try {
              outcome = await autoMemoryAction({
                action: body.action === "install" ? "install" : "enable",
                manager: runtime.pluginManager()
              });
            } finally {
              autoMemoryBusy = false;
            }
            // The profile manifest is written by DSH's manager, not by us; in the
            // same tick it may not show the new bundle yet. Fold the accepted step
            // into the returned state so the panel does not re-offer the same
            // button, and say "restart to load" in the copy.
            const snapshot = autoMemorySnapshot();
            const memory =
              outcome.ok === true && outcome.action === "enable"
                ? { ...snapshot, state: "enabled", bundled: true, available: false, reason: "already-enabled" }
                : outcome.ok === true && outcome.action === "install"
                  ? { ...snapshot, state: "installed", dependency: snapshot.dependency ?? AUTO_MEMORY_SPEC }
                  : snapshot;
            if (outcome.code === "no-api") return reply(501, { ...outcome, memory });
            if (outcome.ok !== true) {
              warn("auto-memory action failed: " + String(outcome.code ?? "") + " " + String(outcome.message ?? ""));
              return reply(400, { ...outcome, memory });
            }
            info("auto-memory " + outcome.action + " -> " + String(outcome.application ?? ""));
            breadcrumb("auto-memory " + outcome.action + " " + String(outcome.application ?? ""));
            return reply(200, { ...outcome, memory });
          } catch (error) {
            reply(400, { ok: false, code: "operation-error", error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof offAction === "function") ctx.effect?.(() => offAction, "dsh-claude-project-ui: auto-memory action route");
      breadcrumb("auto-memory action route at " + AUTO_MEMORY_ACTION_ROUTE);
    }
  } catch (error) {
    warn("cannot register the auto-memory routes: " + String(error));
    breadcrumb("auto-memory routes failed: " + String(error));
  }

  // ---- rebuild the injected prompt text (the panel after changing a project) ----
  //
  // dsh-threads owns the goal / title / icon, so the panel changes those through
  // its own RPC. This route is the "now re-read it" half: the next session step
  // sees the new goal without waiting for the periodic sweep. Read-only for the
  // project data; it only refreshes this plugin's prompt cache.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: REFRESH_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, error: "只支持 POST" });
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, error: "缺少 x-project-hub 请求头" });
            }
            await readBody(req);
            // The registry caches a parse by mtime; drop it so the sweep reads
            // the record dsh-threads just wrote.
            registry.invalidate();
            syncAll();
            reply(200, { ok: true });
          } catch (error) {
            reply(400, { ok: false, error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: refresh route");
      breadcrumb("refresh route at " + REFRESH_ROUTE);
    }
  } catch (error) {
    warn("cannot register the refresh route: " + String(error));
    breadcrumb("refresh route failed: " + String(error));
  }

  // ---- the optional second install: one click installs/enables dsh-threads ----
  //
  // This is the whole point of src/threads-install.js: the same Cordis service the
  // in-app plugin market uses, called from our own panel, so a user who installed
  // only this package can get the provider without leaving the page. Nothing here
  // writes the profile: DSH's installBundle does the pnpm add, appends
  // dsh.profile.bundles, reloads through HMR, and restores package.json +
  // pnpm-lock.yaml if the run fails.
  try {
    const webServer = ctx.webServer;
    if (webServer !== undefined && webServer !== null && typeof webServer.register === "function") {
      const off = webServer.register({
        kind: "exact",
        path: THREADS_INSTALL_ROUTE,
        handler: async (req, res) => {
          const reply = (status, payload) => {
            res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(payload));
          };
          try {
            if (req.method !== "POST") return reply(405, { ok: false, code: "method", error: "只支持 POST" });
            // Same non-simple-request guard as the other two write routes.
            if (req.headers["x-project-hub"] !== "1") {
              return reply(403, { ok: false, code: "header", error: "缺少 x-project-hub 请求头" });
            }
            await readBody(req);
            if (installInFlight) {
              return reply(409, { ok: false, code: "busy", error: "另一次安装正在进行", install: threadsInstallSnapshot() });
            }
            installInFlight = true;
            let outcome;
            try {
              const profile = runtime.profileContext();
              const dir = typeof profile?.dir === "string" ? profile.dir : "";
              outcome = await installThreads({
                manager: runtime.pluginManager(),
                profile: typeof profile?.name === "string" ? profile.name : "",
                state: profileInstallState(dir)
              });
            } finally {
              installInFlight = false;
            }
            // The snapshot is recomputed here: the panel gets the new state with the
            // answer instead of guessing it, and a manual install from the terminal
            // shows up on the next click too.
            const install = threadsInstallSnapshot();
            if (outcome.code === "no-api") return reply(501, { ...outcome, install });
            if (outcome.ok !== true) {
              warn("threads install failed: " + String(outcome.code ?? "") + " " + String(outcome.message ?? ""));
              return reply(400, { ...outcome, install });
            }
            info("threads install: " + outcome.action + " -> " + String(outcome.application ?? ""));
            breadcrumb("threads install " + outcome.action + " " + String(outcome.application ?? ""));
            // dsh-threads' own rows just started; the next sweep picks its domain
            // handle up, so the board can show real projects without a reload.
            try {
              syncAll();
            } catch {
              // a failed sweep is not an install failure
            }
            return reply(200, { ...outcome, install });
          } catch (error) {
            reply(400, { ok: false, code: "operation-error", error: String(error?.message ?? error) });
          }
        }
      });
      if (typeof off === "function") ctx.effect?.(() => off, "dsh-claude-project-ui: threads install route");
      info("dsh-threads install route at " + THREADS_INSTALL_ROUTE);
      breadcrumb("threads install route at " + THREADS_INSTALL_ROUTE);
    }
  } catch (error) {
    warn("cannot register the threads install route: " + String(error));
    breadcrumb("threads install route failed: " + String(error));
  }

  /** sessionId -> { goal, kb, board, digest, folders } prompt text, read synchronously by the host. */
  const textCache = new Map();
  /** agent -> disposer for its sections and tools. */
  const installed = new Map();
  /**
   * agent -> { key, available, granted, dispose } for the session's sandbox
   * grants. Runtime-only by design: the sandbox policy drops them on
   * resume/fork, so the sweep re-registers whenever the mount list changes.
   */
  const grants = new Map();

  async function refresh(sessionId) {
    let role;
    try {
      role = await registry.roleOf(sessionId);
    } catch (error) {
      warn("cannot read projects: " + String(error));
      return;
    }
    if (role.project === null) {
      textCache.delete(sessionId);
      return;
    }
    try {
      const threads = await registry.threadsOf(role.project.id);
      if (currentPreferences().autoConvergeReports === true) {
        await convergeThreads(store, role.project.id, threads).catch((error) =>
          warn("cannot converge thread reports: " + String(error))
        );
      }
      const [kb, board, digest, folders, memoryIndex] = await Promise.all([
        loadKb(store, role.project.id),
        loadBoard(store, role.project.id),
        loadNotes(store, role.project.id),
        loadFolders(store, role.project.id),
        memoryIndexText(store, role.project.id, resolved.memoryContextMaxChars)
      ]);
      const view = boardView(role.project, threads, board, { all: currentPreferences().showResolvedThreads === true });
      textCache.set(sessionId, {
        // The goal is the one field dsh-threads also owns; this section carries it
        // to every thread, not just the main conversation (src/prompts.js).
        goal: goalSectionText(role.project.goal, role.kind),
        kb: kbSectionText(kbIndexText(kb, resolved.knowledgeIndexMaxChars, resolved.kbIndexMaxDocs), role.kind),
        memory: memorySectionText(memoryIndex, role.kind),
        folders: foldersSectionText(folders.folders, resolved.foldersContextMaxChars),
        board: boardSectionText(boardContextText(view, resolved.boardContextMaxChars), role.kind),
        digest: digestSectionText(digestText(eventsOf(threads, digest.notes), resolved.digestContextMaxChars), role.kind)
      });
    } catch (error) {
      warn("cannot refresh session " + sessionId + ": " + String(error));
    }
  }

  /**
   * Fill the prompt cache synchronously. A thread's first step is prepared right
   * after its session exists, so an async refresh would leave that step without
   * the board and progress sections.
   */
  function prime(sessionId, role) {
    if (role.project === null) return;
    try {
      const threads = registry.threadsOfSync(role.project.id);
      const kb = loadKbSync(store, role.project.id);
      const board = loadBoardSync(store, role.project.id);
      const digest = loadNotesSync(store, role.project.id);
      const folders = loadFoldersSync(store, role.project.id);
      const memoryIndex = memoryIndexTextSync(store, role.project.id, resolved.memoryContextMaxChars);
      const view = boardView(role.project, threads, board, { all: currentPreferences().showResolvedThreads === true });
      textCache.set(sessionId, {
        goal: goalSectionText(role.project.goal, role.kind),
        kb: kbSectionText(kbIndexText(kb, resolved.knowledgeIndexMaxChars, resolved.kbIndexMaxDocs), role.kind),
        memory: memorySectionText(memoryIndex, role.kind),
        folders: foldersSectionText(folders.folders, resolved.foldersContextMaxChars),
        board: boardSectionText(boardContextText(view, resolved.boardContextMaxChars), role.kind),
        digest: digestSectionText(digestText(eventsOf(threads, digest.notes), resolved.digestContextMaxChars), role.kind)
      });
    } catch (error) {
      warn("could not prime session " + sessionId + ": " + String(error));
    }
  }

  function install(agent, role) {
    if (installed.has(agent)) return;
    const sessionId = agent.id;
    if (role !== undefined) prime(sessionId, role);
    const disposers = [];
    try {
      const scope = agent.ctx;
      disposers.push(
        scope.systemPrompt.section({
          name: GOAL_SECTION,
          order: GOAL_ORDER,
          text: () => textCache.get(sessionId)?.goal ?? ""
        })
      );
      disposers.push(
        scope.systemPrompt.section({
          name: KB_SECTION,
          order: SECTION_ORDER,
          text: () => textCache.get(sessionId)?.kb ?? ""
        })
      );
      disposers.push(
        scope.systemPrompt.section({
          name: MEMORY_SECTION,
          order: MEMORY_ORDER,
          text: () => textCache.get(sessionId)?.memory ?? ""
        })
      );
      disposers.push(
        scope.systemPrompt.section({
          name: FOLDERS_SECTION,
          order: FOLDERS_ORDER,
          text: () => textCache.get(sessionId)?.folders ?? ""
        })
      );
      disposers.push(
        scope.systemPrompt.context({
          name: BOARD_CONTEXT,
          order: CONTEXT_ORDER,
          text: () => textCache.get(sessionId)?.board ?? ""
        })
      );
      disposers.push(
        scope.systemPrompt.context({
          name: DIGEST_CONTEXT,
          order: DIGEST_ORDER,
          text: () => textCache.get(sessionId)?.digest ?? ""
        })
      );
      for (const tool of createTools(runtime, sessionId, defineTool)) {
        disposers.push(scope.tools.register(tool));
      }
    } catch (error) {
      for (const dispose of disposers) {
        try {
          dispose?.();
        } catch {
          // ignore
        }
      }
      warn("could not install into session " + sessionId + ": " + String(error));
      installed.set(agent, () => {});
      return;
    }
    installed.set(agent, () => {
      for (const dispose of disposers) {
        try {
          dispose?.();
        } catch {
          // ignore
        }
      }
    });
  }

  /**
   * Keep one live session's extra writable roots equal to the project's mounts.
   * `registerWritableRoot` is a public DSH service method (dsh-sandbox-policy):
   * the grant is per session, runtime-only, and owned by the returned disposer.
   * Without the service we record `available: false` and grant nothing — the
   * panel says so instead of pretending the folders are writable.
   */
  function reconcileGrants(agent, project) {
    const folders = grantFolders(project.folder, loadFoldersSync(store, project.id).folders);
    const key = folders.join("\n");
    const current = grants.get(agent);
    if (current !== undefined && current.key === key) return;

    current?.dispose();
    const policy = lookupService(agent.ctx, "sandboxPolicy") ?? lookupService(ctx, "sandboxPolicy");
    if (policy === undefined || typeof policy.registerWritableRoot !== "function") {
      grants.set(agent, { key, available: false, granted: 0, dispose: () => {} });
      return;
    }
    sandboxSeen = true;
    if (agent.session === undefined || agent.session === null) {
      grants.set(agent, { key, available: true, granted: 0, dispose: () => {} });
      return;
    }
    const disposers = [];
    let granted = 0;
    for (const folder of folders) {
      try {
        const dispose = policy.registerWritableRoot(agent.session, folder);
        if (typeof dispose === "function") disposers.push(dispose);
        granted += 1;
      } catch (error) {
        warn("cannot grant " + folder + " to session " + agent.id + ": " + String(error?.message ?? error));
      }
    }
    grants.set(agent, {
      key,
      available: true,
      granted,
      dispose: () => {
        for (const dispose of disposers) {
          try {
            dispose?.();
          } catch {
            // ignore
          }
        }
      }
    });
  }

  function releaseGrants(agent) {
    grants.get(agent)?.dispose();
    grants.delete(agent);
  }

  async function sync(agent) {
    let role;
    try {
      role = await registry.roleOf(agent.id);
    } catch {
      return;
    }
    if (role.project === null) {
      releaseGrants(agent);
      return;
    }
    install(agent, role);
    reconcileGrants(agent, role.project);
    await refresh(agent.id);
  }

  const syncAll = () => {
    for (const agent of ctx.agents.list()) {
      void sync(agent).catch((error) => warn("sync failed: " + String(error)));
    }
  };

  syncAll();
  ctx.on("agent/created", ({ agent }) => {
    // Register before the first step is prepared: a new thread must see the board on step one.
    try {
      const role = registry.roleOfSync(agent.id);
      if (role.project !== null) {
        install(agent, role);
        reconcileGrants(agent, role.project);
      }
    } catch (error) {
      warn("sync install failed: " + String(error));
    }
    void sync(agent).catch((error) => warn("sync failed: " + String(error)));
  });
  let lastSweep = 0;
  ctx.on("agent/status", () => {
    const now = Date.now();
    if (now - lastSweep < 1500) return;
    lastSweep = now;
    syncAll();
  });
  ctx.on("agent/disposed", ({ agent }) => {
    installed.get(agent)?.();
    installed.delete(agent);
    releaseGrants(agent);
    textCache.delete(agent.id);
  });

  const timer = setInterval(syncAll, REFRESH_MS);
  ctx.effect(() => () => clearInterval(timer), "dsh-project-hub: refresh timer");

  ctx.effect(
    () => () => {
      for (const dispose of installed.values()) dispose();
      installed.clear();
      for (const grant of grants.values()) grant.dispose();
      grants.clear();
      textCache.clear();
    },
    "dsh-project-hub: sessions"
  );

  try {
  registerHubCommand(ctx, runtime);
  } catch (error) {
    warn("could not register /hub: " + String(error));
  }

  info("ready; data in " + store.root);
  breadcrumb("apply done");
}

export { createTools };
