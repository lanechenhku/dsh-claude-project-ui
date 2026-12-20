# Changelog

## 0.6.0 — 2026-12-21

**把 claude-projects-gap-review 的三个 P0 缺口做进插件：项目文件中心、项目级自动记忆、已有会话/讨论串归入与移出；并兼容 DSH 0.3.0-rc.4。**

### 另修：DSH 0.3.0-rc.4 侧栏「工作区」重新露出同名项目工作区（2026-12-21）

- **根因（插件兼容，不是数据坏了）**：客户端插件的 Cordis `inject` 名单缺嵌套服务 `uiSession.sessionStatus`
  （DSH 0.2.2-rc.2 起只向声明注入的插件暴露；0.3.0-rc.4 强制检查）。vendored 讨论串半边在 `apply()` 注册完
  开头几个 slot、执行到 `syncKinds(ctx.uiSession.sessionStatus)` 时被 Cordis 抛错（外层 `try/catch` 接住，
  「项目」面板因此仍在），导致 `syncKinds` 从未启动、`sessions.kinds` 从不返回、`kinds` 永远为空；
  `projectOnlyWorkspaces()` 拿到的项目会话集合为空 → `hiddenWorkspaces` 为空 → `sidebarCss()` 生成的样式表为空，
  项目主会话、讨论串和纯项目工作区全部重新出现在 DSH 原生「工作区」列表里。
  DSH 0.3.0-rc.4 的行 key 仍是 `workspace:${group.key}`（`group.key === workspace.workspaceId`）、
  `session:${node.id}`、`overflow:${group.key}`，与 `rowSelector()` 一致，选择器无需改。
- **修复**：根插件 `inject` 与 vendored 客户端的 `inject` 加入 `uiSession.sessionStatus`（vendored 通过
  `scripts/sync-client.mjs` 的 `PATCHES` 第 15 条同步）；`package.json` 的 `dsh.client.inject` 加入
  `@deepseek-ai/dsh-client-ui-session-status`。不改 `sidebarCss()` / `projectOnlyWorkspaces()` 逻辑，
  不删除 `workspace.json` 记录或 `sessionIds`。
- **测试**：`test/client-checks.mjs` 新增两条断言——inject 声明齐全；`rowSelector` / `projectOnlyWorkspaces` /
  `sidebarCss` 对 DSH 0.3 行 key 的匹配（纯项目隐藏、混合工作区保留、当前空白会话与归档会话边界不变）。
  `npm test` 全绿，`node scripts/sync-client.mjs --check` 通过。重启 DSH 后已核验：侧栏「工作区」不再出现 19 个纯项目工作区。

### P0-1 项目文件中心

- 新增 `src/files.js`：只读聚合项目主文件夹、本插件辅助目录（`folders.json`）、上游 `extraFolders`、
  知识库 `knowledge.json` 的文档条目，以及讨论串回报 `lastReport.changedFiles` 里提到的产出。
  每条带相对路径、文件名、是否目录、大小、mtime、来源码（main / folder / upstream / knowledge / output）；
  **不向前端暴露 /Users 绝对路径**（知识库与产出也都是归一化路径）。
- 安全：只遍历已挂载根；**不跟随任何符号链接**（符号链接逃逸直接不列出）；跳过
  `node_modules/.git/.svn/.hg/.DS_Store/Thumbs.db/__pycache__/.cache/.venv/venv/.next/.turbo`；
  目录深度上限 `filesMaxDepth`（默认 4）、全投影条目上限 `filesMaxEntries`（默认 500，含知识库/产出）；
  不读任何文件内容。目录遍历用 `realpath` 后的根并逐项做相对路径边界校验。
- 路由 `POST /project-hub/files`（list / pin / unpin；写操作要求 `x-project-hub: 1`）：
  支持 `query` / `sort`（name | time），返回 `entries / pinned / totals / matched`；
  置顶按项目持久化在插件自己的 `projects/<id>/files.json`（不写 dsh-threads 存储）。
- 前端：看板当前项目卡新增「文件 / Files」section（与「使用情况」并列），列出名称 / 时间 / 大小 / 来源徽标，
  支持文件名搜索、按名称/时间排序、置顶/取消置顶、显示总文件数/总目录数/总大小；点文件名复制相对路径
  （宿主没有打开文件 API，剪贴板不可用时显示路径；知识库条目不复制假路径）。文件名过长/条目达上限有提示。
- 测试：`test/harness.mjs` 覆盖聚合投影、来源徽标、噪声跳过、符号链接逃逸、路径不泄露、搜索/排序、
  置顶权限与持久化、深度/数量上限；`test/client-checks.mjs` 覆盖过滤排序/字节格式/置顶优先与源码接线。

### P0-2 项目级自动记忆

- 先只读核对了 desktop profile 的 `dsh-auto-memory@1.13.0`：它的「项目」作用域按会话 cwd 的
  `projectKey(cwd)` 分目录（`$DSH_HOME/memory/<projectKey>/`），不是按 dsh-threads 的 projectId；
  一个项目多文件夹/worktree 会对不上，因此**由本插件提供按 projectId 隔离的项目级记忆**，
  不替换也不改动 dsh-auto-memory 的入口与工具。
- 新增 `src/memory.js`：`<dataDir>/memories/<sanitized projectId>/MEMORY.md`（索引，工具写时自动重建）
  + 每个记忆一个 `<name>.md`（frontmatter: name / description / updated + Markdown 正文）；
  名称校验拒绝路径分隔符 / `..` / 保留名 MEMORY，单文件 40000 字、默认最多 50 个文件，原子写入。
- 代理工具（`src/tools.js`，工具数 10 → 12）：`project_memory_write`（name / description? / text，同名更新）、
  `project_memory_read`（给 name 读全文，省略则列本项目记忆）；命令 `/hub memory`、`/hub memory read <名称>`、
  `/hub memory write <名称> | <描述> | <正文>`；`/hub doctor` 显示项目记忆数与索引预算；
  `context_brief` 带上项目记忆索引。
- 注入：`src/prompts.js` 新增 `project-hub/memory` section（主对话与每个讨论串都收到 MEMORY.md 索引，
  预算 `memoryContextMaxChars` 默认 900；阅读/写入工具名在提示里写明）；同步 priming 也读索引。
- 前端：项目设置「记忆」页在项目约定与 dsh-auto-memory 块之间新增「项目自动记忆 / Project auto memory」
  列表（名称、描述、更新日期、大小），点「预览 / Preview」调 `POST /project-hub/memory` 展开文件原文；
  原有项目约定编辑与 dsh-auto-memory 安装/启用/打开入口完整保留。未照搬 Claude 的「初始目标」字段。
- 测试：`test/harness.mjs` 覆盖写/读/列表、磁盘文件格式、路径穿越拒绝、跨项目隔离、项目路由元数据与
  预览路由、主对话/讨论串注入、`/hub memory` 命令与 `context_brief`；`test/client-checks.mjs` 覆盖记忆页
  列表/预览按钮与路由调用。
- **局限（如实）**：上游 `thread_report` / 会话结束没有暴露可挂的钩子，本版**没做**「结束时自动从对话提炼
  并追加记忆」；自动的是索引重建与注入，写入由模型调用 `project_memory_write`、`/hub memory write` 或
  将来的显式触发完成。dsh-auto-memory 的按 cwd 记忆与项目记忆是两套独立数据，互不迁移。

### P0-3 已有会话/讨论串归入、移出、项目间移动（vendor dsh-threads 补丁）

- 调查上游存储：`tables.projects[id].mainSessionId` 指向项目主对话；`tables.threads[sessionId]` 以会话 id 为键、
  `mainSessionId` 指向所属项目主对话；普通会话在 threads 表里没有记录。`threads.*` RPC 在
  `vendor/dsh-threads/dist/index.js` 的 `apiHandlers`。
- 宿主补丁（`dist/index.js`，9 处 `[project-hub-move]` 标记，哈希钉在 vendor-checks）新增三个 RPC：
  - `threads.adopt({ sessionId, projectId, title? })`：普通会话 → 目标项目讨论串。写入完整 thread 记录
    （status idle、round null、worktree null、initiation user_asked，编号 = 目标项目最大编号 + 1）；
    拒绝项目主对话、已是讨论串、运行/启动中会话、已归档目标项目。
  - `threads.move({ id, projectId })`：讨论串换项目（改 mainSessionId、目标项目重新编号）；拒绝主对话、
    同项目、运行/启动中、有未清理 worktree、已归档目标项目。
  - `threads.detach({ id })`：删除 thread 记录，会话回到普通会话（没有「无项目讨论串」中间态）；拒绝运行/启动中、
    有未清理 worktree；同时清掉主对话 inbox 里该讨论串的待投递 notes。
  每次成功写完后调用 `projects.changed()`，上游立即按新角色装卸 `thread_report` 等工具；新增
  `store.removeThread` 与中英文错误文案。
- 客户端补丁（`scripts/sync-client.mjs` 的 PATCHES 12 → 14 条）：`ThreadPaneHeader` 的 `.dsht-pane-head`
  加 `data-dsh-threads-thread`；vendored `apply()` 挂 `globalThis.__dshProjectHubThreadsChanged` 桥
  （`threadsRevision.bump() + refreshProjects()`）供本包 RPC 成功后刷新讨论串列表/侧栏隐藏规则/项目计数。
- 前端：会话「…」菜单新增「移至项目…」（`sidebar.workspaces.session.menu.item` 槽位，只对普通会话显示；
  主对话与讨论串不显示）；讨论串面板头部（上游无行内 ⋮ 菜单）经 DOM 注入加「移至项目… / 移出项目」按钮；
  选择目标项目的 plain-DOM 弹窗列出未归档的其它项目，成功后刷新看板、重建注入并打开目标主对话（移出则打开
  原会话）。移出前有确认弹窗与失败提示。
- 测试：新增 `test/vendor-rpc-checks.mjs`（loader + stub 宿主包，加载真实 vendored host）：adopt/move/detach
  的记录变化、编号、工具安装/卸载、待投递 notes 清理、所有拒绝路径，以及插件 `ProjectRegistry` 的角色推导；
  `test/vendor-checks.mjs` 改为同时钉 `dist/index.js` 上游原始/修补后哈希、9 处标记与三个 RPC 名；
  `test/client-checks.mjs` 覆盖菜单资格、讨论串按钮注入幂等、文案与 RPC 接线；`npm test` 已包含新测试。
- **局限（如实）**：移动/归入只改项目归属（角色、提示、工具、沙箱授权、看板分组），**不改会话已落盘的
  cwd / DSH workspace**；有未清理 worktree 的讨论串拒绝移动/移出（分支属于原仓库）；项目主对话不能移动；
  上游没有「待归入的无主讨论串」记录，讨论串移出后就是普通会话；讨论串列表行没有加菜单，动作放在打开
  讨论串后的面板头部（操作区）与普通会话的「…」菜单。
- 上游改动记录：`vendor/dsh-threads/VENDORED.md` 新增「宿主半边补丁」与补丁 13/14、哈希表、重同步重放步骤；
  `THIRD_PARTY_NOTICES.md` 同步。

- **真机验收修复（默认右栏约 404 CSS px 溢出）**：注入的「移至项目… / 移出项目」按钮不再塞进上游
  `.dsht-pane-actions`，改为追加到 `.dsht-pane-head` 的独立整行可换行容器（`flex:1 1 100%` + `flex-wrap:wrap`）；
  头部允许 `flex-wrap`，标题区保持 `min-width:0` + 省略号，原始操作区允许收缩/换行（顺序与语义不变）；
  注入样式表带动窄屏 `@media (max-width:767px)` 规则，注入按钮带 `min-width:0` / `max-width:100%` /
  `text-overflow:ellipsis`，默认宽度与 ~320px 下都不裁切、不叠字。回归断言见 `test/client-checks.mjs`。

### DSH 0.3.0-rc.4 兼容修复（2026-12-21）

- **根因**：DSH 0.3.0-rc.4 的 `@deepseek-ai/dsh-commands` 已移除 `./brand` 子路径（包的 `exports` 里没有它）。
  vendored `vendor/dsh-threads/dist/index.js` 顶部原有 `import { CommandDefinitionId } from "@deepseek-ai/dsh-commands/brand"`，
  会让整个讨论串宿主半边在 0.3.0-rc.4 上加载失败（`_load.log` 报 `Package subpath './brand' is not defined by "exports"`）；
  本插件 `src/index.js` 也有一处 `try { await import("@deepseek-ai/dsh-commands/brand") } catch {}` 兜底。
- **vendored 修复**：按上游 `@kyf-eng/dsh-threads@0.3.0` 的做法去掉那行 import，`definitionId` 直接写 `packageName`；
  其余宿主补丁不变，修补后 `dist/index.js` sha256 仍为 `c33b0f72303117c2b6d0f1b760fd72460d490aa9d772150b142098e0ed171a66`。
  `vendor/dsh-threads/VENDORED.md` 与 `THIRD_PARTY_NOTICES.md` 已记录这次兼容改动。
- **本插件修复**：删掉 `src/index.js` 对已移除子路径的动态 import（不再留永远走 catch 的兜底）；
  `src/command.js` 的 `registerHubCommand` 不再接收 brand helper，`/hub` 命令直接注册 `definitionId: "dsh-project-hub"`。
  0.3.0-rc.4 的 `dsh-commands` 包根仍导出 `CommandDefinitionId`，但其运行时就是 `return id` 的恒等函数；直接写字符串与它等价，也少一个宿主依赖。
- **测试同步**：`test/vendor-rpc-loader.mjs` 与 `test/vendor-rpc-stubs.mjs` 去掉已不存在的 `dsh-commands/brand` stub / `CommandDefinitionId` stub；
  `test/vendor-checks.mjs` 断言 vendored host 不再包含 `@deepseek-ai/dsh-commands/brand` 且保留 `definitionId: packageName`；
  `test/harness.mjs` 断言 `/hub` 注册的 `name === "hub"`、`definitionId === "dsh-project-hub"`，并扫描 `src/` 不再出现该子路径。
- **版本范围**：`package.json` 的 `engines.dsh` 与 5 个可选 `@deepseek-ai/dsh-*` peerDependencies 从 `>=0.2.1-rc.2 <0.3.0`
  放宽到 `>=0.2.1-rc.2 <0.4.0`；`peerDependenciesMeta` 仍全部 `optional: true`。0.3.0-rc.4 自带 `schemastery` 3.20.1、`zod` 4.6.6，
  现有 `>=3.18.5 <4` / `^4.4.3` 已覆盖，未改动。`vendor/dsh-threads/package.json` 的同类范围同步放宽（仅版本字段）。
  `README.md` / `README.en.md` 的要求、徽章与兼容段落同步写清 `>=0.2.1-rc.2 <0.4.0` 与实测版本。
- **兼容审计（对照 0.3.0-rc.4 的 app.asar）**：全仓 `@deepseek-ai/*` 引用里，运行时实际加载的是
  `@deepseek-ai/dsh-tools`（根）、`dsh-llm`（根：`boundContextSummary` / `createUserMessage`）、`dsh-subagent`（根：`finalAssistantOutput`）、
  `dsh-storage-domain`（根：`defineDomain` / `domainTable`）、`@deepseek-ai/schemastery`（默认导出）、`dsh-client-ui-primitives`
  （客户端 `require` 包根；0.3.0-rc.4 的升级指南明确浏览器里包根与 `/client` 拿到相同导出）与已移除的 `dsh-commands/brand`（本次去掉）。
  宿主接口抽查仍在：`defineTool`、`commands.register(definition)`（含 `definitionId` / `input.hint` / `handler`）、
  `ctx.tools.register(tool)`、`sessionQuery.observeSession(id, { projectionMode })`、`storageDomain.open/get`、`agent/created|status|disposed`。
  升级指南 v0.2.3-alpha.2 的 `tool-registry-roots` 移除了 `register(tool, { when })`，但 0.3.0-rc.4 的 `ToolsService.register(tool)` 仍在，本插件用的正是单参数形式；
  `ui-primitives` 包根在 Node 里是空 Host 入口，客户端仍走浏览器模块表。完整运行时行为以桌面版实测为准，未逐一做类型检查。

### 验证

- `npm test`（2026-12-21）：`test/harness.mjs`（含客户端检查）→ `test/vendor-checks.mjs`（含打包文件守卫与哈希）→
  `test/vendor-rpc-checks.mjs` 全绿；`node test/spec-check.mjs` 通过（12 tools 的参数 DSL 合法）。
- `node scripts/sync-client.mjs --check` 通过（内联块与 vendor + PATCHES 一致）；`git diff --check` 干净。
- 真机验收（2026-12-16，`verify-0.6.0.md`）：看板「文件 / Files」区（统计、搜索、按时间排序、来源徽标、☆/★ 置顶并恢复 `files.json`）、
  项目设置「记忆」页、普通会话「…」菜单「移至项目…」、以及看板 / 侧栏项目列表 / 讨论串列表 / 主对话回归均 PASS；
  发现讨论串面板头部在默认右栏宽度溢出（「移出项目」被裁、标题被挤没）——已在 P0-3 末条修复并加 `test/client-checks.mjs` 布局回归断言，
  修复后的真机复验未在本条目定稿前完成。
- DSH 0.3.0-rc.4 桌面版（2026-12-21）：重启后插件加载、侧栏「项目」区恢复；
  `~/.dsh/project-hub/_load.log` 第 6551 行 `2026-12-20T18:07:44.258Z vendored threads mounted: saved-but-not-enabled`。
- 未做：0.3.0-rc.4 上三个新功能（文件中心 / 记忆预览 / 移动归入弹窗）的完整交互复验；
  上述真机验收项以 `verify-0.6.0.md` 记录为准（该报告未注明 DSH 版本，验收发生在升级 0.3.0-rc.4 之前）。

## 0.5.3 — 2026-12-08

**补丁版：修「自动已解决」自 0.5.1 起从未生效。**

- **根因（路由投影丢字段）**：判定在浏览器端 `src/client.js` 的 `autoResolveDue()`，
  要求每行讨论串有 `id`、`at`、`reportStatus`；`src/board.js` 的 `boardView()` 确实产出了它们
  （注释也写明面板需要 id 才能 auto-resolve / reopen），但 `src/index.js` 的
  `boardSnapshot()` 在返回前把每行重新投影成 `{ n, title, state, code, branch }`，三样全丢。
  客户端第一关 `typeof thread.id !== "string"` 因此对每一行都成立 → `threads.resolve` 一次没被调用过。
  现在路由把 `id` / `at` / `reportStatus` 一并带上（都是小标量，响应不会变大）。
- **第二处缺陷（拿标签当状态码）**：`AUTO_RESOLVE_SKIP_STATES` 是英文 code，
  却去比对 `thread.state`（本地化标签「空闲」「已解决」「待决策」），`includes()` 永不命中，
  于是运行中/等你决定的讨论串也可能被误判。判定改为比 `thread.code`（`threadStateCode()` 的稳定 code），
  `state` 只用于展示。
- **测试补上这一层**（原先 `test/client-checks.mjs` 只测纯函数，所以两个缺陷都漏过）：
  - `test/harness.mjs`：新增 `board snapshot: the rows carry id / at / reportStatus, not just labels`，
    直接跑 `/project-hub/board` 路由，断言行上有真实的 `id` / `at` / `reportStatus` / `code`，
    不存在的值是 `null` 而不是 `undefined`，且不泄露整个 `lastReport` / `worktree`；
  - `test/client-checks.mjs`：跳过判定改用 `code`，并钉住回归——`state` 是「已解决」但 `code` 是 `idle`
    必须被判为过期（标签不参与判定），`state` 是「空闲」但 `code` 是 `resolved` 必须不判；
    `running` / `waiting` / 非 `done` 的回报都不会被解决。
  - 两份新断言都在改动前的代码上跑过，确认会红（不是写完就绿的装饰）。

## 0.5.2 — 2026-12-01

**只有文档与版本号，代码与 0.5.1 完全一致。**

- README（中英）换成改写版：更短的首屏、按界面分区的功能清单、三张 demo 数据截图（无本机路径、无真实项目名）
- 修掉 0.5.1 Release 页面的失效配图：旧四张图已不再被引用
- 版本号前移的唯一原因：**npm 页面显示的是发布时打包进去的那份 README**，只改 GitHub 不会更新它

---

## 0.5.1 — 2026-12-01

**一个包 = 完整体验：内置 `@kyf-eng/dsh-threads`（vendored，MIT，作者 fky），并救活侧栏那块「等待您处理 · 0」。**

相对误发出去的 `0.5.0` 改了五处，再加一项发布卫生：

- `files` 白名单补上 **`scripts/`**（0.5.0 的包里没有它，装包后跑不了 `npm run sync-client`），
  并加了一条打包清单守卫（`test/vendor-checks.mjs`）；
- **第二阶段「等待您处理」的全部改动**都在这一版里（0.5.0 是从开发中途的工作区打出去的，没有它）；
- **description 跟着内嵌改了**：不再写「dsh-threads 可选」，改成「Claude Projects 式的项目界面，一个包搞定……
  内置 dsh-threads（MIT），不用另装」（118 字符，本文件末尾附最终文本）；
- **README 按产品页重写**（中英各一份：本文件 + 新 `README.en.md`）：首屏一句话定位 → 状态行 → 四张带图注的
  真实界面截图（GitHub raw 绝对 URL）→ 「已内置上游，不用装两个」→ 按界面分区的完整功能清单 → 致谢 →
  隐私 → 安装 / 卸载 / 回滚 → 更多文档。截图在 `docs/media/`，**不随 npm 包发布**（`files` 里加了 `!docs/media`，
  `npm pack` 清单已核对为 0 个 `docs/media/` 文件）；
- **README 新增「隐私与数据 / Privacy & data」一节**（中英对称，8 行）：会读什么、不会做什么（零外联 /
  零遥测；内嵌 dsh-threads 的 `fetch` 只有同源 `api/dsh-threads`，子进程只有 `execFile('git')`）、
  数据全在本机，以及一个诚实的边界——`dsh_threads.json` 是全局的、不随 profile 隔离，
  所以本机所有项目的名称/路径/讨论串标题在插件进程里都可见。
- **项目约定 / Project conventions 有了可编辑入口**（详见下一节）：看板一行 + ⚙ 一节，同一个编辑器；入口在产品里，不在 README 里。
- **看板就是项目页**：项目目标、使用情况、文件夹入口、名称/图标、归档都放到当前项目卡里（见下一节）。
- **发布卫生**：`docs/optional-threads-0.4.4.md` 里的本机绝对路径改成 `<你的仓库目录>`，并新增一条守卫——
  打包清单里任何文件一旦出现 `/Users/<当前用户>` 或 `/home/<当前用户>` 就报错（用旧文件验证过它确实会红）。

### 内嵌（vendored）@kyf-eng/dsh-threads

- **让路开关**（`src/threads-vendor.js` 的 `vendorDecision()`）：profile 的
  `dsh.profile.bundles` 里选了上游 → 让路；`dsh_threads` 存储域已有句柄 → 让路；
  Cordis 注册表已有 `dsh-threads` 运行时 → 让路；**清单读不到也让路**。宁可少一块讨论串，
  也不能双注册（第二个 `open` 直接 `DomainError('already-open')`）。宿主与浏览器两半都按这个判定走。
- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) 从「**不**重新分发」改成「**含其代码**」，
  并逐条列出我们对上游的 7 处改动；README 顶部致谢同步改成「内含其代码（MIT）」。
- **为什么是合并进我们的 bundle**：上一轮的结论「内嵌不可行」指的是 client 侧不能作为第二个 client
  入口；这一轮的做法是把它合并进我们**唯一**那个 `exports["./client"]`，宿主侧则在我们自己的
  作用域里 `ctx.plugin()`。
- **内嵌了哪些文件**：`vendor/dsh-threads/`：`dist/index.js`、`dist/client.js`、`locale/*.json`、`cordis.patch.yml`、
  `package.json`、`README(.en).md`、`CHANGELOG.md`、`icon.svg`、`LICENSE`。**逐字节**等于 fork tag
  `v0.2.0-baseline` = commit `469f32c3de8ccce61f88acdb527e5e0131c2ddd1` = npm `0.2.0`
  （该仓库把 `dist/` 提交进库，所以 tag 里的构建产物就是发布物）。许可 **MIT**、
  `Copyright (c) 2026 fky`（作者 fky / Kyf-eng）。来源、哈希、改动清单见
  [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md)。
- **侧栏「项目」区块不再被 42% 截断**（内嵌那份已修）：上游把这一块整体限高 `42%`，列表还自带
  `overflow-y:auto` 的内层滚动条，而 DSH 的侧栏滚轮交接只接管「视口 + 工作区列表」、不转发给它——
  项目一多，42% 以下的行既看不到也滚不到。内嵌的 `vendor/dsh-threads/dist/client.js` 里去掉
  `max-height:42%`、列表改成 `overflow:visible`（两条都带 `/* [sidebar-flow] */` 标记，来源是本机已用的
  `sidebar-projects-flow-patch/` 补丁，该目录不进 npm 包）；移动端抽屉
  `@media (pointer:coarse) and (max-height:520px)` 的 `max-height:120px` 不动。`test/vendor-checks.mjs`
  改为「受控偏离」：同时钉住 `dist/client.js` 的**上游原始哈希**与**修补后哈希**，并断言两条标记都在、
  两条缺陷样式都不在，其余文件仍逐字节校验；重新同步上游时必须重放这两条（见 `vendor/dsh-threads/VENDORED.md`）。
- 新增 `src/threads-vendor.js`：`vendorDecision()` 决定「挂我们自己那份」还是「让路」，
  `loadVendoredThreads()` 懒加载宿主半边。让路信号（任何一个成立就不挂）：① profile 清单里
  `@kyf-eng/dsh-threads` 在 `dsh.profile.bundles` 里；② `storageDomain.get("dsh_threads")` 已有句柄；
  ③ Cordis 注册表里已有 `dsh-threads` 运行时。**清单读不到也让路**：宁可少一块讨论串，不能双注册崩掉。
- `src/client.js`：上游浏览器半边的 factory 体被内联进我们的 bundle（`BEGIN/END VENDORED` 之间），
  由 `npm run sync-client` 生成；我们唯一的 client 入口不变，`dsh.client.inject` 取两边并集（15 项）。
  挂载前先读 `GET /project-hub/runtime` 的 `threads.owner`，只有 `vendored` 才挂（读不到/超时 2.5s 都不挂）。
- 新增 `GET /project-hub/runtime`：`threads.owner`（`vendored` / `upstream` / `unknown`）、`reason`、
  `vendored.{version,commit,mounted,error}`。board 快照的 `threads` 也带上 `owner` / `reason` / 版本。
- `package.json`：版本 **0.5.1**；`files` 加 `vendor` 与 `scripts`；`dsh.client.inject` 取并集；新增
  **optional peerDependencies**（zod、schemastery、dsh-commands/llm/subagent/tools/storage-domain）——
  DSH 的 profile 解析会按 peer 名把**链接安装**的裸 import 路由到应用自带的副本，这正是上游自己
  依赖的机制；optional 保证普通 `npm install` 不会被不存在的 peer 卡住。

### 「等待您处理」不再是 0

- **看板新增任务状态 `waiting`（等你 / Needs you）**：`convergeThreads()` 把 `needs_decision` 的回报映射
  到它（`blocked` 仍是「受阻」，失败仍是 blocked）。`board_add` / `board_update` 也接受这个值。
- **侧栏等待组接三路真实信号**：① DSH 会话的待批准 / 待回答 / 待审计划（`pendingInteraction`，原本就有）；
  ② 讨论串回报里 `needs_decision` —— 并修掉「先判 running」的旧逻辑，报告过待决策的讨论串即使又跑起来也留在组里；
  ③ 看板上状态为 `waiting` 的任务（含手动任务），由 `threadsWaitingBridge` 注入同一组，点一条打开项目看板。
- **空态改成诚实的**：「现在没有需要你拍板的事：这里只放真的在等你的——待批准的请求，和等你决定的讨论串回报。」
  不再罗列它其实没接的「审阅 / 权限请求」。
- **不造假**：只有状态**恰好**是 `waiting` 的任务、`needs_decision` 的回报、真实的 pendingInteraction 会进来；
  运行中的普通讨论串不会被塞进这一组。

### 项目约定：面板里就能改

- **入口在产品里，不在 README 里**：看板一行 + ⚙ 一节，点开的是同一个编辑器「项目约定 / Project conventions」——
  列出当前项目的每一条约定（每条可删），底部输入框 +「添加」；一条都没有时给三条可点的例子
  （提交前先跑 npm test / 不要自动 commit / 回答用中文），点一下就填进输入框。
- **和模型工具同一份存储**：约定本来就是知识库的短条目（`kbSectionText()` 注入的那份索引），
  这里只做编辑、不另存——新增/删除走 `src/kb.js` 的 `addDoc()` / `removeDoc()`，与 `kb_add`、
  `/hub add <标题> | <正文>` 写的是同一个 `knowledge.json`；标题即约定正文（同标题=替换，不重复）。
  新增 `POST /project-hub/conventions`（同样要 `x-project-hub: 1` 头），写完调 `syncAll()`，
  主对话与每个讨论串的注入立即刷新；面板列表来自看板快照新增的 `conventions` 字段。
  （对照：`hub_note` 记的是进展笔记，走 digest 注入，**不是**约定。）
- **主入口在看板，不在设置**：看板顶部一条轻量行，两种状态——没有约定时「还没有项目约定 — 写一条……」
  当 CTA，已有约定时「项目约定 · N 条 — 点开编辑」；点开的是同一个编辑器（⚙ 里的那一节，
  同一个组件、同一条写入路径）。两处都能进：用户明确要「设置里的东西在看板里也放一份冗余入口」，
  所以没做成二选一。没有「当前项目」时这条不显示（没有项目可以写约定）。
- **README 只做兜底**：中英各补一段（≤7 行）说明入口在面板里——大部分用户不会读 README。

### 看板里的项目页：目标、使用情况、归档与重命名

- **项目目标**（Claude 的「你想做些什么」）：当前项目卡里一个多行字段，占位「你想做些什么？」。保存走 dsh-threads 的
  `projects.update`，写它自己的 `goal` 字段——就是 `context_brief` 里「目标：」那份，没有第二份存储；`src/prompts.js`
  新增 `project-hub/goal` 注入段，**主对话与每个讨论串**都看到 `本项目目标`。保存后调 `POST /project-hub/refresh`
  立刻重建提示文本，不用等 10 秒的巡视。
- **使用情况**：看板里一个折叠区，总计 + 四桶（未命中输入 / 输出 / 缓存读 / 缓存写），下面按讨论串「输出 · token · 占比」。
  数据来自 DSH core 的 `tokenUsage` 投影（会话级累计）；讨论串 id 就是 session id，所以「按讨论串归集」天然成立。
  **冷会话不阻塞**：快照只读本项目的 `usage.json`，缺的由宿主在后台用 `sessionQuery.observeSession` 补算
  （`projectionMode: "all"`；本机 #15 实测 233 个约 2 秒），单条 5 秒超时，算完就写回缓存，第二次打开直接有值。
  没算过的线程显示 `—`，`pending` 驱动客户端每 1.5s 重查一次，算完即停；读不到投影的线程记成 `null`（不再轮询）；
  宿主没有 `sessionQuery` 时不写缓存、不轮询（否则会把值永久钉成 `—`）。**占比分母 = 本项目所有讨论串之和**，
  不含主对话。数字过万用「万/亿」，悬停/副行给精确值。实现见 `src/usage.js`。
- **归档**：确认 dsh-threads 有 `projects.archive`（把主对话与讨论串一起归档，有线程在跑时拒绝、不删内容），
  接进看板，**二次确认**；没有任何「假按钮」。
- **名称 / 图标**：`projects.update` 支持 `title` / `icon`，接进看板。图标用 dsh-threads 自己那套**单色**
  `PROJECT_ICON_PATHS` id 与路径（不是 emoji，用户明确否掉彩色）：手动选择优先；没选过（默认 `folder`）时
  按项目 id 做**稳定散列**，从同一套 id 里挑一个并**排除 `folder`**，同一项目每次渲染都一样。
  一次都没碰它的存储文件（`dsh_threads.json`），与 C 走同一条 RPC。
- **文件夹入口提到显眼处**：当前项目卡里一行「文件夹 · N 个」，点开原来的文件夹弹窗（同一套组件、同一条写入路径）。
- **在 dsh-threads 原装项目设置里新增两节**：⋮ 菜单的「设置」还是打开 **dsh-threads 自己的**项目设置（上游怎么设计就
  怎么显示，我们不再替换它）；我们的「项目约定」「使用情况」作为两节**注入**到「通用 → 文件夹」块之后，用原装的
  `dsht-setting-block` / `dsht-setting-title` / `dsht-setting-hint` 类，视觉与原装节一致。注入器是 MutationObserver
  入口（与既有「入口 C」同一套做法）；它按对话框里显示的文件夹向 `POST /project-hub/project` 取数，
  **不依赖看板的「当前项目」**。两节用纯 DOM 构建（不挂第二棵 React 树——客户端可能是 React 19、`react-dom/client`
  不一定在模块表里，挂载会静默失败）；项目解析不出来时也会插入可见的块（标题 + 「未配到项目 / 读取失败」提示），
  不再出现「什么都没插」。菜单新增的「重命名」也一样：**打开原装面板**，再把光标放进它自己的名称输入框
  （`globalThis.__dshProjectHubFocusName`）。vendor 补丁只剩 #8（重命名项，带内联单色铅笔），`dist` 不动。
- 宿主侧新增 `POST /project-hub/refresh`（header 门禁，只重建提示文本）；board 快照新增 `usage` / `goal` / `icon` /
  `archived`；`ProjectRegistry` 读 `icon`。会话查询服务用运行时 `ctx.inject(["sessionQuery"], …)` 申请，不进 `inject`
  列表——没有它的宿主照样能加载本插件。
- **设置对话框多了「环境 / Environment」页签**：对齐 Claude 的 通用/记忆/环境/使用情况/高级（vendor 补丁 #9：中英文案 +
  `SECTIONS` 里插在「记忆」与「使用情况」之间，图标复用单色 `ProjectIcon folder`），主文件夹路径块（含「更多文件夹…」
  按钮）从「通用」移进「环境」。注入点跟着页签走（vendor 补丁 #10 给布局/内容区加 `data-dsht-project` /
  `data-dsht-section`）：项目约定 → 记忆（原装项目指令之后）、使用情况 → 使用情况页尾、辅助目录 → 环境（文件夹块之后）；
  每处都还是纯 DOM + 找不到锚点就退到内容区 + 项目解析不出来也给可见说明。
- **折叠态项目列表 = 排序后的前 8 行**：项目总数 ≤ 8 时全部显示、不出现「还有 N 个」；> 8 时折叠显示前 8 个，
  底下「还有 N 个」（N = 总数 − 8）可展开。顺序就是补丁 #12 的结果（置顶保持宿主顺序、其余按最近活跃倒序、并列标题→id）。
  这是上游原本的折叠行为，不需要额外补丁；此前的「按高度自适应」与「置顶全显 + 最近 3 个」两版都已撤掉。
- **「自动记忆」从说明书改成可操作的一块**：查过 `dsh-auto-memory` 的客户端：它注册了 `main` 面板（key `auto-memory`）与
  侧栏 `sidebar.panellist`「记忆」行，设置是它面板里的「设置」页签（走它自己的 `config.get/set`），**没有独立的 DSH 设置项**。
  所以已启用时这一块现在是：状态行 + **打开记忆**按钮（`layout.selectPanel("auto-memory")`，失败时改显「左侧导航 → 记忆」，
  不留死按钮）+ 一行「没有独立 DSH 设置项」的说明；五段用法说明默认折叠，点「怎么用它（展开）」才显示。未启用仍是「启用」/
  「安装」按钮（走插件通道）。
- **修掉看板空白真因**：`CurrentProjectExtras` 内部读 `props.t` 做 i18n，而 BoardTab 的调用点漏传 `t`，
  于是真实 GUI 里组件一渲染就 `TypeError: t is not a function`，整块面板被 React 卸载成黑屏（宿主接口一直正常）。
  已在该调用点补上 `t`，并逐一核对了其它同样读 `props.t` 的组件（ThreadRow / TaskRow / GoalEditor / UsagePanel /
  ProjectCard / NoThreadsNotice / ConventionsSection / SettingsPanelBody）——调用点都传了，只有这一处漏。
  新增回归断言：直接调用 `CurrentProjectExtras` 渲染一次（不抛、返回非空），并断言调用点源码里确实传了 `t`。
- **看板面板的崩溃错误现在能看见了**：整块看板（不只是卡片列表）包进 `BoardBoundary`，渲染异常时面板里显示
  `error.message` + 前 3 层 stack（`stackLines`）+「复制错误」与「重试」按钮，同时 `console.error` 一份；
  宿主返回异常、无当前项目、正常三种情况都保证有可见内容。`usage.total:null` / `threads.projects`（数字）
  两处按真实 payload 补了显式守卫；board 请求 8 秒不落定会变成可重试的错误行，而不是永远「加载中」。
- **自动已解决**：线程最后一次活动 ≥ N 天、且最后一次回报恰好是 `done`（正在运行 / queued / 待拍板 / 受阻 / 已解决一律跳过）时，
  由看板快照那一趟自动调 dsh-threads 的 `threads.resolve`。判定在客户端 `fetchBoard()` 完成时做一次（无定时器、无轮询）；
  缓存键 `localStorage["project-hub:auto-resolved"]`（线程 id → 移入时间），同一线程只判一次；某条又被打开（上游在有新消息时
  会把 `resolved` 置回 false）时下一次快照清掉标记，之后可再次被判。自动移入的行带一个「自动」小标记（悬停说明不是你点的），
  看板顶部另有一行「已自动解决 N 条」。N 存在本插件 settings 的 `autoResolveDays`（默认 3，服务端与 UI 都夹在 1–30，
  越界夹住并提示），「设置 → 通用」里有数字输入，保存走现有 settings 路由、立即生效。
- **不再给上游让路，改成一键停用**：即使检测到 `@kyf-eng/dsh-threads` 已启用，本插件也照常挂载自己那份并渲染看板。
  看板顶部出现提示「检测到官方 dsh-threads 也在运行，两个会冲突。停用它」，按钮走 DSH 的
  `pluginManager.setBundleEnabled('@kyf-eng/dsh-threads', false)`（新增 `POST /project-hub/threads-disable`，
  header 门禁），成功后显示「已停用，重启 DSH 生效」；**不会自动停用别人的插件**。两个都挂时第二个
  `storageDomain.open('dsh_threads')` 抛 `already-open`：宿主捕获并写一行可读日志，面板照常渲染骨架，
  数据区显示「线程数据被另一个 dsh-threads 占用」+ 同一个停用按钮，不白屏。判断逻辑
  （`vendorDecision()`）现在总是 `mount: true`，只把 `upstream.enabled`（profile 清单 / 已开域 / 已注册运行时）
  报给面板；自带的讨论串 UI 仍只在宿主确认 `owner=vendored` 时挂载，避免双注册槽位。
- **侧栏项目排序**：上游 `projects.list` 已经算好 `lastActivity`（该项目所有讨论串 `updatedAt` 与项目自身 `updatedAt` 的最大值），
  侧栏也按置顶→活动倒序排；我们补了两点并集中成一份实现（vendor 补丁 #12，桥名 `__dshProjectHubOrderProjects`）：
  **置顶区保持宿主下发的相对顺序**（上游会把置顶也按活动重排），非置顶按活动倒序、时间相同或缺失时按**标题→id** 兜底
  （上游直接依赖输入顺序）。看板与侧栏读同一个活动值（看板叫 `activity`，侧栏叫 `lastActivity`，同一公式）。
- **目标打通**：dsh-threads 原装面板「通用」里本来就有「你想做些什么」的输入框（`settings.goal`，写的是它自己的
  `goal` 字段）。我们不再另建输入框，只做两件事：① vendor 补丁 #11 在上游 `save()` 的 `refreshProjects()` 之后调
  `__dshProjectHubAfterSave(project.id)`，保存当场 `POST /project-hub/refresh` 重建注入文本（原来是等 10 秒扫一次）；
  ② 在该输入框下面注入一行状态：「这个目标会随系统提示词注入主对话与每个讨论串（本项目 N 个）；保存后立即重建」，
  保存成功后变成「已保存并重建注入文本：主对话 + N 个讨论串，下一步生效」，重建失败则说明「最迟 10 秒的自动同步会重试」。
  看板与面板读的是同一个 `goal` 字段，不缓存第二份。
  **避免双重注入**：核实 `vendor/dsh-threads/dist/index.js` 后确认上游自己在注入目标——`projectPrompt` 的项目段
  （order 2849）带 goal，且 `goal: role === "dispatcher"`，即**只进主对话**。所以我们的 `project-hub/goal` 段
  改成**只对讨论串返回内容**，主对话返回空串：最终 prompt 里主对话只有上游那一段，讨论串只有我们这一段。
- **记忆页签里接入「自动记忆」（不自建记忆）**：本机装了 `dsh-auto-memory` 就把三态接进来——已启用（写清怎么让它记、
  怎么改/忘、信任状态、记忆在哪看、作用域，全部取自它自己的 README）、已安装未启用（一个「启用」按钮）、未安装
  （一个「安装」按钮）。两个按钮都走 DSH 自己的 pluginManager（`setBundleEnabled` / `installBundle`，spec 就是真实包名
  `dsh-auto-memory`），我们只读 profile manifest，不写文件、不发网络请求、不存任何记忆；读不到状态时显示
  「无法读取插件状态」而不是消失。新增宿主路由 `POST /project-hub/auto-memory`（只读）与 `…/auto-memory/action`
  （header 门禁），实现见 `src/auto-memory.js`。
- **看板不再可能空白**：右侧栏的「项目看板」标签页本身会收到它所在的会话 id（`inject: (sessionId) => …`），
  之前只有会话标题旁的按钮会记录它——直接点标签页时宿主拿不到会话，`currentProjectId` 就是 `null`，看板看起来像空的。
  现在没有当前项目时渲染一块说明（怎么关联、`设为项目` 入口）+ 全部项目卡片 + 「打开最近的项目」按钮；
  卡片区外面套了错误边界，单张卡片渲染失败也不会把整页变成空白。
- **不再引导去装 dsh-threads**：当线程能力由本包内嵌的那份提供时，board 快照的 `install` 降级为
  `mode: "bundled"`（无按钮、无命令、`spec` 为 `null`），面板不会再出现「一键安装上游」。

### 合规

- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) 从「不重分发」改成「重分发」：
  `vendored at 469f32c (tag v0.2.0-baseline) = npm 0.2.0`、MIT、`Copyright (c) 2026 fky`，
  并逐条列出我们对上游的 7 处改动。`vendor/dsh-threads/LICENSE` 逐字节原文，版权行未改。
- README 顶部致谢从「在其之上」改为「内含其代码（MIT）」；中英各加「开发（本仓库）」一节说明
  `npm run sync-client` / `npm test` 的关系。

### 测试与验证

- 新增 `test/vendor-checks.mjs`（16 项）：vendored 文件 sha256、LICENSE 原文、内联段 == 上游 + 补丁、
  打包清单白名单（`files` 必须含 `src` / `vendor` / `scripts`，且 `test/` 不得进包）、
  隐私守卫（打包清单里出现本机用户绝对路径即失败）、
  单一 client 入口、inject 并集、宿主导出形状、commit 记录、7 处补丁的空态文案与锚点、让路开关全分支。
- `test/harness.mjs` 新增：`needs_decision → waiting` 映射、`boardView` 暴露 `threadId` / `updatedAt`；
  `threadsCapability` 期望值加 `owner` / `reason`。`test/client-checks.mjs` 新增 3 项等待行纯函数检查。
- 约定编辑入口的新检查（`test/harness.mjs` 3 项）：看板快照带当前项目的约定（无项目则不带）；
  路由新增后 `kb_list` / `kb_search` 立刻能查到同一篇、注入文本里出现且标题不重复打印；删除后文档消失、注入里也不再出现。
  `test/client-checks.mjs` 2 项：看板那一行两种状态（无约定提示 / 有约定计数）且只在有当前项目时出现、
  设置与看板两个入口都指向同一编辑器并落在这一节。
- 项目页的新检查（`test/harness.mjs` 6 项）：目标段在主对话与讨论串里都出现、写盘后经 refresh 路由新目标生效；
  没有 sessionQuery 的宿主不写缓存也不轮询、不崩；观察挂起时快照仍 <2s 返回且 `pending` 正确；
  读不到投影的线程记 `null` 而不是永远轮询；占比分母 = 本项目所有讨论串之和（主对话不在列表里）。
  `test/client-checks.mjs` 4 项：万/亿与精确值、`usageBlock` 形状（缺数字给 `—`、junk 行丢弃）、
  图标（单色 id 集、手动优先、散列稳定且排除 folder、源码里没有 emoji）、项目卡入口（目标/文件夹/用量/改名/归档）。
- 设置注入的新检查：`test/client-checks.mjs` 1 项——`⋮` 的「设置」回到上游原装（源码里不再有替换用的 bridge）、
  重命名项带图标且只调原装 `openSettings` + focus 桥、注入锚点是「通用 → 文件夹」块且用原装
  `dsht-setting-block/title/hint` 类、复用约定编辑器与用量面板、focus 桥真的 focus+select、没有 DOM 时不抛。
  `test/harness.mjs` 1 项：新增的 `POST /project-hub/project`（按 id 与按文件夹两种查法、未知 404）。
- **隔离环境实测**（`/tmp` 拷贝 profile，未碰真实 profile）：① 只装我们的 tgz → `owner=vendored`、
  `mounted=true`，看板读出真实存储里的 28 个项目 / 21 个工作区 / 8 个有讨论串，浏览器里侧栏渲染出
  8 个项目行、8 个工作区行，`@kyf-eng/dsh-threads/*` 样式标记各 1 份，0 个控制台错误；
  ② 再装上并启用上游后重启 → `owner=upstream`、`profile-bundled`、`mounted=false`，同一份数据仍是 28 个项目，
  样式标记仍各 1 份，没有 `already-open`、没有双份 UI。
- **对已发布的 `0.5.0` tgz 也重跑了同一套验收**（直接从 registry 取包装进空 profile）：
  `owner=vendored`、28 个项目 / 8 个有讨论串、浏览器渲染 8 个项目行 + 8 个工作区行、样式各 1 份、0 报错；
  叠加上游同样让路。结论：**0.5.0 不是空壳**（`vendor/` 与 `src/threads-vendor.js` 都在里面），
  它缺的是 `scripts/` 与第二阶段；工作区当前构建（= 本版）重跑同样通过。
### 商店文案（description）

`package.json` 的 `description` 就是商店卡片标题下方那段，0.5.1 起改成：

> Claude Projects 式的项目界面，一个包搞定：DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语。内置 dsh-threads（MIT），不用另装。

**118 个字符**（`[...s].length`；上限 160）。不再出现「dsh-threads 可选 / 需要另装」这类已经过时的说法；
GitHub About（314 字符，中文在前、英文在后）与 README 首屏的同一句话见
[`docs/store-copy-0.5.1.md`](docs/store-copy-0.5.1.md)，三处口径一致。GitHub About 的 `gh repo edit` **尚未执行**。

### 「一键安装上游」入口保留，但默认不出现

讨论串能力已内含，所以面板的「一键安装 dsh-threads」按钮**不是常规路径**。它只在一种异常态露出来：
profile 清单里选了上游（于是本插件让路），但上游的 Loader 行实际没加载（行被禁用 / 装坏 / 改了
`bundles` 没重启）。这时看板会写「讨论串由你已启用的上游包提供，但它没有加载」，并给按钮作为兜底——
点了由 DSH 自己跑 pnpm、写 `dsh.profile.bundles`、失败回滚。正常用的人见不到它。

## 0.5.0 — 2026-12-01（误发，请勿使用）

**这一版是从开发中途的工作区 `npm publish` 出去的快照，不是验收过的版本。**

- 缺 `scripts/`（`files` 白名单里没有它），装包后 `npm run sync-client` 直接找不到文件；
- 缺第二阶段「等待您处理」的全部改动（`waiting` 任务状态、等待组桥接、诚实空态都没进去）；
- 功能上不炸：`vendor/dsh-threads/` 与 `src/threads-vendor.js` 都在包里，单包装上后看板与讨论串正常
  （见上一节的实测）。`latest` 仍指向 `0.4.4`，所以没有用户会被自动升上这一版。

**替代版本：[`0.5.1`](#051--2026-12-01)。**

## 0.4.4 — 2026-12-01

**前置可选用：装不装 `@kyf-eng/dsh-threads` 都能用，两个包同时装也不冲突。** 上一轮考虑过把
dsh-threads 声明成本插件的 dependency 一起装——**放弃**：那会把用户自己装的那份挤掉，造成重复加载
和版本冲突，正好和「装了也不冲突」相反。

- **新增 `src/threads-probe.js`**：两个独立信号交叉判断 dsh-threads 是否真的在本进程里——
  ① `storageDomain.get("dsh_threads")` 有没有句柄（dsh-threads 自己在 `apply` 里打开并持有，
  本插件从不自己打开这个域）；② Cordis 插件注册表里有没有 `name` 为 `dsh-threads` 的运行时
  （覆盖「entry 在、apply 还没跑完或失败」那段窗口）。**不看存储文件**：装了但没建项目照样没这个
  文件，卸载之后文件也还在——它只作为佐证出现在返回值里，不参与判断。任一为真即算装了；探测永不
  抛异常，宿主没有这些服务时按「没装」处理。
- **board 路由新增能力标志**：`threads: { installed, signals: { domain, runtime, storageFile }, projects }`。
  每次快照现读，装/卸 dsh-threads 不需要重载本插件。
- **面板改成三态**（客户端纯函数 `boardState()`）：① 没装 → 一条提示「未检测到 @kyf-eng/dsh-threads」，
  说明装它才会有讨论串与任务、现在能用的四项（知识库、上下文简报、项目文件夹、`/hub`），并给出在
  DSH 插件市场里搜索安装的指引；② 装了但没有项目 → 保留原来的「还没有 dsh-threads 项目」（只有这时
  它才准确）；③ 正常看板。没装时不抛异常、不刷警告日志，folders / settings / kb 全部照常。
- **文案**：zh/en 各 +6 条（97 → **103**：5 条未安装提示 + 1 条版本不符提示），README 里的「97 条」同步改成 103。
- **id / 槽位冲突核查（结论：不改名）**：两个包的 `cordis.patch.yml` 各插一条 entry，id 分别是
  `dsh-claude-project-ui` 与 `dsh-threads`，不重名，所以不改 id；改名会让用户 patch 层里按 id 写的
  配置失效（cordis patch 按 id 定位）——本机 desktop patch 层当前没有针对本插件 id 的覆盖，实测没有
  配置可丢，但没有理由为「已唯一」的 id 承担这个风险。客户端槽位 key/id 也各带前缀：本插件
  `project-hub` / `project-folders` / `project-hub-folders` / locale `project-hub`，上游
  `@kyf-eng/dsh-threads`、`@kyf-eng/dsh-threads/chat`、`dsh-threads`、`dsh-threads-sidebar-projects`、
  `dsh-threads-projects`、locale `dshThreads`——两个页签、两个会话头部按钮各渲染一次，不重复注册。
- **只读边界未变**：仍然只有 `src/mainfolder.js`（切主文件夹）会写 `dsh_threads.json`，新代码纯读。
- **钉版（用户 2026-12-01 追加要求）**：以后**总是基于我们的 fork**，不跟上游最新。
  fork `lanechenhku/dsh-threads` 上打了轻量 tag `v0.2.0-baseline` → commit
  `469f32c3de8ccce61f88acdb527e5e0131c2ddd1`（= 上游 `v0.2.0` tag 指向的 release commit，不是 HEAD）。
  核对：npm 0.2.0 tarball 的 5 个随包文件（`package.json`/`dist/index.js`/`dist/client.js`/`cordis.patch.yml`/`LICENSE`）
  与该 commit 的 blob sha **逐字节一致**；tarball sha512 与 registry 元数据一致；HEAD 只多改了一个 `vitest.config.ts`。
  完整事实与命令见 [`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)。
- **包名不变**：fork 保持 `@kyf-eng/dsh-threads`，不改名——同名就是同一个包，用户只会装到一份；
  改名反而会同时加载并抢同一个 `dsh_threads` 域。**换源换的是安装来源，不是包名。**
- **钉版安装写法已核实**（没有装进任何 profile）：DSH 的 `parseInstallSpec` 接受 `github:` 前缀，
  并用隔离的 pnpm 11.28.5 在 `/tmp` 跑 `--lockfile-only` 实测
  `github:lanechenhku/dsh-threads#v0.2.0-baseline` 解析到 `codeload…/tar.gz/469f32c3…`（包名一致，pnpm 未拒绝）。
- **版本不一致只提示不拦**：宿主读「本插件所在 profile 安装的 dsh-threads 版本」（只认依赖本插件且在
  `dsh.profile.bundles` 里选了本插件的 profile；多个 profile 版本冲突 → 读作未知，不猜），
  快照多出 `threads.version` / `threads.verified`；不是 0.2.0 时看板上方一行提示「未在此版本上验证」，
  不报错、不阻断；读不到就什么都不说。新增配置 `threadsProfilesDir`（默认 `~/.dsh/profiles`，只读）。
- **保险**：fork 了上游 `lanechenhku/dsh-threads`（纯净镜像，不改内容、不同步改动）。
  授权核对（2026-12-01 用 GitHub API 实测）：上游仓库根目录**有** `LICENSE`（MIT，Copyright 2026 fky），
  npm 包内也带同一份，`package.json` 的 `license` 是 `MIT`（旧记录说「上游没有 LICENSE 文件」，已过时不采用）。
- **测试**：harness 54 → **61** 条全绿（探测两信号、无 dsh-threads 的宿主照常加载且零警告、patch id
  不冲突、面板三态、槽位 id 不撞、版本探测只认运行中的 profile、版本不符只提示不拦），`test/spec-check.mjs` 通过。
- **商店文案（本轮重写，定位：Claude Projects）**：`package.json` 的 `description` 换成中文在前的
  候选 1（125 字符）——第一句就是「想要 Claude Projects 的项目界面？DeepSeek Harness 里就有」，
  后接一屏看板 / 多辅助文件夹（系统原生选择器）/ 回报自动变任务，`dsh-threads` 只在句尾一句「可选」
  （商店卡片与 npm 首段都读这个字段，**发布 0.4.4 后才生效**）。README 中英首屏重排为
  「一句话 + 三个最能打的 + 从 Claude Projects 过来会看到什么」；原「和 dsh-threads 的关系」
  「前置：是可选的」「版本与兼容性」三节合入安装前的 `## 兼容性`，dsh-threads 降级为其中一个小节。
  GitHub About 换成 333 字符版（中文在前、英文在后，写明可选 / 共存），**尚未执行** `gh repo edit`；
  候选、计数命令与一致性核对记在 [`docs/store-copy-0.4.4.md`](docs/store-copy-0.4.4.md)，
  历史候选见 [`docs/about-drafts.md`](docs/about-drafts.md)。README 里文案条数 97 → 103
  （与 `src/client.js` 的 `MESSAGES.zh/en` 实测一致），侧栏页签名统一写「项目看板」。
- **0.4.4 其他文档**：README 里原来写「需要 dsh-threads」的地方改成「可选前置」；
  探测/共存/隔离 profile 的可复现证据记在 [`docs/optional-threads-0.4.4.md`](docs/optional-threads-0.4.4.md)。

- **一键装 dsh-threads（A 档，本轮新增）**：面板的「未检测到 @kyf-eng/dsh-threads」提示里加了按钮。
  真相是 DSH 把装插件整套流程做成了 Cordis 服务 `pluginManager`（`installBundle` / `setBundleEnabled`），
  和 **Web 插件市场、`plugin_manager` 模型工具**调用的是同一个服务（后者就在
  `dsh-plugin-manager/lib/types/tools.js:102,139` 直接调它）；本插件用 `ctx.get("pluginManager")`
  取服务（Cordis 的 `get` 不要求 `inject`，缺服务返回 `undefined`），所以 headless 宿主照常加载。
  三个分支按 profile 的 `package.json` **现读**决定：没依赖 → `installBundle` 装钉版
  `github:lanechenhku/dsh-threads#v0.2.0-baseline`；依赖在但 `dsh.profile.bundles` 没有 → 只
  `setBundleEnabled`（不跑 pnpm、不联网）；两样都有 → **不调用**、只提示「已配置，重启后生效」。
  新路由 `POST /project-hub/threads-install`（`x-project-hub: 1` 头、405/501/409/400 各有语义，
  **永不抛到进程外**），面板两步确认（第二次才写 profile），结果区分 `applied`（不用重启）/
  `restart-required` / `skip` / 失败（`build-blocked` 点名待放行脚本）。拿不到服务的宿主退回 C 档：
  非桌面 profile 给一条可复制的命令，**桌面版不给命令**（CLI 无条件拒 `desktop`）只指回插件市场。
  **B 档（自己写 profile）刻意不做**：DSH 在那里加锁、跑 pnpm、失败还原，再写一遍只会抢同一个文件。
  **前提纠错（实测）**：把 dsh-threads 从 `dsh.profile.bundles` 删掉、依赖留着，隔离 `DSH_HOME` 里
  `--dump-config` 得到的 `dsh-threads` 行数是 **0**——所以「声明成 dependency 会重复加载」不成立，
  不写进依赖的真实理由是换源与 hoisted 布局打架、且会把本插件的安装拖上 git 构建风险。
  完整证据（文件:行 + 复现命令）见 [`docs/two-installs-problem.md`](docs/two-installs-problem.md)。
- **文案**：zh/en 各 +15 条（103 → **118**），README 的条数同步改。
- **测试**：61 → **71** 条全绿（新增 8 条安装路由：无服务/桌面无命令/一键装/已装跳过/只差启用/
  失败与抛异常/**成功或失败都不自己写 profile**/头与 POST 校验；2 条客户端：按钮何时出现、
  失败文案两种语言）。

- **内嵌（vendor）@kyf-eng/dsh-threads 已评估——不可行，没有搬代码**：宿主侧可行（patch 行的 `name`
  可以是包内子路径，只要 `exports` 开口子；实测未声明的子路径 → `ERR_PACKAGE_PATH_NOT_EXPORTED`）；
  但**客户端侧不可行**：client 半边按**包**发现（`exports["./client"]` + Loader 行名必须是精确包名），
  子路径行名不产生 client 源，`dsh.client` 也没有第二个入口字段，一个包只能有一份 client bundle。
  共存同样互斥：同包名两个活跃 Loader 源会让 `client-modules` 直接抛
  "resolves from multiple active Loader sources"，存储域第二次 open 抛 `DomainError('already-open')`。
  因此保留 A 档「一键安装」作为唯一形态。三问的结论、文件:行证据与复现命令见
  [`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md)。
- **致谢（用户明确要求）**：README **顶部**（中英各一段）新增「致谢 / Credits」——讨论串与项目工作流
  来自 `@kyf-eng/dsh-threads`（**作者 fky（Kyf-eng）**，MIT，`Copyright (c) 2026 fky`）；新增
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)（来源仓库、npm 维护者、MIT 全文、我们补了什么、
  只读/唯一写路径、版本策略）。**许可文件原样留档**：`vendor/dsh-threads/LICENSE` 从已安装的
  `@kyf-eng/dsh-threads@0.2.0` 包里逐字节复制（1060 字节，sha256 `4c80378d…`，与上游仓库根目录那份一致），
  `vendor/dsh-threads/` 里**没有代码**，同目录一页 README 说明为什么只放许可。
- **`package.json` 的 `description` 不动**：没有内嵌，所以「dsh-threads 可选」仍然准确；只有将来真改成
  内嵌才需要一起改（已写进 `docs/vendoring-feasibility.md` §5）。
- **测试**：仍是 **71** 条全绿 + `test/spec-check.mjs` 通过（本轮只改文档与 README，不动代码路径）。

## 0.4.3 — 2026-11-19

**只改描述，没有代码变化。** 把 `package.json` 的 `description` 换成与 README / GitHub About 一致的说法。

为什么为此单发一版：npm 包页面**和 dsh-plugin.org 的商店标题**都读这个字段，旧描述还停在
「shared project briefs, a cross-thread board panel」，没提 0.4.x 加的东西（多文件夹挂载、
中英双语、⚙ 面板设置、原生文件夹选择器）。改 description 必须发新版才会生效。
## 0.4.2 — 2026-11-19

**原生文件夹选择器**。0.4.1 只发到了 GitHub（tag 与 Release），**没有发 npm**；0.4.2 是 0.4.1 之后的
第一个 npm 版本，内容等于 0.4.1 + 本节。

- **「浏览…」按钮**（辅助文件夹那一行）：点了直接弹 DSH 自己用的原生文件夹选择器。
  - Desktop 应用走 `window.__DSH_DIRECTORY_PICKER__.pick()`（preload 的 contextBridge 桥到
    主进程 `dsh-desktop:directory-pick` → `dialog.showOpenDialog`）；其余环境走宿主
    `uiWorkspace.pickDirectory()`。
  - 选中只把**绝对路径填进输入框**，仍要按「添加」才写入——不会误点一次就挂载。
  - 宿主没有选择器时按钮**根本不渲染**；调用中途失败则静默收起，手输路径照旧。
- 证据链（主进程 / preload / 渲染端消费点，含文件与行号）记录在
  [`docs/native-directory-picker.md`](docs/native-directory-picker.md)。
- 文案：`浏览…` / `Browse…`，以及两条失败提示，中英各一份。
- 测试：harness 52 → **54** 条全绿。

## 0.4.1 — 2026-11-18

**弹窗真的在最上层 + 弹窗信息结构重做**（0.4.0 的真机反馈）。仍是 0.4.x，只改浏览器半的弹窗与文案。

- **置顶问题（修复根因）**：0.4.0 的弹窗只写了 `position: fixed; z-index: 9999`，但父级若有
  `transform` / `filter` / `contain` / `isolation` 就会形成新的层叠上下文，9999 只在该上下文内部有效，
  所以会被面板或 dsh-threads 自己的 Modal 压住。现在弹窗通过 **React portal** 挂到
  `document.body` 下的专用容器 `#project-hub-dialog-root`（`role="dialog"` / `aria-modal="true"` /
  `aria-labelledby` 指向标题），彻底离开宿主的层叠上下文。找不到 `react-dom` 或没有 `document` 时
  退回原地渲染（不会消失）。打开时锁 `body` 滚动、恢复原值；**Esc** 关闭、**点遮罩**关闭。
- **弹窗信息结构（照着用户给的结构重做）**：
  - 头部：项目名（粗体）→ 浅色小字「当前主文件夹」→ 路径（monospace、单行省略、hover 显示全路径）；
    右上 `✕`。
  - 主文件夹行：`[更换…]` 主按钮 + 小链接「手动输入路径」（点了才出现输入框，不再常驻第二个按钮）。
  - 分隔线。
  - 辅助文件夹：标题 + 数量徽标；为空只有一行浅灰提示；非空每行 = 文件夹图标（内联 SVG）+ 路径
    （mono、省略）+ 右侧 `[移除]`；下面是输入框 + `[添加]`（placeholder 保持「绝对路径，或 ~/开头」）。
  - 底部**一行**浅灰脚注（沙箱可写根 + 写入 dsh-threads 记录 + 其面板重启后同步）。
  - 成功反馈：受影响那一行右侧出现 2 秒「已保存」（`role="status"`），不再有 toast / alert / 大段说明。
  - 说明文字从两大段砍到一行脚注，其余解释性长句移到 README。
- **弹窗读实时数据**：弹窗内的项目/工作区对象改为从看板快照里按 id 取最新一份，
  增删辅助文件夹后列表立即更新（不再需要关掉再打开）。
- **双语**：新增/改写的弹窗文案 zh/en 同时补齐（两张表各 79 个 key）；
  面板除订阅 `locale/change` 事件外，**同时订阅 locale 服务的快照**，语言一换就重渲染 ——
  不是挂载时读一次 `<html lang>`。测试新增四条：locale 服务切换后语言与文案跟着变、
  文案表与调用点一致（没有未用 key、也没有用到不存在的 key）、弹窗容器只创建一次且角色正确、
  三个入口都只走同一个弹窗。
- **文档**：新增 [`docs/dialog-redesign-0.4.1.md`](docs/dialog-redesign-0.4.1.md)（新旧结构对比 + 只能真机验的项）；
  README 补「文件夹弹窗」与「如何切语言」两节。
- **看板设置入口（⚙，并入 0.4.1）**：面板头部「刷新」左边新增 ⚙，用**同一套 portal** 打开 360 宽的紧凑
  设置面板（不是全屏弹窗）。六项：语言（跟随应用（中文）/ 中文 / English，手动选择优先于应用语言）、
  显示已解决 / 已归档的讨论串（默认关）、自动把讨论串回报汇总成任务（默认开）、「其他项目」卡片默认
  折叠 / 展开、排序（最近活动 / 名称）、项目文件夹管理…。
  - **存储**：新增 `src/settings.js` + `ProjectStore` 的全局读写，存 `<dataDir>/settings.json`
    （默认 `~/.dsh/project-hub/settings.json`），**不写 dsh-threads 的存储**；越界值夹回默认，写入串行化。
  - **立刻生效**：客户端 store 改完立刻重渲染 + 写入；宿主半下次快照用新值。其中「隐藏讨论串」与
    「回报汇总」是**宿主侧**行为（快照过滤 + sweep），两条路径读同一份设置，不是前端假装。
  - **语言优先级**：手动 `zh`/`en` > locale 服务 > `<html lang>`/navigator > `en`；
    「跟随应用（中文）」括号里显示当前应用语言。
  - **管理页链接**：DSH 没有公开「打开设置页某个分节」的客户端 API（核实 `dsh-client-ui-settings-general`：
    shell store 是槽位内部状态，未导出服务），所以它在同一面板里渲染**同一个** `SettingsSection`
    组件（宽 460），不假装跳转。
  - **配置项定位变化**：`hideResolvedThreads` / `autoConvergeReports` 现在是**初始默认值**，一旦在 ⚙ 里改过就以
    设置文件为准。
  - 新增测试 5 条（语言覆盖优先级、客户端设置归一化、宿主设置往返与夹取、隐藏讨论串确实是宿主侧过滤、
    同一时间只开一个浮层且写入失败会回滚），`npm test` 共 52 条。

## 0.4.0 — 2026-11-18

**看板版式重做 + 真正的双语 + 文件夹的三个入口**。看板从「一堆项目平铺」变成两层结构；
面板/弹窗/设置页的文案全部抽成 zh/en 两套并跟随 DSH 的 locale 服务；改文件夹新增看板、设置页、
dsh-threads 面板三处入口，共用一套组件与一条写入路径。

- **看板版式（浏览器半，`src/client.js`）**：
  - 当前项目置顶：独立卡片 + 左侧 3px 强调色竖条 + 名称 + monospace 11 路径；右上「切换文件夹⋯」+
    展开箭头；卡片内是「辅助文件夹」折叠区。
    「当前项目」由宿主半解析：面板把所在对话的 session id 发到 `POST /project-hub/board`，
    宿主用 `registry.roleOf(sessionId)` 找到项目并回填 `currentProjectId`；解析不出来就不置顶。
  - 当前卡片与其余项目之间是一条 2px 粗分隔 + 文字「其他项目 · N」（`Other projects · N`），
    **滚动吸顶**（`position: sticky`）。
  - 其余项目按**最近活动时间**倒序（宿主在快照里给每个项目算 `activity` = 项目记录与所有讨论串里最新的那个），
    紧凑卡片（名称 + 讨论串/任务数量 + 最近活动）默认收起，点开才展开讨论串与任务行；
    卡片之间 1px 细线 + 12px 间距。
  - 讨论串行 = 6px 状态点 + `#编号` + 单行省略标题 + 右侧状态词；任务行 = 状态 pill + 任务号 + 主题 +
    右侧「+」复制任务号（配合 `/hub done <id>`）。空状态只有一行浅色提示。
  - 视觉规范：8px 网格、圆角 10、边框 `rgba(127,127,127,0.18)`、hover `rgba(127,127,127,0.06)`、
    无大阴影、字号 12/13、monospace 11；状态点颜色 进行中=蓝、待办=灰、受阻/待决策=橙、
    已完成/已解决=绿、空闲/已停止=浅灰。
  - 讨论串状态改用**稳定 code**（`threadStateCode()` 新增在 `src/project.js`），
    `boardView()` 额外返回 `code`，面板据此翻译（不再把中文状态词直接显示在英文界面里）。
- **双语**：`src/client.js` 里 `MESSAGES.zh` / `MESSAGES.en` 各 93 个 key，覆盖面板、弹窗、设置页、
  注入按钮的**全部**文案。语言读 DSH 的 locale 服务（`ctx.locale.getLocale()` + `ctx.on("locale/change")`，
  并用 `ctx.locale.register("project-hub", { zh, en })` 登记字典）；切换语言立即生效。
  **缺 key 回退顺序：当前语言 → 英文 → 中文 → key**。客户端 `inject` 因此新增 `locale`。
- **入口 A（看板内）**：当前项目卡片的「切换文件夹⋯」打开共用弹窗；卡片内的「辅助文件夹」折叠区可以增删挂载。
- **入口 B（设置页）**：`slots.inject("settings.section")` 注册「项目文件夹 / Project folders」分节，
  列出**所有项目与工作区**，逐行显示路径 + 修改按钮 + 辅助文件夹数量；**只做逐个修改，没有批量改全部**。
  已被项目占用的工作区不能单独改（会被拒绝并提示去项目那一行改）。
  新增 `src/workspaces.js`（工作区只读视图 + 与项目的 join）与 `src/mainfolder.js` 的
  `setWorkspaceFolder()`（复用同一条备份 / realpath / 串行 / 回滚纪律，只动 `workspace.json`）；
  `POST /project-hub/folders` 新增 `action: "workspace"`。
- **入口 C（注入 dsh-threads 面板）**：`MutationObserver` 找 dsh-threads「项目设置 → 通用 → 文件夹」
  卡片里的 `.dsht-setting-path` 锚点，注入「⚙ 更多文件夹⋯」按钮，点击打开同一个弹窗（按路径认领项目）。
  找不到锚点静默不注入；重复触发幂等（一个卡片只有一个按钮）；所有 DOM 操作 `try/catch`，
  结构变化最多掉按钮，不抛到宿主、不白屏。
- **共用弹窗**：`shell.overlay` 里挂一个 `FolderDialog`，A/B/C 三处都打开它（Esc / 点遮罩关闭）；
  文件夹表单与看板内嵌的是**同一个组件**（`FolderForm`）。三处都写明
  「改动会写入 dsh-threads 的项目记录与 workspace 记录；dsh-threads 自己的设置面板要重启后才同步显示」。
- **宿主半**：`boardSnapshot()` 接受 `sessionId` 并额外返回 `currentProjectId`、`workspaces`、
  每个项目的 `activity` 与 `workspaceId`；`project.js` 透出 `workspaceId` 并新增 `projectActivity()`。
- **测试**：新增 `test/client-checks.mjs`（11 条浏览器半检查：i18n 两侧 key 一致 / 缺 key 回退英文 /
  当前项目置顶与活跃度排序 / 相对时间 / 状态色 / 路径认领 / 注入幂等与降级 / `apply` 注册五种 slot 且
  没有 DOM 也不抛），`test/harness.mjs` 新增「看板快照形状」「工作区写入与拒绝」两组宿主检查。
  `npm test` 共 43 条全绿，`npm run prepublishOnly` 里的 `spec-check` 也通过。

## 0.3.0 — 2026-11-18

新增**辅助文件夹（多目录挂载）**与**项目主文件夹切换**：一个项目除主文件夹外可以挂多个目录，提示词、
沙箱授权、本插件自己的文件工具三条都通；主文件夹可以在面板或 `/hub folder` 里真的切换
（写入 dsh-threads 的项目记录 + DSH 的 workspace 记录，**当前对话不动、重启后新会话跟随**）。

- 新增 `src/folders.js`：挂载列表存本插件自己的 `projects/<id>/folders.json`（**不写** dsh-threads 的
  `dsh_threads.json`，两边各管各的存储）；路径落盘前 `realpath` 归一化为物理绝对路径
  （DSH 沙箱不接受 symlink 拼写的额外根），非目录 / 读不到的路径直接拒绝；同一项目的挂载写入串行化。
- 系统提示：新增 `project-hub/folders` section，给主对话和每个讨论串列出挂载目录
  （`foldersContextMaxChars`，默认 600）。
- 沙箱：宿主半对项目里每个存活会话调用 `ctx.sandboxPolicy.registerWritableRoot(session, dir)`；
  授权按会话、运行时有效，10 秒刷新循环在挂载变化后重新登记；`read-only` 不授予写权限。
- 面板（浏览器半）：「▤ 项目看板」里每个项目多一块文件夹区：主文件夹（`切换文件夹…` 按钮走系统选择器，
  选择器不可用时手填路径；成功后显示「已切换 + 重启后新会话才用新目录、当前对话仍在原目录」的说明）、
  辅助文件夹列表 + 添加 / 移除；宿主没有 `sandboxPolicy` 服务时明确标注「核心文件工具仍只允许主文件夹」，
  不静默降级。该区文案中英双语（读 `locale` 服务，读不到就用浏览器语言）。新增宿主路由
  `POST /project-hub/folders`（要求 `x-project-hub: 1` 请求头，挡掉跨站请求），`action` 支持
  `add` / `remove` / `main`。
- 新增 `src/mainfolder.js`（**切换主文件夹**，移植 dsh-threads PR #61 的服务端语义）：
  - 同时改两处记录，缺一不写：`~/.dsh/storages/dsh_threads.json` 的 `tables.projects[<id>].folder`
    （dsh-threads 渲染与面板显示）与 `~/.dsh/storages/workspace.json` 的 `tables.workspaces[<ws>].path`
    （**新会话的目录来源**）。只改前者会是「面板显示新目录、新会话还在旧目录」的假切换。
  - 写入优先走 `ctx.storageDomain` 里 dsh-threads / DSH 已经打开的 domain（内存态权威、写链串行，
    避免外部直写被下一次写覆盖）；宿主没暴露该服务时退化为「重新读取 → 原子 rename」，并在面板标注。
  - 写前把两个存储文件各备份成 `<文件>.bak-mainfolder-<时间戳>`；写后读回校验，不一致或抛错就回滚两处记录，
    错误带到面板（或 `/hub folder`），不静默。
  - 校验：存在 + 是目录 + `realpath` 归一化（去尾斜杠、解 symlink）；拒绝 `/`、`/Applications`、`/System`、
    `/Library`、`/usr` 等系统目录、用户主目录本身、`~/.dsh`（含子目录）、`~/.ssh` 与本插件数据目录；
    目录已被另一个 DSH workspace 占用时拒绝。写入按存储路径串行化（同一目录连点两次不会交错）。
  - **生效边界**：只写记录、不改活动会话的工作目录，所以

    > 新会话和新讨论串要等 DSH 重启之后才用新文件夹；当前这个对话在重启前仍留在原目录。

    面板（中英文案）与 `/hub folder` 都按这个语义写，不说「立即生效」。
- **行为变化**：`kb_add` 的 `path` 现在只接受主文件夹与已挂载目录里的文件，其它路径报错并列出可用挂载
  （它用插件自己的权限读盘，边界必须由插件自己兜）。
- `/hub` 命令新增 `folders`、`folders add <路径>`、`folders rm <路径>`，以及 `folder` / `folder <路径>`
  （看 / 切换主文件夹，走与面板同一个 writer，便于在 tui / headless 里调试）；
  `/hub doctor` 显示挂载数、沙箱授权状态与文件夹注入字符数。
- 配置：`maxExtraFolders`（默认 8）、`foldersContextMaxChars`（默认 600）、
  `workspaceStorage`（默认与 `threadsStorage` 同目录的 `workspace.json`，只在切换主文件夹时写）。
- 宿主半 `inject` 增加 `storageDomain`：切换主文件夹必须通过 dsh-threads / DSH 已打开的 domain 写链，
  否则下一次它们自己的写会把改动覆盖掉（丢更新）。
- 文档：README 中英各补「辅助文件夹（多目录挂载）」一节、配置表、数据目录与已知限制；
  新增 `docs/folders-feasibility.md`（沙箱 API / 主文件夹切换 / `settings.section` / 右栏页签的只读验证证据）。
- 测试：`test/harness.mjs` 30 项（新增 extraFolders 持久化、提示注入 + 沙箱授权、`/hub folders`、
  文件夹路由鉴权与增删；主文件夹切换正常改 / 目录不存在被拒 / 非法路径被拒（`/Applications`、`/`、`~/.dsh`、
  相对路径）/ 未知字段保留 / 并发写后不丢数据 / 已被占用的目录被拒 / storage-domain 写链 / `/hub folder` /
  路由返回 `restartRequired`），`test/spec-check.mjs` 10 个工具 schema 全绿。

## 0.2.1 — 2026-11-18

代码行为与 0.2.0 一致（`src/` 未改）；这一版只为把仓库里的文档同步到 npm 页面，并给发布加一道门禁。

- 文档：README 补「快速开始（3 步）」「配置项表（字段 / 默认值 / 影响）」「License」三节，中英各一份；
  修两处 heading 前缺空行、英文看板段多出来的一行 `right:`。
- `package.json` 加 `prepublishOnly` 门禁：`node test/harness.mjs && node test/spec-check.mjs`，
  以后 `npm publish` 前必过测试与 schema 校验。
- `INSTALL-LOCAL.md` removed from the public repo: the local install notes (machine-specific absolute paths and backup-directory names) now live in a private folder outside this repository. The file was never shipped in the npm package.
- GitHub 仓库主页 homepage 指向 npm 包页：<https://www.npmjs.com/package/dsh-claude-project-ui>

## 0.2.0 — 2026-11-17（npm 首发）

- 改名：`dsh-project-hub` → `dsh-claude-project-ui`（仓库、npm 包名、插件 id 一并改；仓库改名后旧地址仍重定向）。
- 新增**看板面板**（浏览器半）：侧栏页脚多一个「▤ 看板」按钮，点开是右侧浮层面板，
  按项目列出进行中的讨论串和全部任务，支持手动刷新。数据来自宿主半新注册的
  `POST /project-hub/board`（只读 JSON）。
- 客户端半按 DSH 的 `window.__ModuleLoader__` 约定手写，不依赖构建步骤；
  `package.json` 增加 `exports["./client"]` 与 `dsh.client`。
- 面板在没有 `webServer` 的 profile（tui / headless）里自动退化：宿主不注册路由，
  客户端不加载，`/hub board` 与 `board_list` 照常可用。


## 0.1.3

- 修复：进展摘要读的是 `report.files`，而 dsh-threads 实际写 `lastReport.changedFiles`——
  「文件: …」一段以前永远不会出现。现在会显示。
- 看板新增隐藏规则：默认不显示**已解决 / 已归档**的讨论串（`hideResolvedThreads`，默认 `true`）；
  `board_list all=true` 或 `/hub board --all` 可看全部，底部会提示隐藏了几个。
- 看板新增**自动汇总**：讨论串回报会幂等地汇总成看板任务（`autoConvergeReports`，默认 `true`），
  以 `threadId` 为键，重复刷新不会重复建任务，手工任务不受影响。
- 新增命令：`/hub task <标题>`、`/hub done <b-N>`、`/hub rm <b-N>`、`/hub doctor`（自检数据目录、
  讨论串存储、知识库容量和每轮注入字符数）。
- 并发安全：同一项目的看板写入串行化（`load → modify → write` 不再互相覆盖）。
- 测试：测试框架的 `check()` 之前不 await，异步断言其实是假 PASS；改成串行 await 后修好受影响的用例。
  用例从 12 项增加到 19 项，覆盖 changedFiles、隐藏规则、汇总幂等、删除任务和 `/hub doctor`。
- 文档：修正安装说明——`dsh plugin --profile desktop add` 会被无条件拒绝，桌面端只能走 App 内插件市场
  或手工装进 `node_modules` + 补 `dsh.profile.bundles`。
## 0.1.2

- 注入瘦身：知识库索引从「全量文档」改为「最多 `kbIndexMaxDocs`（默认 3）条 + 一条溢出提示」，字符上限 900 → 280；
  标题从「项目知识库」改为「项目短约定」，长文档明确交给 `dsh-knowledge` 的 `knowledge_search`。
  多文档场景下每轮约省 600 字符的重复提示词。
- 新增测试：8 篇文档时索引 ≤ 300 字符、≤ 6 行，并出现「另有 N 条」。

## 0.1.1

- 防御性改进：`agent/created` 时**同步**预热提示词缓存，不再依赖随后的异步刷新。
  早先的判断「讨论串首步缺看板」已被日志证伪——知识库走 `systemPrompt.section`（写入持久化的 system message），
  看板/进展走 `systemPrompt.context`（随 user turn 注入，记录在 `user/message` 里），
  按 system message 判断会误以为丢了。预热仍然有价值：即便刷新慢一拍，首步也有内容。
- 新增测试：`agent/created` 之后无需等待即可读到看板与进展文本。

## 0.1.0

- 项目知识库：`kb_add` / `kb_list` / `kb_search` / `kb_get` / `kb_remove`，索引自动注入项目会话。
- 跨讨论串看板：自动读取 dsh-threads 的讨论串状态，叠加 `board_add` / `board_update` / `board_list` 手动任务。
- 上下文接续：`context_brief` 生成可粘贴的项目简报；讨论串自动收到看板与最近进展。
- `/hub` 命令（status / board / kb / brief / note / add）。
- 只读 dsh-threads 存储，不修改、不 import 它的模块；卸载任一方互不影响。
