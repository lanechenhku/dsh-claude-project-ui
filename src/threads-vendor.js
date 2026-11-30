import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The vendored @kyf-eng/dsh-threads (vendor/dsh-threads/), and the switch that
 * hands control back to the real package when the user has it enabled.
 *
 * Why this file exists: DSH discovers a client bundle **per package**, only
 * through `exports["./client"]`, so "one package, a complete experience" can
 * only be reached by merging the upstream halves into ours
 * (docs/vendoring-feasibility.md). The merged halves must not fight the genuine
 * article: two owners of `dsh_threads` is a hard error
 * (`DomainError('already-open')`), and two client bundles registering the same
 * slots is at best a duplicate UI. So every mount is behind {@link vendorDecision}.
 *
 * The rule in one line: **yield unless we can prove the real package is not
 * loaded**; an unreadable profile yields too, because a board without threads is
 * a smaller failure than a crash on double registration.
 */

/** Upstream release the vendored copy was cut from (vendor/dsh-threads/VENDORED.md). */
export const VENDORED_THREADS_VERSION = "0.2.0";
/** The fork commit tagged `v0.2.0-baseline`. */
export const VENDORED_THREADS_COMMIT = "469f32c3de8ccce61f88acdb527e5e0131c2ddd1";
/** The upstream package name, as `dsh.profile.bundles` spells it. */
export const VENDORED_THREADS_BUNDLE = "@kyf-eng/dsh-threads";

/** `vendor/dsh-threads/dist/index.js`, resolved next to this module. */
export const VENDORED_HOST_ENTRY = new URL("../vendor/dsh-threads/dist/index.js", import.meta.url);

/** Where the board says the discussion-thread half comes from. */
export const OWNER_VENDORED = "vendored";
export const OWNER_UPSTREAM = "upstream";
export const OWNER_UNKNOWN = "unknown";

/** The upstream plugin's own defaults: what its `cordis.patch.yml` passes. */
export const VENDORED_THREADS_CONFIG = Object.freeze({});

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * What the profile's own manifest says about the real package.
 *
 * `bundled` is the `dsh.profile.bundles` selection, which is what makes the
 * loader mount it at all — and it is exactly the flag a half-done install leaves
 * false. `readable` is separate from "nothing installed": an unreadable manifest
 * must yield, an empty one means we are the only provider.
 *
 * @param profileDir Absolute profile directory, or "" when it could not be named.
 */
export function profileDependencyState(profileDir) {
  const unknown = { readable: false, dependency: null, bundled: false, version: null };
  if (typeof profileDir !== "string" || profileDir.length === 0) return unknown;
  const manifest = readJson(join(profileDir, "package.json"));
  if (manifest === null || typeof manifest !== "object") return unknown;
  const dependencies = manifest.dependencies;
  const saved =
    dependencies !== null && typeof dependencies === "object" && typeof dependencies[VENDORED_THREADS_BUNDLE] === "string"
      ? dependencies[VENDORED_THREADS_BUNDLE]
      : null;
  const bundles = manifest?.dsh?.profile?.bundles;
  const installed = readJson(join(profileDir, "node_modules", ...VENDORED_THREADS_BUNDLE.split("/"), "package.json"));
  return {
    readable: true,
    dependency: saved !== null && saved.length > 0 ? saved : null,
    bundled: Array.isArray(bundles) && bundles.includes(VENDORED_THREADS_BUNDLE),
    version: installed !== null && typeof installed.version === "string" && installed.version.length > 0 ? installed.version : null
  };
}

/**
 * Mount, or hand over to the real package?
 *
 * Signals, strongest first:
 *
 *  1. **profile manifest** — the name is selected in `dsh.profile.bundles`, so
 *     the loader mounts it. Read before anything else has run, which is the only
 *     way to avoid a race: whichever applies first would otherwise win the
 *     storage domain and the other would fail.
 *  2. **domain already open** — `storageDomain.get("dsh_threads")`. Catches a row
 *     that came from a hand-written config rather than the profile manifest.
 *  3. **runtime already registered** — a `dsh-threads` plugin callback in
 *     Cordis' registry, for the window before the domain handle is up.
 *
 * Everything else mounts: the package is either absent, or saved in
 * `dependencies` without being selected (installed but not enabled — exactly the
 * half-done state the 0.4.x install button repaired).
 *
 * @param state
 * @param state.profile — {@link profileDependencyState} result.
 * @param state.domainOpen — whether the `dsh_threads` domain is already open.
 * @param state.runtimeRegistered — whether a `dsh-threads` runtime is registered.
 * @returns `{ mount, owner, reason }` — `reason` is the log line and test seam.
 */
export function vendorDecision(state = {}) {
  const profile = state.profile !== null && typeof state.profile === "object" ? state.profile : null;
  if (profile?.bundled === true) return { mount: false, owner: OWNER_UPSTREAM, reason: "profile-bundled" };
  if (state.domainOpen === true) return { mount: false, owner: OWNER_UPSTREAM, reason: "domain-open" };
  if (state.runtimeRegistered === true) return { mount: false, owner: OWNER_UPSTREAM, reason: "runtime-registered" };
  if (profile?.readable !== true) return { mount: false, owner: OWNER_UNKNOWN, reason: "profile-unknown" };
  const dependency = typeof profile.dependency === "string" && profile.dependency.length > 0;
  return { mount: true, owner: OWNER_VENDORED, reason: dependency ? "saved-but-not-enabled" : "sole-provider" };
}

/**
 * Import the vendored host half.
 *
 * Lazy on purpose: a profile that runs the real package never reads these bytes,
 * and a broken copy throws here so the caller can degrade to "no thread half"
 * instead of taking the whole plugin down. Bare specifiers inside the vendored
 * file (zod, @deepseek-ai/dsh-tools, …) resolve through DSH's profile resolution;
 * this package lists them as optional peers so the linked-install case routes to
 * the app installation as well.
 */
export function loadVendoredThreads() {
  return import(VENDORED_HOST_ENTRY.href);
}
