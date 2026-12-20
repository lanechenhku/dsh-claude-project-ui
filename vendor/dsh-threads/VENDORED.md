# 内嵌来源（vendored @kyf-eng/dsh-threads）

本目录是 **@kyf-eng/dsh-threads** 的副本，由 dsh-claude-project-ui 自带，用户不再需要
单独安装上游包。除 `dist/client.js` 里的两条 CSS 和一处「项目」区块落位（见下文「侧栏项目
区块」）、`dist/index.js` 的 `[project-hub-move]` 宿主补丁与 DSH 0.3.0 命令 identity 兼容（见下文「宿主半边补丁」）以及 `package.json` 的 DSH 版本范围同步（仅放宽上限到 `<0.4.0`）之外，其余文件都与上游发布物**逐字节相同**（byte-exact）。

## 来源

| 项 | 值 |
|---|---|
| 仓库 | https://github.com/lanechenhku/dsh-threads（上游 Kyf-eng/dsh-threads 的 fork，只打 tag、不改代码） |
| tag | `v0.2.0-baseline` |
| commit | `469f32c3de8ccce61f88acdb527e5e0131c2ddd1`（`chore: release v0.2.0 (#59)`） |
| npm 对应版本 | `@kyf-eng/dsh-threads@0.2.0` |
| 许可证 | MIT，Copyright (c) 2026 fky（原文见 `LICENSE`） |
| 取用日期 | 2026-12-01 |

上游仓库把 `dist/` 提交进版本库（`dist/ is committed on purpose: GitHub installs run through
pnpm 11, which blocks prepare scripts`），所以 tag 里的 `dist/` 就是发布物本身。除
`dist/client.js` 的两条 CSS 与一处区块落位之外，本目录的文件与 tag `v0.2.0-baseline` 及 npm
tarball **逐字节相同**，已核对：

| sha256 | 文件 | 说明 |
|---|---|---|
| `738f2bd854953e50b514d051059afe0b9285adf2363c7c4816033e1530fd794e` | `dist/index.js` | **上游原始**（tag `v0.2.0-baseline` / npm `0.2.0`） |
| `c33b0f72303117c2b6d0f1b760fd72460d490aa9d772150b142098e0ed171a66` | `dist/index.js` | **本地修补后**（`[project-hub-move]` 宿主补丁 9 处标记 + DSH 0.3.0 命令 identity 兼容） |
| `86a9b93b1122ef125d388d8a66e98acdea6d1fcc7d0c244a50392c3a290c2d95` | `dist/client.js` | **上游原始**（tag `v0.2.0-baseline` / npm `0.2.0`） |
| `c36adfbf87df7f62b19b37f670c82fbc4caffc9e4bda9f488ca27a89a7e54083` | `dist/client.js` | **本地修补后**（本目录当前的这份） |
| `ce014f0a126461a9dc58aaf416780a9a389af90b6836ce5498323897da33edcf` | `locale/zh.json` | 上游原样 |
| `b5dbed44361c7ca390188ac7e5dc87d8dbd84f4c3622a7e160f15733371ff622` | `locale/en.json` | 上游原样 |
| `4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0` | `LICENSE` | 上游原样 |

上游原始哈希用来在重新同步时确认「拿到的确实是这个版本」；本地修补后哈希由
`test/vendor-checks.mjs` 钉住，并附带「两条 `[sidebar-flow]` 标记在、两条缺陷样式不在」的断言。

`test/vendor-checks.mjs` 每次 `npm test` 都会重新核对 `LICENSE`、`dist/index.js` 与
`locale/*.json` 的 sha256，`dist/client.js` 的「上游原始 / 本地修补后」两个哈希与三条
`[sidebar-flow]` 标记（两条 CSS + 一处落位），以及 `src/client.js` 内联段与
`dist/client.js` 的一致，防止两手代码悄悄漂移。

## 本目录里的文件

| 文件 | 用途 |
|---|---|
| `dist/index.js` | 宿主半边（Cordis 插件）。由 `src/threads-vendor.js` 动态 `import` 后 `ctx.plugin()` 挂载。 |
| `dist/client.js` | 浏览器半边。**原样内联**进 `src/client.js` 的工厂函数（见下），不单独作为模块加载。 |
| `locale/zh.json`、`locale/en.json` | 上游的工具栏 / 设置页文案（宿主侧读取）。 |
| `cordis.patch.yml` | 上游的 bundle patch，**不使用**（我们不再插入第二行 Loader 条目）。留作来源记录。 |
| `package.json` | 上游清单，留作来源记录（版本、peerDependencies、client inject 名单）；仅 `engines.dsh` 与 5 个 `@deepseek-ai/dsh-*` peerDependencies 的上限从 `<0.3.0` 放宽到 `<0.4.0`，其余字段原样。 |
| `README.md`、`README.en.md`、`CHANGELOG.md`、`icon.svg` | 上游文档与图标原样保留，供对照。 |

## 我们对上游代码的改动

**改过代码的文件有两个：`dist/client.js`（两条 CSS + 三处 sidebar-flow，以及下面 15 条
内联补丁）和 `dist/index.js`（`[project-hub-move]` 宿主补丁 9 处标记 + DSH 0.3.0 命令 identity 兼容 1 处）。**
`package.json` 只同步了 DSH 版本范围（`engines.dsh` 与 5 个 peerDependencies 上限 `<0.4.0`），不是代码改动；
其余文件一个字节都没改（`test/vendor-checks.mjs` 用 sha256 钉住）。包住它的那一层（宿主 / 浏览器 / 让路）
的改动**逐条可查**：

1. **宿主**：`src/threads-vendor.js` 动态 `import` `vendor/dsh-threads/dist/index.js`，再用
   `ctx.plugin(mod, {})` 挂载到我们的插件作用域里。上游原来那行 `cordis.patch.yml`
   （`id: dsh-threads`）不再插入，所以一个 profile 里只有一行 Loader 条目（我们的）。
2. **浏览器**：上游 `dist/client.js` 的 factory 函数体被复制进 `src/client.js`，包成一个
   函数 `loadVendoredThreadsClient(require)`，由我们在自己的 `apply` 里按条件调用；我们
   自己的 bundle 仍然是 `exports["./client"]` 指向的唯一入口。
3. **让路**：用户自己装了并启用了上游包时，上面两处都不挂载（`src/threads-vendor.js`
   的 `vendorDecision()`），见 README 的「两个档」一节。

### 15 处补丁（`scripts/sync-client.mjs` 的 `PATCHES`）

内联的不是上游原文，而是「上游原文 + 下表」。每条补丁在脚本里都有一个**只出现一次**的
锚点，上游一改代码、锚点找不到，`npm test` 会直接失败，而不是悄悄少打一条：

| # | 补丁（脚本里的 `why`） | 效果 |
|---|---|---|
| 1 | the empty text now says exactly what feeds the list (and what does not) | 中文空态改成诚实的：「现在没有需要你拍板的事：这里只放真的在等你的——待批准的请求，和等你决定的讨论串回报。」 |
| 2 | the English empty text matches | 英文空态同步 |
| 3 | a report that asks for a decision keeps the thread in "waiting" even while it runs again | 报告了 `needs_decision` 的讨论串即使又跑起来，也留在「等待您处理」组里 |
| 4 | the waiting group also carries our board's "等你" tasks | 把看板上状态为 `waiting` 的任务（含手动任务）并进同一组 |
| 5 | a board row opens the project board instead of a thread | 这类行点开的是项目看板，而不是一个不存在的讨论串 |
| 6 | a board row is not numbered, so it shows the board glyph instead of "#0" | 不伪造讨论串编号 |
| 7 | one helper: open the project board for a row that has no thread of its own | 新增 `openBoardWaiting()`，只做一件事：调 `threadsWaitingBridge.open()`（由本插件设置成「打开项目看板」） |
| 8 | 新增 ⋮ 菜单的「重命名 / Rename」（4 条锚点：`the Rename item's label exists in Chinese`、`the Rename item's label exists in English`、`the ⋮ menu gets a Rename item before Settings (upstream has none)`、`Rename opens the original settings dialog and focuses its own name input`） | 上游菜单没有这一项。菜单项带一枚内联单色铅笔（沿用文件里的 `Svg$2` 描边，不引入资源）；点击**打开上游原装的项目设置**，再由 `globalThis.__dshProjectHubFocusName` 把光标放进它自己的名称输入框并全选。**不替换任何上游面板** |
| 9 | 新增「环境 / Environment」页签并把文件夹块挪过去（5 条锚点：`the project settings get an Environment label in Chinese`、`the project settings get an Environment label in English`、`an Environment entry sits between Memory and Usage in the nav`、`the folder block leaves the General tab`、`the Environment tab renders the folder block`） | 用户要对齐 Claude 的 通用/记忆/环境/使用情况/高级。页签排在「记忆」与「使用情况」之间，图标复用单色 `ProjectIcon folder`；主文件夹路径块（含我们注入的「更多文件夹…」按钮）从「通用」移进「环境」 |
| 10 | 给注入用的两个 data 属性（2 条锚点：`the settings dialog carries the project id (injection hook)`、`the settings body carries the active section (injection hook)`） | 原生对话框不暴露它打开的是哪个项目、当前在哪一页。给布局节点加 `data-dsht-project`（项目 id）、给内容区加 `data-dsht-section`（当前页签），注入器据此把「项目约定」放进记忆、「使用情况」放进使用情况、「辅助目录」放进环境——不再依赖看板的当前会话 |
| 11 | 保存项目后立刻重建注入文本（1 条锚点：`a project-settings save rebuilds the injected prompt text immediately (goal wiring)`） | 上游的 `save()` 只 `projects.update` + `refreshProjects()`，我们注入的「目标」段要等 10 秒扫一次。在 `refreshProjects()` 之后调 `globalThis.__dshProjectHubAfterSave(project.id)`，由本包立刻 `POST /project-hub/refresh` 重建，并在目标输入框下面显示「已保存并重建注入文本」 |
| 12 | 侧栏项目列表的排序走本包的桥（1 条锚点：`the sidebar's project list: pinned keep the host order, the rest go newest-activity first with a stable title tie-break`） | 上游自己的 `sidebarProjects` 是「置顶在前，其余按 `lastActivity` 倒序」；我们补两件事：置顶区**保持宿主下发的相对顺序**（上游把置顶也按活动重排），以及时间相同/缺失时用**标题→id** 兜底（上游直接返回 0，依赖输入顺序）。排序实现只在 `src/client.js` 的 `sidebarProjectOrder`，桥名 `__dshProjectHubOrderProjects`，与看板的 `activity` 同一口径 |
| 13 | 讨论串面板头部带上 threadId（1 条锚点：`the thread pane header carries its thread id (injection hook for the move / detach actions)`） | 在 `ThreadPaneHeader` 的 `.dsht-pane-head` 上加 `data-dsh-threads-thread`，本包的 `createThreadActionsInjector` 据此在讨论串操作区加「移至项目… / 移出项目」两个按钮（上游没有行内 ⋮ 菜单） |
| 14 | 本包的移动/移出动作能刷新上游讨论串视图（1 条锚点：`a bridge so our own move / detach actions refresh the vendored thread views`） | 在 vendored `apply()` 里挂 `globalThis.__dshProjectHubThreadsChanged = () => { threadsRevision.bump(); refreshProjects(); }`，RPC 成功后本包调用它，讨论串列表、项目计数与 `sessions.kinds` 侧栏隐藏规则立即刷新；dispose 时清理 |
| 15 | DSH >= 0.2.2-rc.2 only exposes the nested uiSession.sessionStatus service to plugins that inject it (0.3.0-rc.4 enforces it) | vendored 的 `inject` 名单补上 `uiSession.sessionStatus`（根插件的 `inject` 同样补上；`package.json` 的 `dsh.client.inject` 补上 `@deepseek-ai/dsh-client-ui-session-status`）。缺这条时 DSH 0.3.0-rc.4 的 Cordis 在 `apply()` 读取 `ctx.uiSession.sessionStatus` 就抛错，`syncKinds` 从未启动，`sessions.kinds` 不返回，侧栏隐藏 CSS 为空，项目会话和纯项目工作区全部重新露出 |

这些改动不改变上游的行为语义：只是把「等待您处理」这块从「几乎恒为 0」接成「真的在等你的
东西」，并让空态说明它到底收了什么。

### 宿主半边补丁（`dist/index.js`）：已有会话/讨论串归入、项目间移动、移出

**为什么**：P0-3（缺口报告「已有会话/讨论串归入、移出、项目间移动」）。上游只有「设为项目」
（把已有会话提升为项目主对话），没有把普通会话归入项目当讨论串、讨论串换项目、讨论串移出项目的
API。上游数据模型里：`tables.projects[id].mainSessionId` 指向主对话；`tables.threads[sessionId]`
以会话 id 为键、`mainSessionId` 指向所属项目的主对话；普通会话在 `tables.threads` 里没有记录。

补丁（全部带 `/* [project-hub-move] */` 标记，共 9 处）新增：

| 位置 | 改动 |
|---|---|
| `openStore` | 新增 `store.removeThread(id)`，用于移出项目时删除 thread 记录（会话本身不删） |
| `api.ts` 输入 schema | 新增 `adoptInput { sessionId, projectId, title? }`、`moveInput { id, projectId }` |
| `apiHandlers` | 新增三个 RPC：`threads.adopt`（普通会话 → 目标项目的讨论串：写入完整 thread 记录，`status: "idle"`、`round: null`、`worktree: null`、`initiation: "user_asked"`、编号取目标项目最大编号 +1；拒绝主对话、已是讨论串、运行中、目标项目已归档）、`threads.move`（讨论串换项目：改 `mainSessionId` + 目标项目重新编号；拒绝主对话、同项目、运行/启动中、有未清理 worktree、目标已归档）、`threads.detach`（删除 thread 记录，会话回到普通会话；拒绝运行/启动中、有未清理 worktree；清掉主对话 inbox 里该讨论串的待投递 notes） |
| `apiHandlers` 辅助 | `assertThreadIdle` / `activeWorktree` / `nextThreadNumber` / `dropQueuedNotes`；每次成功写完后调 `projects.changed()`，让上游 `installPerAgent` 立即按新角色装卸 `thread_report` 等工具 |
| `apply` 的 RPC deps | 传入 `putThread` / `removeThread` / `mains` / `putMain` / `agentStatus` |
| `messages.ts` zh / en | 新增 move 相关错误文案（中英各一组） |

**边界 / 已知局限**：移动或归入只改项目归属（`mainSessionId`、编号、提示注入、工具角色、沙箱授权
随本插件刷新）；**不改会话已落盘的 cwd / 所属 DSH workspace**，所以一段从别的项目移来的会话仍
在原目录工作，直到用户切换目录。有未清理 worktree 的讨论串拒绝移动/移出（分支属于原仓库）。
项目主对话不能移动。移出后的会话没有「无项目讨论串」这一中间状态——它就是普通会话。

**DSH 0.3.0-rc.4 兼容（2026-12-21）**：`@deepseek-ai/dsh-commands` 从 0.2.3 起移除了 `./brand` 子路径（0.3.0-rc.4 的 `exports` 里没有它），vendored 0.2.0 顶部的 `import { CommandDefinitionId } from "@deepseek-ai/dsh-commands/brand"` 会让整个讨论串宿主半边在加载时失败。按上游 `@kyf-eng/dsh-threads@0.3.0` 的做法去掉该 import，`definitionId` 直接写 `packageName`（brand 只是类型标记：0.3.0-rc.4 包根导出的 `CommandDefinitionId` 运行时就是 `return id` 的恒等函数）。同时把本目录 `package.json` 的 `engines.dsh` 与 5 个 `@deepseek-ai/dsh-*` peerDependencies 上限从 `<0.3.0` 放宽到 `<0.4.0`，与本包根 `package.json` 一致；`dist/` 仍只有 `dist/index.js` 的上述改动与 `dist/client.js` 的侧栏补丁。

**校验**：`test/vendor-checks.mjs` 同时钉住 `dist/index.js` 的上游原始哈希（`738f2bd8…`）与
修补后哈希（`c33b0f72…`）、9 处 `[project-hub-move]` 标记、三个 RPC 名与 `removeThread`；
`test/vendor-rpc-checks.mjs` 用 stub 模块加载真实 `dist/index.js` 跑 adopt / move / detach
的回归（含拒绝路径与角色刷新）。

### 侧栏「项目」区块：两条 CSS + 一处落位（`dist/client.js` 的修改）

`sidebar-projects-flow-patch/patch.py`（本机补丁，不在本包里）里的两条字符串替换，原样套在
`dist/client.js` 的样式表上，两条都带 `/* [sidebar-flow] */` 标记：

| 位置 | 上游原文 | 修补后 |
|---|---|---|
| `.dsht-side` | `{flex:none;display:flex;flex-direction:column;min-height:0;max-height:42%;margin-bottom:4px}` | `{flex:none;display:flex;flex-direction:column;min-height:0;margin-bottom:4px}/* [sidebar-flow] */`（去掉 `max-height:42%`） |
| `.dsht-side-list` | `{display:flex;flex-direction:column;min-height:0;overflow-y:auto}` | `{display:flex;flex-direction:column;min-height:0;overflow:visible}/* [sidebar-flow] */` |

**为什么**：上游把「项目」区块整体限高 42%，列表再自带一个 `overflow-y:auto` 的内层滚动条。
DSH 侧栏的滚轮交接只接管「视口 + 工作区列表」（`sidebar/src/client/scroll-handoff.ts`），
不会把滚轮转给这块列表，于是项目一多，42% 以下的行既看不到、也滚不到，只能去拖那条很细的
内层滚动条。这是上游的功能缺陷（2026-11-30 用户原话：「这个可以放进我们的插件新版本吗？
因为这也是这个插件功能上的缺陷」）。两处一起改：区块按内容高度铺开，列表不再自滚，「项目」
行成为侧栏视口内容的一部分，滚轮滚视口就能滚到（与面板导航一致）。

**故意不动的部分**：移动端 `@media (pointer:coarse) and (max-height:520px)` 里的
`.dsht-side{...;max-height:120px}` 是抽屉布局，保持原样；`test/vendor-checks.mjs` 有断言
钉住它，防止有人连它一起改。

### 侧栏「项目」区块：落位（第三条 `[sidebar-flow]`）

**DSH 0.2.2-rc.3 把侧栏滚动区改成了一个 CSS 网格**：`grid-template-columns: 4px minmax(0, 1fr)
calc(var(--dsh-sidebar-inline-padding) - 2px)`，真正的子元素各自占位（面板列表在
`grid-area: 2/2`，「工作区」区在 `grid-area: 4/2`）。上游 0.2.0 用 `nav.after(element)` 把
「项目」区块插成面板 `<nav>` 的**裸兄弟节点** —— 在网格里它没有 `grid-area`，会被自动放进
**4px 那条前置轨道**，容器宽度塌到 ~11px，行内文字逐字竖排、溢出后直接盖在面板导航和会话
列表上。用户 2026-12-01 看到的「侧栏乱码」就是它（不是文案问题，是落位失败）。

所以内联副本里把这一句改成（带 `[sidebar-flow]` 标记）：

```js
const region = current.nav.parentElement && current.nav.parentElement.querySelector('[class*="regionArea"]');
if (region) region.prepend(element); else current.nav.after(element); /* [sidebar-flow] */
```

有「工作区」区（`[class*="regionArea"]`）就把区块**塞进它的最前面**：渲染在面板导航之下、
工作区列表之上，正好是「项目」该在的位置；没有（更老的 DSH）才回退到原来的 `nav.after()`。
这一段与用户机器上已打补丁的上游副本（`~/.dsh/profiles/desktop/node_modules/@kyf-eng/dsh-threads`）
逐字一致 —— **只有「用户装了上游」那条路验证过它，我们的内嵌副本之前漏了这一条**，停用上游后
立刻暴露。


**校验**：`test/vendor-checks.mjs` 同时钉住 `dist/client.js` 的**上游原始哈希**与**修补后
哈希**，并断言三条 `[sidebar-flow]` 标记都在、`max-height:42%` 与 `.dsht-side-list` 里的
`overflow-y:auto` 都已消失、区块落位的那两行在而「裸 `nav.after()`」那一行不在。只改文件
不改断言、或只改断言不改文件，都会红。

**怎么判断上游已经自己修了、该撤掉这个补丁**：

1. 拿到新 tag 的 `dist/client.js` 后，把新文件里的 `.dsht-side` / `.dsht-side-list` 两条规则
   与 `sidebar-projects-flow-patch/patch.py` 的 `OLD_SIDE` / `OLD_LIST` 对照：原文找不到（锚点
   moved）或出现多次（锚点 duplicated），就说明上游动了这两条规则，先别替换，看清楚再决定。
2. 直接看新上游文本：`.dsht-side` 若已不含 `max-height:42%`，且 `.dsht-side-list` 已是
   `overflow:visible`（或整块列表不再自滚），就是上游已修。
3. 确认后**撤掉**补丁：从新 tag 原样拷 `dist/client.js`，删掉 `test/vendor-checks.mjs` 里的
   修补后哈希与两条标记断言，更新 `VENDORED.md`（本节的表与哈希）与
   `THIRD_PARTY_NOTICES.md`。撤补丁前 `npm test` 会一直红，所以不会忘记。

## 重新同步到新版上游

```sh
git clone https://github.com/lanechenhku/dsh-threads /tmp/dsh-threads
cd /tmp/dsh-threads && git checkout <new-tag>
cp dist/index.js dist/client.js locale/*.json LICENSE README.md README.en.md CHANGELOG.md \
   cordis.patch.yml package.json icon.svg <本包>/vendor/dsh-threads/
```
客户端那半还要把新的 factory 体重新内联进 `src/client.js`（`npm run sync-client`，
见 package.json 的 scripts 与 README「开发者」一节），然后跑 `npm test`——内联段与
`vendor/dsh-threads/dist/client.js` 不一致时测试会直接失败。

**别漏了重放三条修补**：`cp` 会覆盖掉上面「侧栏项目区块」那节的两条 CSS 与一处落位，必须
重新套一遍（`sidebar-projects-flow-patch/patch.py` 的 `OLD_SIDE→NEW_SIDE` /
`OLD_LIST→NEW_LIST`，以及把 `current.nav.after(element);` 换成
`region.prepend(element)/nav.after(element)` 那段），并同步更新 `test/vendor-checks.mjs` 里
`dist/client.js` 的两个哈希、`VENDORED.md` 的哈希表与 `THIRD_PARTY_NOTICES.md` 的改动清单。
若上游已自行修复（`.dsht-side` 不再限高 42%、区块已经不再裸插在 `<nav>` 后面），按上一节第 3 步
撤掉对应补丁。

**宿主半边（`dist/index.js`）重同步时**：`cp` 同样会覆盖 `[project-hub-move]` 宿主补丁。按上一节
「宿主半边补丁」表重新加回 `removeThread`、`adoptInput`/`moveInput`、三个 RPC、辅助函数、
deps 与中英文案（9 处 `/* [project-hub-move] */` 标记），更新 `PATCHED_INDEX_SHA256` 与本节哈希表；
如果上游已自行提供会话归入/移动/移出，按实情撤掉对应部分并同步更新 `vendor-checks` 与
`vendor-rpc-checks`。`scripts/sync-client.mjs` 的 `PATCHES` 现在有 15 条（新增 13/14/15 号），
也需按上表说明更新哈希与测试。
