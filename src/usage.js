import { nowIso } from "./util.js";

/**
 * Token usage per thread, for the panel's "使用情况" section.
 *
 * Data comes from DSH core: the `tokenUsage` projection (four cumulative buckets
 * per session — uncached input, cache read, cache write, output). dsh-threads'
 * thread id IS the session id, so "per thread" is just a lookup; the panel's
 * denominator is the sum over this project's threads, never the whole machine.
 *
 * Two hard rules shape this module:
 *   1. a board snapshot must never wait for a cold session. Only the on-disk
 *      cache is read synchronously (so to speak); anything missing is filled by
 *      a background pass that observes the session through the host's
 *      session-query service (that is what makes cold sessions report at all).
 *   2. a computed number is a snapshot, so it is written to the project's own
 *      store and served from there afterwards. The second visit is instant.
 */
const FILE = "usage";
/** A stored snapshot is refreshed in the background after this, but never blocks. */
const CACHE_TTL_MS = 5 * 60 * 1000;
const OBSERVE_TIMEOUT_MS = 5000;
const MAX_ROWS = 400;
/**
 * Cap per background pass. A project with hundreds of cold threads is filled
 * over several passes (the panel asks again while `pending` is above zero),
 * so one pass never turns into a minutes-long loop over the disk.
 */
const MAX_ATTEMPTS_PER_PASS = 60;

/**
 * The four buckets, plus the two sums the panel shows. Junk reads as zero.
 *
 * Two spellings are accepted on purpose: the projection uses *Tokens names, the
 * cache stores the short ones, and the reader must not zero a cached snapshot.
 */
export function bucketsOf(value) {
  const number = (candidate) =>
    typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0 ? Math.round(candidate) : 0;
  const uncached = number(value?.uncachedInputTokens) || number(value?.uncached);
  const cacheRead = number(value?.cacheReadTokens) || number(value?.cacheRead);
  const cacheWrite = number(value?.cacheWriteTokens) || number(value?.cacheWrite);
  const output = number(value?.outputTokens) || number(value?.output);
  const input = uncached + cacheRead + cacheWrite;
  return { uncached, cacheRead, cacheWrite, output, input, total: input + output };
}

export function emptyBuckets() {
  return { uncached: 0, cacheRead: 0, cacheWrite: 0, output: 0, input: 0, total: 0 };
}

export function addBuckets(sum, bucket) {
  return {
    uncached: sum.uncached + bucket.uncached,
    cacheRead: sum.cacheRead + bucket.cacheRead,
    cacheWrite: sum.cacheWrite + bucket.cacheWrite,
    output: sum.output + bucket.output,
    input: sum.input + bucket.input,
    total: sum.total + bucket.total
  };
}

/** One row's share of the project total; null when there is nothing to divide. */
export function shareOf(total, part) {
  if (!(total > 0) || !(part >= 0)) return null;
  return part / total;
}

export async function loadUsageCache(store, projectId) {
  const raw = await store.read(projectId, FILE, { sessions: {} });
  const sessions = {};
  const source = raw.sessions !== null && typeof raw.sessions === "object" ? raw.sessions : {};
  for (const [id, entry] of Object.entries(source)) {
    if (typeof id !== "string" || id.length === 0 || entry === null || typeof entry !== "object") continue;
    const at = Number(entry.at);
    sessions[id] = {
      usage: entry.usage === null ? null : bucketsOf(entry.usage),
      at: Number.isFinite(at) ? at : 0
    };
  }
  return { sessions };
}

/**
 * Build the panel's usage block for one project's threads.
 *
 * Returned synchronously (from cache): rows with `usage: null` mean "not known
 * yet" and the client draws an em dash. `pending` counts the threads nobody has
 * tried to read yet — the client polls while it is above zero; an attempted
 * read that yields nothing is remembered, so nothing polls forever.
 */
export async function usageSnapshot(store, projectId, threads, options = {}) {
  const cache = await loadUsageCache(store, projectId);
  const now = Date.now();
  const ttl = typeof options.ttlMs === "number" ? options.ttlMs : CACHE_TTL_MS;
  const list = Array.isArray(threads) ? threads.slice(0, MAX_ROWS) : [];
  const rows = [];
  const unread = [];
  const stale = [];
  for (const thread of list) {
    const sessionId = typeof thread?.id === "string" ? thread.id : "";
    if (sessionId.length === 0) continue;
    const hit = Object.hasOwn(cache.sessions, sessionId) ? cache.sessions[sessionId] : undefined;
    if (hit === undefined) unread.push(sessionId);
    else if (now - hit.at > ttl) stale.push(sessionId);
    rows.push({
      sessionId,
      n: Number(thread.n ?? 0) || 0,
      title: String(thread.title ?? ""),
      usage: hit === undefined ? null : hit.usage,
      cachedAt: hit === undefined ? null : hit.at
    });
  }
  let total = emptyBuckets();
  for (const row of rows) if (row.usage !== null) total = addBuckets(total, row.usage);
  const withShare = rows
    .map((row) => ({ ...row, share: row.usage === null ? null : shareOf(total.total, row.usage.total) }))
    .sort((a, b) => (b.usage?.total ?? 0) - (a.usage?.total ?? 0) || a.n - b.n);
  // Without a reader nothing can ever be computed: do not mark sessions as
  // "tried" (that would freeze them at "—" for good) and do not let the panel
  // poll for an answer that cannot arrive.
  const canRead =
    (options.query !== undefined && options.query !== null) ||
    (options.controller !== undefined && options.controller !== null);
  if (canRead && (unread.length > 0 || stale.length > 0)) {
    startBackfill(store, projectId, unread, stale, options);
  }
  return {
    projectId,
    at: now,
    rows: withShare,
    total,
    pending: canRead ? unread.length : 0,
    // Where the numbers come from, for the panel's own footnote.
    source: canRead ? "session-query" : "none"
  };
}

/** projectId -> the pass currently running; a second snapshot joins, never doubles. */
const inFlight = new Map();

function startBackfill(store, projectId, unread, stale, options) {
  if ((options.query === undefined || options.query === null) && (options.controller === undefined || options.controller === null)) {
    return null;
  }
  const key = projectId;
  if (inFlight.has(key)) return inFlight.get(key);
  const run = (async () => {
    let writes = 0;
    for (const sessionId of [...unread, ...stale].slice(0, MAX_ATTEMPTS_PER_PASS)) {
      const buckets = await readSessionUsage(sessionId, options);
      // An unreadable session is remembered as "nothing to show": marking it
      // stops the panel from polling for a number that will never arrive.
      const usage = buckets === null ? null : buckets;
      // Re-read before every write: the conventions route and another pass may
      // both hold the file, and a stale object would drop their rows.
      const fresh = await store.read(projectId, FILE, { sessions: {} });
      const sessions = fresh.sessions !== null && typeof fresh.sessions === "object" ? { ...fresh.sessions } : {};
      sessions[sessionId] = { usage, at: Date.now() };
      await store.write(projectId, FILE, { sessions, updatedAt: nowIso() });
      writes += 1;
    }
    return writes;
  })().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, run);
  return run;
}

/** One session's four buckets, or null when the host cannot tell us. */
async function readSessionUsage(sessionId, options) {
  const query = options?.query ?? null;
  if (query !== null && typeof query.observeSession === "function") {
    let observation = null;
    try {
      observation = await withTimeout(query.observeSession(sessionId, { projectionMode: "all" }), OBSERVE_TIMEOUT_MS);
      const usage = observation?.projections?.values?.tokenUsage;
      return usage === undefined || usage === null ? null : bucketsOf(usage);
    } catch {
      return null;
    } finally {
      release(observation);
    }
  }
  const controller = options?.controller ?? null;
  if (controller !== null && typeof controller.projections === "function") {
    try {
      const signal =
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(OBSERVE_TIMEOUT_MS)
          : undefined;
      const result = await withTimeout(controller.projections({ sessionId }, signal), OBSERVE_TIMEOUT_MS + 1000);
      const usage = result?.values?.tokenUsage;
      return usage === undefined || usage === null ? null : bucketsOf(usage);
    } catch {
      return null;
    }
  }
  return null;
}

function release(observation) {
  if (observation === null || observation === undefined) return;
  try {
    if (typeof observation.dispose === "function") observation.dispose();
    else if (typeof observation[Symbol.dispose] === "function") observation[Symbol.dispose]();
  } catch {
    // a disposer that throws cannot undo a snapshot
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("usage read timed out")), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
