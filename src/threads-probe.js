import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Is `@kyf-eng/dsh-threads` installed in THIS process?
 *
 * dsh-threads is optional: this plugin adds a Claude-style project board on top
 * of it, but its knowledge base, context brief, `hub_note` and folder mounts
 * work without it. The panel therefore has to know the difference between
 * "dsh-threads is missing" and "dsh-threads is here and you have no projects
 * yet", and it must never guess from the storage file alone.
 *
 * Two independent, read-only signals, both resolved lazily at request time
 * (never at apply time, so installing or disabling dsh-threads later does not
 * require reloading this plugin):
 *
 *   1. **Domain handle** — `storageDomain.get("dsh_threads")`. dsh-threads opens
 *      that domain inside its own `apply` and keeps the handle open. Presence
 *      means its apply actually ran and its store is live. This plugin never
 *      opens the domain itself (src/mainfolder.js only uses the handle
 *      dsh-threads already opened), so a handle is attributable to dsh-threads
 *      alone.
 *   2. **Plugin registry** — `ctx.registry` (Cordis' plugin registry) keeps one
 *      runtime per plugin callback; the loader registers the bundle module as a
 *      plugin shape and Cordis copies that shape's `name` export, which is
 *      `"dsh-threads"` (verified against @kyf-eng/dsh-threads@0.2.0's
 *      `dist/index.js`). This covers the window where the entry exists but its
 *      apply is still waiting for a service, or failed — no domain handle yet.
 *
 * Cross-checking matters in both directions: the file alone proves nothing (a
 * removed plugin leaves it behind, and an installed plugin with no projects has
 * no file at all), while the domain alone would miss a plugin that is loaded but
 * not yet applied. `installed` is the OR of the two; the raw signals are kept
 * in the payload so the panel (and this repo's tests) can say which one fired.
 *
 * Neither signal writes anything and neither throws: a host without the
 * services, a registry that refuses iteration, or a domain facility that throws
 * all yield `false` instead of an exception.
 */
export const THREADS_DOMAIN = "dsh_threads";

/** The bundle's package name, as `dsh.profile.bundles` and the loader spell it. */
export const THREADS_BUNDLE = "@kyf-eng/dsh-threads";

/** The `name` export of @kyf-eng/dsh-threads, which is what Cordis copies. */
export const THREADS_RUNTIME_NAMES = Object.freeze(["dsh-threads", THREADS_BUNDLE]);

/** Signal 1: the domain handle dsh-threads opened (and only it opens). */
export function domainSignal(storageDomain) {
  try {
    if (storageDomain === null || typeof storageDomain !== "object") return false;
    if (typeof storageDomain.get !== "function") return false;
    const handle = storageDomain.get(THREADS_DOMAIN);
    return handle !== undefined && handle !== null;
  } catch {
    // A foreign or half-torn-down facility must read as "not there", not throw.
    return false;
  }
}

/** Signal 2: the plugin callback is registered in Cordis' plugin registry. */
export function registrySignal(registry) {
  try {
    if (registry === null || typeof registry !== "object") return false;
    if (typeof registry.values !== "function") return false;
    for (const runtime of registry.values()) {
      const name = runtime?.name;
      if (typeof name === "string" && THREADS_RUNTIME_NAMES.includes(name)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Both signals, plus the combined verdict. */
export function probeThreads(sources = {}) {
  const domain = domainSignal(sources === null || sources === undefined ? undefined : sources.storageDomain);
  const runtime = registrySignal(sources === null || sources === undefined ? undefined : sources.registry);
  return { domain, runtime, installed: domain || runtime };
}

/**
 * The payload the board route exposes to the panel.
 *
 * `storageFile` is corroboration only, never a signal: it says "dsh-threads has
 * data on disk", which is also true when the plugin was uninstalled after use.
 * `projects` is the count read from that file, so the notice can tell the user
 * records are still there instead of pretending the projects never existed.
 */
export function threadsCapability(probe, options = {}) {
  const installed = probe !== null && typeof probe === "object" && probe.installed === true;
  const projects = Number.isFinite(options?.projects) ? Math.max(0, Math.trunc(options.projects)) : 0;
  const storageFile = options?.storageFile === true;
  const version = typeof options?.version === "string" && options.version.length > 0 ? options.version : null;
  // Who provides the thread half: this package's own vendored copy, the user's
  // installed @kyf-eng/dsh-threads, or nobody. Kept separate from `installed`
  // because "our copy is running" and "their package is running" need different
  // advice from the panel (see src/threads-vendor.js).
  const owner = options?.owner === "vendored" || options?.owner === "upstream" ? options.owner : "unknown";
  return {
    installed: installed || owner === "vendored",
    owner,
    reason: typeof options?.reason === "string" && options.reason.length > 0 ? options.reason : null,
    // Raw signals: the panel does not need them, the tests do.
    signals: {
      domain: probe !== null && typeof probe === "object" && probe.domain === true,
      runtime: probe !== null && typeof probe === "object" && probe.runtime === true,
      storageFile
    },
    projects,
    // Which dsh-threads release this profile has, when it could be read; `null`
    // means "could not tell", and the panel then shows no version remark.
    version,
    verified: version === null ? null : version === BASELINE_VERSION
  };
}
// ---------- which version is installed (best effort) ----------
//
// We only verified this plugin against one dsh-threads release: the pinned fork
// tag `v0.2.0-baseline` = npm `0.2.0` (see docs/dsh-threads-baseline.md).
// Upstream may move on; this plugin does not chase it. The panel therefore says
// "not verified on this version" instead of failing, and says nothing at all when
// the version cannot be read (never guess, never block the user).

/** The one release this plugin was verified against. */
export const BASELINE_VERSION = "0.2.0";

/** This plugin's package name, used to recognise the profile that is running us. */
export const PLUGIN_BUNDLE = "dsh-claude-project-ui";

/** How long a version probe is reused; the profile cannot change under a running process. */
const VERSION_CACHE_MS = 30_000;
let versionCache = { root: "", at: 0, value: null };

function profilesRoot(options) {
  const given = options !== null && typeof options === "object" ? options.profilesDir : undefined;
  if (typeof given === "string" && given.length > 0) return given;
  return join(homedir(), ".dsh", "profiles");
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Read the dsh-threads version installed for the profile running THIS plugin.
 *
 * Only profiles that both depend on this plugin and list it in
 * `dsh.profile.bundles` can be the running one. When several such profiles
 * disagree (e.g. a linked desktop profile and a CLI one at different versions),
 * the answer is "unknown" rather than a warning about the wrong profile.
 *
 * @returns `{ version: string | null, profile: string | null }` — `version` is
 *   null when nothing could be read, which the panel must treat as "no opinion".
 */
export function readInstalledVersion(options = {}) {
  const root = profilesRoot(options);
  const now = Date.now();
  if (versionCache.root === root && versionCache.value !== null && now - versionCache.at < VERSION_CACHE_MS) {
    return versionCache.value;
  }
  const value = probeInstalledVersion(root);
  versionCache = { root, at: now, value };
  return value;
}

function probeInstalledVersion(root) {
  const unknown = { version: null, profile: null };
  let entries = [];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return unknown;
  }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const dir = join(root, entry.name);
    const manifest = readJson(join(dir, "package.json"));
    if (manifest === null || typeof manifest !== "object") continue;
    const dependencies = manifest.dependencies;
    if (dependencies === null || typeof dependencies !== "object") continue;
    if (!Object.hasOwn(dependencies, PLUGIN_BUNDLE)) continue;
    const bundles = manifest?.dsh?.profile?.bundles;
    if (!Array.isArray(bundles) || !bundles.includes(PLUGIN_BUNDLE)) continue;
    const installed = readJson(join(dir, "node_modules", ...THREADS_BUNDLE.split("/"), "package.json"));
    const version = installed !== null && typeof installed.version === "string" && installed.version.length > 0 ? installed.version : null;
    found.push({ profile: entry.name, version });
  }
  if (found.length === 0) return unknown;
  const known = found.filter((item) => item.version !== null);
  if (known.length === 0) return unknown;
  const first = known[0].version;
  // Profiles that disagree cannot be resolved from here: report unknown, not a
  // warning about whichever profile happened to sort first.
  if (known.some((item) => item.version !== first)) return unknown;
  return { version: first, profile: known[0].profile };
}

// ---------- what the running profile's own manifest says (one-click install) ----------
//
// The panel's install button has to tell three states apart, and only the
// profile manifest can: the dependency exists (any spec, any source), and the
// name is selected in `dsh.profile.bundles`. The loaded-process probe above
// cannot answer either — a bundle can be installed but not selected, which is
// exactly the half-done state that makes users think "install twice" is needed.
//
// Read fresh on every snapshot (no cache): the panel asks right after an
// install, and a stale answer would show the button again.

/**
 * Read how the profile at `profileDir` relates to dsh-threads.
 *
 * Never throws and never guesses: an unreadable dir, a malformed manifest or a
 * missing node_modules just yields the "nothing installed" shape.
 *
 * @param profileDir Absolute profile directory (pluginContext.dir on the host).
 * @returns `{ dependency, bundled, version }` — `dependency` is the saved spec
 *   string or null, which is the "already installed, skip" test.
 */
export function profileInstallState(profileDir, bundle = THREADS_BUNDLE) {
  const empty = { dependency: null, bundled: false, version: null };
  if (typeof profileDir !== "string" || profileDir.length === 0) return empty;
  const name = typeof bundle === "string" && bundle.length > 0 ? bundle : THREADS_BUNDLE;
  const manifest = readJson(join(profileDir, "package.json"));
  if (manifest === null || typeof manifest !== "object") return empty;
  const dependencies = manifest.dependencies;
  const saved = dependencies !== null && typeof dependencies === "object" && typeof dependencies[name] === "string" ? dependencies[name] : null;
  const bundles = manifest?.dsh?.profile?.bundles;
  const installed = readJson(join(profileDir, "node_modules", ...name.split("/"), "package.json"));
  return {
    dependency: saved !== null && saved.length > 0 ? saved : null,
    bundled: Array.isArray(bundles) && bundles.includes(name),
    version: installed !== null && typeof installed.version === "string" && installed.version.length > 0 ? installed.version : null
  };
}

/** Whether a read version is the one this plugin was verified against. */
export function isVerifiedVersion(version) {
  return version === BASELINE_VERSION;
}

/** Test seam: drop the cached version probe. */
export function resetVersionCache() {
  versionCache = { root: "", at: 0, value: null };
}

