import { THREADS_BUNDLE } from "./threads-probe.js";

/**
 * One-click install of the optional dsh-threads bundle.
 *
 * Why this file exists: this plugin's board is built on top of
 * @kyf-eng/dsh-threads, which is deliberately NOT a dependency of this package
 * (a user's own copy, at their own version, must win). Installing THIS plugin
 * therefore never installs dsh-threads, and the two-install surprise became the
 * single biggest drop-off for new users. DSH itself already ships the whole
 * install path as a Cordis service - the same one the in-app plugin market and
 * the `dsh plugin add` CLI go through - so the panel only has to call it.
 *
 * The service is `pluginManager` (@deepseek-ai/dsh-plugin-manager): the base
 * bundle mounts it for every profile-based host, and it is NOT declared in this
 * plugin's `inject` on purpose - a host without it (headless, an older DSH) must
 * keep working, so it is read lazily per request and its absence is a state the
 * panel shows, not an error. See docs/two-installs-problem.md for the evidence.
 *
 * Three states, decided from the profile's own manifest, not from the running
 * process (a bundle can be installed yet not selected, which is exactly the case
 * "install twice" gets wrong):
 *
 *   install  no dependency on dsh-threads      -> pluginManager.installBundle(spec)
 *            (pnpm add + save the dependency + append dsh.profile.bundles + reload)
 *   enable   dependency saved, not selected    -> pluginManager.setBundleEnabled(name, true)
 *            (append dsh.profile.bundles + reload; no package manager, no network)
 *   done     saved AND selected                -> nothing to do; a restart is the
 *            only remaining step if it still is not loaded in this process
 *
 * Nothing here writes the profile itself: DSH owns that file, and its own
 * installBundle restores package.json + pnpm-lock.yaml when a run fails. Writing
 * it from here would race the running process and lose that rollback.
 */

/** The pinned fork tag: same bytes as npm 0.2.0, but a source upstream cannot move. */
export const THREADS_PIN_SPEC = "github:lanechenhku/dsh-threads#v0.2.0-baseline";

/** The tag alone, for copy that has to fit in one line. */
export const THREADS_PIN_TAG = "v0.2.0-baseline";

/**
 * The terminal command that installs the pinned build, or null when there is none.
 *
 * The desktop profile is reserved: the installed CLI refuses it outright
 * ("profile \"desktop\" is managed exclusively by the Electron application"),
 * so telling a Desktop user to paste `dsh plugin --profile desktop add ...`
 * would hand them a command that cannot work. Desktop's own paths are the
 * in-app plugin market and this panel's button.
 */
export function installCommand(profile) {
  const name = typeof profile === "string" ? profile.trim() : "";
  if (name.length === 0 || name === "desktop") return null;
  return "dsh plugin --profile " + name + " add '" + THREADS_PIN_SPEC + "'";
}

/**
 * Decide what the install button would do, without doing it.
 *
 * @param input.manager  The `pluginManager` service, or undefined.
 * @param input.profile  The running profile's name (plugin-manager writes into it).
 * @param input.dependency The saved dependency spec, or null (any spec counts).
 * @param input.bundled  Whether the name is listed in `dsh.profile.bundles`.
 * @param input.version  The version found in the profile's node_modules, or null.
 * @returns The plan the panel renders and the host executes.
 */
export function threadsInstallPlan(input = {}) {
  const manager = input === null || typeof input !== "object" ? undefined : input.manager;
  const dependency = typeof input?.dependency === "string" && input.dependency.length > 0 ? input.dependency : null;
  const bundled = input?.bundled === true;
  const profile = typeof input?.profile === "string" && input.profile.length > 0 ? input.profile : null;
  const mode = dependency !== null && bundled ? "done" : dependency !== null ? "enable" : "install";
  // installBundle is what makes the package exist; setBundleEnabled only selects
  // an existing one. Each state needs exactly one of them.
  const hasInstall = manager !== null && typeof manager === "object" && typeof manager.installBundle === "function";
  const hasEnable = manager !== null && typeof manager === "object" && typeof manager.setBundleEnabled === "function";
  const available = mode === "done" ? false : mode === "install" ? hasInstall : hasEnable;
  return {
    mode,
    available,
    via: available ? "pluginManager" : null,
    reason: available ? null : mode === "done" ? "already-installed" : "no-plugin-manager",
    spec: THREADS_PIN_SPEC,
    tag: THREADS_PIN_TAG,
    bundle: THREADS_BUNDLE,
    profile,
    command: installCommand(profile),
    dependency,
    bundled,
    version: typeof input?.version === "string" && input.version.length > 0 ? input.version : null
  };
}

/**
 * The install plan the board should show for a given owner of the thread half.
 *
 * When OUR vendored copy provides it there is nothing to install and no upstream
 * spec to hand out — pointing a user at "add dsh-threads" again would be a lie.
 * The plan is downgraded to "bundled": no button, no command, no pin spec. Every
 * other owner (the user's own package, or neither) keeps the real plan.
 */
export function installForOwner(snapshot, owner) {
  const plan = snapshot !== null && typeof snapshot === "object" ? snapshot : null;
  if (plan === null) return null;
  if (owner !== "vendored") return plan;
  return {
    ...plan,
    mode: "bundled",
    available: false,
    via: null,
    reason: "bundled",
    spec: null,
    tag: null,
    command: null
  };
}

/** The parts of a plan the panel needs back with a result (never the manager itself). */
function planEcho(plan) {
  return {
    mode: plan.mode,
    spec: plan.spec,
    tag: plan.tag,
    bundle: plan.bundle,
    profile: plan.profile,
    command: plan.command
  };
}

/**
 * Normalise DSH's ChangeResult into the small shape the panel renders.
 *
 * A ChangeResult is `{ application, changed, bundle, version, restartReason,
 * error, pendingBuilds }` where `application` is applied | cancelled |
 * overridden | restart-required | failed. Only "applied" needs nothing from the
 * user; "restart-required" and "overridden" are saved-but-not-live, and the rest
 * are failures with a code (ERROR_STEPS in the manager's own tool lists them).
 */
export function threadsInstallResult(plan, result) {
  const application = typeof result?.application === "string" ? result.application : "failed";
  const failed = application === "failed" || application === "cancelled";
  const code = typeof result?.error?.code === "string" ? result.error.code : null;
  const kind = typeof result?.packageResult?.kind === "string" ? result.packageResult.kind : null;
  return {
    ok: !failed,
    ...planEcho(plan),
    application,
    restartRequired: application === "restart-required",
    overridden: application === "overridden",
    cancelled: application === "cancelled",
    changed: result?.changed === true,
    code,
    kind,
    message: typeof result?.error?.message === "string" ? result.error.message : null,
    restartReason: typeof result?.restartReason === "string" ? result.restartReason : null,
    version: typeof result?.version === "string" ? result.version : plan.version ?? null,
    // Build scripts pnpm refused to run: the one failure the user can unblock.
    pendingBuilds: Array.isArray(result?.pendingBuilds) ? result.pendingBuilds.slice(0, 10).map(String) : []
  };
}

/**
 * Run the plan through DSH's plugin manager.
 *
 * Never throws: every failure becomes `{ ok: false, code }` so a panel click can
 * never take the host route (or the user's DSH) down. `no-api` means this host
 * has no plugin manager and the panel must fall back to the manual path.
 *
 * @param input.manager The service, or undefined.
 * @param input.state   `{ dependency, bundled, version }` read fresh from the profile.
 * @param input.profile The running profile's name.
 */
export async function installThreads(input = {}) {
  const plan = threadsInstallPlan({ manager: input?.manager, profile: input?.profile, ...(input?.state ?? {}) });
  if (plan.mode === "done") return { ok: true, action: "skip", ...planEcho(plan), application: "applied", restartRequired: false, code: null };
  if (!plan.available) {
    return { ok: false, action: plan.mode, code: "no-api", message: "no plugin manager in this host", ...planEcho(plan) };
  }
  try {
    const result =
      plan.mode === "enable"
        ? await input.manager.setBundleEnabled(THREADS_BUNDLE, true)
        : await input.manager.installBundle(THREADS_PIN_SPEC, {});
    return { ...threadsInstallResult(plan, result), action: plan.mode };
  } catch (error) {
    // A thrown rejection (rather than a failed ChangeResult) is still the
    // manager's answer: a lock timeout, a service torn down mid-install, or a
    // profile directory the process cannot write.
    return {
      ok: false,
      action: plan.mode,
      ...planEcho(plan),
      application: "failed",
      code: typeof error?.code === "string" ? error.code : "operation-error",
      message: String(error?.message ?? error)
    };
  }
}
