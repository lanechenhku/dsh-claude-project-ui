/**
 * dsh-auto-memory: probe + one-click enable/install, never a second memory system.
 *
 * This plugin does NOT store memories, does not read them, and does not change
 * how they are written. It only answers one question — is the user's own
 * `dsh-auto-memory` bundle present, selected, or missing? — and hands the panel
 * the one action that fixes the third case. All real behaviour (what a memory is,
 * where it lives, how it is trusted) belongs to that package; the panel's copy is
 * quoted from its README (see AUTO_MEMORY_GUIDE below).
 *
 * Same two sources as the dsh-threads probe, and same rules: the profile manifest
 * decides install/selected, read fresh on every request, never throwing. Nothing
 * writes the profile directly — a click goes through DSH's plugin manager, which
 * owns the pnpm add, the bundle list and the rollback.
 */

/** The bundle name, exactly as npm, `dsh.profile.bundles` and the manager spell it. */
export const AUTO_MEMORY_BUNDLE = "dsh-auto-memory";

/** The registry spec a first install uses. Verified against the package's own name. */
export const AUTO_MEMORY_SPEC = "dsh-auto-memory";

/** The three states the panel renders. */
export const AUTO_MEMORY_STATES = Object.freeze(["missing", "installed", "enabled"]);

/** The terminal command for a CLI profile, or null when the CLI refuses the profile. */
export function autoMemoryCommand(profile) {
  const name = typeof profile === "string" ? profile.trim() : "";
  if (name.length === 0 || name === "desktop") return null;
  return "dsh plugin --profile " + name + " add " + AUTO_MEMORY_SPEC;
}

/**
 * What the profile says about dsh-auto-memory, plus what a click could do.
 *
 * @param input.state   `{ dependency, bundled, version }` from profileInstallState().
 * @param input.manager The pluginManager service, or undefined.
 * @param input.profile The running profile's name, or null.
 */
export function autoMemoryState(input = {}) {
  const state = input?.state !== null && typeof input?.state === "object" ? input.state : {};
  const dependency = typeof state.dependency === "string" && state.dependency.length > 0 ? state.dependency : null;
  const bundled = state.bundled === true;
  const enabled = dependency !== null && bundled;
  const manager = input?.manager;
  const hasEnable = manager !== null && typeof manager === "object" && typeof manager.setBundleEnabled === "function";
  const hasInstall = manager !== null && typeof manager === "object" && typeof manager.installBundle === "function";
  return {
    state: enabled ? "enabled" : dependency !== null ? "installed" : "missing",
    bundle: AUTO_MEMORY_BUNDLE,
    // The exact spec the install button would use (the package's own name).
    spec: AUTO_MEMORY_SPEC,
    version: typeof state.version === "string" && state.version.length > 0 ? state.version : null,
    dependency,
    bundled,
    profile: typeof input?.profile === "string" && input.profile.length > 0 ? input.profile : null,
    // One-click is possible only when the service can do the step this state needs.
    available: enabled ? false : dependency !== null ? hasEnable : hasInstall,
    reason: enabled ? "already-enabled" : dependency !== null ? (hasEnable ? null : "no-plugin-manager") : hasInstall ? null : "no-plugin-manager",
    command: autoMemoryCommand(input?.profile)
  };
}

/** DSH's ChangeResult reduced to the handful of fields the panel shows. */
function normalise(action, result) {
  const application = typeof result?.application === "string" ? result.application : "failed";
  const failed = application === "failed" || application === "cancelled";
  return {
    ok: !failed,
    action,
    application,
    restartRequired: application === "restart-required",
    overridden: application === "overridden",
    changed: result?.changed === true,
    code: typeof result?.error?.code === "string" ? result.error.code : null,
    message: typeof result?.error?.message === "string" ? result.error.message : null,
    restartReason: typeof result?.restartReason === "string" ? result.restartReason : null,
    version: typeof result?.version === "string" ? result.version : null
  };
}

/**
 * Run "enable" or "install" through DSH's plugin manager.
 *
 * Never throws: a refused click is a JSON answer. `no-api` means this host has no
 * plugin manager and the panel must fall back to the copyable command.
 */
export async function autoMemoryAction(input = {}) {
  const action = input?.action === "install" ? "install" : "enable";
  const manager = input?.manager;
  const noApi = () => ({ ok: false, action, application: "failed", restartRequired: false, changed: false, code: "no-api", message: "no plugin manager in this host" });
  try {
    if (action === "enable") {
      if (manager === null || typeof manager !== "object" || typeof manager.setBundleEnabled !== "function") return noApi();
      return normalise(action, await manager.setBundleEnabled(AUTO_MEMORY_BUNDLE, true));
    }
    if (manager === null || typeof manager !== "object" || typeof manager.installBundle !== "function") return noApi();
    return normalise(action, await manager.installBundle(AUTO_MEMORY_SPEC, {}));
  } catch (error) {
    return {
      ok: false,
      action,
      application: "failed",
      restartRequired: false,
      changed: false,
      code: typeof error?.code === "string" ? error.code : "operation-error",
      message: String(error?.message ?? error)
    };
  }
}
