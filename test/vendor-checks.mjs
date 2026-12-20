// Checks for the vendored @kyf-eng/dsh-threads half (vendor/dsh-threads/).
//
// 0.5.0 ships upstream's two halves inside this package, so the things that can
// silently go wrong are "the copies drifted apart" and "the yield switch lets both
// halves register". Both are asserted here, in the same run as npm test.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { userInfo } from "node:os";
import { fileURLToPath } from "node:url";
import { PATCHES, applyBlock, vendoredBody } from "../scripts/sync-client.mjs";
import { profileDependencyState, vendorDecision, VENDORED_THREADS_BUNDLE, VENDORED_THREADS_COMMIT, VENDORED_THREADS_VERSION } from "../src/threads-vendor.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(fileURLToPath(new URL(path, root)), "utf8");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

let failures = 0;
function check(name, run) {
  try {
    run();
    console.log("PASS " + name);
  } catch (error) {
    failures += 1;
    console.log("FAIL " + name + "\n     " + String(error?.message ?? error).split("\n").join("\n     "));
  }
}
function equal(actual, expected, what) {
  if (actual !== expected) throw new Error(what + ": expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual));
}

// Pinned hashes: the vendored files are upstream's release artifacts, and we do
// not edit them (src/client.patch marks are ours, the vendored block is theirs).
// A mismatch means somebody edited a vendored file — update VENDORED.md instead.
//
// One file is the exception, and it is checked by the next block: dist/client.js
// ships with the three sidebar "Projects" fixes (two CSS rules from
// sidebar-projects-flow-patch/ — upstream caps the section at 42% and gives the
// list its own scroller; DSH's sidebar wheel handoff never scrolls that list, so
// the rows below the cap were unreachable for anybody using our bundled copy —
// plus the section's placement, which DSH 0.2.2-rc.3 broke by turning the sidebar
// scroll area into a CSS grid).
// A plain byte-exact pin would therefore fail forever, and dropping the pin would
// let the file drift silently. So we pin BOTH hashes — the release artifact we
// cut from and the patched bytes we ship — and assert the patch itself: the three
// `[sidebar-flow]` markers are present, both defect styles are gone, and the
// section is no longer appended as a bare sibling of the panel <nav>. Every
// other vendored file stays byte-exact; the fix is replayed by hand when the
// vendored copy is re-synced (vendor/dsh-threads/VENDORED.md, "重新同步").
const PINNED = {
  "vendor/dsh-threads/LICENSE": "4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0",
  "vendor/dsh-threads/locale/zh.json": "ce014f0a126461a9dc58aaf416780a9a389af90b6836ce5498323897da33edcf",
  "vendor/dsh-threads/locale/en.json": "b5dbed44361c7ca390188ac7e5dc87d8dbd84f4c3622a7e160f15733371ff622"
};

// dist/index.js: tag v0.2.0-baseline as published, and the same file after our
// [project-hub-move] host patch (threads.adopt / threads.move / threads.detach).
// Like dist/client.js, both hashes are pinned so a re-sync cannot silently drop
// the RPCs or add unknown drift.
const UPSTREAM_INDEX_SHA256 = "738f2bd854953e50b514d051059afe0b9285adf2363c7c4816033e1530fd794e";
const PATCHED_INDEX_SHA256 = "c33b0f72303117c2b6d0f1b760fd72460d490aa9d772150b142098e0ed171a66";
const MOVE_MARKER = "[project-hub-move]";

// dist/client.js: tag v0.2.0-baseline (= npm @kyf-eng/dsh-threads@0.2.0) as
// published, and the same file after the two sidebar-flow replacements. Keeping
// both lets the check tell "re-synced from upstream and forgot to replay the
// fix" (the original hash) from "edited beyond the recorded patch" (neither).
const UPSTREAM_CLIENT_SHA256 = "86a9b93b1122ef125d388d8a66e98acdea6d1fcc7d0c244a50392c3a290c2d95";
const PATCHED_CLIENT_SHA256 = "c36adfbf87df7f62b19b37f670c82fbc4caffc9e4bda9f488ca27a89a7e54083";
const SIDEBAR_FLOW_MARKER = "/* [sidebar-flow] */";
// Verbatim expectations: the hash proves "it is our file", these prove "the edits
// are the ones we documented", so a future re-sync cannot swap in some other
// edit that happens to hash differently and still pass.
const CSS_FIXED = [
  ".dsht-side{flex:none;display:flex;flex-direction:column;min-height:0;margin-bottom:4px}" + SIDEBAR_FLOW_MARKER,
  ".dsht-side-list{display:flex;flex-direction:column;min-height:0;overflow:visible}" + SIDEBAR_FLOW_MARKER
];
const CSS_DEFECTS_GONE = [
  "max-height:42%",
  ".dsht-side-list{display:flex;flex-direction:column;min-height:0;overflow-y:auto}"
];
// The mobile drawer rule is deliberately NOT part of the fix: inside
// @media (pointer:coarse) and (max-height:520px) the 120px cap is the layout.
const MOBILE_DRAWER_RULE = ".dsht-side{flex:0 1 auto;min-height:76px;max-height:120px;overflow:hidden}";
// The third fix, and the one DSH 0.2.2-rc.3 forced: the sidebar scroll area is a
// CSS grid (`grid-template-columns: 4px minmax(0, 1fr) <padding>`). A bare
// sibling of the panel <nav> is auto-placed into the 4px leading track, so the
// container collapses to ~11px, its rows wrap vertically and paint over the nav.
// The section is seated in the workspace region instead — below the panel nav,
// above the workspace list — exactly like the patched copy the user runs.
const SECTION_PLACEMENT_OK = [
  "const region = current.nav.parentElement && current.nav.parentElement.querySelector('[class*=\"regionArea\"]');",
  "if (region) region.prepend(element); else current.nav.after(element); " + SIDEBAR_FLOW_MARKER
];
// The bare statement alone on its line is the defect; the guarded fallback above
// still contains `nav.after(element)`, so the check pins the line, not the call.
const SECTION_PLACEMENT_DEFECT = "\n\t\tcurrent.nav.after(element);";

check("vendor: every vendored file is the release artifact we recorded", () => {
  for (const [path, hash] of Object.entries(PINNED)) equal(sha256(read(path)), hash, path);
});

check("vendor: dist/index.js is upstream's artifact plus the project-hub move RPCs", () => {
  const host = read("vendor/dsh-threads/dist/index.js");
  const actual = sha256(host);
  if (actual === UPSTREAM_INDEX_SHA256) {
    throw new Error("dist/index.js is the unpatched upstream artifact again — replay the [project-hub-move] host patch (threads.adopt / threads.move / threads.detach) and update PATCHED_INDEX_SHA256");
  }
  equal(actual, PATCHED_INDEX_SHA256, "vendor/dsh-threads/dist/index.js");
  equal(host.split(MOVE_MARKER).length - 1, 9, "project-hub-move marker count");
  // DSH 0.3.0-rc.4: @deepseek-ai/dsh-commands no longer exports ./brand; the vendored
  // 0.2.0 import was replaced by the plain string (upstream dsh-threads 0.3.0 does the same).
  if (host.includes("@deepseek-ai/dsh-commands/brand")) throw new Error("the removed dsh-commands/brand subpath import is back");
  for (const needle of [
    "definitionId: packageName,",
    '"threads.adopt": async (payload)',
    '"threads.move": async (payload)',
    '"threads.detach": async (payload)',
    "removeThread: async (id)",
    "nextThreadNumber",
    "moveMain:",
    "moveWorktree:"
  ]) {
    if (!host.includes(needle)) throw new Error("the project-hub move host patch is missing: " + needle);
  }
});

check("vendor: dist/client.js is upstream's artifact plus the three sidebar-flow fixes", () => {
  const client = read("vendor/dsh-threads/dist/client.js");
  // The specific case is checked first so the failure says what to do: a plain
  // "expected A, got B" would leave the next person to guess that a re-sync
  // dropped the fix.
  const actual = sha256(client);
  if (actual === UPSTREAM_CLIENT_SHA256) {
    throw new Error("dist/client.js is the unpatched upstream artifact again — replay the three sidebar-flow fixes (two CSS rules from sidebar-projects-flow-patch/patch.py plus the region placement) and update PATCHED_CLIENT_SHA256");
  }
  equal(actual, PATCHED_CLIENT_SHA256, "vendor/dsh-threads/dist/client.js");
  // Two markers on the CSS rules, one on the placement: a re-sync that drops
  // either kind fails here instead of shipping a collapsed section.
  equal(client.split(SIDEBAR_FLOW_MARKER).length - 1, 3, "sidebar-flow marker count");
  for (const wanted of CSS_FIXED) {
    if (!client.includes(wanted)) throw new Error("the sidebar-flow CSS fix is missing: " + wanted);
  }
  for (const gone of CSS_DEFECTS_GONE) {
    if (client.includes(gone)) throw new Error("the upstream sidebar defect is back: " + gone);
  }
  for (const wanted of SECTION_PLACEMENT_OK) {
    if (!client.includes(wanted)) throw new Error("the sidebar section is not seated in the workspace region: " + wanted);
  }
  if (client.includes(SECTION_PLACEMENT_DEFECT)) {
    throw new Error("the section is appended as a bare sibling of the panel <nav> again — DSH's sidebar grid puts it in the 4px leading track (collapsed, rows wrap over the nav)");
  }
  if (!client.includes(MOBILE_DRAWER_RULE)) throw new Error("the mobile drawer rule changed; it must stay exactly as upstream wrote it");
});

check("vendor: VENDORED.md documents the sidebar-flow fix and its provenance", () => {
  const doc = read("vendor/dsh-threads/VENDORED.md");
  for (const needle of [UPSTREAM_CLIENT_SHA256, PATCHED_CLIENT_SHA256, UPSTREAM_INDEX_SHA256, PATCHED_INDEX_SHA256, "sidebar-projects-flow-patch/", "sidebar-flow", "max-height:42%", "overflow-y:auto", "project-hub-move", "宿主半边补丁"]) {
    if (!doc.includes(needle)) throw new Error("VENDORED.md does not record: " + needle);
  }
  if (!doc.includes("重新同步") || !doc.includes("撤掉")) throw new Error("VENDORED.md does not say the fix must be replayed (and how to drop it) when re-syncing");
});

check("vendor: the LICENSE is MIT with the upstream copyright line intact", () => {
  const license = read("vendor/dsh-threads/LICENSE");
  if (!license.includes("MIT License")) throw new Error("the vendored license is not MIT");
  if (!license.includes("Copyright (c) 2026 fky")) throw new Error("the upstream copyright line is gone");
});

check("vendor: the client block in src/client.js is upstream's factory body plus our documented patches", () => {
  const source = read("src/client.js");
  const body = vendoredBody();
  if (!source.includes(body)) throw new Error("the inlined block no longer matches vendor/dsh-threads/dist/client.js + scripts/sync-client.mjs PATCHES — run: npm run sync-client");
  // The patches are the only difference from the vendored artifact, and there
  // are exactly as many as VENDORED.md lists (see the next check).
  if (PATCHES.length === 0) throw new Error("no patches recorded");
  // And the markers still bracket exactly one copy: a second copy would mean two
  // programs registering the same slots.
  equal(source.split("===== BEGIN VENDORED").length - 1, 1, "BEGIN marker count");
  equal(source.split("===== END VENDORED").length - 1, 1, "END marker count");
});

check("vendor: re-running the sync script changes nothing (the block is current)", () => {
  const source = read("src/client.js");
  equal(applyBlock(source), source, "src/client.js after npm run sync-client");
});

check("vendor: one client entry, and it carries both halves' inject list", () => {
  const ours = JSON.parse(read("package.json"));
  const upstream = JSON.parse(read("vendor/dsh-threads/package.json"));
  equal(ours.exports["./client"], "./src/client.js", "exports['./client']");
  // DSH discovers a client bundle per package through that single subpath; a
  // second entry point is exactly what it does not support.
  const subpaths = Object.keys(ours.exports).filter((key) => key === "./client");
  equal(subpaths.length, 1, "client entry count");
  for (const name of upstream.dsh.client.inject) {
    if (!ours.dsh.client.inject.includes(name)) throw new Error("the merged bundle needs " + name + " in dsh.client.inject");
  }
  // Ours are still there: the panel cannot mount without them.
  for (const name of ["@deepseek-ai/dsh-client-runtime", "@deepseek-ai/dsh-client-ui-slots"]) {
    if (!ours.dsh.client.inject.includes(name)) throw new Error(name + " fell out of dsh.client.inject");
  }
  // The bundle is evaluated as one script: exactly one loader call, or the second
  // module id would never reach the client module registry.
  equal(read("src/client.js").split("window.__ModuleLoader__.load(").length - 1, 1, "module loader call count");
});

/** Where the package root is on disk, for the pack invocation. */
function rootPath() {
  return fileURLToPath(root);
}

/** The real publish list: what npm pack would put in the tarball. */
function packedFiles() {
  const out = execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: rootPath(), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(out)[0].files.map((file) => file.path);
}

check("vendor: the published file list carries the code it needs", () => {
  // 0.5.0 was published with a files whitelist that left out scripts/:
  // "npm run sync-client" would then fail inside an unpacked tarball, and the
  // drift check could not be re-run by whoever re-syncs. The vendored dist/ pair
  // is the other half — without it this package would be an empty shell.
  const ours = JSON.parse(read("package.json"));
  for (const entry of ["src", "vendor", "scripts"]) {
    if (!Array.isArray(ours.files) || !ours.files.includes(entry)) throw new Error("package.json files is missing " + entry);
  }
  const packed = packedFiles();
  for (const entry of ["src/threads-vendor.js", "vendor/dsh-threads/dist/index.js", "vendor/dsh-threads/dist/client.js", "scripts/sync-client.mjs"]) {
    if (!packed.includes(entry)) throw new Error("npm pack would leave out " + entry);
  }
  // The suite stays out of the tarball on purpose: this guard lives in test/,
  // so it protects the publish without shipping the tests.
  if (packed.some((path) => path.startsWith("test/"))) throw new Error("test/ must not be published");
});

check("privacy: no packed file carries this machine's absolute user path", () => {
  // The old 0.4.4 docs shipped a literal `cd /Users/<someone>/...`; a published
  // tarball must never leak the author's home directory. Only the current account
  // is matched, so illustrative paths such as /Users/me/code/app stay allowed.
  const user = userInfo().username;
  const needles = ["/Users/" + user, "/home/" + user];
  const offenders = [];
  for (const path of packedFiles()) {
    let text;
    try {
      text = read(path);
    } catch {
      continue;
    }
    if (text.includes(String.fromCharCode(0))) continue;
    for (const needle of needles) {
      if (text.includes(needle)) offenders.push(path + " contains " + needle);
    }
  }
  if (offenders.length > 0) throw new Error("absolute user paths in the publish list: " + offenders.join("; "));
});

check("vendor: the host files still export the plugin shape we mount", () => {
  const host = read("vendor/dsh-threads/dist/index.js");
  if (!host.includes("export { Config, apply, inject, name };")) throw new Error("the host half no longer exports { Config, apply, inject, name }");
  if (!host.includes('var name$1 = "@kyf-eng/dsh-threads";')) throw new Error("the host half no longer names itself @kyf-eng/dsh-threads");
  // Same storage domain, same path on disk as the real package: a user moving
  // between the two installs must not lose a single project.
  if (!host.includes('"dsh_threads"') && !host.includes("\"dsh_threads\"")) throw new Error("the host half no longer registers the dsh_threads domain");
  equal(VENDORED_THREADS_BUNDLE, "@kyf-eng/dsh-threads", "bundle name");
  equal(VENDORED_THREADS_VERSION, upstreamVersion(), "vendored version");
});

function upstreamVersion() {
  return JSON.parse(read("vendor/dsh-threads/package.json")).version;
}

check("vendor: the recorded commit is the one VENDORED.md names", () => {
  equal(VENDORED_THREADS_COMMIT, "469f32c3de8ccce61f88acdb527e5e0131c2ddd1", "commit");
  const doc = read("vendor/dsh-threads/VENDORED.md");
  if (!doc.includes(VENDORED_THREADS_COMMIT)) throw new Error("VENDORED.md does not record the commit");
  if (!doc.includes("MIT")) throw new Error("VENDORED.md does not record the license");
});

check("vendor: our patches are the waiting section's only source of truth", () => {
  const body = vendoredBody();
  // The honest empty text: it says the list holds approvals and thread
  // decisions, instead of promising reviews and permission requests it does not
  // collect (0.5.0 rewrote this — see THIRD_PARTY_NOTICES.md).
  if (!body.includes("现在没有需要你拍板的事")) throw new Error("the zh empty text is not the honest one");
  if (!body.includes("Nothing needs your call right now")) throw new Error("the en empty text is not the honest one");
  if (body.includes("决策、审阅和权限请求。")) throw new Error("upstream's old empty text is still inlined");
  // A reported decision keeps the thread in the waiting group even while it runs.
  if (!body.includes('if (thread.lastReport?.status === "needs_decision") return "waiting";')) {
    throw new Error("the glyphState patch is missing");
  }
  // The waiting group reads our board's tasks through the bridge.
  if (!body.includes("groups.waiting.push(row)")) throw new Error("the board rows are not merged into the waiting group");
  if (!body.includes("typeof threadsWaitingBridge")) throw new Error("the bridge is not read by the vendored list");
  // Every patch is listed once in the provenance document.
  const doc = read("vendor/dsh-threads/VENDORED.md");
  for (const [why] of PATCHES) {
    if (!doc.includes(why)) throw new Error("VENDORED.md does not list the patch: " + why);
  }
});

// ---- mount policy: ours always runs, the other copy is reported ----
//
// The old policy yielded to the upstream package so the two could never collide.
// The user asked for our UI plus a one-click "disable the other copy" banner, so
// `mount` is always true now and the decision only reports whether the real
// package is enabled (that is what the banner reads).

check("mount: a profile that is not selected still mounts our copy", () => {
  const sole = vendorDecision({ profile: { readable: true, dependency: null, bundled: false } });
  equal(sole.mount, true, "mount");
  equal(sole.owner, "vendored", "owner");
  equal(sole.reason, "sole-provider", "reason");
  equal(sole.upstream.enabled, false, "upstream");
});

check("mount: saved but not enabled is ours to provide", () => {
  const saved = vendorDecision({ profile: { readable: true, dependency: "0.2.0", bundled: false } });
  equal(saved.mount, true, "mount");
  equal(saved.reason, "saved-but-not-enabled", "reason");
  equal(saved.upstream.enabled, false, "upstream");
});

check("mount: the real package enabled in the profile is mounted alongside us and reported", () => {
  const enabled = vendorDecision({ profile: { readable: true, dependency: "0.2.0", bundled: true } });
  equal(enabled.mount, true, "mount");
  equal(enabled.owner, "vendored", "owner");
  equal(enabled.upstream.enabled, true, "upstream");
  equal(enabled.upstream.reason, "profile-bundled", "upstream signal");
  // Selected through a bundle list rather than a saved dependency is still the
  // loader's answer to "it is mounted": the banner must show for it too.
  equal(
    vendorDecision({ profile: { readable: true, dependency: null, bundled: true } }).upstream.enabled,
    true,
    "bundled without dependency"
  );
});

check("mount: a live domain or a registered runtime is reported, never a reason to yield", () => {
  const clean = { readable: true, dependency: null, bundled: false };
  const domain = vendorDecision({ profile: clean, domainOpen: true });
  equal(domain.mount, true, "mount with a live domain");
  equal(domain.upstream.enabled, true, "upstream with a live domain");
  equal(domain.upstream.reason, "domain-open", "reason");
  const runtime = vendorDecision({ profile: clean, runtimeRegistered: true });
  equal(runtime.mount, true, "mount with a registered runtime");
  equal(runtime.upstream.enabled, true, "upstream with a registered runtime");
  equal(runtime.upstream.reason, "runtime-registered", "reason");
  // An unreadable manifest does not hide positive evidence.
  equal(vendorDecision({ profile: { readable: false }, domainOpen: true }).upstream.enabled, true, "unreadable + domain");
});

check("mount: anything unknown still mounts, with no upstream signal", () => {
  for (const state of [{}, { profile: { readable: false } }, { profile: null }]) {
    const decision = vendorDecision(state);
    equal(decision.mount, true, "mount for " + JSON.stringify(state));
    equal(decision.reason, "profile-unknown", "reason for " + JSON.stringify(state));
    equal(decision.upstream.enabled, false, "upstream for " + JSON.stringify(state));
  }
  // A readable manifest with no bundle list is still a readable manifest.
  equal(vendorDecision({ profile: { readable: true, dependency: null, bundled: undefined } }).mount, true, "readable without a bundle list");
});

check("yield: profileDependencyState reads the manifest, and never throws", () => {
  const missing = profileDependencyState("/definitely/not/a/profile");
  equal(missing.readable, false, "missing profile must be unreadable");
  equal(missing.bundled, false, "missing profile must not be bundled");
  // "" (the host could not name the profile) is unreadable, not "empty".
  equal(profileDependencyState("").readable, false, "empty dir must be unreadable");
  equal(profileDependencyState(undefined).readable, false, "undefined dir must be unreadable");
});

console.log("");
if (failures > 0) {
  console.log("FAILURES: " + failures);
  process.exitCode = 1;
} else {
  console.log("ALL VENDOR CHECKS PASSED");
}
