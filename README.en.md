<div align="center">

# dsh-claude-project-ui

**Claude Projects-style project UI for DeepSeek Harness, all in one package — and better than the original.**

Projects, threads, tasks and token usage on one sidebar board.

[![npm](https://img.shields.io/npm/v/dsh-claude-project-ui?color=cb3837&label=npm)](https://www.npmjs.com/package/dsh-claude-project-ui)
[![npm downloads](https://img.shields.io/npm/dt/dsh-claude-project-ui?label=downloads)](https://www.npmjs.com/package/dsh-claude-project-ui)
 [![DSH](https://img.shields.io/badge/DSH-%3E%3D0.2.1--rc.2%20%3C0.4.0-4b6bfb)](#install)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![中文 / English](https://img.shields.io/badge/UI-中文%20%2F%20English-555)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/lanechenhku/dsh-claude-project-ui)

**English** · [简体中文](README.md)

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and show its plugin information on that site.

</div>

![Project board: the project list on the left; the current project card, goal, folders and threads on the right](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/board.png)

<sub>Real UI with demo data: the project list on the left, the main conversation in the middle, the Project board on the right.</sub>

## Why

DSH gets a lot done, but once you have a few projects, "which thread is running, which one is waiting on me,
how many tokens did this project burn" is scattered everywhere. This plugin adds a **Project board** tab to the
right sidebar and puts it all on one page:

- 🗂 **One board per project**: the current project pinned on top with its goal, folders, threads and tasks; every other project below, by recent activity, expanded on click.
- 🧵 **Threads out of the box**: [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads) (MIT) is built in, **no second install**.
- ✅ **Reports become tasks**: each thread's `thread_report` rolls up into a board task; anything that really needs your call lands in "Waiting on you" at the top.
- 📊 **Per-thread token usage**: uncached input / output / cache read / cache write, plus each thread's share of the project, so you see who is burning tokens.
- 🧹 **Auto-resolve idle threads**: finished threads with no activity for N days (3 by default, 1–30) move to Resolved on their own; a new message brings them back.
- 📁 **Many folders per project**: mount up to 8 extra directories (OS folder chooser), registered as writable sandbox roots for every session.
- 🧠 **Context, injected for you**: project goal, conventions, the project auto-memory index, a board snapshot and recent progress ride along with every new thread's first step.
- 🗂 **Project file center**: one read-only list over the main folder, auxiliary folders, knowledge base and thread outputs — search by name, sort by name/time, pin, click a name to copy its relative path; no absolute machine paths.
- 🧠 **Project-level auto memory**: isolated per project under `memories/<projectId>/` in this plugin's data directory (`MEMORY.md` index + one file per memory); agents write/read with `project_memory_write` / `project_memory_read`; the main conversation and every thread get the index; preview it in the project settings Memory tab.
- 🔀 **Adopt / move / detach existing sessions and threads**: an ordinary session's "…" menu gets "Move to project…" to adopt it as a thread; the thread pane header gets "Move to project… / Remove from project"; main conversations cannot move, running or worktree threads are refused.
- 🌐 **Bilingual, settings in the panel**: follows DSH's language live, or lock it to 中文 / English.

## Install

Requires DeepSeek Harness `>=0.2.1-rc.2 <0.4.0` (verified on DSH 0.2.2 desktop and DSH 0.3.0-rc.4 desktop).

- **Desktop app**: **Settings → Plugins → Marketplace**, search `dsh-claude-project-ui`, install, then **quit DSH completely and start it again**.
- **`web` / `tui` / custom profiles**:

  ```sh
  dsh plugin --profile web add dsh-claude-project-ui
  ```

You get a **Project board** tab in the right sidebar and a "▤ Project board" button in the session header.
Offline install, uninstall and rollback: see [Install details](#install-details).

## Quick start

```text
/hub status        which project am I in, how much knowledge / how many tasks
/hub note always run node test/harness.mjs before a release
/hub add Release checklist | 1) run tests 2) npm pack 3) gh release
/hub brief         a project brief to paste into thread_open.task
```

The board shows the new task and every thread's state; a new thread starts with the project notes, the board
snapshot and recent progress already in context.

![The main conversation opens a thread; its report comes back; the Threads panel on the right](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/threads.png)

<sub>Open a thread in one sentence; it works in the background and its report comes back to the main conversation and the board. The ⋮ menu pins, renames, opens settings, archives.</sub>

![Project settings · General: goal, goal status and auto-resolve days](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/settings-auto-resolve.png)

<sub>Project settings: General / Memory / Environment / Usage. Auto-resolve days live here.</sub>

## One package, not two

This package ships `@kyf-eng/dsh-threads` 0.2.0 (MIT, by fky): threads, projects, tasks and the sidebar thread list are inside.

| Your setup | Who provides threads | What the board does |
|---|---|---|
| Only this plugin (most people) | the built-in copy | works, no banner |
| Upstream installed but not enabled | the built-in copy | works, no banner |
| This plugin + upstream enabled | both mount; one owns the storage domain | a "the two conflict" banner + a **Disable it** button (you press it; we never disable another plugin for you) |
| You want upstream as published | upstream | disable this plugin |

The data is always the same file (`~/.dsh/storages/dsh_threads.json`): switching, disabling or uninstalling loses no projects or threads.

<details>
<summary><b>What happens when both are enabled, and how one package carries both</b></summary>

- **Already installed upstream?** Both try to own the `dsh_threads` storage domain. We never disable another
  plugin for you: the board shows "the official dsh-threads is also running; the two conflict. Disable it"
  and the button (DSH's `pluginManager.setBundleEnabled`) is yours to press. A restart applies it.
- **Same data either way**: `~/.dsh/storages/dsh_threads.json` (`threads` / `projects` / `mains` / `proposals`).
  Disabling or uninstalling upstream loses no projects or threads.
- **If upstream got there first**: the panel does not go blank; it shows "thread data is held by another
  dsh-threads" with the same Disable button, plus one readable line in the host log.
- **Upstream installed but not in `dsh.profile.bundles`** (not enabled): the built-in copy is used, no banner.

**How one package can carry both halves**: a DSH package has exactly one client entry (`exports["./client"]`),
so upstream's browser half is inlined into our single bundle, and its host half is mounted in our own plugin
scope. Evidence: [`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md).

</details>

## Compared with upstream `@kyf-eng/dsh-threads`

**Upstream is built into this package — the two are not an either/or choice.** The left column is upstream
0.2.0 as published; the right column is this package 0.6.0 (the bundled copy plus this plugin). Everything on
the right is added or changed on top of upstream; where the capability itself is upstream's, the row says so.

| Capability | Upstream `@kyf-eng/dsh-threads` 0.2.0 | This package `dsh-claude-project-ui` 0.6.0 |
|---|---|---|
| Project board tab | — (only a Threads panel on the right) | ✅ one sidebar board: current project card, goal, folders, threads, tasks, other projects; the same data as `/hub board` and `board_list` |
| Sidebar order | pinned first, the rest by recent activity; pinned rows are re-sorted too, and ties return 0 (input order) | pinned keep the host's relative order, the rest by recent activity, ties broken by title→id (the board's own `activity` rule) |
| Collapse | 8 rows + "Show N more"; the section collapses; state kept in the browser — but the section is capped at 42% and the list scrolls itself, and the sidebar wheel is not forwarded to it, so rows below 42% are neither visible nor reachable | the same 8 + show more / show less; the 42% cap is gone and the list is `overflow:visible`, so it scrolls with the column; placed into `regionArea` on 0.2.2's sidebar grid (no more 4px-track collapse) |
| Settings tabs | General / Memory / Usage (3) | General / Memory / Environment / Usage (4; Environment holds the main folder and the extra folders) |
| Auto-memory entry | — | keeps the `dsh-auto-memory` probe (Install / Enable / Open memory); **adds project-level auto memory keyed by projectId** (`memories/<projectId>/MEMORY.md` + files, `project_memory_write/read`, index injected into the main conversation and every thread, preview in the Memory tab) — `dsh-auto-memory`'s project layer is keyed by session cwd, not project id |
| Project file center | — | read-only aggregation of main folder / auxiliary folders / upstream extraFolders / knowledge base / thread-reported outputs; search, sort by name or time, persisted pins, copy relative path; symlinks not followed, depth 4 / 500 entries, noise skipped, contents never read |
| Adopt / move / detach sessions | Only "Make project" (promote a session to a project main); no adopt-as-thread, no move, no detach | Session "…" menu "Move to project…" (ordinary session → thread); thread pane header "Move to project… / Remove from project"; RPCs `threads.adopt / threads.move / threads.detach` |
| Usage | session table: input / output + a total | the same table plus a per-thread panel: uncached input / output / cache read / cache write + share of all threads of the project; cold sessions are filled in the background, an unreadable value shows `—` |
| Auto-resolve | — | last activity older than N days (3 by default, 1–30) and the last report `done` → moved to resolved and marked auto; running / waiting / blocked / resolved are never touched, and a new message reopens it |
| Goal injection | the main conversation only | upstream still injects it into the main conversation; this package fills only the thread side, so one prompt carries one goal |
| Both enabled | no detection: both packages ask for the `dsh_threads` storage domain, whoever opens first owns it | a banner at the top of the board plus a **Disable it** button (`setBundleEnabled`); a held domain shows the same button instead of a blank panel; it never disables another plugin automatically |
| Install | install `@kyf-eng/dsh-threads` yourself (npm 0.2.0 / fork tag `v0.2.0-baseline`) | one package: 0.2.0 built in (MIT, pinned `469f32c`, 14 inline patches + 3 sidebar fixes + host patch `[project-hub-move]` with 9 markers + 1 DSH 0.3.0 command-identity compatibility change), no second install |

## Features in detail

Grouped by where they live in the UI; expand any section.

<details>
<summary><b>Sidebar project list</b></summary>

- **Order**: pinned projects first (in the host's relative order), then everything else by **recent activity**
  (the newest of the project and its threads), ties broken by title → id.
- **Collapse**: up to 8 projects are listed in full; with more, the first 8 plus "Show N more" (which becomes
  "Show less"), remembered in the browser.
- **Collapsible section**: the arrow next to the heading hides the whole "Projects" block; that state is remembered too.
- **Row marks**: waiting on you / threads running / main conversation running / the project's own icon from one
  **monochrome** icon set (no emoji).

</details>

<details>
<summary><b>Board tab</b></summary>

- **Current project card**: 3px accent bar, name, monospace path, a summary line (`18 threads · 21 tasks · last activity just now`), "Change…" and an expand arrow.
- **Project goal**: multi-line "What do you want to get done?", saved into the project record (the same field `context_brief` prints as "Goal:"), which immediately rebuilds the injected text; ⌘/Ctrl+Enter saves too.
- **`Folder · N`**: opens the shared folder dialog (main folder switch + extra folder add/remove).
- **Name / icon**: written through dsh-threads' own project record; the icon comes from its monochrome set, and an unset icon is picked by a stable per-project hash (the same one every time).
- **Usage** (collapsed), **Archive** (two presses, via `projects.archive`), **Extra folders (N)** with their sandbox state.
- **Files** (collapsed): the project file center — name / time / size / source badge, file-name search, sort by name/time, pin, click a name to copy its relative path (see "Project file center").
- **Threads (N) / Tasks (N)**: a thread row is status dot + `#n` + title + state; a task row is a status pill, the task id, the subject and "+" (copies the id for `/hub done <id>`).
- **"Other projects · N"**: sticky divider, newest activity first, compact cards that expand on click.
- **⚙ Board settings**: language (follow the app / 中文 / English), show resolved/archived, converge reports, other-cards default, sort order, project folder management — applied immediately and stored in this plugin's `settings.json`.
- **Errors do not blank the panel**: a render failure shows the error text with Copy / Retry and says the host route is fine.
- Board data comes from the read-only host route `POST /project-hub/board`; in `tui` / headless the board degrades to `/hub board` and the `board_list` tool.

</details>

<details>
<summary><b>Project settings: General / Memory / Environment / Usage</b></summary>

The "⋮ → Settings" dialog is dsh-threads' own panel with four tabs (Environment is added by this plugin):

- **General**: name/icon, goal, project instructions, plus this plugin's **auto-resolve** (below) and a line stating honestly which goal section reaches which role.
- **Memory**: after upstream's project instructions comes **project conventions** (each removable, an input and "Add", three examples when empty), then the **project auto-memory** file list (name / description / updated date / size, "Preview" expands the text), then the global **dsh-auto-memory** entry block.
- **Environment**: the main folder block (with "⚙ More folders…") and the extra-folder list ("Manage folders…"); every mounted folder is registered as a **writable sandbox root** for the project's sessions, while the main folder decides where new sessions start.
- **Usage**: upstream's table followed by this plugin's per-thread usage panel.
- Injection is anchored on two data attributes added to the native dialog (project id and active tab), so content lands in the right tab without depending on which project the board happens to show.
- **⋮ menu**: pin/unpin, notifications, **Rename** (monochrome pencil icon; opens the original panel and focuses its own name input), settings, archive/unarchive, delete.

</details>

<details>
<summary><b>Memory tab: conventions + auto memory</b></summary>

- **Project conventions** are the same short entries `kb_add` and `/hub add` write (one `knowledge.json`), so anything the model adds shows up here; saving refreshes the injected text for the main conversation and every thread. A lighter row in the board opens the same editor.
- **Auto memory** detects whether `dsh-auto-memory` is installed and enabled and offers Install / Enable / **Open memory** (through DSH's plugin channel and `layout.selectPanel`, falling back to the written path "left navigation → Memory"). It states that the plugin has no separate DSH settings — toggles, limits and import/export live in its own panel's Settings tab — and keeps the five usage paragraphs collapsed. This plugin only provides the entry point to the global memory.
- **Project auto memory (new in 0.6.0, provided by this plugin)**: see the next section; independent of dsh-auto-memory's cwd-keyed scope.

</details>

<details>
<summary><b>Project file center</b></summary>

- **Sources**: the project main folder, this plugin's auxiliary folders (`folders.json`), upstream `extraFolders`, knowledge-base documents (`knowledge.json`), and files named in thread reports' `lastReport.changedFiles` (best effort, never parsed out of free text).
- **Each row**: relative path, file name, directory flag, size, mtime, source badge (main / auxiliary / upstream folder / knowledge / output); **no `/Users` absolute paths reach the browser** — knowledge rows use `knowledge/<id>` and output paths are reduced to a mount-relative path or just the file name.
- **Safety**: only mounted roots are walked; **symlinks are never followed** (links pointing outside are skipped); noise directories `node_modules/.git/.svn/.hg/.DS_Store/Thumbs.db/__pycache__/.cache/.venv/venv/.next/.turbo` are skipped; depth `filesMaxDepth` default 4 and total entries `filesMaxEntries` default 500 (`truncated: true` when hit); file contents are never read.
- **UI**: a collapsed **Files** section on the current project card in the right "Project board": total files / folders / size, name search, sort by name / time, ☆/★ pin (stored per project in `projects/<id>/files.json`), click a file name to copy its relative path (or show it when the clipboard is unavailable). There is no host "open file" API, so it does not pretend to open one.
- **Route**: `POST /project-hub/files` (`list` / `pin` / `unpin`; writes require `x-project-hub: 1`).

</details>

<details>
<summary><b>Project-level auto memory</b></summary>

- **Why not just dsh-auto-memory**: read-only inspection of `dsh-auto-memory@1.13.0` in the desktop profile shows its "project" memories live under `$DSH_HOME/memory/<projectKey(cwd)>/` — keyed by session cwd, not by a dsh-threads projectId; one project with several folders/worktrees would fragment. This plugin therefore provides memory isolated by projectId and keeps every dsh-auto-memory entry point.
- **Storage**: `<dataDir>/memories/<sanitized projectId>/MEMORY.md` (index, rebuilt on every write) + one `<name>.md` per memory (frontmatter `name / description / updated` + Markdown body). At most 40000 chars per file and 50 files by default; names reject path separators / `..` / reserved `MEMORY`; atomic writes.
- **For agents**: `project_memory_write` (name / description? / text; same name updates and rebuilds the index), `project_memory_read` (with name reads the file; without name lists memories); `/hub memory`, `/hub memory read <name>`, `/hub memory write <name> | <description> | <body>`.
- **Injection**: the main conversation and every thread receive the `MEMORY.md` index (budget `memoryContextMaxChars`, default 900) with the tool names in the prompt; `context_brief` carries it too.
- **Memory tab**: lists this project's memory files (name, description, updated date, size); "Preview" reads the full text. Existing conventions editor and dsh-auto-memory block stay. Claude's "initial goal" field was deliberately not copied.
- **Limitation**: upstream `thread_report` / session end exposes no hook, so this version **does not** extract memories from the conversation automatically at session end — what is automatic is index maintenance and injection; a write needs the model calling the tool or `/hub memory write`.

</details>

<details>
<summary><b>Adopting, moving and detaching existing sessions / threads</b></summary>

- **Ordinary session → thread**: the session "…" menu gets "Move to project…"; choosing a target project calls `threads.adopt`, which writes a full thread record at `tables.threads[sessionId]` (`status: idle`, `round: null`, `worktree: null`, number = target project max + 1). Upstream then installs thread tools (`thread_report` etc.) and hides the row from the sidebar as a thread.
- **Thread → another project**: the thread pane header (upstream has no per-row ⋮ menu) gets "Move to project…", calling `threads.move`: change `mainSessionId` and renumber in the target project.
- **Detach**: the thread pane header "Remove from project" calls `threads.detach`: deletes the thread record, returns the session to the ordinary list (no thread tools) and drops queued notes for that thread from the main conversation's inbox.
- **Refusals**: a project main conversation cannot be moved/adopted; an already-thread session cannot be adopted again; running/starting threads and threads with an active worktree cannot be moved/detached; archived target projects are refused. Every success calls `projects.changed()` so per-session tools refresh, and this package refreshes the board / prompts / upstream thread views.
- **Limitations**: moving/adopting changes project membership only (roles, prompt injection, tools, sandbox grants, board grouping); it does not rewrite the session's persisted cwd / DSH workspace. Threads with a worktree are refused (the branch belongs to the old repo). Upstream has no "unassigned thread" record: a detached thread simply becomes an ordinary session.

</details>

<details>
<summary><b>Usage</b></summary>

- **Four buckets per thread**: uncached input, output, cache read, cache write, from DSH's `tokenUsage` projection.
- **Share** is against **all threads of this project** (the main conversation is not a row); numbers above 10k use 万/亿 with the exact value on hover.
- **Cold sessions never block**: a thread without numbers shows `—`; the host fills it in from DSH's session query in the background and caches it in the project's `usage.json`, so the second visit is instant.
- No number is shown as `—`, never a made-up 0.

</details>

<details>
<summary><b>Thread states and auto-resolve</b></summary>

- **"Waiting for you"** groups what really waits: pending approvals, `needs_decision` thread reports, and board tasks in the `waiting` state. The empty state says what it collects instead of padding the list.
- **States**: waiting for you / running / idle / resolved; rows are finer-grained: running, starting, idle, blocked, needs decision, failed, stopped, resolved.
- **Threads are told**: when work stops on the user, `thread_report` must use `needs_decision` and say in one line what to choose; a finished thread that needs nothing stays `done`. The rule rides along with the board snapshot, so it cannot be skipped.
- **Auto-resolve**: a thread whose last activity is older than N days (default **3**, adjustable **1–30**) and whose last report was "done" moves to resolved, marked **auto**; running, waiting, blocked and resolved threads are never touched; a new message reopens it automatically.
- The settings block reports "N moved to resolved automatically (done threads idle for more than M days)".

</details>

<details>
<summary><b>Context injection</b></summary>

- **Goal**: upstream injects it into the main conversation; this plugin fills only the thread side (empty for the main role), so one prompt never carries the goal twice.
- **Conventions**: injected into the main conversation and every thread.
- **Board snapshot + recent progress**: carried by every thread on its first step (including other threads' reports).
- **Knowledge index**: at most `kbIndexMaxDocs` (default 3) entries plus an overflow line; long documents go through `kb_search`.
- **Project memory index**: a `project-hub/memory` section; the main conversation and every thread receive this project's `MEMORY.md` (budget `memoryContextMaxChars`, default 900; empty means zero chars) with the `project_memory_read` / `project_memory_write` tool names.
- **Mounted folders**: every project session receives their absolute paths and what the sandbox does with them.
- Text is truncated by characters (700–900 per section) and rebuilt every 10 seconds and on agent state changes.

</details>

<details>
<summary><b>Extra folders and the main folder</b></summary>

- **Extra folders**: up to 8 per project (configurable), stored in this plugin's `projects/<id>/folders.json`; paths are `realpath`-normalized and non-directories, unreadable paths or symlink spellings are refused.
- **Sandbox**: the host registers each as a writable root for every live session of the project (`workspace-write` only; `read-only` grants nothing); re-registered by a 10-second sweep after restarts and resumes.
- **`kb_add` `path`** accepts only files under the main folder or a mounted folder; anything else errors and lists what is available.
- **Switching the main folder** writes both records together (the project's `folder` in `dsh_threads.json` and `workspaces[].path` in `workspace.json`), backs both up as `*.bak-mainfolder-<timestamp>`, reads back, and rolls both back on any mismatch; the reason (and backup path) is shown in the panel.
- **Refused targets**: system directories (`/`, `/Applications`, `/System`, `/Library`, `/usr`…), the home directory itself, `~/.dsh` (and below), `~/.ssh`, this plugin's data directory, and a folder already owned by another DSH workspace.
- **Effective boundary, honestly**: DSH caches workspace records in the process, so **new sessions and threads use the new folder only after a DSH restart; the current conversation stays where it is**. The panel and `/hub folder` say exactly that.
- **Three entry points, one write path**: the board card ("Change…" + extra folders), the per-project rows in settings, and the "⚙ More folders…" button injected into dsh-threads' own folder card all open the same dialog and use the same writer. Settings deliberately has no "change all".
- **Dialog**: portalled to `document.body`, locks body scroll, closes on Esc/backdrop, shows "Saved" for two seconds; "Browse…" uses the OS picker (Electron `dialog.showOpenDialog` or the host's `pickDirectory()`) and only fills the input — you still press "Add"; without a picker the button is not rendered and typing a path still works.

</details>

<details>
<summary><b>Knowledge base, tasks and commands</b></summary>

| Tool | What it does |
|---|---|
| `kb_add` / `kb_list` / `kb_search` / `kb_get` / `kb_remove` | Project knowledge base: add (same title = replace) / list / bilingual search / paged read / remove. Limits: 200 docs, 4M chars per project, 400k per doc (configurable) |
| `board_add` / `board_update` | Manual tasks (`b-<n>`, states pending / doing / blocked / done / waiting) |
| `board_list` | Merged view: live thread states + manual tasks; `all=true` includes resolved/archived |
| `hub_note` | One project-level note (decisions, constraints) visible to every session |
| `context_brief` | A project brief (including the memory index) to paste into `thread_open.task` |
| `project_memory_write` | Write / update one project-level auto-memory file (name / description? / text); same name updates it and rebuilds `MEMORY.md` |
| `project_memory_read` | Read one memory file, or list this project's memories when name is omitted |

```text
/hub status                  where am I, how much knowledge / how many tasks
/hub board [--all]           the board (resolved / archived hidden by default)
/hub task <title>            add a manual task
/hub done <b-N>              mark a task done
/hub rm <b-N>                delete a task
/hub doctor                  self-check: data dir, thread storage, injection budget, mounts
/hub kb [keyword]            list or search the knowledge base
/hub memory                  list project auto memory (read <name> / write <name> | <description> | <body>)
/hub brief                   the project brief
/hub note <text>             record one project-level note
/hub folders [add|rm <path>] list / mount / unmount extra folders
/hub folder [<path>]         show / switch the main folder (new sessions after a restart)
/hub add <title> | <body>    add a knowledge base document
```

Paste several lines at once and each `/hub` line runs in order; text after `→` is treated as a comment.

</details>

<details>
<summary><b>Bilingual</b></summary>

- Every string in the panel, dialog, settings and injected buttons lives in `MESSAGES.zh` / `MESSAGES.en` in
  `src/client.js`; tests check the two key sets match, no string is empty, and no key is unused.
- The language follows DSH's locale service (`ctx.locale.getLocale()`, `ctx.on("locale/change")`,
  `ctx.locale.register`) and re-renders immediately — no refresh. You can also pin 中文 or English in the board's ⚙.
- Fallback order for a missing key: current language → English → Chinese → the key itself.

</details>

<details>
<summary><b>Sidebar fixes</b></summary>

The built-in copy fixes two real upstream defects:

- **No more 42% cap on the "Projects" block**: upstream limited the whole block to `42%` and gave the list its own
  `overflow-y:auto`, while DSH's sidebar wheel handoff does not forward to it — with many projects the rows below 42%
  were neither visible nor scrollable. The cap is gone and the list is `overflow:visible`, so it scrolls with the column.
- **Placement**: DSH 0.2.2's sidebar scroll area is a CSS grid, and upstream inserted the block as a bare sibling of the
  panel `<nav>`, which auto-placed it into the 4px leading track and collapsed it into vertical text over the navigation
  (the "sidebar garbled text" report). It now goes to the front of `regionArea` when that exists, with the old position as fallback.
- The mobile drawer's `max-height:120px` is deliberately untouched; all three changes carry `/* [sidebar-flow] */` markers,
  and `npm test` pins both the upstream and the patched hashes.

</details>

<details>
<summary><b>Compatibility and conflicts</b></summary>

- **Runtime**: DeepSeek Harness `>=0.2.1-rc.2 <0.4.0`; verified on DSH 0.2.2 desktop and DSH 0.3.0-rc.4 desktop (on 0.3.0-rc.4 the plugin loads, the bundled threads host half mounts, and the sidebar Projects section is back). The sidebar exists in the Web GUI (`desktop` / `web`).
- **DSH 0.3.0-rc.4 compatibility**: `@deepseek-ai/dsh-commands` no longer exports the `./brand` subpath. Neither this plugin nor the bundled threads host half depends on it any more (`definitionId` is the plain string, runtime-equivalent to the `CommandDefinitionId` exported from the 0.3.0-rc.4 package root), and the upper bound of `engines.dsh` plus the five optional DSH peerDependencies is widened to `<0.4.0`. `@deepseek-ai/schemastery` (`>=3.18.5 <4`; 0.3.0-rc.4 ships 3.20.1) and `zod` (`^4.4.3`; ships 4.6.6) ranges are unchanged.
- **Built-in copy**: `@kyf-eng/dsh-threads@0.2.0` from fork tag `v0.2.0-baseline` = upstream release commit `469f32c`,
  checked byte for byte ([`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)).
- **A different version installed**: a line above the board says which version is installed and that only 0.2.0 was
  verified; it does not block anything, and it says nothing when the version cannot be read.
-- **No chasing upstream**: new upstream releases are not adapted automatically; see the "resync" section of
  [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md) — replay 14 inline patches, 3 sidebar fixes
  and the host patch in `dist/index.js` (`[project-hub-move]` with 9 markers + 1 DSH 0.3.0-rc.4 command-identity
  compatibility change; `test/vendor-checks.mjs` pins both hashes and `test/vendor-rpc-checks.mjs` runs the RPC regression).
- **One-click upstream install** is a **fallback only**: it appears when the profile selects upstream but it did not load
  (entry disabled, broken install). DSH runs pnpm, writes `bundles` and rolls back on failure. Normal users never see it.

</details>

## Privacy and data

- **Reads**: `~/.dsh/storages/dsh_threads.json` (project / thread / task and report metadata), the running profile's
  `package.json` and cordis config (to tell whether upstream is installed/enabled and whether to show a button),
  DSH's token usage projection, and the workspace folders you **explicitly mounted**.
- **Never**: no outbound calls, no telemetry, no reporting. The bundled dsh-threads 0.2.0 was audited line by line:
  zero http requests; its only `fetch` is the same-origin `api/dsh-threads`; its only subprocess is `execFile('git')`.
- **Where data lives**: local files only; the sandbox is DSH's decision and this plugin never widens it by itself.
- **One honest boundary**: `dsh_threads.json` is **global** and not isolated per profile, so every project name, path and
  thread title on this machine is visible to this plugin process (the board exists to show them). Use separate
  `DSH_HOME` values if that matters to you.

## Install details

Requires DeepSeek Harness `>=0.2.1-rc.2 <0.4.0` (includes 0.3.0-rc.4).

### Desktop app (`desktop` profile)

**Do not** run `dsh plugin --profile desktop ...`: the desktop profile is managed exclusively by the Electron app
(`profile "desktop" is managed exclusively by the Electron application`), whether or not the app is running.

1. **Settings → Plugins → Market**, search `dsh-claude-project-ui`, install, then quit DSH completely and start it again.
2. **Manual install** (offline or a hand-delivered tarball): unpack into
   `~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui`, add `"dsh-claude-project-ui": "^0.6.0"` to
   `dependencies` and `"dsh-claude-project-ui"` to `dsh.profile.bundles` in
   `~/.dsh/profiles/desktop/package.json`, then quit (⌘Q) and relaunch.

> A dependency without a `dsh.profile.bundles` entry does not load — DSH mounts plugins from the bundles layer only.

### Other profiles (`web` / `tui` / custom)

```sh
dsh plugin --profile web add dsh-claude-project-ui
```

### Uninstall and rollback

- **Uninstall**: remove the dependency and the bundles entry, delete the package folder, restart; or
  `dsh plugin --profile web remove dsh-claude-project-ui`.
- **Data stays**: project data in `~/.dsh/project-hub/`, projects and threads in `~/.dsh/storages/dsh_threads.json`;
  uninstalling deletes neither.
- **Roll back**: pin `0.4.4` (or install its tarball) and restart; 0.5.x only adds fields, so nothing is lost. Note that
  **0.4.4 does not bundle upstream**, so threads fall back to "optional prerequisite" and you need `@kyf-eng/dsh-threads`
  installed (pinned command in the 0.5.0 CHANGELOG section).
- **Prefer upstream**: disable this plugin, enable upstream — same data file.

## Reference

Configuration, data locations, known limitations and development notes.

<details>
<summary><b>Configuration</b></summary>

Override in the profile's `cordis.patch.yml`: the same keys as the Chinese README (`dataDir`, `threadsStorage`,
`threadsProfilesDir`, `workspaceStorage`, `knowledgeIndexMaxChars`, `kbIndexMaxDocs`, `boardContextMaxChars`,
`digestContextMaxChars`, `maxExtraFolders`, `foldersContextMaxChars`, `briefMaxChars`, `maxNotes`, `maxDocs`,
`maxKnowledgeChars`, `hideResolvedThreads`, `autoConvergeReports`). Defaults and effects are documented in the
[Chinese README](README.md#配置).

</details>

<details>
<summary><b>Data</b></summary>

```
~/.dsh/project-hub/settings.json          board settings (language, visibility, convergence, cards, sort, auto-resolve days)
~/.dsh/project-hub/projects/<projectId>/
  knowledge.json   knowledge documents (project conventions live here too)
  board.json       manual tasks
  notes.json       project notes
  folders.json     mounted folders
  usage.json       per-thread usage snapshots (background fill-in)
```

Plain JSON, written atomically (temp file + rename). Switching the main folder touches
`~/.dsh/storages/dsh_threads.json` and `~/.dsh/storages/workspace.json` instead, each backed up first.

</details>

<details>
<summary><b>Known limitations</b></summary>

- dsh-threads' storage file is read-only for us; a future format change degrades to "no injection" rather than an error.
- The bundled copy is **pinned**; new upstream releases require replaying the patches.
- The knowledge base is **lexical** (CJK bigrams + English words + normalised term frequency): no vectors, no LLM abstracts.
- Summaries are not generated: the automatic part is dsh-threads' `lastReport`, the manual part is `hub_note`.
- Injected text is truncated by characters, not tokens, and refreshed on a 10-second sweep (worst case ~10 s stale).
- The panel is read-only apart from folder add/remove/switch, conventions, the goal, rename/icon/archive; tasks are
  created and changed with `board_add` / `board_update` / `/hub task|done|rm`.
- Switching the main folder relies on private fields of the `dsh_threads` / `workspace` storage domains; a mismatch
  fails and rolls back instead of corrupting records, and **the current conversation stays put** until a DSH restart.
- Extra-folder sandbox grants exist only under `workspace-write` and are runtime state (re-registered within 10 s of a resume).
- Usage is a snapshot (a cold session is filled in the background, not recomputed within 5 minutes).
- Resolved / archived threads are hidden by default; `board_list all=true` or `/hub board --all` shows everything.

</details>

<details>
<summary><b>Development (this repo)</b></summary>

No build step: `exports` points at `src/` and the browser half is hand-written `src/client.js`. The only generated
part is the inlined upstream block.

```sh
npm test              # host + browser half + vendored checks + packaging guards (131 checks)
npm run sync-client   # regenerate the inlined block from vendor/dsh-threads/dist/client.js (12 patches)
npm run check-client  # only verify the block is current (no write; prepublishOnly runs it)
node test/spec-check.mjs  # tool schemas vs the host DSL
```

Do not hand-edit the block between `BEGIN VENDORED` and `END VENDORED`; `npm test` will fail. Patches live in
`scripts/sync-client.mjs` (`PATCHES`), each with a single-occurrence anchor. Resyncing is documented in
[`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md).

</details>

<details>
<summary><b>Relationship to Team mode</b></summary>

Team mode's task board belongs to one session's subagent tree; this board belongs to one dsh-threads project
(the main conversation and all its threads). They complement each other and never write to each other.

</details>

## Credits

**The project → thread → task workflow comes from [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads)
by fky (GitHub [Kyf-eng](https://github.com/Kyf-eng)), released under MIT (`Copyright (c) 2026 fky`). This is a
redistribution of a community plugin, not original work of ours.** Without it there would be no board.

**Since 0.5.1 this package contains its code** (a real redistribution):

- Source: fork tag [`v0.2.0-baseline`](https://github.com/lanechenhku/dsh-threads/releases/tag/v0.2.0-baseline) =
  upstream release commit `469f32c3de8ccce61f88acdb527e5e0131c2ddd1` = npm `@kyf-eng/dsh-threads@0.2.0`.
- License: MIT, `Copyright (c) 2026 fky`, verbatim in [`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE).
- Per-file sha256, both hashes of the patched file, and **every change we made** (14 inline patches + 3 sidebar fixes + the `[project-hub-move]` host patch)
  are in [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md); the third-party statement is
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- What we changed, briefly: the "waiting for you" section now really receives `needs_decision` reports and `waiting`
  tasks, an honest empty state, a Rename item in the ⋮ menu, an Environment tab, two data anchors for injectors,
  an immediate rebuild after saving, our own sidebar ordering, and the sidebar height/placement fixes.
- What we add on top: the board (projects, threads, tasks on one page), extra folder mounts, the context brief and
  knowledge base, reports converged into tasks, bilingual UI and in-panel settings.

## License

MIT (see [LICENSE](LICENSE)). The bundled `@kyf-eng/dsh-threads` is MIT as well (`Copyright (c) 2026 fky`).

## More

- [CHANGELOG.md](CHANGELOG.md) — what changed in each version, and why
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — third-party statement and change list
- [vendor/dsh-threads/VENDORED.md](vendor/dsh-threads/VENDORED.md) — provenance, hashes, patches, resync steps
- [docs/](docs/) — feasibility and decision records
