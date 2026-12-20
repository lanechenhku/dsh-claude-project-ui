#!/usr/bin/env node
// 成绩单（stats）：一条命令打印这个项目的「成绩」，并可按周把当天一行写进 docs/metrics.md。
//
//   node scripts/stats.mjs            # 打印中文成绩单
//   node scripts/stats.mjs --append   # 另外把今天这一行写进 docs/metrics.md（同一天重跑替换那一行）
//   node scripts/stats.mjs --json     # 机器可读 JSON（可与 --append 同用）
//   node scripts/stats.mjs --help
//
// 纯 ESM，无第三方依赖，Node >= 20（内置 fetch）。数据源只读：
//   - registry.npmjs.org/dsh-claude-project-ui（time.created / dist-tags.latest / 版本发布时间）
//   - api.npmjs.org/downloads/range/<start>:<end>/dsh-claude-project-ui（每日下载，一次最多 18 个月）
//   - api.github.com/repos/lanechenhku/dsh-claude-project-ui（stars，无需 token）
//   - gh api repos/lanechenhku/dsh-claude-project-ui/traffic/clones（需认证；也可用 GITHUB_TOKEN）
import { execFile } from "node:child_process";
import { readFile, writeFile, rename } from "node:fs/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const execFileAsync = promisify(execFile);
const PACKAGE = "dsh-claude-project-ui";
const REPO = "lanechenhku/dsh-claude-project-ui";
const REGISTRY_URL = `https://registry.npmjs.org/${PACKAGE}`;
const downloadsUrl = (start, end) => `https://api.npmjs.org/downloads/range/${start}:${end}/${PACKAGE}`;
const GITHUB_REPO_URL = `https://api.github.com/repos/${REPO}`;
const GITHUB_TRAFFIC_URL = (kind) => `https://api.github.com/repos/${REPO}/traffic/${kind}`;
const METRICS_PATH = fileURLToPath(new URL("../docs/metrics.md", import.meta.url));
const TIMEOUT_MS = 15000;
const USER_AGENT = "dsh-claude-project-ui-stats";
// npm downloads range API 单次最多 18 个月；按日历月分块。
const MAX_RANGE_MONTHS = 18;

class UsageError extends Error {}

// ---------- 日期工具（全部按 YYYY-MM-DD 字符串比较） ----------

const pad2 = (n) => String(n).padStart(2, "0");

/** 本机时区的今天，YYYY-MM-DD。 */
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** UTC 日期加减天数。 */
export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** UTC 日期加减日历月，日超出目标月天数时收口到月末。 */
export function addMonths(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad2(nm)}-${pad2(Math.min(d, lastDay))}`;
}

function diffDays(from, to) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

// ---------- 网络 ----------

function describeNetworkError(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "请求超时";
  const cause = error?.cause;
  return cause?.code || cause?.message || error?.message || String(error);
}

function describeHttpError(res, text) {
  const parts = [];
  const remaining = res.headers.get("x-ratelimit-remaining");
  if ((res.status === 403 || res.status === 429) && remaining === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    parts.push(reset > 0 ? `限流，重置于 ${new Date(reset * 1000).toISOString()}` : "限流");
  }
  try {
    const body = JSON.parse(text);
    if (body && typeof body.message === "string" && body.message) parts.push(body.message.slice(0, 160));
    else if (body && typeof body.error === "string" && body.error) parts.push(body.error.slice(0, 160));
  } catch {
    const snippet = text.trim().replace(/\s+/g, " ").slice(0, 120);
    if (snippet && !snippet.startsWith("<")) parts.push(snippet);
  }
  return parts.length ? `（${parts.join("；")}）` : "";
}

async function fetchJson(url, { headers = {}, label = url } = {}) {
  let res;
  try {
    res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "application/json", ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`${label}：网络请求失败（${describeNetworkError(error)}）`);
  }
  let text;
  try {
    text = await res.text();
  } catch (error) {
    throw new Error(`${label}：读取响应失败（${describeNetworkError(error)}）`);
  }
  if (!res.ok) throw new Error(`${label}：HTTP ${res.status}${describeHttpError(res, text)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}：返回的不是合法 JSON`);
  }
}

// ---------- npm ----------

async function fetchRegistry() {
  const doc = await fetchJson(REGISTRY_URL, { label: "npm registry" });
  const created = doc?.time?.created;
  const latest = doc?.["dist-tags"]?.latest;
  if (typeof created !== "string" || Number.isNaN(Date.parse(created))) {
    throw new Error("npm registry：响应中缺少有效的 time.created");
  }
  if (typeof latest !== "string" || !latest) {
    throw new Error("npm registry：响应中缺少 dist-tags.latest");
  }
  const latestPublishedAt = typeof doc?.time?.[latest] === "string" ? doc.time[latest] : null;
  return { created, latest, latestPublishedAt };
}

/**
 * 拉取 [createdDay, todayDay] 的每日下载。
 * - 从创建日开始（range API 回看不到创建日之前）；
 * - 每块最多 18 个月（MAX_RANGE_MONTHS），超出自动分多次请求并按天合并。
 */
export async function fetchDownloads(createdDay, todayDay) {
  const byDay = new Map();
  let cursor = createdDay;
  while (cursor <= todayDay) {
    const limit = addDays(addMonths(cursor, MAX_RANGE_MONTHS), -1);
    const chunkEnd = limit < todayDay ? limit : todayDay;
    const label = `npm downloads ${cursor}..${chunkEnd}`;
    const data = await fetchJson(downloadsUrl(cursor, chunkEnd), { label });
    if (!Array.isArray(data?.downloads)) throw new Error(`${label}：响应中缺少 downloads 数组`);
    for (const entry of data.downloads) {
      if (typeof entry?.day === "string" && Number.isFinite(entry.downloads)) byDay.set(entry.day, entry.downloads);
    }
    cursor = addDays(chunkEnd, 1);
  }
  return [...byDay.entries()]
    .filter(([day]) => day >= createdDay && day <= todayDay)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, downloads]) => ({ day, downloads }));
}

/**
 * 以「最后有数据的一天」为 as-of 汇总：累计、本月（as-of 所在月）、近 7 天、近 30 天。
 * npm 的当天数据常有延迟（末尾若干天为 0），所以窗口锚定在 as-of 而不是今天。
 */
export function summarizeDownloads(days, todayDay) {
  const inRange = days.filter((d) => d.day <= todayDay);
  const positive = inRange.filter((d) => d.downloads > 0);
  const lastDay = inRange.length ? inRange[inRange.length - 1].day : todayDay;
  const hasData = positive.length > 0;
  const asOf = hasData ? positive[positive.length - 1].day : lastDay;
  const delayedDays = Math.max(0, diffDays(asOf, todayDay));
  const month = asOf.slice(0, 7);
  const sum = (pred) => inRange.reduce((acc, d) => (d.day <= asOf && pred(d) ? acc + d.downloads : acc), 0);
  return {
    total: sum(() => true),
    month,
    monthTotal: sum((d) => d.day.slice(0, 7) === month),
    last7Days: sum((d) => d.day >= addDays(asOf, -6)),
    last30Days: sum((d) => d.day >= addDays(asOf, -29)),
    asOf,
    hasData,
    delayedDays,
    firstDay: inRange.length ? inRange[0].day : null,
    lastDayWithData: hasData ? asOf : null,
  };
}

// ---------- GitHub ----------

function githubToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
}

function githubHeaders() {
  const headers = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  const token = githubToken();
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function fetchGithubRepo() {
  const label = "GitHub repo";
  const token = githubToken();
  if (token) {
    try {
      const data = await fetchJson(GITHUB_REPO_URL, { headers: githubHeaders(), label });
      return readRepoStars(data);
    } catch (error) {
      // 无效 token 不应拖垮匿名可读的 stars：退回匿名重试一次。
      if (!/HTTP 401/.test(error.message)) return { stars: null, error: error.message };
    }
  }
  try {
    const data = await fetchJson(GITHUB_REPO_URL, { headers: githubHeaders(), label });
    return readRepoStars(data);
  } catch (error) {
    return { stars: null, error: error.message };
  }
}

function readRepoStars(data) {
  if (typeof data?.stargazers_count !== "number") throw new Error("GitHub repo：响应中缺少 stargazers_count");
  return { stars: data.stargazers_count, error: null };
}

function shortLine(text, max = 100) {
  const line = String(text || "").split("\n").find((l) => l.trim()) || "";
  const trimmed = line.trim();
  return trimmed.length > max ? trimmed.slice(0, max) + "…" : trimmed;
}

/**
 * 拉 14 天 traffic（clones / views）。先试 gh CLI（用本机登录态），失败再试 GITHUB_TOKEN。
 * 永远不抛：拿不到就返回 { data: null, error: "…" }，由调用方降级展示。
 */
async function fetchTraffic(kind) {
  const failures = [];
  try {
    const { stdout } = await execFileAsync("gh", ["api", `repos/${REPO}/traffic/${kind}`], {
      timeout: TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
      encoding: "utf8",
    });
    const data = JSON.parse(stdout);
    return readTraffic(data, "gh");
  } catch (error) {
    if (error?.code === "ENOENT") failures.push("未找到 gh CLI");
    else if (error?.killed || error?.signal) failures.push("gh api 超时");
    else failures.push(`gh api 失败（${shortLine(error?.stderr || error?.message || String(error))}）`);
  }
  const token = githubToken();
  if (token) {
    try {
      const data = await fetchJson(GITHUB_TRAFFIC_URL(kind), { headers: githubHeaders(), label: `GitHub traffic/${kind}` });
      return readTraffic(data, "GITHUB_TOKEN");
    } catch (error) {
      failures.push(shortLine(error?.message || String(error)));
    }
  }
  return { data: null, error: failures.join("；") };
}

function readTraffic(data, source) {
  if (typeof data?.count !== "number" || typeof data?.uniques !== "number") {
    throw new Error("返回格式不对（缺少 count/uniques）");
  }
  return { data: { count: data.count, uniques: data.uniques }, source, error: null };
}

async function fetchGithub() {
  const [repo, clones, views] = await Promise.all([fetchGithubRepo(), fetchTraffic("clones"), fetchTraffic("views")]);
  return {
    stars: repo.stars,
    starsError: repo.error,
    clones14d: clones.data,
    clonesSource: clones.source ?? null,
    clonesError: clones.data ? null : clones.error || "需 gh 登录",
    views14d: views.data,
    viewsSource: views.source ?? null,
  };
}

// ---------- 汇总 ----------

export async function collectStats(now = new Date()) {
  const today = localDay(now);
  const githubPromise = fetchGithub();
  const registry = await fetchRegistry();
  const createdDay = registry.created.slice(0, 10);
  const days = await fetchDownloads(createdDay, today);
  const d = summarizeDownloads(days, today);
  const github = await githubPromise;
  return {
    package: PACKAGE,
    repo: REPO,
    date: today,
    asOf: d.asOf,
    downloads: {
      total: d.total,
      month: d.month,
      monthTotal: d.monthTotal,
      last7Days: d.last7Days,
      last30Days: d.last30Days,
      firstDay: d.firstDay,
      lastDayWithData: d.lastDayWithData,
      delayedDays: d.delayedDays,
    },
    latestVersion: {
      version: registry.latest,
      publishedAt: registry.latestPublishedAt,
      firstPublishedAt: registry.created,
    },
    github: {
      stars: github.stars,
      clones14d: github.clones14d,
      clonesSource: github.clonesSource,
      clonesError: github.clonesError,
      views14d: github.views14d,
      viewsSource: github.viewsSource,
      starsError: github.starsError,
    },
  };
}

const fmtNum = (n) => Number(n).toLocaleString("en-US");

export function formatReport(report) {
  const d = report.downloads;
  const g = report.github;
  const lines = [];
  lines.push(`━━━ ${report.package} 成绩单 ━━━`);
  const asOfNote =
    d.delayedDays > 0
      ? `npm 下载数据截至 ${report.asOf}（之后 ${d.delayedDays} 天可能延迟）`
      : d.lastDayWithData
        ? `npm 下载数据截至 ${report.asOf}`
        : `npm 下载数据截至 ${report.asOf}（暂无下载）`;
  lines.push(`日期：${report.date} ｜ ${asOfNote}`);
  lines.push("");
  lines.push("npm 下载");
  lines.push(`  累计下载: ${fmtNum(d.total)}`);
  lines.push(`  本月（${d.month}）: ${fmtNum(d.monthTotal)}`);
  lines.push(`  近 7 天: ${fmtNum(d.last7Days)}`);
  lines.push(`  近 30 天: ${fmtNum(d.last30Days)}`);
  const version = report.latestVersion;
  const published = version.publishedAt ? `（发布于 ${version.publishedAt.slice(0, 10)}）` : "";
  lines.push(`  最新版本: ${version.version}${published}`);
  lines.push(`  首次发布: ${version.firstPublishedAt.slice(0, 10)}`);
  lines.push("");
  lines.push(`GitHub  ${report.repo}`);
  if (typeof g.stars === "number") lines.push(`  stars: ${fmtNum(g.stars)}`);
  else lines.push(`  stars: 暂时拿不到（${g.starsError || "GitHub API 失败"}）`);
  if (g.clones14d) {
    lines.push(`  14 天 clones: ${fmtNum(g.clones14d.count)} 次 / ${fmtNum(g.clones14d.uniques)} 人（unique）`);
  } else {
    lines.push(`  14 天 clones: 跳过（${g.clonesError || "需 gh 登录"}）`);
  }
  if (g.views14d) {
    lines.push(`  14 天 views: ${fmtNum(g.views14d.count)} 次 / ${fmtNum(g.views14d.uniques)} 人（unique）`);
  }
  lines.push("");
  lines.push("注：npm 下载数 = 下载请求数（含 CI、镜像、重试），不等于安装人数。");
  return lines.join("\n");
}

// ---------- docs/metrics.md ----------

export function formatMetricsRow(report) {
  const d = report.downloads;
  const g = report.github;
  const clones = g.clones14d ? `${g.clones14d.uniques}（共 ${g.clones14d.count}）` : "—";
  const stars = typeof g.stars === "number" ? String(g.stars) : "—";
  const v = report.latestVersion;
  const version = v.publishedAt ? `${v.version}（${v.publishedAt.slice(0, 10)}）` : v.version;
  return `| ${report.date} | ${d.total} | ${d.monthTotal} | ${d.last7Days} | ${clones} | ${stars} | ${version} |`;
}

/** 在 markdown 的成绩表里 upsert 某天的一行：同日替换（多余的重复行一并清掉），否则追加到表尾。 */
export function upsertMetricsRow(text, row, date) {
  const lines = text.split("\n");
  const headerIdx = lines.findIndex((l) => l.trim().startsWith("|") && l.includes("日期") && l.includes("累计下载"));
  if (headerIdx < 0) throw new Error("docs/metrics.md 中找不到成绩表表头（| 日期 | 累计下载 | 本月 | 近 7 天 | GitHub 14天 clones(unique) | stars | 最新版本 |）");
  const sepIdx = headerIdx + 1;
  if (!(lines[sepIdx]?.trim().startsWith("|") && /^[\s|:-]+$/.test(lines[sepIdx].trim()))) {
    throw new Error("docs/metrics.md 的成绩表表头下缺少分隔行（| --- | ... |）");
  }
  let end = sepIdx + 1;
  while (end < lines.length && lines[end].trim().startsWith("|")) end++;
  const firstCell = (line) => (line.split("|")[1] ?? "").trim();
  const matches = [];
  for (let i = sepIdx + 1; i < end; i++) if (firstCell(lines[i]) === date) matches.push(i);
  let replaced = false;
  if (matches.length > 0) {
    lines[matches[0]] = row;
    replaced = true;
    for (let k = matches.length - 1; k >= 1; k--) lines.splice(matches[k], 1);
  } else {
    lines.splice(end, 0, row);
  }
  return { text: lines.join("\n"), replaced };
}

async function appendMetrics(report) {
  let text;
  try {
    text = await readFile(METRICS_PATH, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") throw new Error("找不到 docs/metrics.md，请先创建带成绩表表头的文件再 --append");
    throw new Error(`读取 docs/metrics.md 失败（${error?.message || error}）`);
  }
  const row = formatMetricsRow(report);
  const { text: next, replaced } = upsertMetricsRow(text, row, report.date);
  if (next !== text) {
    const tmp = `${METRICS_PATH}.tmp-${process.pid}`;
    await writeFile(tmp, next, "utf8");
    await rename(tmp, METRICS_PATH);
  }
  return { row, replaced, changed: next !== text };
}

// ---------- CLI ----------

const HELP = `成绩单：一条命令打印 dsh-claude-project-ui 的 npm 下载、最新版本与 GitHub 数据。

用法:
  node scripts/stats.mjs            打印中文成绩单
  node scripts/stats.mjs --append   打印并把今天这一行写进 docs/metrics.md（同一天重跑会替换当天那行）
  node scripts/stats.mjs --json     输出机器可读 JSON（可与 --append 同用，写入提示走 stderr）
  node scripts/stats.mjs --help     显示本帮助

数据源（只读）:
  npm registry      time.created / dist-tags.latest / 版本发布时间   registry.npmjs.org/dsh-claude-project-ui
  npm downloads     ${PACKAGE} 每日下载              api.npmjs.org/downloads/range
  GitHub repo       stars                                             api.github.com/repos/${REPO}
  GitHub traffic    14 天 clones（+ views）                           gh api .../traffic/clones（需 gh 登录，或 GITHUB_TOKEN）

口径:
  - 累计 / 本月 / 近 7 天 / 近 30 天都以「最后有数据的一天」为 as-of：npm 当天数据可能延迟，末尾的 0 不算进窗口。
  - range API 单次最多 18 个月、且只能回看到创建日：脚本从创建日起按 18 个月分块拉取并合并。
  - npm 下载数是下载请求数（含 CI、镜像、重试），不等于安装人数。
  - GitHub traffic 拿不到（未登录 gh / 限流 / 无权限）只降级显示，不报错退出；npm 数据失败会以非零退出码结束。
  - 环境变量 GITHUB_TOKEN（或 GH_TOKEN）可用于 traffic 与提高 GitHub API 限额。
`;

export function parseArgs(argv) {
  const opts = { append: false, json: false, help: false };
  for (const arg of argv) {
    if (arg === "--append") opts.append = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else throw new UsageError(`未知选项：${arg}`);
  }
  return opts;
}

async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(HELP);
    return 0;
  }
  const report = await collectStats();
  let appended = null;
  if (opts.append) appended = await appendMetrics(report);
  if (opts.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    if (appended) process.stderr.write(`已${appended.replaced ? "替换" : "写入"} docs/metrics.md 的 ${report.date} 一行\n`);
  } else {
    process.stdout.write(formatReport(report) + "\n");
    if (appended) {
      process.stdout.write(`\n已${appended.replaced ? "替换" : "写入"} docs/metrics.md 的 ${report.date} 一行\n`);
    } else if (report.github.clonesError) {
      process.stdout.write("提示：GitHub traffic 需要 gh 登录（gh auth login）或 GITHUB_TOKEN；本次已跳过。\n");
    }
  }
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      if (error instanceof UsageError) {
        process.stderr.write(`✗ ${error.message}\n\n${HELP}`);
        process.exitCode = 2;
      } else {
        // 只打一行清楚的错误，不甩堆栈。
        process.stderr.write(`✗ ${shortLine(error?.message || String(error), 400)}\n`);
        process.exitCode = 1;
      }
    },
  );
}
