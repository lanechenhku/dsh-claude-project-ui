// Browser-half checks: i18n fallback, board ordering, the dialog container, and
// the DOM injection that puts a button inside dsh-threads' own folder card.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { vendoredBody } from "../scripts/sync-client.mjs";
//
// The browser half is one self-contained bundle (the client module loader
// evaluates it as a script), so it is imported here the way the loader does it:
// a stubbed window captures the factory, which is then called with a stubbed
// require. Its __test surface is the plugin's only test seam.

/** A minimal element that supports exactly what the injector touches. */
function makeElement(tag, options) {
  const settings = options || {};
  const element = {
    tag,
    className: settings.className || "",
    textContent: settings.text || "",
    attributes: {},
    children: [],
    handlers: {},
    parent: null,
    style: { cssText: "" },
    type: "",
    setAttribute(name, value) {
      element.attributes[name] = String(value);
    },
    getAttribute(name) {
      return Object.hasOwn(element.attributes, name) ? element.attributes[name] : null;
    },
    appendChild(child) {
      child.parent = element;
      element.children.push(child);
      return child;
    },
    addEventListener(type, handler) {
      if (!Array.isArray(element.handlers[type])) element.handlers[type] = [];
      element.handlers[type].push(handler);
    },
    click() {
      for (const handler of element.handlers.click || []) handler({});
    },
    matches(selector) {
      if (selector.startsWith(".")) return element.className.split(/\s+/).filter(Boolean).includes(selector.slice(1));
      if (selector.startsWith("[") && selector.endsWith("]")) return Object.hasOwn(element.attributes, selector.slice(1, -1));
      return false;
    },
    closest(selector) {
      let node = element;
      while (node !== null && node !== undefined) {
        if (typeof node.matches === "function" && node.matches(selector)) return node;
        node = node.parent;
      }
      return null;
    },
    querySelector(selector) {
      for (const child of element.children) {
        if (child.matches(selector)) return child;
        const deeper = child.querySelector(selector);
        if (deeper !== null) return deeper;
      }
      return null;
    },
    querySelectorAll(selector) {
      const found = [];
      for (const child of element.children) {
        if (child.matches(selector)) found.push(child);
        found.push(...child.querySelectorAll(selector));
      }
      return found;
    }
  };
  return element;
}

/** A document holding one dsh-threads project-settings folder card. */
function makeThreadsDocument(path) {
  const body = makeElement("body", { className: "app" });
  const settings = makeElement("div", { className: "dsht-dialog dsht-settings" });
  const main = makeElement("div", { className: "dsht-settings-main" });
  const block = makeElement("div", { className: "dsht-setting-block" });
  const pathNode = makeElement("div", { className: "dsht-setting-path dsht-mono" });
  pathNode.setAttribute("title", path);
  pathNode.textContent = path;
  block.appendChild(pathNode);
  main.appendChild(block);
  settings.appendChild(main);
  body.appendChild(settings);
  const doc = {
    body,
    block,
    createElement: (tag) => makeElement(tag),
    querySelector: (selector) => body.querySelector(selector),
    querySelectorAll: (selector) => body.querySelectorAll(selector)
  };
  return doc;
}

/** A document just rich enough to prove the dialog container is created once. */
function makeFakeDocument() {
  const body = makeElement("body");
  const byId = new Map();
  const appendChild = body.appendChild;
  body.appendChild = (child) => {
    const appended = appendChild(child);
    if (typeof child.id === "string" && child.id.length > 0) byId.set(child.id, child);
    return appended;
  };
  return {
    body,
    createElement: (tag) => makeElement(tag),
    getElementById: (id) => byId.get(id) ?? null
  };
}

/** Load the browser half the way the client module loader does. */
async function loadClient(clientPath) {
  const captured = { spec: null };
  globalThis.window = { __ModuleLoader__: { load: (spec) => { captured.spec = spec; } } };
  const module = await import(clientPath);
  void module;
  if (captured.spec === null) throw new Error("the client bundle never called the module loader");
  if (captured.spec.id !== "dsh-claude-project-ui") throw new Error("unexpected module id " + captured.spec.id);
  const react = {
    // A lightweight element node: component functions can be called directly in
  // checks (they execute their bodies, and a missing prop still throws), while
  // nothing in the bundle needs a real renderer.
  createElement: (type, props) => ({ type, props: props ?? {} }),
    useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    Fragment: "Fragment"
  };
  // The vendored threads half is inlined into this bundle and requires the same
  // modules the real loader hands it (react/jsx-runtime, react-dom, the primitives
  // package). Without them its factory body throws before registering anything,
  // which is exactly what a stubbed require would hide.
  const jsx = (type, props) => ({ type, props });
  const primitives = new Proxy({}, { get: () => () => null });
  const modules = {
    react,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "react-dom": { createPortal: (node) => node },
    "@deepseek-ai/dsh-client-ui-primitives": primitives
  };
  return captured.spec.factory((name) => modules[name]);
}

function makeFakeContext() {
  const registered = [];
  const dictionaries = [];
  const effects = [];
  const localeEvents = [];
  const slots = {
    inject(name, factory) {
      const result = factory();
      if (result !== undefined) registered.push({ name, spec: result.spec, component: result.component });
    },
    register(spec, component) {
      return { spec, component };
    }
  };
  const locale = {
    getLocale: () => ({ active: "en", locales: ["en", "zh"], revision: 1 }),
    register(namespace, messages) {
      dictionaries.push({ namespace, messages });
      return () => {};
    },
    bind: () => (key) => key
  };
  const tabs = {
    register(spec) {
      return spec;
    }
  };
  const ctx = {
    get(name) {
      if (name === "slots") return slots;
      if (name === "locale") return locale;
      if (name === "sidebarRightTabs") return tabs;
      if (name === "sidebarRight") return { openTab: () => {} };
      return undefined;
    },
    effect(factory) {
      // Cordis runs the factory now and owns the returned disposer.
      const dispose = factory();
      effects.push(typeof dispose === "function" ? dispose : () => {});
      return () => {};
    },
    on(event) {
      localeEvents.push(event);
      return () => {};
    }
  };
  return { ctx, registered, dictionaries, effects, localeEvents, slots, locale };
}

export async function runClientChecks(check, clientPath) {
  const plugin = await loadClient(clientPath);
  const helpers = plugin.__test;

  /** Evaluate the patched vendored factory body just to reach its pure sidebar helpers. */
  function vendoredSidebarHelpers() {
    const body = vendoredBody();
    const marker = "return module.exports;";
    const at = body.lastIndexOf(marker);
    if (at < 0) throw new Error("vendored body has no module.exports return");
    const jsx = (type, props) => ({ type, props });
    const modules = {
      react: { useState: (initial) => [initial, () => {}], useEffect() {}, useCallback: (fn) => fn, useSyncExternalStore: (subscribe, get) => get(), Fragment: "Fragment", createElement: () => ({}) },
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
      "react-dom": { createPortal: (node) => node },
      "@deepseek-ai/dsh-client-ui-primitives": new Proxy({}, { get: () => () => null })
    };
    return new Function("require", body.slice(0, at) + "return { rowSelector, projectOnlyWorkspaces, sidebarCss };")((name) => modules[name]);
  }

  check("client inject: the nested uiSession.sessionStatus service is declared (DSH >=0.2.2-rc.2 Cordis rule)", () => {
    if (!Array.isArray(plugin.inject) || !plugin.inject.includes("uiSession.sessionStatus")) {
      throw new Error("the client plugin must inject uiSession.sessionStatus; without it Cordis throws on ctx.uiSession.sessionStatus and syncKinds never runs");
    }
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));
    if (!Array.isArray(pkg.dsh?.client?.inject) || !pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-session-status")) {
      throw new Error("dsh.client.inject must list @deepseek-ai/dsh-client-ui-session-status");
    }
    const source = readFileSync(clientPath, "utf8");
    const begin = source.indexOf("// ===== BEGIN VENDORED @kyf-eng/dsh-threads client");
    const end = source.indexOf("// ===== END VENDORED @kyf-eng/dsh-threads client");
    const block = source.slice(begin, end);
    const match = block.match(/const inject = \[([\s\S]*?)\];/);
    if (match === null || !match[1].includes('"uiSession.sessionStatus"')) {
      throw new Error("the vendored client's own inject list must also declare uiSession.sessionStatus");
    }
  });

  check("sidebar: DSH 0.3 row keys match our selectors; project-only hidden, mixed kept, blank/archived rules intact", () => {
    const { rowSelector, projectOnlyWorkspaces, sidebarCss } = vendoredSidebarHelpers();
    // DSH 0.3.0-rc.4 Rows.tsx: workspace rows are workspace:${group.key} with group.key = workspace.workspaceId;
    // session rows are session:${node.id}; overflow buttons are overflow:${group.key}.
    if (rowSelector("workspace", "ws-only") !== '[data-row-key="workspace:ws-only"]') throw new Error("workspace selector changed");
    if (rowSelector("session", "s-main") !== '[data-row-key="session:s-main"]') throw new Error("session selector changed");
    if (rowSelector("overflow", "ws-only") !== '[data-row-key="overflow:ws-only"]') throw new Error("overflow selector changed");
    const sessions = {
      "s-main": { origin: "user" },
      "s-thread": { origin: "user" },
      "s-other": { origin: "user" },
      "s-blank": { origin: "user", blank: true }
    };
    const projectSessions = new Set(["s-main", "s-thread"]);
    const workspaces = [
      { workspaceId: "ws-only", sessionIds: ["s-main", "s-thread", "s-blank"] },
      { workspaceId: "ws-mixed", sessionIds: ["s-main", "s-other"] },
      { workspaceId: "ws-other", sessionIds: ["s-other"] }
    ];
    // A non-current blank session is not shown by DSH, so ws-only is project-only; the mixed and unrelated ones stay.
    const hidden = projectOnlyWorkspaces(workspaces, sessions, new Set(), projectSessions, undefined);
    if (JSON.stringify(hidden) !== JSON.stringify(["ws-only"])) throw new Error("projectOnlyWorkspaces changed: " + JSON.stringify(hidden));
    // The current blank session is shown -> its workspace is mixed and stays visible.
    const withCurrentBlank = projectOnlyWorkspaces([{ workspaceId: "ws-blank", sessionIds: ["s-main", "s-blank"] }], sessions, new Set(), projectSessions, "s-blank");
    if (withCurrentBlank.length !== 0) throw new Error("a current blank session must keep its workspace visible");
    // An archived extra session is not shown -> the workspace becomes project-only.
    const withArchived = projectOnlyWorkspaces([{ workspaceId: "ws-arch", sessionIds: ["s-main", "s-other"] }], sessions, new Set(["s-other"]), projectSessions, undefined);
    if (JSON.stringify(withArchived) !== JSON.stringify(["ws-arch"])) throw new Error("archived non-project sessions must not keep a workspace visible");
    const css = sidebarCss({ threads: new Set(["s-thread"]), mains: new Map([["s-main", {}]]), hiddenWorkspaces: new Set(["ws-only"]) });
    for (const selector of [
      '[data-row-key="session:s-main"]',
      '[data-row-key="session:s-thread"]',
      '[data-row-key="workspace:ws-only"]',
      '[data-row-key="overflow:ws-only"]'
    ]) {
      if (!css.includes(selector)) throw new Error("generated sidebar CSS lost " + selector + ": " + css);
    }
    if (!css.includes("display:none!important")) throw new Error("generated sidebar CSS does not hide rows: " + css);
    if (css.includes("ws-mixed")) throw new Error("a mixed workspace must never be hidden: " + css);
  });
  const { MESSAGES, translate, normalizeLang, sortProjects, relativeTime, findProjectByFolder, toneOf, threadCode, taskStatus, createThreadsInjector, langStore, dialogStore, emptyBoard, boardState } = helpers;
  const { TAB_ID, OVERLAY_ID, SETTINGS_SECTION_ID, NS, threadsVersionWarning, THREADS_BASELINE } = helpers;
  const { resolveLanguage, normalizeClientSettings, sameSettings, SETTINGS_DEFAULTS, settingsStore, panelStore } = helpers;
  const { pickFolderFrom, pickerAvailableFrom, pickerAvailable } = helpers;
  const { conventionsBlock, conventionsLine, CONVENTIONS_ANCHOR_ID } = helpers;
  const { formatTokens, formatExact, formatShare, bucketBlock, usageBlock } = helpers;
  const { projectIconId, PROJECT_ICON_IDS, PROJECT_ICON_CHOICES } = helpers;
  const { createSettingsInjector, focusSettingsNameInput, noCurrentProjectNote, installView, sidebarProjectOrder, threadsConflictView } = helpers;
  const { autoResolvePlan, autoResolveDue } = helpers;
  const { BoardBoundary, stackLines, CurrentProjectExtras } = helpers;
  const tZh = (key, params) => translate("zh", key, params);


  /**
   * The owner=vendored page: the upstream package is disabled, so our inlined
   * copy is the only thread half. Nobody exercised this path before 0.5.1
   * shipped — with the real package enabled the vendored half never runs, so
   * "the copy only works while the thing it replaces is installed" stayed
   * invisible. Two things live only here: the dictionary (raw keys read as
   * mojibake) and the data path (no rows read as "the board does not load").
   * Both are asserted below. This check runs first because mounting is one-shot
   * per page load (vendoredThreadsMounted in the bundle).
   */
  check("vendored: upstream disabled still mounts the thread half with locale and data", async () => {
    const { THREADS_OWNER_ROUTE } = plugin.__test;
    // The gate itself, both ways: an explicit vendored mounts, everything else yields.
    if (!helpers.shouldMountThreads("vendored")) throw new Error("owner=vendored must mount");
    for (const owner of ["upstream", "unknown", null, undefined, ""]) {
      if (helpers.shouldMountThreads(owner)) throw new Error("only an explicit vendored may mount, got " + String(owner));
    }
    const fake = makeFakeContext();
    // Cordis exposes every injected service as a ctx property (that is how the
    // vendored half reads them: ctx.locale, ctx.slots, ctx.uiSession …), while our
    // own half goes through ctx.get(). Both have to be there, exactly as in the
    // real client.
    const status = { subscribe: () => () => {}, getSnapshot: () => new Map() };
    /** Every service the vendored half reads, on top of the ones our own half needs. */
    const attachServices = (target) =>
      Object.assign(target.ctx, {
        slots: target.slots,
        locale: target.locale,
        resources: { register: () => () => {} },
        sessions: { list: { getSnapshot: () => ({ byId: {} }) }, retain: () => ({ release: () => {} }) },
        sidebarRightTabs: { register: (spec) => spec },
        sidebarRight: { openTab: () => {}, openResource: () => {} },
        layout: { selectPanel: () => {}, toggleSidebar: () => {} },
        uiWorkspace: { openSession: () => {}, pickDirectory: async () => null },
        workspaces: { pinSession: () => {}, unpinSession: () => {} },
        uiSession: { sessionStatus: status, registerPendingInteraction: () => () => {} },
        uiConversation: { events: { register: (spec) => () => spec } }
      });
    // The bundle reports a failed mount through console.warn; keep those lines so
    // a broken copy fails here with the reason instead of a bare "not mounted".
    const warnings = [];
    const realWarn = console.warn;
    console.warn = (...args) => { warnings.push(args.map((arg) => String(arg)).join(" ")); };
    attachServices(fake);
    const rpc = [];
    const elements = [];
    const realFetch = globalThis.fetch;
    const realDocument = globalThis.document;
    const replies = {
      ping: { ok: true },
      "sessions.kinds": { threads: ["thread-1"], mains: [{ id: "main-1" }] },
      "threads.resolved": [],
      "notifications.describe": [],
      "projects.list": { projects: [{ id: "p1", title: "P", icon: "folder", mainSessionId: "main-1", threads: [], lastActivity: "2026-12-01T00:00:00.000Z", pinned: false, archived: false }] }
    };
    globalThis.fetch = async (url, init) => {
      const body = init !== undefined && typeof init.body === "string" ? JSON.parse(init.body) : null;
      const method = body === null ? null : body.method;
      rpc.push({ url: String(url), method });
      const payload = String(url) === THREADS_OWNER_ROUTE
        ? { ok: true, threads: { owner: "vendored" }, vendored: { mounted: true } }
        : { ok: true, result: replies[method] === undefined ? {} : replies[method] };
      return { ok: true, status: 200, json: async () => payload };
    };
    // The vendored half writes its generated sidebar rule into document.head; a
    // style element that actually receives the host's answer is this check's
    // proof that the snapshot was read, not just requested.
    // A style element is created once and reused afterwards, like a real document:
    // writeSidebarCss() looks the tag up again on every publish, so a stub that
    // always answers null would count two sheets where the page has one.
    let sidebarSheet = null;
    globalThis.document = {
      head: { appendChild: () => {} },
      querySelectorAll: () => [],
      querySelector: (selector) => (String(selector).includes("data-plugin-css") ? sidebarSheet : null),
      createElement: () => {
        const element = { dataset: {}, textContent: "" };
        elements.push(element);
        if (sidebarSheet === null) sidebarSheet = element;
        return element;
      }
    };
    // A second apply — a hot reload, a reconnected page, a duplicate registration —
    // must not stack another section, which is exactly what "两套列表" looks like.
    // It runs while the owner stub is still installed, or the second attempt would
    // simply fail to ask and prove nothing.
    const again = makeFakeContext();
    attachServices(again);
    try {
      plugin.apply(fake.ctx);
      await new Promise((resolve) => setTimeout(resolve, 450));
      plugin.apply(again.ctx);
      await new Promise((resolve) => setTimeout(resolve, 150));
    } finally {
      console.warn = realWarn;
      globalThis.fetch = realFetch;
      if (realDocument === undefined) delete globalThis.document;
      else globalThis.document = realDocument;
    }
    // 1. The dictionary reached the locale service, in both languages: this is
    //    what the user reads as 乱码 when it does not happen (raw i18n keys).
    const dictionary = fake.dictionaries.find((entry) => entry.namespace === "dshThreads");
    if (dictionary === undefined) throw new Error("the vendored half never registered its dictionary — the sidebar would show raw keys" + (warnings.length === 0 ? "" : " (mount said: " + warnings.join("; ") + ")"));
    const zh = dictionary.messages.zh;
    const en = dictionary.messages.en;
    if (zh === undefined || en === undefined) throw new Error("the vendored dictionary is not bilingual");
    if (Object.keys(zh).length < 150) throw new Error("a short dictionary reached the locale service: " + Object.keys(zh).length);
    if (zh.panel !== "项目" || en.panel !== "Projects") throw new Error("the projects panel label is not translated: " + zh.panel + " / " + en.panel);
    if (zh["side.title"] !== "项目" || en["side.title"] !== "Projects") throw new Error("the sidebar section title is not translated: " + zh["side.title"]);
    // 2. The half registered its own surfaces: the panel page, the sidebar entry
    //    and the sidebar section. Without these the user sees no projects at all.
    const specs = fake.registered.map((entry) => entry.spec);
    if (!specs.some((spec) => spec.name === "main" && spec.key === "dsh-threads-projects")) throw new Error("the vendored projects panel never registered");
    if (!specs.some((spec) => spec.name === "sidebar.panellist" && spec.id === "dsh-threads-projects")) throw new Error("the vendored sidebar entry never registered");
    if (!specs.some((spec) => spec.name === "shell.overlay" && spec.id === "dsh-threads-sidebar-projects")) throw new Error("the vendored sidebar section never registered");
    // 3. It asked the host for its data, through the plugin's own RPC.
    if (!rpc.some((call) => call.url === THREADS_OWNER_ROUTE)) throw new Error("the vendored half never asked who owns the thread half");
    const methods = rpc.filter((call) => call.url === "api/dsh-threads").map((call) => call.method);
    if (!methods.includes("sessions.kinds")) throw new Error("the vendored half never read the host snapshot: " + JSON.stringify(methods));
    // 4. The answer was consumed, AND it is the thing that keeps a single list on
    //    screen: the generated stylesheet hides the native row of a project
    //    session. Without it the native workspace list stays visible next to the
    //    projects section — the "two lists stacked" the user reported.
    if (elements.length !== 1) throw new Error("expected exactly one generated sidebar stylesheet, got " + elements.length);
    const sheet = String(elements[0].textContent);
    if (!sheet.includes("session:thread-1")) throw new Error("the host snapshot was requested but never applied to the sidebar: " + JSON.stringify(sheet));
    if (!sheet.includes("display:none!important")) throw new Error("the generated rule does not hide the native row: " + JSON.stringify(sheet));
    // 5. One list, not two: the section mounts once per page load
    //    (vendoredThreadsMounted).
    if (again.dictionaries.some((entry) => entry.namespace === "dshThreads")) {
      throw new Error("a second apply registered the thread dictionary again — two project sections would render");
    }
    if (again.registered.some((entry) => entry.spec !== undefined && entry.spec.id === "dsh-threads-sidebar-projects")) {
      throw new Error("a second apply registered the sidebar section again — two lists would render");
    }
  });

  /**
   * src/client.js without the vendored upstream block.
   *
   * The bundle carries two programs now (ours and the vendored threads half, see
   * vendor/dsh-threads/VENDORED.md). Source-wide assertions — the i18n ledger, the
   * dialog entry points — must only look at the half this repo writes.
   */
  const VENDORED_BEGIN = "// ===== BEGIN VENDORED @kyf-eng/dsh-threads client";
  const VENDORED_END = "// ===== END VENDORED @kyf-eng/dsh-threads client";
  const ourSource = () => {
    const source = readFileSync(clientPath, "utf8");
    const begin = source.indexOf(VENDORED_BEGIN);
    const end = source.indexOf(VENDORED_END);
    if (begin < 0 || end < begin) throw new Error("the vendored block markers are gone from src/client.js");
    return source.slice(0, begin) + source.slice(end + VENDORED_END.length);
  };
  const fullSource = () => readFileSync(clientPath, "utf8");

  check("install: the notice offers a click only when a click can work", () => {
    const { installView } = helpers;
    // No payload (older host / first snapshot): no button, no copy fallback.
    const unknown = installView(null);
    if (unknown.known || unknown.canClick || unknown.command !== null) throw new Error("a missing payload must offer nothing");
    // A CLI profile: the button, and the pinned command to copy as fallback.
    const api = installView({
      mode: "install",
      available: true,
      command: "dsh plugin --profile web add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'",
      profile: "web",
      tag: "v0.2.0-baseline"
    });
    if (!api.canClick || api.needsEnable) throw new Error("a reachable plugin manager must offer the install click");
    if (!String(api.command).includes("v0.2.0-baseline")) throw new Error("the fallback command must pin the fork tag");
    // Desktop: DSH's CLI refuses that profile, so no command is offered at all.
    const desktop = installView({ mode: "install", available: true, command: null, profile: "desktop" });
    if (desktop.command !== null) throw new Error("Desktop must not offer a command its CLI rejects");
    // The package is saved but not selected: the click enables, it does not install.
    const enable = installView({ mode: "enable", available: true, command: null, profile: "web" });
    if (!enable.needsEnable || !enable.canClick) throw new Error("a saved-but-unselected bundle must offer enable");
    // Configured and selected: nothing to click, one restart to say.
    const done = installView({ mode: "done", available: false, command: null, profile: "web" });
    if (done.canClick || done.mode !== "done") throw new Error("an installed bundle must not offer a click");
    // No plugin manager on this host: no click, but the manual path stays.
    const manual = installView({ mode: "install", available: false, command: "dsh plugin --profile web add 'x'", profile: "web" });
    if (manual.canClick || manual.command === null) throw new Error("no plugin manager must fall back to the command");
  });

  check("install: a failure says what the user can do, in both languages", () => {
    const { installFailureText } = helpers;
    for (const [lang, table] of Object.entries(MESSAGES)) {
      for (const key of ["board.install.button", "board.install.confirm", "board.install.enableButton", "board.install.running",
        "board.install.applied", "board.install.restart", "board.install.skip", "board.install.failed", "board.install.buildBlocked",
        "board.install.pnpmMissing", "board.install.manual", "board.install.manualMarket", "board.install.copy", "board.install.copied",
        "board.install.configured"]) {
        if (typeof table[key] !== "string" || table[key].length === 0) throw new Error(lang + " is missing " + key);
      }
      // A blocked build script names the packages: that is the actionable failure.
      const blocked = installFailureText(translate.bind(null, lang), {
        ok: false,
        kind: "build-blocked",
        pendingBuilds: ["esbuild", "protobufjs"]
      });
      if (!blocked.includes("esbuild")) throw new Error(lang + " did not name the blocked build: " + blocked);
      // No pnpm at all has its own sentence, not the generic one.
      const noPnpm = installFailureText(translate.bind(null, lang), { ok: false, kind: "pnpm-missing" });
      if (noPnpm !== translate(lang, "board.install.pnpmMissing")) throw new Error(lang + " lost the pnpm-missing sentence");
      // Anything else shows DSH's own message instead of swallowing it.
      const other = installFailureText(translate.bind(null, lang), { ok: false, code: "incompatible-version", message: "needs DSH >=0.3" });
      if (!other.includes("needs DSH >=0.3")) throw new Error(lang + " dropped the host's message: " + other);
      // An answer with no message still says something (the code).
      const bare = installFailureText(translate.bind(null, lang), { ok: false, code: "no-api" });
      if (!bare.includes("no-api")) throw new Error(lang + " lost the code: " + bare);
    }
  });

  check("board: three states, never fewer", () => {
    const project = { id: "p", title: "P", folder: "/tmp/p", threads: [], tasks: [] };
    // Not installed: the panel must not claim "no projects yet" — there is
    // nothing the user could create, the provider is absent.
    if (boardState({ projects: [], threads: { installed: false, signals: {}, projects: 0 } }) !== "no-threads") {
      throw new Error("missing dsh-threads must read as no-threads");
    }
    // Installed, nothing created yet: the old empty line is the accurate copy.
    if (boardState({ projects: [], threads: { installed: true, signals: {}, projects: 0 } }) !== "no-projects") {
      throw new Error("installed with no projects must read as no-projects");
    }
    if (boardState({ projects: [project], threads: { installed: true, signals: {}, projects: 1 } }) !== "board") {
      throw new Error("installed with projects must read as board");
    }
    // Leftover records without the provider: the notice wins, the cards do not
    // render underneath it (the stale file must not look like a live board).
    if (boardState({ projects: [project], threads: { installed: false, signals: {}, projects: 1 } }) !== "no-threads") {
      throw new Error("leftover projects must not render as a live board");
    }
    // A host that does not report the flag (older build / first snapshot) counts
    // projects instead of announcing "not installed" without evidence.
    if (boardState({ projects: [project] }) !== "board") throw new Error("no flag + projects must read as board");
    if (boardState({ projects: [] }) !== "no-projects") throw new Error("no flag + no projects must read as no-projects");
    if (boardState(emptyBoard()) !== "no-projects") throw new Error("the pre-load snapshot must not claim no-threads");
    for (const [lang, table] of Object.entries(MESSAGES)) {
      for (const key of ["board.noThreads.title", "board.noThreads.body", "board.noThreads.works", "board.noThreads.hint", "board.noThreads.leftover"]) {
        if (typeof table[key] !== "string") throw new Error(lang + " is missing " + key);
      }
    }
  });


  check("conventions: the board line has two states, and neither fires without a project", () => {
    const project = { id: "p", title: "P", folder: "/tmp/p", threads: [], tasks: [] };
    const snapshot = (count) => ({
      projects: [project],
      currentProjectId: "p",
      conventions: { projectId: "p", items: Array.from({ length: count }, (_, index) => ({ id: "k-" + index, title: "x" })) }
    });
    // No current project: there is nothing to write a convention FOR, so the
    // board stays quiet instead of pointing at an editor with no target.
    if (conventionsLine({ projects: [project], currentProjectId: null, conventions: { projectId: null, items: [] } }) !== null) {
      throw new Error("a line without a current project points at an editor with no target");
    }
    // No conventions: the invitation.
    const empty = conventionsLine(snapshot(0));
    if (empty === null || empty.mode !== "empty") throw new Error("an empty list must show the invitation line");
    // With conventions: the count, and the same click into the editor.
    const counted = conventionsLine(snapshot(3));
    if (counted === null || counted.mode !== "count" || counted.count !== 3) {
      throw new Error("a non-empty list must show how many: " + JSON.stringify(counted));
    }
    // A host that has not sent the block yet must not hang a line off it.
    if (conventionsLine({ projects: [project], currentProjectId: "p" }) !== null) {
      throw new Error("a missing conventions block must not show the line");
    }
    // A block for another project is not this project's list.
    if (conventionsLine({ projects: [project], currentProjectId: "p", conventions: { projectId: "q", items: [] } }) !== null) {
      throw new Error("another project's block must not drive this board");
    }
    if (conventionsLine(emptyBoard()) !== null) throw new Error("the pre-load snapshot showed the line");
    // The block is normalised: junk entries never reach the list.
    const junk = conventionsBlock({ projectId: "p", items: [{ id: "k-1", title: "t" }, null, { title: "no id" }] });
    if (junk.items.length !== 1 || junk.items[0].id !== "k-1") throw new Error("conventionsBlock kept junk entries");
    if (conventionsBlock(null).projectId !== null) throw new Error("a missing block must read as empty");
    if (emptyBoard().conventions.items.length !== 0) throw new Error("emptyBoard lost its conventions block");
  });

  check("conventions: the editor opens from the hint, and the examples fill the input", () => {
    // The board's line is a deep link: it opens the popover AT that section.
    panelStore.show({ bottom: 40, right: 300 }, "settings", "conventions");
    if (panelStore.getSnapshot().focus !== "conventions") throw new Error("the deep link did not ask for the section");
    // Switching views by hand clears it, so the section does not jump again.
    panelStore.setView("manage");
    if (panelStore.getSnapshot().focus !== null) throw new Error("the deep link survived a manual switch");
    panelStore.setView("settings");
    if (panelStore.getSnapshot().focus !== null) throw new Error("the deep link came back");
    panelStore.hide();
    // A plain open starts at the top of the popover.
    panelStore.show(null);
    if (panelStore.getSnapshot().focus !== null) throw new Error("a plain open inherited a deep link");
    panelStore.hide();

    const source = ourSource();
    if (!source.includes("h(ConventionsSection, { t, conventions })")) throw new Error("the ⚙ popover does not render the conventions editor");
    if (!source.includes("id: CONVENTIONS_ANCHOR_ID")) throw new Error("the section does not carry the anchor id");
    if (!/document\.getElementById\(CONVENTIONS_ANCHOR_ID\)/.test(source)) throw new Error("the deep link does not scroll to the section");
    // The board is the primary entry: one line in both states, and both open the
    // editor. The ⚙ section stays as the second entry (redundant by request).
    if (!/conventionsLine\(data\)/.test(source)) throw new Error("the board does not read the two-state line helper");
    if (!source.includes('conventionLine.mode === "empty"')) throw new Error("the board does not tell the two states apart");
    if (!source.includes('t("conventions.hintBoard")')) throw new Error("the board lost the empty-state invitation");
    if (!source.includes('t("conventions.lineCount", { count: conventionLine.count })')) throw new Error("the board does not show the count");
    if (!/panelStore\.show\(rect, "settings", "conventions"\)/.test(source)) throw new Error("the board line does not open the settings section");
    // The only write path is the host route; the client never touches storage.
    if (!/postConventions\(\{ projectId: conventions\.projectId/.test(source)) throw new Error("the editor does not post to the conventions route");
    if (CONVENTIONS_ANCHOR_ID !== "project-hub-conventions") throw new Error("the anchor id moved: " + CONVENTIONS_ANCHOR_ID);
    // Three examples exist in both languages: the empty state is one click from usable.
    for (const key of ["conventions.example1", "conventions.example2", "conventions.example3"]) {
      for (const [lang, table] of Object.entries(MESSAGES)) {
        if (typeof table[key] !== "string" || table[key].length === 0) throw new Error(lang + " is missing " + key);
      }
    }
  });


  check("project extras: token numbers read as 万/亿, with the exact count beside them", () => {
    // Below ten thousand the plain digits are clearer than a unit.
    if (formatTokens(0) !== "0" || formatTokens(9999) !== "9999") throw new Error("small counts lost their digits");
    if (formatTokens(10000) !== "1万") throw new Error("10000 = " + formatTokens(10000));
    if (formatTokens(12345) !== "1.2万") throw new Error("12345 = " + formatTokens(12345));
    if (formatTokens(123456789) !== "1.2亿") throw new Error("123456789 = " + formatTokens(123456789));
    // Junk never renders NaN in the panel.
    if (formatTokens(null) !== "0" || formatTokens(Number.NaN) !== "0") throw new Error("junk tokens did not read as zero");
    if (formatExact(1234567) !== "1,234,567") throw new Error("exact grouping: " + formatExact(1234567));
    if (formatExact(0) !== "0") throw new Error("exact zero");
    // Shares are percentages; an unknown share is an em dash, not 0%.
    if (formatShare(1000 / 1100) !== "91%") throw new Error("share: " + formatShare(1000 / 1100));
    if (formatShare(0.005) !== "0.5%") throw new Error("small share: " + formatShare(0.005));
    if (formatShare(null) !== "—") throw new Error("an unknown share must be an em dash");
    // The bucket set is repaired, not trusted: missing sums are recomputed.
    const full = bucketBlock({ uncached: 1, cacheRead: 2, cacheWrite: 3, output: 4 });
    if (full.input !== 6 || full.total !== 10) throw new Error("bucket sums: " + JSON.stringify(full));
    const partial = bucketBlock({ input: 5, output: 1 });
    if (partial.total !== 6) throw new Error("a missing total was not recomputed");
    if (bucketBlock(null).total !== 0) throw new Error("an empty bucket set must be zero");
  });

  check("project extras: the usage block keeps its shape and never invents numbers", () => {
    const empty = usageBlock(null);
    if (empty.projectId !== null || empty.rows.length !== 0 || empty.total.total !== 0 || empty.pending !== 0) {
      throw new Error("an unknown usage block must be empty");
    }
    const block = usageBlock({
      projectId: "p",
      pending: 2.7,
      total: { uncached: 10, output: 5 },
      rows: [
        { sessionId: "s1", n: 1, title: "one", usage: { uncached: 10, cacheRead: 0, cacheWrite: 0, output: 5 }, share: 0.5 },
        { sessionId: "s2", n: 2, title: "two", usage: null, share: null },
        null,
        { n: 3, title: "no session id" }
      ]
    });
    if (block.pending !== 2) throw new Error("pending was not truncated: " + block.pending);
    if (block.rows.length !== 2) throw new Error("junk rows leaked into the list");
    if (block.rows[0].usage.total !== 15) throw new Error("a row's total was not summed");
    if (block.rows[1].usage !== null) throw new Error("a missing row must stay null (the panel draws an em dash)");
    if (block.total.total !== 15) throw new Error("the project total: " + block.total.total);
  });


  check("project icons: the monochrome id set, manual choice first, stable hash after", () => {
    if (!PROJECT_ICON_IDS.includes("folder")) throw new Error("the 'no choice' default is not part of the set");
    if (PROJECT_ICON_CHOICES.includes("folder")) throw new Error("the hash fallback must exclude folder");
    if (PROJECT_ICON_CHOICES.length < 6) throw new Error("too few icons to pick from");
    // Ids, not emoji: every value is the id dsh-threads stores.
    for (const id of PROJECT_ICON_IDS) {
      if (!/^[a-z]+$/.test(id)) throw new Error("not a monochrome icon id: " + id);
    }
    // A manual choice wins for every id in the pickable set.
    for (const id of PROJECT_ICON_CHOICES) {
      if (projectIconId({ id: "p1", icon: id }) !== id) throw new Error("a manual icon was ignored: " + id);
    }
    // "folder" means "no choice": the fallback takes over and never returns folder.
    if (projectIconId({ id: "p1", icon: "folder" }) === "folder") throw new Error("the fallback returned folder");
    if (projectIconId({ id: "p1", icon: "not-an-icon" }) === "folder") throw new Error("an unknown icon must fall back");
    if (!PROJECT_ICON_CHOICES.includes(projectIconId({ id: "p1", icon: "not-an-icon" }))) {
      throw new Error("an unknown icon fell outside the id set");
    }
    // The same project always lands on the same icon (no flicker between opens).
    for (let index = 0; index < 20; index += 1) {
      const project = { id: "project-" + index, title: "T" + index };
      const first = projectIconId(project);
      if (first !== projectIconId(project)) throw new Error("the hash is not stable");
      if (!PROJECT_ICON_CHOICES.includes(first)) throw new Error("the hash left the set: " + first);
    }
    // Different projects spread over the set instead of all sharing one icon.
    const seen = new Set(Array.from({ length: 64 }, (_, index) => projectIconId({ id: "project-" + index })));
    if (seen.size < 4) throw new Error("the hash collapses to " + seen.size + " icons");
    // The source must draw those exact ids (SVG paths), never an emoji.
    const source = ourSource();
    if (!/h\(ProjectIconGlyph, \{\s*id: projectIconId\(project\)/.test(source)) throw new Error("the card does not draw the project icon");
    if (!source.includes('h(ProjectIconGlyph, { id: icon, size: 16 })')) throw new Error("the picker does not draw the monochrome glyphs");
    if (/[\u{1F300}-\u{1FAFF}]/u.test(source)) throw new Error("an emoji leaked into the panel");
  });





  check("auto-resolve: 3-day boundary, done only, and the marker round trade", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const now = Date.parse("2026-12-01T00:00:00.000Z");
    const at = (days) => new Date(now - days * DAY).toISOString();
    const thread = (extra) => ({ id: "t-" + (extra.n ?? 1), n: extra.n ?? 1, title: "T", state: "空闲", code: "idle", reportStatus: "done", at: at(3), ...extra });
    // Boundary: exactly 3 days is due, 2 days 23h is not.
    if (autoResolveDue(thread({}), now, 3, {}) !== true) throw new Error("exactly N days must be due");
    if (autoResolveDue(thread({ at: new Date(now - 3 * DAY + 3600000).toISOString() }), now, 3, {}) !== false) {
      throw new Error("just under N days must stay open");
    }
    // Only a clean finish: a decision, a block, a run or a resolved row is out.
    for (const reportStatus of ["needs_decision", "blocked", "failed", null]) {
      if (autoResolveDue(thread({ reportStatus }), now, 3, {}) !== false) throw new Error("a " + reportStatus + " report was auto-resolved");
    }
    // The decision reads `code` (an English code from threadStateCode()), never
    // `state` (the localised row label). 0.5.1/0.5.2 compared the label, so this
    // list never matched and an already-resolved row was re-judged; the two rows
    // after the loop pin both halves — a Chinese label must not decide, the code
    // must.
    for (const code of ["running", "queued", "waiting", "resolved"]) {
      if (autoResolveDue(thread({ code }), now, 3, {}) !== false) throw new Error("a " + code + " thread was auto-resolved");
    }
    // label "已解决" + code "idle" IS due: the label is ignored.
    if (autoResolveDue(thread({ state: "已解决" }), now, 3, {}) !== true) throw new Error("the localised label still gates the decision");
    // label "空闲" + code "resolved" is NOT: the code is what counts.
    if (autoResolveDue(thread({ state: "空闲", code: "resolved" }), now, 3, {}) !== false) throw new Error("the state code was ignored");
    // Already moved: the marker stops a second judgement.
    if (autoResolveDue(thread({}), now, 3, { "t-1": at(1) }) !== false) throw new Error("a marked thread was judged twice");
    // The config window is what moves the boundary: 2 days is enough at N=2.
    if (autoResolveDue(thread({ at: at(2) }), now, 2, {}) !== true) throw new Error("N=2 did not apply");
    // A whole snapshot: due list + reopen list (a marked id that is open again).
    const projects = [
      { threads: [thread({ id: "old", n: 1 }), thread({ id: "fresh", n: 2, at: at(1) }), thread({ id: "reopened", n: 3, at: at(1) })] }
    ];
    const plan = autoResolvePlan(projects, now, 3, { reopened: at(10) });
    if (plan.due.join(",") !== "old") throw new Error("the wrong thread is due: " + plan.due.join(","));
    if (!plan.reopen.includes("reopened")) throw new Error("a reopened thread was not detected");
    // The resolution itself and the "自动" badge are wired.
    const source = ourSource();
    if (!source.includes('callThreadsHost("threads.resolve", { id })')) throw new Error("auto-resolve does not call dsh-threads");
    if (!source.includes('localStorage.getItem(AUTO_RESOLVE_KEY)')) throw new Error("the marker store is missing");
    if (!source.includes("thread.autoResolved === true")) throw new Error("the auto badge is not rendered");
    for (const key of ['"autoResolve.badge"', '"autoResolve.title"', '"autoResolve.saved"', '"autoResolve.clamped"']) {
      if (!source.includes(key)) throw new Error("the auto-resolve UI is missing " + key);
    }
    if (!source.includes('input.setAttribute("min", "1")') || !source.includes('input.setAttribute("max", "30")')) {
      throw new Error("the days input is not bounded in the UI");
    }
  });





  check("board: CurrentProjectExtras renders when t reaches it (the blank board's real cause)", () => {
    const project = {
      id: "p1",
      title: "P",
      goal: "",
      folder: "/tmp/p",
      extraFolders: [],
      icon: "folder",
      activity: "2026-12-01T00:00:00.000Z",
      threads: []
    };
    const usage = usageBlock(null);
    const element = CurrentProjectExtras({ project, usage, t: tZh, lang: "zh", sandboxAvailable: true });
    if (element === null || element === undefined) throw new Error("the extras rendered nothing");
    // The crash class must stay loud: a missing t is a TypeError, not a blank.
    let threw = false;
    try {
      CurrentProjectExtras({ project, usage, lang: "zh" });
    } catch (error) {
      threw = error instanceof TypeError;
    }
    if (!threw) throw new Error("a missing t no longer fails loudly");
    // The actual bug was the call site, which no props test can see.
    if (!/h\(CurrentProjectExtras,\s*\{[^}]*\bt,/.test(ourSource())) {
      throw new Error("BoardTab does not pass t to CurrentProjectExtras");
    }
  });

  check("settings: the auto-memory block opens its panel, or names the path, and folds the manual", () => {
    const source = ourSource();
    // The target is dsh-auto-memory's own panel id, opened through the layout
    // service (its package has no DSH settings of its own).
    if (!source.includes('const AUTO_MEMORY_PANEL_ID = "auto-memory"')) throw new Error("the panel id is missing");
    if (!source.includes("layout.selectPanel(AUTO_MEMORY_PANEL_ID)")) throw new Error("the open button does not select the panel");
    if (!source.includes('ctx.inject(["layout"]')) throw new Error("the layout service is not injected");
    if (!source.includes('service("layout")')) throw new Error("the layout service has no fallback lookup");
    if (!source.includes("function openAutoMemoryPanel()")) throw new Error("no guarded opener");
    // No programmatic entry -> the literal path, and an honest "no settings" line.
    if (!source.includes('"memory.openPath"')) throw new Error("the fallback path is not rendered");
    if (!source.includes('"memory.noSettings"')) throw new Error("the block does not say it has no settings");
    // Long manual starts hidden and is a toggle, not a wall of text.
    if (!source.includes('details.setAttribute("style", "display:none;margin-top:4px")')) throw new Error("the manual is not collapsed by default");
    if (!source.includes('"memory.how"') || !source.includes('"memory.howHide"')) throw new Error("the fold toggle is missing");
    if (!source.includes('toggle.setAttribute("aria-expanded"')) throw new Error("the toggle has no aria state");
    // The path text is only revealed when the click cannot work.
    if (!source.includes('fallback.setAttribute("style", "display:none")')) throw new Error("the fallback path is not initially hidden");
  });

  check("board: the real failing payload renders the empty state, and a crash renders a readable pane", () => {
    // The exact shape the GUI reported: 29 projects, no current project, empty
    // usage, threads.projects as a NUMBER (not an array), no conflict.
    const projects = Array.from({ length: 29 }, (_, index) => ({ id: "project-" + index, title: "P" + index, threads: [] }));
    const real = {
      projects,
      workspaces: Array.from({ length: 21 }, (_, index) => ({ id: "w" + index })),
      currentProjectId: null,
      sandbox: { available: true },
      threads: { installed: true, owner: "vendored", projects: 29, conflict: false, error: null, upstream: { enabled: false, reason: null } },
      install: null,
      conventions: { projectId: null, projectTitle: null, items: [] },
      usage: { projectId: null, rows: [], total: null, pending: 0 }
    };
    // "board" (not loading, not an error), and the null current project keeps a
    // visible explanation instead of nothing.
    if (boardState(real) !== "board") throw new Error("the real payload fell into state " + boardState(real));
    const note = noCurrentProjectNote(tZh, real.projects.length);
    if (note === null || typeof note.title !== "string" || note.title.length === 0) throw new Error("no-current note is missing");
    if (note.body.length === 0 || note.hint.length === 0) throw new Error("the note lost its explanation");
    // usage.total = null must not reach arithmetic: it normalises to a zero block.
    const usage = usageBlock(real.usage);
    if (usage.total === null || typeof usage.total !== "object" || usage.total.total !== 0) throw new Error("usage.total did not normalise");
    if (!Array.isArray(usage.rows) || usage.rows.length !== 0) throw new Error("empty usage rows became " + JSON.stringify(usage.rows));
    if (conventionsLine(real) !== null) throw new Error("conventions rendered without a current project");
    // A render error becomes a visible report, never a blank pane.
    const derived = BoardBoundary.getDerivedStateFromError(new Error("boom"));
    if (!(derived.error instanceof Error) || derived.error.message !== "boom") throw new Error("the boundary did not keep the error");
    const stack = stackLines(new Error("boom"));
    if (typeof stack !== "string" || stack.length === 0) throw new Error("no stack excerpt");
    const source = ourSource();
    for (const expected of [
      "function BoardPane(props)",
      "h(BoardBoundary, { t }, h(BoardTab, props))",
      "console.error(\"[dsh-claude-project-ui] board render failed\"",
      "board.crashCopy",
      "slice(1, 4)",
      "(data.autoResolvedCount ?? 0) > 0",
      'typeof data.threads.projects === "number"'
    ]) {
      if (!source.includes(expected)) throw new Error("board crash handling is missing: " + expected);
    }
    // The tab registration uses the wrapping pane, not the bare tab.
    if (!fullSource().includes("}, BoardPane)")) throw new Error("the tab still registers the unwrapped BoardTab");
  });

  check("sidebar: the collapsed list is the first 8 rows, and the more row appears past 8", () => {
    const item = (id, pinned) => ({ id, title: "T-" + id, pinned });
    // #12's order is the input; the collapse is only a slice of it.
    const ordered = sidebarProjectOrder([
      item("p1", true),
      item("p2", true),
      item("r1", false),
      item("r2", false),
      item("r3", false),
      item("r4", false),
      item("r5", false),
      item("r6", false),
      item("r7", false)
    ]);
    const eight = ordered.slice(0, 8);
    if (ordered.length !== 9) throw new Error("the fixture lost a row");
    if (eight.length !== 8) throw new Error("9 rows did not collapse to 8");
    if (ordered.length > 8 !== true) throw new Error("9 rows must offer the more row");
    if (ordered.length - 8 !== 1) throw new Error("the hidden count is not 1");
    // 8 and 7 rows: everything shows, no more row (the condition is > 8).
    for (const count of [8, 7]) {
      const rows = Array.from({ length: count }, (_, index) => item("x" + index, false));
      const orderedRows = sidebarProjectOrder(rows);
      if (orderedRows.slice(0, 8).length !== count) throw new Error(count + " rows were truncated");
      if (orderedRows.length > 8) throw new Error(count + " rows offered a more row");
      if (orderedRows.length - 8 > 0) throw new Error(count + " rows reported a hidden count");
    }
    // The vendored list is upstream's slice again: no custom collapse rule left.
    const full = fullSource();
    for (const expected of ["const shown = expanded ? rows : rows.slice(0, 8);", "rows.length > 8 ?", "count: rows.length - 8"]) {
      if (!full.includes(expected)) throw new Error("the 8-row collapse is missing " + expected);
    }
    for (const gone of ["COLLAPSED_RECENT", "collapsedRowsOf", "useCollapsedRows", "collapsedProjectRows", "__dshProjectHubCollapsedRows"]) {
      if (full.includes(gone)) throw new Error("a custom collapse rule is still inlined: " + gone);
    }
    if (!full.includes("sidebarProjects(projects)")) throw new Error("the sidebar no longer sorts before slicing");
  });


  check("board: the upstream-copy banner, and the already-open error state", () => {
    // Only our copy: no banner, no error.
    const sole = threadsConflictView({ installed: true, owner: "vendored", upstream: { enabled: false, reason: null } });
    if (sole.banner !== false || sole.error !== false) throw new Error("a single provider must not be warned about");
    // Both enabled: the banner, still no error (the domain may not have been taken).
    const both = threadsConflictView({ installed: true, owner: "vendored", upstream: { enabled: true, reason: "profile-bundled" }, conflict: false });
    if (both.banner !== true) throw new Error("the upstream banner is missing");
    if (both.error !== false) throw new Error("an enabled upstream is not yet a conflict");
    // already-open: a visible error with the reason, never a blank board.
    const conflict = threadsConflictView({
      installed: true,
      owner: "upstream",
      upstream: { enabled: true, reason: "domain-open" },
      conflict: true,
      error: { code: "already-open", message: "the dsh_threads storage domain was already open" }
    });
    if (conflict.error !== true) throw new Error("the already-open state is not rendered");
    if (conflict.detail === null || !conflict.detail.includes("already open")) throw new Error("the conflict reason is not shown");
    // Missing fields must not crash the view.
    if (threadsConflictView(null).banner !== false || threadsConflictView(undefined).error !== false) {
      throw new Error("an empty payload must read as no conflict");
    }
    // The UI: both states carry the same button, and it posts to the disable route.
    const source = ourSource();
    for (const key of ['"threads.conflict.banner"', '"threads.conflict.disable"', '"threads.conflict.errorTitle"', '"threads.conflict.errorDetail"']) {
      if (!source.includes(key)) throw new Error("the conflict UI does not render " + key);
    }
    if (!source.includes("postThreadsDisable()")) throw new Error("the button does not call the host route");
    if (!source.includes('const THREADS_DISABLE_ROUTE = "/project-hub/threads-disable"')) throw new Error("the disable route constant is missing");
  });

  check("sidebar: pinned keep the host order, the rest go newest activity first", () => {
    const item = (id, title, extra) => ({ id, title, ...(extra || {}) });
    const rows = [
      item("p1", "Pinned B", { pinned: true, lastActivity: "2026-11-01T00:00:00.000Z" }),
      item("a1", "Older", { lastActivity: "2026-11-10T00:00:00.000Z" }),
      item("p2", "Pinned A", { pinned: true, lastActivity: "2026-11-20T00:00:00.000Z" }),
      item("a2", "Newest", { lastActivity: "2026-11-30T00:00:00.000Z" }),
      item("a3", "Same time B", { lastActivity: "2026-11-15T00:00:00.000Z" }),
      item("a4", "Same time A", { lastActivity: "2026-11-15T00:00:00.000Z" }),
      item("a5", "No time B"),
      item("a6", "No time A"),
      item("a7", "Archived", { archived: true, lastActivity: "2026-12-01T00:00:00.000Z" }),
      item("a8", "Board shape", { activity: "2026-11-25T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" })
    ];
    const ordered = sidebarProjectOrder(rows).map((project) => project.id);
    const expected = ["p1", "p2", "a2", "a8", "a4", "a3", "a1", "a6", "a5"];
    if (JSON.stringify(ordered) !== JSON.stringify(expected)) {
      throw new Error("the sidebar order is " + JSON.stringify(ordered));
    }
    // Pin order is the host order, never re-sorted by activity (p1 is older).
    if (ordered[0] !== "p1") throw new Error("the pinned block was re-sorted");
    if (ordered.includes("a7")) throw new Error("an archived project leaked into the sidebar order");
    // Two renders of the same data, and a shuffled input, give the same order:
    // equal timestamps fall back to the title, missing ones to the title too.
    // Same pinned relative order (p1 before p2), non-pinned shuffled.
    const shuffled = [rows[8], rows[4], rows[6], rows[3], rows[9], rows[7], rows[1], rows[5], rows[0], rows[2]];
    const again = sidebarProjectOrder(shuffled).map((project) => project.id);
    if (JSON.stringify(again) !== JSON.stringify(expected)) throw new Error("the order moves when the input moves: " + JSON.stringify(again));
    if (JSON.stringify(sidebarProjectOrder(rows).map((project) => project.id)) !== JSON.stringify(expected)) {
      throw new Error("two renders of the same data disagree");
    }
    // The vendored sidebar asks this bridge instead of running its own sort.
    if (!fullSource().includes("__dshProjectHubOrderProjects")) throw new Error("the sidebar does not use the shared order");
    if (!ourSource().includes("globalThis.__dshProjectHubOrderProjects = (projects) => sidebarProjectOrder(projects)")) {
      throw new Error("the order bridge is not installed");
    }
  });

  check("board: no current project still lists every project (never blank)", () => {
    // The copy exists in both languages and carries the project count.
    for (const lang of ["zh", "en"]) {
      const note = noCurrentProjectNote((key, vars) => translate(lang, key, vars), 29);
      if (note.title.length === 0 || note.body.length === 0 || note.hint.length === 0) {
        throw new Error(lang + " left the no-current copy empty");
      }
      if (!note.body.includes("29")) throw new Error(lang + " body lost the project count");
      if (!note.hint.includes("…")) throw new Error(lang + " hint does not say where to link the conversation");
    }
    // The right pane hands the board its session id; the header button is not the
    // only way in, and this is what made currentProjectId null.
    const source = ourSource();
    if (!source.includes("inject: (sessionId) => ({ sessionId })")) throw new Error("the board tab does not receive the session id");
    if (!source.includes("sessionId === lastSessionId")) throw new Error("the board does not adopt the pane's session");
    if (!source.includes("data.currentProjectId === null && total > 0")) throw new Error("the no-current state is not rendered");
    if (!source.includes("S.noCurrent")) throw new Error("the no-current block has no styling");
    if (!source.includes("board.noCurrent.open")) throw new Error("the empty state has no open-project action");
    // A bundled provider offers no install button and no upstream spec.
    const bundled = installView({ mode: "bundled", available: false, spec: null, command: null });
    if (bundled.bundled !== true) throw new Error("installView does not recognise the bundled mode");
    if (bundled.canClick !== false) throw new Error("a bundled provider must not offer an install button");
    if (!source.includes('"board.install.bundled"')) throw new Error("the bundled copy is not rendered");
  });

  check("project settings: upstream stays, and our two sections are injected into it", () => {
    const full = fullSource();
    const source = ourSource();
    // 1. The ⋮ menu's 设置 is upstream's own again: no redirect to a second dialog.
    if (full.includes("__dshProjectHubSettings")) throw new Error("the settings redirect patch is still inlined");
    if (!full.includes("openSettings: (project) => setSettingsId(project.id),")) {
      throw new Error("upstream's openSettings is not restored");
    }
    if (source.includes("function ProjectSettingsDialog") || source.includes("projectSettingsStore")) {
      throw new Error("the replaced dialog is still in the bundle");
    }
    // 2. Rename carries the monochrome pencil icon and opens the ORIGINAL dialog.
    if (!/id: "rename",\s*\n\s*label: t\("menu\.rename"\),\s*\n\s*icon:/.test(full)) {
      throw new Error("the Rename item lost its icon");
    }
    if (!full.includes("__dshProjectHubFocusName")) throw new Error("Rename does not focus the name input");
    if (full.includes('openSettings(project, "name")')) throw new Error("Rename still calls the removed redirect");
    // 3. Tabs: dsh-threads gains an Environment tab between Memory and Usage, and
    // the folder block moved out of General into it.
    if (!full.includes('id: "environment"')) throw new Error("there is no Environment tab");
    const navEnv = full.indexOf('id: "environment"');
    const navUsage = full.indexOf('id: "usage"');
    if (navEnv < 0 || navUsage < 0 || navEnv > navUsage) throw new Error("Environment must sit before Usage");
    if (!full.includes('"settings.environment": "环境"') || !full.includes('"settings.environment": "Environment"')) {
      throw new Error("the Environment label is not bilingual");
    }
    const generalStart = full.indexOf('section === "general" ?');
    const envStart = full.indexOf('section === "environment" ?');
    if (generalStart < 0 || envStart < 0 || envStart < generalStart) throw new Error("the General/Environment branches are not where expected");
    if (full.slice(generalStart, envStart).includes('t("settings.folder")')) throw new Error("the folder block is still in General");
    if (!full.slice(envStart, full.indexOf('section === "usage" ?', envStart)).includes('t("settings.folder")')) {
      throw new Error("the folder block is not in Environment");
    }
    // 4. The native dialog exposes its project and the active tab: the injector
    // reads those, never the board's current project.
    if (!full.includes('"data-dsht-project": project.id')) throw new Error("the dialog does not expose its project id");
    if (!full.includes('"data-dsht-section": section')) throw new Error("the body does not expose the active tab");
    if (!source.includes('readAttr(body, "data-dsht-section")')) throw new Error("the injector does not read the active tab");
    if (!source.includes("SETTINGS_INJECT_SECTIONS")) throw new Error("the injector has no tab list");
    // 5. The injected content is plain DOM, and every tab has a visible fallback.
    if (!source.includes('"dsht-setting-title"') || !source.includes('"dsht-setting-hint"')) {
      throw new Error("the injected sections do not use the native classes");
    }
    if (!source.includes("function settingsNode(")) throw new Error("the sections are not built as plain DOM");
    if (source.includes("createReactRoot")) throw new Error("the injector still needs a React root");
    for (const key of ['t("conventions.title")', 't("usage.title")', '"inject.env.title"']) {
      if (!source.includes(key)) throw new Error("the injected content lost " + key);
    }
    if (!source.includes("inject.notLinked")) throw new Error("there is no visible fallback when the project does not resolve");
    if (!source.includes("openFolder: openFolderDialogFor")) throw new Error("the environment tab cannot open the folder dialog");
    // 6. Saving in the native panel rebuilds the injected prompt text: upstream's
    // save() calls our after-save hook, and our half installs it.
    if (!full.includes("__dshProjectHubAfterSave")) throw new Error("the panel save does not rebuild the prompt text");
    if (!source.includes("globalThis.__dshProjectHubAfterSave = (")) throw new Error("the after-save bridge is not installed");
    if (!source.includes("goalStatus.saved")) throw new Error("the goal status line is not rendered");

    // 4. The focus bridge really focuses and selects the native input.
    let focused = 0;
    let selected = 0;
    const previous = globalThis.document;
    globalThis.document = { querySelector: () => ({ focus: () => { focused += 1; }, select: () => { selected += 1; } }) };
    try {
      focusSettingsNameInput();
    } finally {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    }
    if (focused !== 1 || selected !== 1) throw new Error("the rename focus did not reach the name input");
    // 5. A host without a DOM must not throw.
    const dispose = createSettingsInjector({ document: null, t: () => "" }).start();
    dispose();
  });

  check("settings injection: one block per tab, plain DOM, always visible", async () => {
    const makeNode = (tag) => ({
      tagName: tag,
      className: "",
      textContent: "",
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      parentNode: null,
      queries: {},
      setAttribute(key, value) { this.attrs[key] = String(value); },
      getAttribute(key) { return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      insertBefore(child, reference) {
        child.parentNode = this;
        const index = this.children.indexOf(reference);
        if (index >= 0) this.children.splice(index, 0, child);
        else this.children.push(child);
        return child;
      },
      removeChild(child) { const index = this.children.indexOf(child); if (index >= 0) this.children.splice(index, 1); child.parentNode = null; return child; },
      querySelector(selector) { return Object.hasOwn(this.queries, selector) ? this.queries[selector] : null; },
      closest(selector) { return selector === ".dsht-setting-block" ? this.blockOf || null : null; }
    });
    const textOf = (node) =>
      String(node.textContent ?? "") +
      " " +
      node.children.map((child) => textOf(child)).join(" ") +
      " " +
      Object.values(node.attrs).join(" ");
    const findMarker = (parent) => parent.children.find((child) => child.attrs["data-project-hub-settings-sections"] === "1");
    const findButton = (node, label) =>
      node.children.some((child) => (child.tagName === "button" && textOf(child).includes(label)) || findButton(child, label));
    const buildDialog = (section, options) => {
      const opts = options || {};
      const dialog = makeNode("div");
      const body = makeNode("div");
      body.attrs["data-dsht-section"] = section;
      const holder = makeNode("div");
      if (typeof opts.projectId === "string") holder.attrs["data-dsht-project"] = opts.projectId;
      const block = makeNode("div");
      if (section === "memory") {
        const area = makeNode("textarea");
        area.blockOf = block;
        body.queries[".dsht-setting-textarea"] = area;
      }
      if (section === "environment") {
        const path = makeNode("div");
        path.attrs.title = opts.folder || "/tmp/proj";
        path.blockOf = block;
        body.queries[".dsht-setting-path"] = path;
      }
      body.appendChild(block);
      dialog.appendChild(body);
      dialog.queries[".dsht-settings-body"] = body;
      dialog.queries["[data-dsht-project]"] = holder;
      return { dialog, body, block };
    };
    const docFor = (state) => ({
      body: state.body,
      createElement: (tag) => makeNode(tag),
      querySelector: (selector) => (selector === ".dsht-settings" ? state.dialog : null)
    });
    const t = (key, vars) => translate("zh", key, vars);
    const project = { id: "p1", title: "示例", folder: "/tmp/proj", extraFolders: ["/tmp/extra-a", "/tmp/extra-b"] };
    const payload = {
      ok: true,
      project,
      conventions: [{ id: "k-1", title: "提交前先跑测试" }],
      kb: { count: 1, chars: 7 },
      threads: 3,
      usage: { projectId: "p1", rows: [], total: { uncached: 1000, cacheRead: 2000, cacheWrite: 0, output: 500, total: 3500 }, pending: 0 }
    };
    const previousFetch = globalThis.fetch;
    const opened = [];
    const refreshCalls = [];
    try {
      globalThis.fetch = (url) => {
        if (String(url).endsWith("/project-hub/refresh")) {
          refreshCalls.push(String(url));
          return Promise.resolve({ json: () => Promise.resolve({ ok: true }) });
        }
        return Promise.resolve({ json: () => Promise.resolve(payload) });
      };
      // (a) memory: the conventions block lands AFTER dsh-threads' instructions block.
      const memory = buildDialog("memory", { projectId: "p1" });
      createSettingsInjector({ document: docFor(memory), t, openFolder: (path) => opened.push(path) }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const memoryMarker = findMarker(memory.body);
      if (memoryMarker === undefined) throw new Error("nothing was injected into the memory tab");
      if (memoryMarker.attrs["data-project-hub-section"] !== "memory") throw new Error("the memory block is tagged wrong");
      if (memory.body.children.indexOf(memoryMarker) !== memory.body.children.indexOf(memory.block) + 1) {
        throw new Error("the memory block is not after the instructions block");
      }
      const memoryText = textOf(memoryMarker);
      for (const expected of ["项目约定", "提交前先跑测试"]) {
        if (!memoryText.includes(expected)) throw new Error("the memory tab is missing " + expected);
      }
      // (b) usage: our per-thread usage block at the end of the tab.
      const usage = buildDialog("usage", { projectId: "p1" });
      createSettingsInjector({ document: docFor(usage), t, openFolder: (path) => opened.push(path) }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const usageMarker = findMarker(usage.body);
      if (usageMarker === undefined) throw new Error("nothing was injected into the usage tab");
      const usageText = textOf(usageMarker);
      for (const expected of ["使用情况", "3500"]) {
        if (!usageText.includes(expected)) throw new Error("the usage tab is missing " + expected);
      }
      // (c) environment: the auxiliary folders and a button that opens the dialog.
      const environment = buildDialog("environment", { projectId: "p1" });
      createSettingsInjector({ document: docFor(environment), t, openFolder: (path) => opened.push(path) }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const envMarker = findMarker(environment.body);
      if (envMarker === undefined) throw new Error("nothing was injected into the environment tab");
      const envText = textOf(envMarker);
      for (const expected of ["辅助目录", "/tmp/extra-a", "/tmp/extra-b", "/tmp/proj"]) {
        if (!envText.includes(expected)) throw new Error("the environment tab is missing " + expected);
      }
      if (!findButton(envMarker, "管理文件夹")) throw new Error("the environment tab has no manage button");
      // (d) Nothing to key on: the block still shows, with the read-only note.
      const orphan = buildDialog("memory", {});
      createSettingsInjector({ document: docFor(orphan), t, openFolder: () => {} }).run();
      const orphanMarker = findMarker(orphan.body);
      if (orphanMarker === undefined) throw new Error("the orphan block was not injected");
      if (!textOf(orphanMarker).includes("没对上任何项目")) throw new Error("an unresolved project does not say so");
      // (e) General: the goal's "did it reach the prompt?" line, and a save
      // rebuilds the injected text at once instead of on the next sweep.
      const general = buildDialog("general", { projectId: "p1" });
      const generalInjector = createSettingsInjector({ document: docFor(general), t, openFolder: () => {} });
      generalInjector.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const generalMarker = findMarker(general.body);
      if (generalMarker === undefined) throw new Error("the goal status block was not injected into General");
      const generalText = textOf(generalMarker);
      for (const expected of ["目标生效", "dsh-threads", "本项目 3 个"]) {
        if (!generalText.includes(expected)) throw new Error("the goal status is missing " + expected);
      }
      generalInjector.afterSave("p1");
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!textOf(generalMarker).includes("已保存")) throw new Error("a save does not say it reached the prompt");
      if (refreshCalls.length === 0) throw new Error("a save did not rebuild the injected text");
      // (f) A failing request is a visible state, not silence.
      globalThis.fetch = () => Promise.reject(new Error("没有这个项目"));
      const failing = buildDialog("usage", { projectId: "p1" });
      createSettingsInjector({ document: docFor(failing), t, openFolder: () => {} }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const failingMarker = findMarker(failing.body);
      if (failingMarker === undefined) throw new Error("the failing block was not injected");
      if (!textOf(failingMarker).includes("读取项目数据失败")) throw new Error("a failing request says nothing");
    } finally {
      if (previousFetch === undefined) delete globalThis.fetch;
      else globalThis.fetch = previousFetch;
    }
  });

  check("project extras: token numbers read as 万/亿, with the exact count beside them", () => {
    // Below ten thousand the plain digits are clearer than a unit.
    if (formatTokens(0) !== "0" || formatTokens(9999) !== "9999") throw new Error("small counts lost their digits");
    if (formatTokens(10000) !== "1万") throw new Error("10000 = " + formatTokens(10000));
    if (formatTokens(12345) !== "1.2万") throw new Error("12345 = " + formatTokens(12345));
    if (formatTokens(123456789) !== "1.2亿") throw new Error("123456789 = " + formatTokens(123456789));
    // Junk never renders NaN in the panel.
    if (formatTokens(null) !== "0" || formatTokens(Number.NaN) !== "0") throw new Error("junk tokens did not read as zero");
    if (formatExact(1234567) !== "1,234,567") throw new Error("exact grouping: " + formatExact(1234567));
    if (formatExact(0) !== "0") throw new Error("exact zero");
    // Shares are percentages; an unknown share is an em dash, not 0%.
    if (formatShare(1000 / 1100) !== "91%") throw new Error("share: " + formatShare(1000 / 1100));
    if (formatShare(0.005) !== "0.5%") throw new Error("small share: " + formatShare(0.005));
    if (formatShare(null) !== "—") throw new Error("an unknown share must be an em dash");
    // The bucket set is repaired, not trusted: missing sums are recomputed.
    const full = bucketBlock({ uncached: 1, cacheRead: 2, cacheWrite: 3, output: 4 });
    if (full.input !== 6 || full.total !== 10) throw new Error("bucket sums: " + JSON.stringify(full));
    const partial = bucketBlock({ input: 5, output: 1 });
    if (partial.total !== 6) throw new Error("a missing total was not recomputed");
    if (bucketBlock(null).total !== 0) throw new Error("an empty bucket set must be zero");
  });

  check("project extras: the usage block keeps its shape and never invents numbers", () => {
    const empty = usageBlock(null);
    if (empty.projectId !== null || empty.rows.length !== 0 || empty.total.total !== 0 || empty.pending !== 0) {
      throw new Error("an unknown usage block must be empty");
    }
    const block = usageBlock({
      projectId: "p",
      pending: 2.7,
      total: { uncached: 10, output: 5 },
      rows: [
        { sessionId: "s1", n: 1, title: "one", usage: { uncached: 10, cacheRead: 0, cacheWrite: 0, output: 5 }, share: 0.5 },
        { sessionId: "s2", n: 2, title: "two", usage: null, share: null },
        null,
        { n: 3, title: "no session id" }
      ]
    });
    if (block.pending !== 2) throw new Error("pending was not truncated: " + block.pending);
    if (block.rows.length !== 2) throw new Error("junk rows leaked into the list");
    if (block.rows[0].usage.total !== 15) throw new Error("a row's total was not summed");
    if (block.rows[1].usage !== null) throw new Error("a missing row must stay null (the panel draws an em dash)");
    if (block.total.total !== 15) throw new Error("the project total: " + block.total.total);
  });


  check("project icons: the monochrome id set, manual choice first, stable hash after", () => {
    if (!PROJECT_ICON_IDS.includes("folder")) throw new Error("the 'no choice' default is not part of the set");
    if (PROJECT_ICON_CHOICES.includes("folder")) throw new Error("the hash fallback must exclude folder");
    if (PROJECT_ICON_CHOICES.length < 6) throw new Error("too few icons to pick from");
    // Ids, not emoji: every value is the id dsh-threads stores.
    for (const id of PROJECT_ICON_IDS) {
      if (!/^[a-z]+$/.test(id)) throw new Error("not a monochrome icon id: " + id);
    }
    // A manual choice wins for every id in the pickable set.
    for (const id of PROJECT_ICON_CHOICES) {
      if (projectIconId({ id: "p1", icon: id }) !== id) throw new Error("a manual icon was ignored: " + id);
    }
    // "folder" means "no choice": the fallback takes over and never returns folder.
    if (projectIconId({ id: "p1", icon: "folder" }) === "folder") throw new Error("the fallback returned folder");
    if (projectIconId({ id: "p1", icon: "not-an-icon" }) === "folder") throw new Error("an unknown icon must fall back");
    if (!PROJECT_ICON_CHOICES.includes(projectIconId({ id: "p1", icon: "not-an-icon" }))) {
      throw new Error("an unknown icon fell outside the id set");
    }
    // The same project always lands on the same icon (no flicker between opens).
    for (let index = 0; index < 20; index += 1) {
      const project = { id: "project-" + index, title: "T" + index };
      const first = projectIconId(project);
      if (first !== projectIconId(project)) throw new Error("the hash is not stable");
      if (!PROJECT_ICON_CHOICES.includes(first)) throw new Error("the hash left the set: " + first);
    }
    // Different projects spread over the set instead of all sharing one icon.
    const seen = new Set(Array.from({ length: 64 }, (_, index) => projectIconId({ id: "project-" + index })));
    if (seen.size < 4) throw new Error("the hash collapses to " + seen.size + " icons");
    // The source must draw those exact ids (SVG paths), never an emoji.
    const source = ourSource();
    if (!/h\(ProjectIconGlyph, \{\s*id: projectIconId\(project\)/.test(source)) throw new Error("the card does not draw the project icon");
    if (!source.includes('h(ProjectIconGlyph, { id: icon, size: 16 })')) throw new Error("the picker does not draw the monochrome glyphs");
    if (/[\u{1F300}-\u{1FAFF}]/u.test(source)) throw new Error("an emoji leaked into the panel");
  });




  check("auto memory: three states, and the button calls the host action", async () => {
    const makeNode = (tag) => ({
      tagName: tag,
      className: "",
      textContent: "",
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      parentNode: null,
      queries: {},
      disabled: false,
      setAttribute(key, value) { this.attrs[key] = String(value); },
      getAttribute(key) { return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      insertBefore(child, reference) {
        child.parentNode = this;
        const index = this.children.indexOf(reference);
        if (index >= 0) this.children.splice(index, 0, child);
        else this.children.push(child);
        return child;
      },
      removeChild(child) { const index = this.children.indexOf(child); if (index >= 0) this.children.splice(index, 1); child.parentNode = null; return child; },
      querySelector(selector) { return Object.hasOwn(this.queries, selector) ? this.queries[selector] : null; },
      closest(selector) { return selector === ".dsht-setting-block" ? this.blockOf || null : null; }
    });
    const textOf = (node) =>
      String(node.textContent ?? "") + " " + node.children.map((child) => textOf(child)).join(" ") + " " + Object.values(node.attrs).join(" ");
    const findButton = (node, label) => {
      for (const child of node.children) {
        if (child.tagName === "button" && textOf(child).includes(label)) return child;
        const deeper = findButton(child, label);
        if (deeper !== null) return deeper;
      }
      return null;
    };
    const build = () => {
      const dialog = makeNode("div");
      const body = makeNode("div");
      body.attrs["data-dsht-section"] = "memory";
      const holder = makeNode("div");
      holder.attrs["data-dsht-project"] = "p1";
      const block = makeNode("div");
      const area = makeNode("textarea");
      area.blockOf = block;
      body.queries[".dsht-setting-textarea"] = area;
      body.appendChild(block);
      dialog.appendChild(body);
      dialog.queries[".dsht-settings-body"] = body;
      dialog.queries["[data-dsht-project]"] = holder;
      return { dialog, body };
    };
    const docFor = (state) => ({
      body: state.body,
      createElement: (tag) => makeNode(tag),
      querySelector: (selector) => (selector === ".dsht-settings" ? state.dialog : null)
    });
    const t = (key, vars) => translate("zh", key, vars);
    const requests = [];
    const projectPayload = {
      ok: true,
      project: { id: "p1", title: "示例", folder: "/tmp/proj", extraFolders: [] },
      conventions: [],
      kb: { count: 0, chars: 0 },
      usage: null
    };
    let memoryPayload = null;
    const previousFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      const href = String(url);
      const body = typeof init?.body === "string" ? init.body : "";
      requests.push({ href, body });
      if (href.endsWith("/auto-memory/action")) {
        const action = JSON.parse(body).action;
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              ok: true,
              action,
              application: "applied",
              restartRequired: true,
              memory: { ...memoryPayload, state: action === "install" ? "installed" : "enabled", available: false }
            })
        });
      }
      if (href.endsWith("/auto-memory")) {
        return Promise.resolve({ json: () => Promise.resolve({ ok: true, memory: memoryPayload }) });
      }
      return Promise.resolve({ json: () => Promise.resolve(projectPayload) });
    };
    try {
      // (a) Not installed: an Install button that calls the host action.
      memoryPayload = { state: "missing", bundle: "dsh-auto-memory", spec: "dsh-auto-memory", available: true, command: null, version: null };
      const missing = build();
      createSettingsInjector({ document: docFor(missing), t, openFolder: () => {} }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const missingText = textOf(missing.body);
      for (const expected of ["自动记忆", "没安装 dsh-auto-memory", "安装"]) {
        if (!missingText.includes(expected)) throw new Error("the missing state is missing " + expected);
      }
      const installButton = findButton(missing.body, "安装");
      if (installButton === null) throw new Error("the install button is not rendered");
      installButton.listeners.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const actionRequest = requests.find((request) => request.href.endsWith("/auto-memory/action"));
      if (actionRequest === undefined) throw new Error("the install button did not call the action route");
      if (JSON.parse(actionRequest.body).action !== "install") throw new Error("the install button sent the wrong action");
      const afterInstall = textOf(missing.body);
      if (!afterInstall.includes("已应用")) throw new Error("a successful action says nothing");
      if (!afterInstall.includes("启用")) throw new Error("after installing, the enable step is not offered");

      // (b) Enabled: the interaction guide, no button.
      memoryPayload = { state: "enabled", bundle: "dsh-auto-memory", spec: "dsh-auto-memory", available: false, command: null, version: "1.8.0" };
      const enabled = build();
      createSettingsInjector({ document: docFor(enabled), t, openFolder: () => {} }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const enabledText = textOf(enabled.body);
      for (const expected of ["已启用", "1.8.0", "让它记住", "信任状态", "看它记了什么"]) {
        if (!enabledText.includes(expected)) throw new Error("the enabled guide is missing " + expected);
      }
      if (findButton(enabled.body, "安装") !== null || findButton(enabled.body, "启用") !== null) {
        throw new Error("an enabled plugin must not be offered again");
      }

      // (c) Unreadable state: visible, never silent.
      globalThis.fetch = (url, init) => {
        requests.push({ href: String(url), body: typeof init?.body === "string" ? init.body : "" });
        if (String(url).endsWith("/auto-memory")) return Promise.reject(new Error("没有这个路由"));
        return Promise.resolve({ json: () => Promise.resolve(projectPayload) });
      };
      const unknown = build();
      createSettingsInjector({ document: docFor(unknown), t, openFolder: () => {} }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!textOf(unknown.body).includes("无法读取插件状态")) throw new Error("an unreadable state is silent");
    } finally {
      if (previousFetch === undefined) delete globalThis.fetch;
      else globalThis.fetch = previousFetch;
    }
  });

  check("project extras: goal, folders, usage, name/icon and archive are wired", () => {
    const source = ourSource();
    // The goal field: a multiline editor with Claude's placeholder, saved through
    // dsh-threads' own RPC (never its storage file).
    if (!source.includes('t("goal.placeholder")')) throw new Error("the goal field lost its placeholder");
    if (!source.includes('callThreadsHost("projects.update", { id: project.id, goal: draft })')) {
      throw new Error("the goal is not saved through dsh-threads' API");
    }
    // The extras are rendered inside the current project card, in one place.
    if (!source.includes("extras: h(CurrentProjectExtras,")) throw new Error("the board does not render the extras");
    if (!source.includes("props.extras === undefined || props.extras === null ? null : props.extras")) {
      throw new Error("the project card does not render the extras");
    }
    // Folders: one prominent row that opens the existing dialog.
    if (!source.includes('t("extras.folders", { count: folders })')) throw new Error("the folders row is missing");
    if (!/dialogStore\.showProject\(project, \{ sandboxAvailable: props\.sandboxAvailable === true \}\)/.test(source)) {
      throw new Error("the folders row does not open the folder dialog");
    }
    // Usage: a toggle, one row per thread, an em dash for a missing number.
    if (!source.includes("h(UsagePanel, { usage, t })")) throw new Error("the usage panel is not rendered");
    if (!source.includes('t("usage.row",')) throw new Error("a usage row does not render output/tokens/share");
    // Name/icon/archive go through the plugin that owns the record.
    if (!source.includes('callThreadsHost("projects.update", { id: project.id, title })')) throw new Error("rename is not wired");
    if (!source.includes('callThreadsHost("projects.update", { id: project.id, icon })')) throw new Error("the icon is not wired");
    if (!source.includes('callThreadsHost("projects.archive", { id: project.id })')) throw new Error("archive is not wired");
    if (!/const archive = \(\) => \{[\s\S]{0,120}setConfirmArchive\(true\)/.test(source)) {
      throw new Error("archive must ask before it acts");
    }
    // And the two copies of its label exist in both languages.
    for (const lang of Object.keys(MESSAGES)) {
      for (const key of ["goal.placeholder", "goal.save", "usage.title", "usage.total", "usage.row", "extras.folders", "extras.archiveConfirm"]) {
        if (typeof MESSAGES[lang][key] !== "string") throw new Error(lang + " is missing " + key);
      }
    }
  });

  check("board: an unverified dsh-threads version is a heads-up, never a refusal", () => {
    if (THREADS_BASELINE !== "0.2.0") throw new Error("the verified baseline moved: " + THREADS_BASELINE);
    // The verified release: nothing to say.
    if (threadsVersionWarning({ installed: true, version: "0.2.0" }) !== null) throw new Error("the baseline must stay quiet");
    // Another release: say which one, do not block.
    if (threadsVersionWarning({ installed: true, version: "0.3.0" }) !== "0.3.0") throw new Error("a different version must be named");
    // An unreadable version is not an opinion: no remark, no guess.
    if (threadsVersionWarning({ installed: true, version: null }) !== null) throw new Error("an unknown version must stay quiet");
    if (threadsVersionWarning({ installed: true }) !== null) throw new Error("a missing version must stay quiet");
    if (threadsVersionWarning({ installed: false, version: "0.3.0" }) !== null) throw new Error("not installed is the other state");
    if (threadsVersionWarning(null) !== null) throw new Error("no payload must stay quiet");
    // The key the remark uses exists in both tables.
    for (const [lang, table] of Object.entries(MESSAGES)) {
      if (typeof table["board.versionWarn"] !== "string") throw new Error(lang + " is missing board.versionWarn");
      const rendered = translate(lang, "board.versionWarn", { version: "0.3.0", baseline: THREADS_BASELINE });
      if (!rendered.includes("0.3.0") || !rendered.includes("0.2.0")) throw new Error(lang + " does not name both versions: " + rendered);
    }
  });

  check("slots: our ids never collide with dsh-threads' own registrations", () => {
    // Upstream values read from @kyf-eng/dsh-threads@0.2.0 dist/client.js:
    //   sidebar.right.pane.tab key  "@kyf-eng/dsh-threads" / "@kyf-eng/dsh-threads/chat"
    //   conversation.session.header.actions id "dsh-threads"
    //   shell.overlay id "dsh-threads-sidebar-projects"
    //   sidebar.panellist id "dsh-threads-projects"
    //   locale namespace "dshThreads"
    // Both plugins inject into the same slots; distinct keys/ids mean both render
    // once instead of one overwriting the other.
    const upstream = new Set([
      "dsh-threads",
      "@kyf-eng/dsh-threads",
      "@kyf-eng/dsh-threads/chat",
      "dsh-threads-sidebar-projects",
      "dsh-threads-projects",
      "dshThreads"
    ]);
    for (const [name, value] of [
      ["TAB_ID", TAB_ID],
      ["OVERLAY_ID", OVERLAY_ID],
      ["SETTINGS_SECTION_ID", SETTINGS_SECTION_ID],
      ["NS", NS]
    ]) {
      if (upstream.has(value)) throw new Error(name + " collides with dsh-threads: " + value);
    }
    // Everything we register lives under our own prefix.
    for (const value of [TAB_ID, OVERLAY_ID, SETTINGS_SECTION_ID, NS]) {
      if (!String(value).startsWith("project-")) throw new Error("unprefixed id: " + value);
    }
  });

  check("i18n: both dictionaries carry every key, with no empty value", () => {
    const zh = Object.keys(MESSAGES.zh).sort();
    const en = Object.keys(MESSAGES.en).sort();
    if (zh.length < 70) throw new Error("only " + zh.length + " keys: the tables look incomplete");
    const onlyZh = zh.filter((key) => !Object.hasOwn(MESSAGES.en, key));
    const onlyEn = en.filter((key) => !Object.hasOwn(MESSAGES.zh, key));
    if (onlyZh.length > 0) throw new Error("missing from en: " + onlyZh.join(", "));
    if (onlyEn.length > 0) throw new Error("missing from zh: " + onlyEn.join(", "));
    for (const [lang, table] of Object.entries(MESSAGES)) {
      for (const [key, value] of Object.entries(table)) {
        if (typeof value !== "string" || value.trim().length === 0) throw new Error(lang + "." + key + " is empty");
      }
    }
  });

  check("i18n: follows the language, interpolates, and falls back to English", () => {
    if (translate("zh", "settings.nav") !== "项目文件夹") throw new Error("zh copy did not resolve");
    if (translate("en", "settings.nav") !== "Project folders") throw new Error("en copy did not resolve");
    if (translate("en", "board.section.others", { count: 3 }) !== "Other projects · 3") {
      throw new Error("placeholder interpolation failed: " + translate("en", "board.section.others", { count: 3 }));
    }
    // A key that only exists in English must render English, not the raw key.
    MESSAGES.en["test.englishOnly"] = "English only";
    try {
      if (translate("zh", "test.englishOnly") !== "English only") throw new Error("a zh miss did not fall back to English");
    } finally {
      delete MESSAGES.en["test.englishOnly"];
    }
    if (translate("zh", "no.such.key") !== "no.such.key") throw new Error("an unknown key must render as itself");
    if (normalizeLang("zh-CN") !== "zh" || normalizeLang("en-US") !== "en" || normalizeLang("") !== "en") {
      throw new Error("language tags did not normalise");
    }
  });

  check("board: the current project is promoted, the rest sort by activity", () => {
    const projects = [
      { id: "a", title: "Alpha", activity: "2026-11-18T10:00:00.000Z" },
      { id: "b", title: "Beta", activity: "2026-11-18T12:00:00.000Z" },
      { id: "c", title: "Gamma", activity: "2026-11-18T09:00:00.000Z" },
      // Same instant as beta: the title breaks the tie so the order is stable.
      { id: "d", title: "Delta", activity: "2026-11-18T12:00:00.000Z" }
    ];
    const snapshot = JSON.stringify(projects);
    const withCurrent = sortProjects(projects, "c");
    if (withCurrent.current === null || withCurrent.current.id !== "c") throw new Error("the current project was not promoted");
    if (withCurrent.others.map((entry) => entry.id).join(",") !== "b,d,a") {
      throw new Error("wrong order: " + withCurrent.others.map((entry) => entry.id).join(","));
    }
    const withoutCurrent = sortProjects(projects, null);
    if (withoutCurrent.current !== null) throw new Error("no current project should be promoted");
    if (withoutCurrent.others.length !== 4) throw new Error("every project must still be listed");
    const unknownCurrent = sortProjects(projects, "not-a-project");
    if (unknownCurrent.current !== null) throw new Error("an unknown current id must promote nothing");
    if (unknownCurrent.others.length !== 4) throw new Error("an unknown current id must not drop a project");
    if (JSON.stringify(projects) !== snapshot) throw new Error("sortProjects mutated its input");
    const missingActivity = sortProjects([{ id: "x", title: "X" }, { id: "y", title: "Y", activity: "2026-11-18T00:00:00.000Z" }], null);
    if (missingActivity.others[0].id !== "y") throw new Error("a project without activity must sort last");
    // "title" is A→Z, and the current project still leads.
    const byTitle = sortProjects(projects, "a", "title");
    if (byTitle.current === null || byTitle.current.id !== "a") throw new Error("the current project must lead in title order too");
    if (byTitle.others.map((entry) => entry.title).join(",") !== "Beta,Delta,Gamma") {
      throw new Error("title order is wrong: " + byTitle.others.map((entry) => entry.title).join(","));
    }
    const titleOnly = sortProjects(projects, null, "title");
    if (titleOnly.others.map((entry) => entry.title).join(",") !== "Alpha,Beta,Delta,Gamma") {
      throw new Error("title order without a current project is wrong: " + titleOnly.others.map((entry) => entry.title).join(","));
    }
    // An unknown mode behaves like the default rather than throwing.
    const fallbackMode = sortProjects(projects, null, "nonsense");
    if (fallbackMode.others[0].id !== "b") throw new Error("an unknown sort mode must fall back to activity");
  });

  check("language: a manual choice beats the app language, which beats English", () => {
    // A manual choice wins over whatever the app reports.
    if (resolveLanguage({ override: "zh", appLang: "en", pageLang: "en" }) !== "zh") throw new Error("manual zh lost to the app language");
    if (resolveLanguage({ override: "en", appLang: "zh", pageLang: "zh" }) !== "en") throw new Error("manual en lost to the app language");
    // "auto" is not an opinion: the app language decides.
    if (resolveLanguage({ override: "auto", appLang: "zh", pageLang: "en" }) !== "zh") throw new Error("auto did not follow the app language");
    if (resolveLanguage({ override: "auto", appLang: "en-US" }) !== "en") throw new Error("a region tag did not resolve");
    if (resolveLanguage({ override: "auto", appLang: "zh-CN" }) !== "zh") throw new Error("a zh region tag did not resolve");
    // Nothing usable anywhere falls back to English.
    if (resolveLanguage({ override: "auto", appLang: "", pageLang: "" }) !== "en") throw new Error("the empty case did not fall back to English");
    if (resolveLanguage({}) !== "en") throw new Error("an empty options object must render English");
    // A junk override is treated as "auto", never as a third language.
    if (resolveLanguage({ override: "fr", appLang: "zh" }) !== "zh") throw new Error("an unknown override must behave like auto");
    // The page language is only a stopgap below the app language.
    if (resolveLanguage({ override: "auto", appLang: "en", pageLang: "zh" }) !== "en") throw new Error("the page language beat the app language");
  });

  check("settings: the client normalises to the same shape, and drops junk", () => {
    const normal = normalizeClientSettings({ ...SETTINGS_DEFAULTS, language: "zh", sort: "title" });
    if (normal.language !== "zh" || normal.sort !== "title") throw new Error("a valid object was not accepted");
    if (!sameSettings(normal, normalizeClientSettings(normal))) throw new Error("sameSettings is not reflexive");
    const junk = normalizeClientSettings({ language: "fr", sort: "random", showResolvedThreads: "true", autoConvergeReports: "nope" });
    if (junk.language !== SETTINGS_DEFAULTS.language) throw new Error("an unknown language was not clamped");
    if (junk.sort !== SETTINGS_DEFAULTS.sort) throw new Error("an unknown sort was not clamped");
    if (junk.showResolvedThreads !== true) throw new Error("a string boolean was not coerced");
    if (junk.autoConvergeReports !== SETTINGS_DEFAULTS.autoConvergeReports) throw new Error("a junk boolean did not fall back");
    if (!sameSettings(normalizeClientSettings({}), SETTINGS_DEFAULTS)) throw new Error("defaults drifted from SETTINGS_DEFAULTS");
    // The stores start from those defaults, and the popover starts closed.
    if (!sameSettings(settingsStore.getSnapshot(), SETTINGS_DEFAULTS)) throw new Error("the settings store did not start at the defaults");
    if (panelStore.getSnapshot().open !== false) throw new Error("the ⚙ popover started open");
  });

  check("board: relative activity reads correctly in both languages", () => {
    const now = Date.parse("2026-11-18T12:00:00.000Z");
    if (relativeTime("2026-11-18T11:59:30.000Z", "en", now) !== "just now") throw new Error("under a minute");
    if (relativeTime("2026-11-18T11:30:00.000Z", "en", now) !== "30 min ago") throw new Error("minutes");
    if (relativeTime("2026-11-18T09:00:00.000Z", "en", now) !== "3 h ago") throw new Error("hours");
    if (relativeTime("2026-11-15T12:00:00.000Z", "en", now) !== "3 d ago") throw new Error("days");
    if (relativeTime("2026-11-18T11:30:00.000Z", "zh", now) !== "30 分钟前") throw new Error("zh minutes");
    if (relativeTime("", "en", now) !== "no activity recorded") throw new Error("missing activity");
    if (relativeTime("2026-09-01T00:00:00.000Z", "en", now) !== "2026-09-01") throw new Error("an old date must print as a date");
  });

  check("board: status codes map to the five tones and never leak a raw value", () => {
    if (toneOf("doing") !== toneOf("running")) throw new Error("doing and running must share the blue dot");
    if (toneOf("done") !== toneOf("resolved")) throw new Error("done and resolved must share the green dot");
    if (toneOf("blocked") !== toneOf("waiting")) throw new Error("blocked and waiting must share the orange dot");
    if (toneOf("pending") === toneOf("doing")) throw new Error("pending must not use the doing colour");
    if (toneOf("idle") === toneOf("pending")) throw new Error("idle must be lighter than pending");
    if (threadCode("nonsense") !== "unknown") throw new Error("an unknown thread code must clamp");
    if (taskStatus("nonsense") !== "pending") throw new Error("an unknown task status must clamp");
    const label = translate("en", "thread." + threadCode("nonsense"));
    if (label !== "Unknown") throw new Error("clamped codes must still translate: " + label);
  });

  check("folders: a project is found by its folder path, trailing slash ignored", () => {
    const projects = [{ id: "p1", folder: "/Users/me/project" }, { id: "p2", folder: "/Users/me/other/" }];
    if (findProjectByFolder(projects, "/Users/me/project/")?.id !== "p1") throw new Error("exact path with a trailing slash");
    if (findProjectByFolder(projects, "/Users/me/other")?.id !== "p2") throw new Error("stored path with a trailing slash");
    if (findProjectByFolder(projects, "/Users/me") !== null) throw new Error("a parent path must not match");
    if (findProjectByFolder(projects, "") !== null) throw new Error("an empty path must match nothing");
  });

  check("folders: the browser offers the OS chooser only when one answers", async () => {
    // DSH's own directory flows use the same two sources: the Desktop bridge
    // (contextBridge over dsh-desktop:directory-pick) first, then the Host's
    // uiWorkspace.pickDirectory(). The dialog shows 浏览… only when one exists.
    const bridge = { pick: async () => "/Users/me/Desktop/picked" };
    const host = { pickDirectory: async () => "/Users/me/host-picked" };
    if (pickerAvailableFrom(bridge, host) !== true) throw new Error("the desktop bridge is a chooser");
    if (pickerAvailableFrom(undefined, host) !== true) throw new Error("the host picker is a chooser");
    if (pickerAvailableFrom(undefined, undefined) !== false) throw new Error("no source must mean no button");
    if (pickerAvailableFrom({}, { pickDirectory: "not a function" }) !== false) throw new Error("a shape without calls is not a chooser");
    if (pickerAvailableFrom(null, null) !== false) throw new Error("null sources must mean no button");

    if (await pickFolderFrom(bridge, host) !== "/Users/me/Desktop/picked") throw new Error("the bridge must win when both exist");
    if (await pickFolderFrom(undefined, host) !== "/Users/me/host-picked") throw new Error("the host picker is the fallback");

    // A cancelled chooser is a path of null, never an error.
    if (await pickFolderFrom({ pick: async () => null }, undefined) !== null) throw new Error("cancel must stay null");
    if (await pickFolderFrom({ pick: async () => undefined }, undefined) !== undefined) throw new Error("an undefined answer must pass through");

    // No chooser: "unavailable", so the dialog can fall back to typing.
    if (await pickFolderFrom(undefined, undefined) !== "unavailable") throw new Error("no chooser must be unavailable, not a throw");

    // A Host that says it has none is "unavailable" too — the caller types instead.
    const refusing = { pickDirectory: async () => { throw new Error("directory picker unavailable: the composed picker serves browse"); } };
    if (await pickFolderFrom(undefined, refusing) !== "unavailable") throw new Error("a refusing host must degrade to typing");

    // A real failure stays a rejection: the dialog hides the button and keeps the input.
    let failed = false;
    try {
      await pickFolderFrom({ pick: async () => { throw new Error("ipc boom"); } }, undefined);
    } catch (error) {
      failed = /ipc boom/.test(String(error && error.message));
    }
    if (!failed) throw new Error("a failing chooser must reject for the caller to catch");

    // pickerAvailable() reads the same two sources through a service reader.
    const read = (name) => (name === "uiWorkspace" ? host : undefined);
    const saved = globalThis.__DSH_DIRECTORY_PICKER__;
    try {
      globalThis.__DSH_DIRECTORY_PICKER__ = bridge;
      if (pickerAvailable(read) !== true) throw new Error("a bridge in globalThis must enable the button");
      delete globalThis.__DSH_DIRECTORY_PICKER__;
      if (pickerAvailable(read) !== true) throw new Error("the host service must enable the button");
      if (pickerAvailable(() => undefined) !== false) throw new Error("neither source must hide the button");
    } finally {
      if (saved === undefined) delete globalThis.__DSH_DIRECTORY_PICKER__;
      else globalThis.__DSH_DIRECTORY_PICKER__ = saved;
    }
  });

  check("folders: 浏览… is one click away in both languages, and never writes on its own", () => {
    // The button sits in the auxiliary add row; it fills the input and leaves the
    // write to the human's 添加. Both languages must carry the label.
    if (MESSAGES.zh["dialog.browse"] !== "浏览…") throw new Error("zh label: " + MESSAGES.zh["dialog.browse"]);
    if (MESSAGES.en["dialog.browse"] !== "Browse…") throw new Error("en label: " + MESSAGES.en["dialog.browse"]);
    const source = readFileSync(clientPath, "utf8");
    if (!/actions\.pickerVisible === true/.test(source)) throw new Error("the add row no longer guards the browse button");
    if (!/onClick: actions\.browse/.test(source)) throw new Error("the browse button lost its handler");
    if (!/setDraft\(picked\)/.test(source)) throw new Error("a pick must fill the input instead of writing");
    if (!/PICK_TIMEOUT_MS/.test(source)) throw new Error("a chooser that never answers must not keep the button disabled");
  });

  check("injection: one button per card, re-scans are idempotent, labels refresh", () => {
    const doc = makeThreadsDocument("/Users/me/project");
    const opened = [];
    let label = "MORE";
    const injector = createThreadsInjector({ document: doc, open: (path) => opened.push(path), label: () => label });
    const buttons = () => doc.block.querySelectorAll("[data-project-hub-more]");
    injector.start();
    if (buttons().length !== 1) throw new Error("expected exactly one button after start, got " + buttons().length);
    injector.scan();
    injector.scan();
    if (buttons().length !== 1) throw new Error("re-scanning stacked duplicate buttons");
    const button = buttons()[0];
    if (button.getAttribute("data-project-hub-more") === null) throw new Error("the button lost its marker attribute");
    if (button.textContent !== "MORE") throw new Error("the button copy was not written");
    label = "更多文件夹";
    injector.scan();
    if (buttons().length !== 1) throw new Error("a relabel added a second button");
    if (button.textContent !== "更多文件夹") throw new Error("the copy did not follow the language");
    button.click();
    if (opened.length !== 1 || opened[0] !== "/Users/me/project") throw new Error("the click did not report the folder path");
    injector.stop();
    injector.scan();
    if (buttons().length !== 1) throw new Error("a stopped injector must not touch the DOM");
  });

  check("injection: no anchor, no dialog, or a broken DOM loses the button and nothing else", () => {
    // The hostile case logs a warning by design; keep the report readable.
    const realWarn = console.warn;
    console.warn = () => {};
    const empty = { body: makeElement("body"), createElement: (tag) => makeElement(tag), querySelector: () => null, querySelectorAll: () => [] };
    const quiet = createThreadsInjector({ document: empty, open: () => {}, label: () => "MORE" });
    quiet.start();
    if (quiet.scan() !== 0) throw new Error("a document without dsh-threads settings must inject nothing");
    quiet.stop();
    // A path node with no block around it is skipped, not injected next to. 
    const loose = makeThreadsDocument("/tmp/x");
    loose.block.children[0].parent = null;
    const orphan = createThreadsInjector({ document: loose, open: () => {}, label: () => "MORE" });
    orphan.start();
    if (loose.block.children.length !== 1) throw new Error("an unanchored path must not be injected into");
    orphan.stop();
    // A document whose queries throw must not throw out of the injector.
    const hostile = {
      body: makeElement("body"),
      createElement: (tag) => makeElement(tag),
      querySelector() { throw new Error("boom"); },
      querySelectorAll() { throw new Error("boom"); }
    };
    const guarded = createThreadsInjector({ document: hostile, open: () => {}, label: () => "MORE" });
    guarded.start();
    if (guarded.scan() !== 0) throw new Error("a throwing DOM must scan to zero");
    guarded.stop();
    // No document at all (a host without a DOM): start returns a disposer.
    const headless = createThreadsInjector({ document: null });
    const dispose = headless.start();
    if (typeof dispose !== "function") throw new Error("start must return a disposer");
    dispose();
    console.warn = realWarn;
  });

  check("plugin: apply registers four surfaces and follows the locale service", () => {
    const fake = makeFakeContext();
    plugin.apply(fake.ctx);
    const byName = new Map(fake.registered.map((entry) => [entry.name, entry]));
    for (const name of ["sidebar.right.pane.tab", "sidebar.right.pane.tab.title", "conversation.session.header.actions", "settings.section", "shell.overlay"]) {
      if (!byName.has(name)) throw new Error("no registration for " + name);
    }
    const section = byName.get("settings.section").spec;
    if (section.id !== "project-folders") throw new Error("settings section id changed: " + section.id);
    if (typeof section.label !== "function") throw new Error("the settings section has no nav label");
    if (section.label() !== "Project folders") throw new Error("the nav label did not follow the active locale: " + section.label());
    const tab = byName.get("sidebar.right.pane.tab").spec;
    if (tab.key !== "project-hub") throw new Error("tab key changed: " + tab.key);
    if (fake.dictionaries.length !== 1) throw new Error("the dictionaries were not registered with the locale service");
    if (fake.dictionaries[0].namespace !== "project-hub") throw new Error("locale namespace changed: " + fake.dictionaries[0].namespace);
    if (Object.keys(fake.dictionaries[0].messages.zh).length < 70) throw new Error("a short dictionary reached the locale service");
    if (!fake.localeEvents.includes("locale/change")) throw new Error("the plugin does not follow locale changes");
    // The active language came from the service, not from the browser.
    if (langStore.getSnapshot().lang !== "en") throw new Error("the language was not taken from locale.getLocale()");
    // getSnapshot identity is a useSyncExternalStore contract.
    if (langStore.getSnapshot() !== langStore.getSnapshot()) throw new Error("getSnapshot must be stable between changes");
    // Node: the injector mounted without a DOM, and every disposer is callable.
    for (const dispose of fake.effects) {
      if (typeof dispose !== "function") throw new Error("an effect returned no disposer");
      dispose();
    }
  });

  check("plugin: apply survives a host without slots and without locale", () => {
    const bare = { get: () => undefined, effect: () => () => {}, on: () => () => {} };
    plugin.apply(bare);
    const slotted = makeFakeContext();
    slotted.ctx.get = (name) => (name === "slots" ? slotted.slots : undefined);
    plugin.apply(slotted.ctx);
    const names = slotted.registered.map((entry) => entry.name);
    if (!names.includes("settings.section")) throw new Error("the panel must still mount without the locale service");
  });

  check("dialog: one container on document.body, with the modal roles", () => {
    const doc = makeFakeDocument();
    globalThis.document = doc;
    try {
      const first = helpers.dialogRoot();
      const second = helpers.dialogRoot();
      if (first === null) throw new Error("no container was created");
      if (first !== second) throw new Error("a second container was created: the dialog would stack");
      if (first.getAttribute("role") !== "dialog") throw new Error("container is not role=dialog");
      if (first.getAttribute("aria-modal") !== "true") throw new Error("container is not aria-modal=true");
      if (first.getAttribute("aria-labelledby") !== helpers.DIALOG_TITLE_ID) throw new Error("container has no accessible name reference");
      if (doc.body.children.length !== 1) throw new Error("expected exactly one child of body, got " + doc.body.children.length);
      // The container is a direct child of body: nothing above it can trap it in
      // a stacking context.
      if (doc.body.children[0] !== first) throw new Error("the container is not appended to body");
    } finally {
      delete globalThis.document;
    }
  });

  check("i18n: every table key is used, and every used key exists", () => {
    const source = ourSource();
    const start = source.indexOf("const MESSAGES = {");
    const end = source.indexOf("/** Which table a language tag resolves to.", start);
    if (start < 0 || end < 0) throw new Error("cannot locate the message tables");
    const body = source.slice(0, start) + source.slice(end);
    const used = new Set();
    // Keys are read at their call sites: t("key") and translate(lang, "key").
    // Scanning every string literal would also catch slot names and CSS values.
    for (const match of body.matchAll(/(?<![A-Za-z0-9_.$])t\(\s*"([^"]+)"/g)) used.add(match[1]);
    for (const match of body.matchAll(/(?<![A-Za-z0-9_.$])translate\([^;]{0,160}?"([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+)"/g)) used.add(match[1]);
    // A computed key still has its family prefix at the call site: drop those.
    for (const key of [...used]) if (key.endsWith(".")) used.delete(key);
    // Two families are built by concatenation in the components.
    for (const code of ["running", "starting", "idle", "blocked", "waiting", "failed", "stopped", "resolved", "unknown"]) used.add("thread." + code);
    for (const status of ["pending", "doing", "blocked", "waiting", "done"]) used.add("status." + status);
    const missing = [...used].filter((key) => !Object.hasOwn(MESSAGES.en, key) || !Object.hasOwn(MESSAGES.zh, key));
    if (missing.length > 0) throw new Error("used but missing from a table: " + missing.join(", "));
    const unused = Object.keys(MESSAGES.en).filter((key) => !used.has(key));
    if (unused.length > 0) throw new Error("in the tables but never shown: " + unused.join(", "));
  });

  check("locale: a switch re-renders from the locale service, not from <html lang>", () => {
    const fake = makeFakeContext();
    let active = "en";
    let onChange = null;
    fake.locale.getLocale = () => ({ active, locales: ["en", "zh"], revision: 1 });
    fake.ctx.on = (event, handler) => {
      if (event === "locale/change") onChange = handler;
      return () => {};
    };
    plugin.apply(fake.ctx);
    if (langStore.getSnapshot().lang !== "en") throw new Error("the initial language did not come from the service");
    const section = fake.registered.find((entry) => entry.name === "settings.section");
    if (section.spec.label() !== "Project folders") throw new Error("en label: " + section.spec.label());
    if (typeof onChange !== "function") throw new Error("no locale/change subscription was made");
    // The service switches; the store and every thunk must follow without a reload.
    active = "zh";
    onChange({ active: "zh" });
    if (langStore.getSnapshot().lang !== "zh") throw new Error("the language did not follow the service");
    if (section.spec.label() !== "项目文件夹") throw new Error("the nav label did not follow: " + section.spec.label());
    if (translate(langStore.getSnapshot().lang, "dialog.saved") !== "已保存") throw new Error("the dialog copy did not follow");
    // Leave the store in English for the checks that run after this one.
    active = "en";
    onChange({ active: "en" });
  });

  check("dialog: all three entries drive the one store the overlay renders", () => {
    const source = ourSource();
    // Board card, settings project row, settings workspace row, injected button.
    const openers = source.match(/dialogStore\.show(?:Project|Workspace)\(/g) || [];
    if (openers.length < 4) throw new Error("expected at least 4 entry points into the dialog store, found " + openers.length);
    // And exactly one component is registered into the shell overlay seat.
    const seat = source.match(/name: "shell\.overlay"[^}]*\}, (\w+)\)/);
    if (seat === null) throw new Error("nothing registered into shell.overlay");
    if (seat[1] !== "Overlay") throw new Error("the overlay seat renders " + seat[1] + " instead of Overlay");
    if (!/function Overlay\(\) \{[^}]*h\(FolderDialog\)/.test(source)) throw new Error("Overlay does not render FolderDialog");
  });

  check("panel: one overlay at a time, and a failed write puts the value back", async () => {
    panelStore.show({ bottom: 40, right: 300 }, "manage");
    if (panelStore.getSnapshot().open !== true) throw new Error("the popover did not open");
    if (panelStore.getSnapshot().view !== "manage") throw new Error("the requested view was ignored");
    panelStore.setView("settings");
    if (panelStore.getSnapshot().view !== "settings") throw new Error("the view did not switch back");
    // Opening the folder dialog closes the popover: they share one container.
    dialogStore.showProject({ id: "p9", title: "P9" });
    if (panelStore.getSnapshot().open) throw new Error("the folder dialog left the popover open");
    // ...and opening the popover closes the folder dialog.
    panelStore.show(null);
    if (dialogStore.getSnapshot().open) throw new Error("the popover left the folder dialog open");
    if (panelStore.getSnapshot().anchor !== null) throw new Error("an anchorless open kept a stale anchor");
    panelStore.toggle(null);
    if (panelStore.getSnapshot().open) throw new Error("toggle did not close the open popover");
    panelStore.hide();
    if (panelStore.getSnapshot().open) throw new Error("hide did not close the popover");

    // A write with no host behind it must revert the optimistic value, not stick.
    const before = settingsStore.getSnapshot().sort;
    let failed = false;
    await settingsStore.patch({ sort: "title" }).then(
      () => {},
      () => {
        failed = true;
      }
    );
    if (!failed) throw new Error("a write without a host was reported as saved");
    if (settingsStore.getSnapshot().sort !== before) throw new Error("a failed write kept the optimistic value");
    if (settingsStore.getSnapshot().saving !== false) throw new Error("saving stayed on after a failure");
    if (typeof settingsStore.getSnapshot().error !== "string") throw new Error("the failure was not recorded for the row");
  });

  // ---- the sidebar's "waiting for you" section, phase 2 of 0.5.0 ----
  //
  // It used to count only upstream's own `dsh-threads-resolved` interaction, so in
  // practice it was always 0. It is now fed by real signals only: a thread report
  // that asks a question, and a board task whose status is exactly `waiting`.

  check("waiting rows: only tasks that are exactly \"waiting\" become rows", () => {
    const board = {
      projects: [
        {
          id: "project-1",
          tasks: [
            { id: "b-1", subject: "#2 补文档", status: "waiting", threadId: "session-t2", note: "README 要不要保留英文版？", updatedAt: "2026-11-18T00:20:00.000Z" },
            { id: "b-2", subject: "自己写的一条", status: "waiting", threadId: null, note: "选 A 还是 B", updatedAt: "2026-11-18T00:30:00.000Z" },
            // Everything below must stay out: running, blocked, done and an
            // unknown status are not "the user has to decide".
            { id: "b-3", subject: "进行中", status: "doing", threadId: "session-t3", note: null, updatedAt: "2026-11-18T00:40:00.000Z" },
            { id: "b-4", subject: "受阻", status: "blocked", threadId: null, note: null, updatedAt: "2026-11-18T00:40:00.000Z" },
            { id: "b-5", subject: "完成", status: "done", threadId: null, note: null, updatedAt: "2026-11-18T00:40:00.000Z" },
            { id: "b-6", subject: "不知道", status: "whatever", threadId: null, note: null, updatedAt: "2026-11-18T00:40:00.000Z" }
          ]
        }
      ]
    };
    const rows = helpers.waitingRowsOf(board);
    const keys = rows.map((row) => row.key);
    if (keys.length !== 2 || keys[0] !== "task:b-2" || keys[1] !== "session-t2") {
      throw new Error("unexpected rows (newest first): " + JSON.stringify(keys));
    }
    const manual = rows.find((row) => row.key === "task:b-2");
    if (manual.threadId !== null) throw new Error("a manual task must not claim a thread");
    if (manual.lastReport.summary !== "选 A 还是 B") throw new Error("the row lost its note");
    // Thread-shaped on purpose: the vendored waiting section renders these with
    // its own row component, so the shape is the contract with the patched code.
    if (manual.boardWaiting !== true) throw new Error("the row is not marked as a board row");
    if (manual.id !== "task:b-2") throw new Error("row id: " + manual.id);
    if (manual.n !== 0) throw new Error("a board row must not claim a thread number");
    if (manual.lastReport.status !== "needs_decision") throw new Error("the row must explain itself as a pending decision");
    for (const field of ["resolved", "archived", "stopped"]) {
      if (manual[field] !== false) throw new Error(field + " must be false");
    }
    if (manual.worktree !== null) throw new Error("a board row has no worktree");
    const threaded = rows.find((row) => row.key === "session-t2");
    if (threaded.threadId !== "session-t2") throw new Error("a converged task must point at its thread");
    // No snapshot, a broken snapshot and a project without tasks: empty, never a throw.
    for (const input of [null, undefined, {}, { projects: null }, { projects: [{ tasks: "x" }] }]) {
      const empty = helpers.waitingRowsOf(input);
      if (!Array.isArray(empty) || empty.length !== 0) throw new Error("a broken snapshot produced rows: " + JSON.stringify(input));
    }
  });

  check("waiting rows: a thread and its converged task are one row", () => {
    const board = {
      projects: [
        { id: "p1", tasks: [{ id: "b-1", subject: "A", status: "waiting", threadId: "session-x", note: null, updatedAt: "" }] },
        { id: "p2", tasks: [{ id: "b-2", subject: "A again", status: "waiting", threadId: "session-x", note: null, updatedAt: "" }] }
      ]
    };
    const rows = helpers.waitingRowsOf(board);
    if (rows.length !== 1) throw new Error("the same thread produced " + rows.length + " rows");
    if (rows[0].key !== "session-x") throw new Error("the row lost its thread id");
  });

  check("waiting rows: the board's \"等你\" pill exists in both languages", () => {
    if (helpers.taskStatus("waiting") !== "waiting") throw new Error("the task status was not accepted");
    if (translate("zh", "status.waiting") !== "等你") throw new Error("zh label: " + translate("zh", "status.waiting"));
    if (translate("en", "status.waiting") !== "Needs you") throw new Error("en label: " + translate("en", "status.waiting"));
    // Five statuses, and an unknown one still falls back rather than rendering raw.
    for (const status of ["pending", "doing", "blocked", "waiting", "done"]) {
      if (helpers.taskStatus(status) !== status) throw new Error(status + " is not accepted");
    }
    if (helpers.taskStatus("nonsense") !== "pending") throw new Error("an unknown status must fall back to pending");
  });

  check("dialog store: one dialog, one subject, and a stable snapshot", () => {
    if (emptyBoard().projects.length !== 0 || emptyBoard().workspaces.length !== 0) throw new Error("emptyBoard must start empty");
    if (emptyBoard().sandbox.available !== false) throw new Error("an empty board pretends the sandbox exists");
    let notifications = 0;
    const off = dialogStore.subscribe(() => { notifications += 1; });
    dialogStore.showProject({ id: "p1", title: "P" });
    const open = dialogStore.getSnapshot();
    if (!open.open || open.kind !== "project" || open.project.id !== "p1") throw new Error("showProject did not open the project dialog");
    if (notifications !== 1) throw new Error("the dialog did not notify its subscribers");
    dialogStore.showWorkspace({ id: "w1", title: "W" });
    const next = dialogStore.getSnapshot();
    if (next.project !== null || next.workspace.id !== "w1") throw new Error("showWorkspace replaced the subject wrongly");
    dialogStore.hide();
    if (dialogStore.getSnapshot().open) throw new Error("hide did not close the dialog");
    const settled = dialogStore.getSnapshot();
    dialogStore.hide();
    if (dialogStore.getSnapshot() !== settled) throw new Error("hiding a closed dialog must not churn the snapshot");
    off();
  });

  check("files: name/time sort, pinned first, query matches name or path, byte formatting", () => {
    const { filterFiles, formatBytes, fileSourceLabel } = helpers;
    const entries = [
      { id: "a", name: "b.md", path: "docs/b.md", mtime: "2026-01-02T00:00:00.000Z", isDir: false, size: 10, source: "main" },
      { id: "b", name: "a.md", path: "a.md", mtime: "2026-01-03T00:00:00.000Z", isDir: false, size: 20, source: "folder" },
      { id: "c", name: "dir", path: "dir", mtime: "2026-01-01T00:00:00.000Z", isDir: true, size: null, source: "knowledge" }
    ];
    const byName = filterFiles(entries, "", "name", []).map((entry) => entry.name);
    if (byName.join(",") !== "a.md,b.md,dir") throw new Error("name sort: " + byName.join(","));
    const byTime = filterFiles(entries, "", "time", []).map((entry) => entry.name);
    if (byTime.join(",") !== "a.md,b.md,dir") throw new Error("time sort: " + byTime.join(","));
    const pinned = filterFiles(entries, "", "name", ["a"]).map((entry) => entry.id);
    if (pinned[0] !== "a") throw new Error("a pinned entry must sort first: " + pinned.join(","));
    const query = filterFiles(entries, "docs", "name", []).map((entry) => entry.id);
    if (query.join(",") !== "a") throw new Error("query did not match the path: " + query.join(","));
    const byQueryName = filterFiles(entries, "A.MD", "name", []).map((entry) => entry.id);
    if (byQueryName.join(",") !== "b") throw new Error("query is case-insensitive on names: " + byQueryName.join(","));
    if (formatBytes(0) !== "0 B" || formatBytes(1023) !== "1023 B" || formatBytes(1024) !== "1 KB" || formatBytes(1536) !== "1.5 KB" || formatBytes(1048576) !== "1 MB") {
      throw new Error("formatBytes: " + [0, 1023, 1024, 1536, 1048576].map(formatBytes).join(" / "));
    }
    const label = (source) => fileSourceLabel(tZh, source);
    if (label("main") !== "主文件夹" || label("knowledge") !== "知识库" || label("output") !== "产出") throw new Error("source labels are wrong");
  });

  check("files: the board carries a FileCenter section wired to the files route and clipboard", () => {
    const source = ourSource();
    for (const expected of [
      "function FileCenter(",
      "fetchFiles(project.id)",
      "postFilePin(",
      "navigator.clipboard",
      "filesOpen ? h(FileCenter, { project, t }) : null",
      't("files.total"',
      't("files.search")',
      't("files.sort.time")'
    ]) {
      if (!source.includes(expected)) throw new Error("file center clue is missing: " + expected);
    }
    const full = fullSource();
    if (!full.includes("data-dsh-threads-thread")) throw new Error("the vendor pane-header thread id patch is missing");
  });

  check("memory: the settings injector lists project memory files and previews one", async () => {
    const makeNode = (tag) => ({
      tagName: tag,
      className: "",
      textContent: "",
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      parentNode: null,
      queries: {},
      setAttribute(key, value) { this.attrs[key] = String(value); },
      getAttribute(key) { return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
      insertBefore(child, reference) {
        child.parentNode = this;
        const index = this.children.indexOf(reference);
        if (index >= 0) this.children.splice(index, 0, child);
        else this.children.push(child);
        return child;
      },
      removeChild(child) { const index = this.children.indexOf(child); if (index >= 0) this.children.splice(index, 1); child.parentNode = null; return child; },
      querySelector(selector) { return Object.hasOwn(this.queries, selector) ? this.queries[selector] : null; },
      closest(selector) { return selector === ".dsht-setting-block" ? this.blockOf || null : null; }
    });
    const textOf = (node) =>
      String(node.textContent ?? "") + " " + node.children.map((child) => textOf(child)).join(" ") + " " + Object.values(node.attrs).join(" ");
    const findAll = (node, predicate, out = []) => {
      if (predicate(node)) out.push(node);
      for (const child of node.children) findAll(child, predicate, out);
      return out;
    };
    const dialog = makeNode("div");
    const body = makeNode("div");
    body.attrs["data-dsht-section"] = "memory";
    const holder = makeNode("div");
    holder.attrs["data-dsht-project"] = "p1";
    const block = makeNode("div");
    const area = makeNode("textarea");
    area.blockOf = block;
    body.queries[".dsht-setting-textarea"] = area;
    body.appendChild(block);
    dialog.appendChild(body);
    dialog.queries[".dsht-settings-body"] = body;
    dialog.queries["[data-dsht-project]"] = holder;
    const doc = {
      body,
      createElement: (tag) => makeNode(tag),
      querySelector: (selector) => (selector === ".dsht-settings" ? dialog : null)
    };
    const projectPayload = {
      ok: true,
      project: { id: "p1", title: "示例", folder: "/tmp/proj", extraFolders: [] },
      conventions: [],
      kb: { count: 0, chars: 0 },
      usage: null,
      memory: { count: 1, entries: [{ name: "release-checklist", description: "发布前检查", updatedAt: "2026-12-16T00:00:00.000Z", size: 2048 }] }
    };
    const previousFetch = globalThis.fetch;
    const requests = [];
    globalThis.fetch = (url, init) => {
      requests.push({ href: String(url), body: typeof init?.body === "string" ? init.body : "" });
      if (String(url).endsWith("/project-hub/memory")) {
        return Promise.resolve({ json: () => Promise.resolve({ ok: true, name: "release-checklist", text: "---\nname: release-checklist\n---\n先跑 npm test" }) });
      }
      if (String(url).endsWith("/project-hub/auto-memory")) {
        return Promise.resolve({ json: () => Promise.resolve({ ok: true, memory: { state: "enabled", version: "1.13.0", available: false } }) });
      }
      return Promise.resolve({ json: () => Promise.resolve(projectPayload) });
    };
    try {
      createSettingsInjector({ document: doc, t: (key, vars) => translate("zh", key, vars), openFolder: () => {} }).run();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const before = textOf(body);
      for (const expected of ["项目自动记忆", "release-checklist", "发布前检查", "2 KB", "项目约定", "自动记忆"]) {
        if (!before.includes(expected)) throw new Error("the memory tab is missing " + expected + " in: " + before);
      }
      const preview = findAll(body, (node) => node.tagName === "button" && textOf(node).includes("预览"))[0];
      if (preview === undefined) throw new Error("no preview button was rendered");
      preview.listeners.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const request = requests.find((entry) => entry.href.endsWith("/project-hub/memory"));
      if (request === undefined) throw new Error("preview did not call the memory route");
      if (JSON.parse(request.body).name !== "release-checklist") throw new Error("preview asked for the wrong memory");
      const after = textOf(body);
      if (!after.includes("先跑 npm test")) throw new Error("the preview body is not shown: " + after);
    } finally {
      if (previousFetch === undefined) delete globalThis.fetch;
      else globalThis.fetch = previousFetch;
    }
  });

  check("move: menu eligibility, thread pane buttons and route wiring", () => {
    const { moveMenuEligible, createThreadActionsInjector } = helpers;
    if (!moveMenuEligible({ project: null, thread: false })) throw new Error("an ordinary session must be eligible");
    if (moveMenuEligible({ project: { id: "p1" }, thread: false })) throw new Error("a project main must not be eligible");
    if (moveMenuEligible({ project: { id: "p1" }, thread: true })) throw new Error("a thread must not be eligible in the sidebar menu");
    if (moveMenuEligible(null) || moveMenuEligible(undefined)) throw new Error("an unknown role must not be eligible");
    const head = makeElement("div", { className: "dsht-pane-head" });
    head.setAttribute("data-dsh-threads-thread", "session-t1");
    const actions = makeElement("div", { className: "dsht-pane-actions" });
    head.appendChild(actions);
    const body = makeElement("body");
    const docHead = makeElement("head");
    const doc = { head: docHead, body, createElement: (tag) => makeElement(tag), querySelectorAll: (selector) => (selector === ".dsht-pane-head" ? [head] : []) };
    const injector = createThreadActionsInjector({ document: doc });
    injector.start();
    // The injected row is a direct child of the header, never of the upstream
    // action row: upstream buttons keep their order and any width.
    const bars = head.children.filter((child) => child.getAttribute("data-project-hub-thread-actions") === "1");
    if (bars.length !== 1) throw new Error("the thread actions were not injected once into the header: " + bars.length);
    if (actions.children.length !== 0) throw new Error("the injected row leaked into .dsht-pane-actions");
    if (bars[0].parent !== head) throw new Error("the injected row is not a direct child of the header");
    if (head.getAttribute("data-project-hub-thread-head") !== "1") throw new Error("the header marker is missing");
    if (head.style.flexWrap !== "wrap" || head.style.rowGap !== "6px") throw new Error("the header was not allowed to wrap: " + JSON.stringify(head.style));
    const barStyle = bars[0].getAttribute("style") ?? "";
    for (const rule of ["flex:1 1 100%", "display:flex", "flex-wrap:wrap", "justify-content:flex-end", "min-width:0", "max-width:100%", "box-sizing:border-box"]) {
      if (!barStyle.includes(rule)) throw new Error("the injected row lost its layout rule " + rule + ": " + barStyle);
    }
    const buttons = bars[0].children.map((child) => String(child.textContent ?? ""));
    if (buttons.length !== 2 || !/Move to project|移至项目/.test(buttons[0]) || !/Remove from project|移出项目/.test(buttons[1])) {
      throw new Error("thread action labels: " + buttons.join(" / "));
    }
    for (const button of bars[0].children) {
      const style = button.getAttribute("style") ?? "";
      for (const rule of ["min-width:0", "max-width:100%", "white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis"]) {
        if (!style.includes(rule)) throw new Error("the injected button lost " + rule + ": " + style);
      }
    }
    // The stylesheet is injected once and pins both the default-width wrap and
    // the narrow-screen rules; the upstream title rules stay intact.
    const styles = docHead.children.filter((child) => child.tag === "style" && child.getAttribute("data-project-hub-thread-actions-style") === "1");
    if (styles.length !== 1) throw new Error("the thread actions stylesheet was not injected once: " + styles.length);
    const css = String(styles[0].textContent ?? "");
    for (const rule of [
      "[data-project-hub-thread-head]{flex-wrap:wrap;row-gap:6px}",
      "[data-project-hub-thread-head] .dsht-pane-text{flex:1 1 140px;min-width:0}",
      "[data-project-hub-thread-head] .dsht-pane-actions{flex:0 1 auto;flex-wrap:wrap;min-width:0;max-width:100%}",
      "[data-project-hub-thread-actions]{flex:1 1 100%;display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:4px;min-width:0;max-width:100%;box-sizing:border-box}",
      "@media (max-width:767px)",
      "flex:1 1 calc(100% - 32px)",
      "overflow:hidden;text-overflow:ellipsis"
    ]) {
      if (!css.includes(rule)) throw new Error("thread actions CSS is missing: " + rule);
    }
    if (injector.scan() !== 0) throw new Error("a second scan must not duplicate the actions");
    if (docHead.children.filter((child) => child.getAttribute("data-project-hub-thread-actions-style") === "1").length !== 1) {
      throw new Error("a second scan injected the stylesheet again");
    }
    injector.stop();
    const source = ourSource();
    for (const expected of [
      'id: "project-hub-move-project"',
      'callThreadsHost("threads.adopt"',
      'callThreadsHost("threads.move"',
      'callThreadsHost("threads.detach"',
      "globalThis.__dshProjectHubThreadsChanged",
      "THREAD_ACTIONS_CSS",
      "THREAD_ACTIONS_STYLE",
      "THREAD_ACTION_BUTTON_STYLE"
    ]) {
      if (!source.includes(expected)) throw new Error("move plumbing is missing: " + expected);
    }
    const full = fullSource();
    for (const rule of [
      ".dsht-pane-head{display:flex;align-items:center;gap:10px;min-height:48px;padding:6px 10px 6px 14px;border-bottom:1px solid var(--dsht-line);flex:none}",
      ".dsht-pane-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}",
      ".dsht-pane-title{font-size:13.5px;line-height:19px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsht-pane-actions{display:flex;gap:4px;flex:none}",
      "@media (max-width:767px)",
      ".dsht-pane-actions{flex:1 1 100%;justify-content:flex-end;gap:6px}"
    ]) {
      if (!full.includes(rule)) throw new Error("upstream pane-header rule changed: " + rule);
    }
    if (!full.includes("__dshProjectHubThreadsChanged = () =>")) throw new Error("the vendored refresh bridge is missing");
  });
}
