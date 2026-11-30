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
const PINNED = {
  "vendor/dsh-threads/LICENSE": "4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0",
  "vendor/dsh-threads/dist/index.js": "738f2bd854953e50b514d051059afe0b9285adf2363c7c4816033e1530fd794e",
  "vendor/dsh-threads/dist/client.js": "86a9b93b1122ef125d388d8a66e98acdea6d1fcc7d0c244a50392c3a290c2d95",
  "vendor/dsh-threads/locale/zh.json": "ce014f0a126461a9dc58aaf416780a9a389af90b6836ce5498323897da33edcf",
  "vendor/dsh-threads/locale/en.json": "b5dbed44361c7ca390188ac7e5dc87d8dbd84f4c3622a7e160f15733371ff622"
};

check("vendor: every vendored file is the release artifact we recorded", () => {
  for (const [path, hash] of Object.entries(PINNED)) equal(sha256(read(path)), hash, path);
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

// ---- the yield switch ----
//
// Two owners of dsh_threads is DomainError('already-open'); missing threads is a
// degraded board. Every branch below therefore has one right answer.

check("yield: a profile that is not selected mounts the vendored copy", () => {
  const sole = vendorDecision({ profile: { readable: true, dependency: null, bundled: false } });
  equal(sole.mount, true, "mount");
  equal(sole.owner, "vendored", "owner");
  equal(sole.reason, "sole-provider", "reason");
});

check("yield: saved but not enabled is ours to provide", () => {
  const saved = vendorDecision({ profile: { readable: true, dependency: "0.2.0", bundled: false } });
  equal(saved.mount, true, "mount");
  equal(saved.reason, "saved-but-not-enabled", "reason");
});

check("yield: the real package enabled in the profile wins", () => {
  const enabled = vendorDecision({ profile: { readable: true, dependency: "0.2.0", bundled: true } });
  equal(enabled.mount, false, "mount");
  equal(enabled.owner, "upstream", "owner");
  equal(enabled.reason, "profile-bundled", "reason");
  // Selected through a bundle list rather than a saved dependency is still the
  // loader's answer to "it is mounted": we must not fight it either.
  equal(vendorDecision({ profile: { readable: true, dependency: null, bundled: true } }).mount, false, "bundled without dependency");
});

check("yield: a live domain or a registered runtime beats the manifest", () => {
  const clean = { readable: true, dependency: null, bundled: false };
  equal(vendorDecision({ profile: clean, domainOpen: true }).reason, "domain-open", "reason");
  equal(vendorDecision({ profile: clean, domainOpen: true }).mount, false, "mount");
  equal(vendorDecision({ profile: clean, runtimeRegistered: true }).reason, "runtime-registered", "reason");
  equal(vendorDecision({ profile: clean, runtimeRegistered: true }).mount, false, "mount");
  // The domain wins over an unreadable manifest: it is positive evidence.
  equal(vendorDecision({ profile: { readable: false }, domainOpen: true }).owner, "upstream", "owner");
});

check("yield: anything unknown yields instead of risking a double registration", () => {
  for (const state of [
    {},
    { profile: { readable: false } },
    { profile: null },
    { profile: { readable: true, dependency: null, bundled: undefined } }
  ]) {
    const decision = vendorDecision(state);
    if (state.profile?.readable === true && state.profile.bundled === undefined) {
      // A readable manifest with no bundle list is still a readable manifest.
      equal(decision.mount, true, "readable manifest without a bundle list");
      continue;
    }
    equal(decision.mount, false, "mount for " + JSON.stringify(state));
    equal(decision.owner, "unknown", "owner for " + JSON.stringify(state));
    equal(decision.reason, "profile-unknown", "reason for " + JSON.stringify(state));
  }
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
