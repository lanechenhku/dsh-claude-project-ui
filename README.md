<div align="center">

# dsh-claude-project-ui

**Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。**

给 DeepSeek Harness（DSH）装上项目看板：项目、讨论串、任务、用量，一屏看完。

[![npm](https://img.shields.io/npm/v/dsh-claude-project-ui?color=cb3837&label=npm)](https://www.npmjs.com/package/dsh-claude-project-ui)
[![npm downloads](https://img.shields.io/npm/dt/dsh-claude-project-ui?label=downloads)](https://www.npmjs.com/package/dsh-claude-project-ui)
 [![DSH](https://img.shields.io/badge/DSH-%3E%3D0.2.1--rc.2%20%3C0.4.0-4b6bfb)](#安装)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![中文 / English](https://img.shields.io/badge/UI-中文%20%2F%20English-555)
[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/lanechenhku/dsh-claude-project-ui)

**简体中文** · [English](README.en.md)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

</div>

![项目看板：左侧项目列表，右侧当前项目卡、目标、文件夹与讨论串](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/board.png)

<sub>真实界面截图（演示数据）：左侧项目列表，中间是主对话，右侧是项目看板。</sub>

## 为什么用它

DSH 很能干活，但项目一多，「哪个讨论串在跑、哪个在等我、这项目花了多少 token」就散在各处。
这个插件在右侧栏加一个 **「项目看板」** 页签，把它们收拢成一页：

- 🗂 **项目看板，一屏三态**：当前项目置顶，目标、文件夹、讨论串、任务就在卡片里；其他项目按最近活动排在下面，点开才展开。
- 🧵 **讨论串开箱即用**：已内置 [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads)（MIT），**不用再装第二个包**。
- ✅ **回报自动变任务**：每个讨论串的 `thread_report` 汇总成看板任务；真的需要你拍板的，收进顶部「等待您处理」。
- 📊 **按讨论串看 token 用量**：未命中输入 / 输出 / 缓存读 / 缓存写四桶 + 占本项目的百分比，一眼看出谁最费。
- 🧹 **闲置自动收尾**：已完成的讨论串超过 N 天（默认 3，1–30 可调）没动静就自动移入「已解决」；来新消息自动退回。
- 📁 **一个项目，多个文件夹**：挂最多 8 个辅助目录（系统原生选择器），自动登记为会话的沙箱可写根。
- 🧠 **上下文自动注入**：项目目标、项目约定、项目自动记忆索引、看板快照和最近进展，每个新讨论串第一步就带上，不重复劳动。
- 🗂 **项目文件中心**：聚合主文件夹 / 辅助目录 / 知识库 / 讨论串产出，按文件名搜索、按名称或时间排序、置顶、点文件名复制相对路径；不暴露本机绝对路径。
- 🧠 **项目级自动记忆**：按项目隔离存在本插件数据目录 `memories/<projectId>/`（`MEMORY.md` 索引 + 分文件），代理用 `project_memory_write` / `project_memory_read` 读写，主对话与所有讨论串都带索引；项目设置「记忆」页可预览。
- 🔀 **已有会话 / 讨论串归入移出**：普通会话「…」菜单「移至项目…」归入为讨论串；讨论串面板头部「移至项目… / 移出项目」；主对话不可移动，运行中 / 带 worktree 的讨论串拒绝移动。
- 🌐 **中英双语、设置在面板里改**：跟随 DSH 语言实时切换，也可锁定一种。

## 安装

需要 DeepSeek Harness `>=0.2.1-rc.2 <0.4.0`（在 DSH 0.2.2 桌面版与 0.3.0-rc.4 桌面版上实测）。

- **桌面 App**：**设置 → 插件 → 市场**，搜 `dsh-claude-project-ui` 安装，然后**完全退出 DSH 再启动**。
- **`web` / `tui` / 自建 profile**：

  ```sh
  dsh plugin --profile web add dsh-claude-project-ui
  ```

装好后右侧栏会多出「项目看板」页签，会话头部也有「▤ 项目看板」按钮。离线手工安装、卸载与回滚见下方[安装细节](#安装细节)。

## 快速开始

```text
/hub status        我在哪个项目、多少知识 / 任务
/hub note 发布前必须跑 node test/harness.mjs
/hub add 发布清单 | 1) 跑测试 2) npm pack 3) gh release
/hub brief         粘进 thread_open.task 的项目简报
```

右侧栏「项目看板」里就能看到刚加的任务和讨论串状态；开新讨论串时，它第一步就带上项目说明、看板快照和最近进展。

![主对话开出讨论串，回报回到主对话，右侧是讨论串面板](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/threads.png)

<sub>在主对话里一句话开讨论串，它在后台干活，回报自动回到主对话和看板；⋮ 菜单可置顶、重命名、设置、归档。</sub>

![项目设置「通用」页：目标、目标生效与自动已解决天数](https://raw.githubusercontent.com/lanechenhku/dsh-claude-project-ui/main/docs/media/settings-auto-resolve.png)

<sub>项目设置：通用 / 记忆 / 环境 / 使用情况。「自动已解决」天数在这里调。</sub>

## 一个包，不用装两个

本包内含 `@kyf-eng/dsh-threads` 0.2.0（MIT，作者 fky）：讨论串、项目、任务、侧栏讨论串列表都在包里。

| 你的情况 | 谁提供讨论串 | 看板怎么表现 |
|---|---|---|
| 只装本插件（绝大多数人） | 本包内置的那份 | 正常，无提示 |
| 装了上游但没启用 | 本包内置的那份 | 正常，无提示 |
| 本插件 + 启用上游 | 两个都挂，存储域被一方占住 | 顶部提示「两个会冲突」+「停用它」按钮（由你点，绝不自动停用别人的插件） |
| 想用上游原版 | 上游 | 停用本插件即可 |

数据始终是同一份（`~/.dsh/storages/dsh_threads.json`），切换、停用、卸载都不丢项目与讨论串。

<details>
<summary><b>两个都启用时会怎样，以及为什么能塞进一个包</b></summary>

- **如果你之前装过上游**：两个同时启用会抢同一个 `dsh_threads` 存储域。本插件**不会**自动停用别人的插件，
  而是在看板顶部给一条提示「检测到官方 dsh-threads 也在运行，两个会冲突。停用它」，按钮由你点
  （走 DSH 的 `pluginManager.setBundleEnabled`），成功后提示「已停用，重启 DSH 生效」。
- **数据是同一份**：`~/.dsh/storages/dsh_threads.json`（`threads` / `projects` / `mains` / `proposals`）。
  停用或卸载上游不会丢项目与讨论串；两档之间切换读到的都是这批数据。
- **真的被抢到存储域**（例如上游先打开）：面板**不白屏**，数据区显示「线程数据被另一个 dsh-threads 占用」，
  旁边就是同一个「停用它」按钮。宿主的日志里有一行可读原因。
- **上游装了但没在 `dsh.profile.bundles` 里**（= 没启用）：用内置这份，看板不提示、不弹窗。

**为什么能塞进一个包**：DSH 一个包只能有一个 client 入口（`exports["./client"]`），所以上游的浏览器半边
被内联进本包唯一的 bundle，宿主半边由我们在自己的插件作用域里挂载。技术原因与文件:行证据见
[`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md)。

</details>

## 与上游 `@kyf-eng/dsh-threads` 的对比

**本包内置了上游，两者不是二选一。** 左边是上游 0.2.0（原版）的行为，右边是本包 0.6.0（内置的那份 + 本插件）。
右边每一条都是在上游之上加或改的；能力本身就是上游的，右边写明是同一套。

| 能力 | 上游 `@kyf-eng/dsh-threads` 0.2.0 | 本包 `dsh-claude-project-ui` 0.6.0 |
|---|---|---|
| 项目看板页签 | —（右侧只有「讨论串」面板） | ✅ 侧栏「项目看板」一屏铺开：当前项目卡、目标、文件夹、讨论串、任务、其他项目；与 `/hub board`、`board_list` 同一份数据 |
| 侧栏排序 | 置顶在前，其余按最近活动倒序；置顶也参与重排，时间相同返回 0（靠输入顺序） | 置顶保持宿主下发的相对顺序，其余按最近活动倒序，平局用标题→id 兜底（与看板 `activity` 同口径） |
| 折叠规则 | 8 个 +「展开其余 N 个」，整块可收起，状态记在浏览器本地；但「项目」区块整体限高 42%、列表内层自滚，侧栏滚轮不转发给它——项目一多，42% 以下既看不到也滚不到 | 同一套 8 个 + 展开 / 收起；去掉 42% 限高、列表改 `overflow:visible`，整块随侧栏滚动；0.2.2 的侧栏网格里落进 `regionArea`（不再塌进 4px 轨道） |
| 项目设置页签 | 通用 / 记忆 / 使用情况（3 个） | 通用 / 记忆 / 环境 / 使用情况（4 个；「环境」放主文件夹与辅助目录，是本包补的） |
| 自动记忆接入 | — | 保留 `dsh-auto-memory` 探测（未装「安装」/ 未启用「启用」/ 已装「打开记忆」）；**另加按 projectId 隔离的项目级自动记忆**（`memories/<projectId>/MEMORY.md` + 分文件，`project_memory_write/read`，主对话与讨论串注入索引，记忆页预览）——`dsh-auto-memory` 的项目作用域按会话 cwd，不是按项目 id |
| 项目文件中心 | — | 只读聚合主文件夹 / 辅助目录 / 上游 extraFolders / 知识库 / 讨论串回报产出；搜索、按名称或时间排序、置顶持久化、复制相对路径；不跟随符号链接、深度 4 / 条目 500 上限、跳过噪声目录、不读内容 |
| 已有会话 / 讨论串归入移出 | 只有「设为项目」（把会话提升为项目主对话）；无归入为讨论串、换项目、移出 | 会话「…」菜单「移至项目…」（普通会话 → 讨论串）；讨论串面板头部「移至项目… / 移出项目」；RPC `threads.adopt / threads.move / threads.detach` |
| 使用情况统计 | 会话表：输入 / 输出两列 + 总计 | 同一张表之上再补「按讨论串」面板：未命中输入 / 输出 / 缓存读 / 缓存写 + 占本项目全部讨论串的百分比；冷会话后台补算，读不到写 `—` |
| 自动已解决 | — | 最后活动超过 N 天（默认 3，1–30 可调）且最后一次回报是 `done` → 移入已解决并标「自动」；运行 / 待决策 / 受阻 / 已解决一律不动，新消息自动退回 |
| 目标注入范围 | 只进主对话的系统提示 | 主对话仍由上游注入；本包只补讨论串那一段，一个 prompt 里只有一份目标 |
| 与上游同开时的行为 | 无感知：两个包都申请 `dsh_threads` 存储域，谁先打开谁占，另一个读不到 | 看板顶部提示「检测到官方 dsh-threads 也在运行」+「停用它」（走 `setBundleEnabled`）；被占域也不白屏，给同一个按钮；绝不自动停用别人的插件 |
| 安装方式 | 自己装 `@kyf-eng/dsh-threads`（npm 0.2.0 / fork tag `v0.2.0-baseline`） | 一个包：内置 0.2.0（MIT，钉 `469f32c`，15 处内联补丁 + 3 处侧栏修补 + 宿主补丁 `[project-hub-move]` 9 处标记 + 1 处 DSH 0.3.0 命令 identity 兼容），不用另装 |

## 功能详解

按界面分区，点开看细节。

<details>
<summary><b>侧栏：项目列表</b></summary>

- **排序**：置顶的项目在前（保持宿主下发的相对顺序），其余按**最近活跃**倒序（项目与其讨论串的 `updatedAt` 取最大），时间相同或缺失时用标题兜底。
- **折叠**：≤ 8 个项目全显示；> 8 个时只显示前 8 个 + 「展开其余 N 个」（展开后变成「收起」），折叠状态记在浏览器本地。
- **整块收起**：标题旁的箭头可以收起整个「项目」区块，收起状态也记住。
- **行内状态**：每个项目左侧一枚状态图标——有讨论串在等你 / 讨论串运行中 / 主对话运行中 / 项目自己的图标（同一套**单色** id，不用 emoji）。
- 讨论串与项目由内置的 dsh-threads 渲染，本插件只补排序（见[致谢](#致谢--credits)里的第 12 处补丁）。

</details>

<details>
<summary><b>项目看板页签</b></summary>

右侧栏的「项目看板」页签（会话头部还有「▤ 项目看板」按钮一键打开）。

- **当前项目卡**：左侧 3px 强调条 + 项目名 + monospace 路径，一行摘要 `18 个讨论串 · 21 个任务 · 最近活动 刚刚`，右上「更换…」与展开箭头。
- **项目目标**：多行「你想做些什么？」字段，保存后写进项目记录（就是 `context_brief` 里「目标：」那份，不另存），并立刻重建注入文本；⌘/Ctrl+Enter 也能保存。
- **`文件夹 · N 个`**：点开共用的文件夹弹窗（主文件夹切换 + 辅助文件夹增删）。
- **名称 / 图标**：改的是 dsh-threads 自己的项目记录；图标用它的单色图标集，没选过时按项目稳定散列挑一个（每次都一样）。
- **使用情况**（折叠）：总计 + 四桶 + 按讨论串占比，见下节。
- **文件**（折叠）：项目文件中心——名称 / 时间 / 大小 / 来源徽标，文件名搜索、按名称/时间排序、置顶，点文件名复制相对路径（见「项目文件中心」一节）。
- **归档**：走 dsh-threads 自己的 `projects.archive`，要点两下确认，不改它的存储文件。
- **辅助文件夹（N）**折叠区：列出已挂载目录与它们的沙箱授权状态。
- **讨论串（N）与 任务（N）**：讨论串行 = 状态点 + `#编号` + 标题 + 右侧状态词；任务行 = 状态 pill + 任务号 + 主题 + 「+」（复制任务号，`/hub done <id>` 用）。
- **「其他项目 · N」**：2px 分隔 + 吸顶标题，其余项目按最近活动倒序，每行一张紧凑卡片（名称 + 讨论串/任务数 + 最近活动），点开才展开。
- **⚙ 看板设置**：语言（跟随应用 / 中文 / English）、是否显示已解决 / 已归档、自动汇总回报、其他项目卡默认折叠 / 展开、排序、项目文件夹管理——改完立即生效并持久化到本插件自己的 `settings.json`。
- **出错不白屏**：面板渲染抛错时显示「项目看板渲染失败」+ 错误文本 + 复制 / 重试，并说明宿主接口是好的。
- 面板数据来自宿主只读接口 `POST /project-hub/board`；`tui` / headless 没有侧栏，退化成 `/hub board` 命令与 `board_list` 工具。

</details>

<details>
<summary><b>项目设置：通用 / 记忆 / 环境 / 使用情况</b></summary>

讨论串行右上「⋮ → 设置」打开的是 dsh-threads 原装的项目设置面板，页签是**四个**（「环境」是本插件补的）：

- **通用**：名称 / 图标、目标、项目说明（上游原装控件），以及本插件加的**自动已解决**（见下节）与一行**目标生效状态**——如实写明主对话的目标由 dsh-threads 注入、讨论串那几份由本插件补。
- **记忆**：上游的项目指令之后是**项目约定**（每条可删，底部输入框 +「添加」；一条都没有时给三条示例，点一下填进输入框），接着是**项目自动记忆**文件列表（名称 / 描述 / 更新日期 / 大小，点「预览」展开原文），再下面是全局 **dsh-auto-memory** 入口块（见下条）。
- **环境**：放主文件夹路径块（从「通用」移过来，含「⚙ 更多文件夹⋯」按钮）与**辅助目录**列表（带「管理文件夹…」）；列在这里的辅助目录会登记为每个会话的**沙箱可写根**，主文件夹决定新会话的工作目录。
- **使用情况**：上游的用量表页尾追加本插件的**按讨论串用量**面板（见下节）。
- 注入方式：原生对话框不暴露「打开的是哪个项目、现在在哪一页」，内嵌那份加了两个 data 属性作锚点，注入器据此把三块内容放进对应页签——不依赖看板的当前会话，也不替换任何上游控件。
- **⋮ 菜单**：置顶 / 取消置顶、通知、**重命名**（带单色铅笔图标，打开原装面板并把光标放进它自己的名称输入框）、设置、归档 / 取消归档、删除。

</details>

<details>
<summary><b>记忆页：项目约定 + 自动记忆</b></summary>

- **项目约定**：和 `kb_add`、`/hub add <标题> | <正文>` 写的是**同一份**（`knowledge.json`），所以模型工具加的也会出现在这里；保存后主对话和每个讨论串的注入立刻刷新。看板里还有一条同一入口的轻量行（「还没有项目约定 — 写一条…」/「项目约定 · N 条 — 点开编辑」），主入口在项目看板。
- **自动记忆**：探测 `dsh-auto-memory` 装没装、启没启用，三种状态分别给「安装」/「启用」/「打开记忆」按钮（走 DSH 的插件通道与 `layout.selectPanel`；打不开就改显路径「左侧导航 → 记忆」）。
- 如实写明它**没有独立的 DSH 设置项**：开关、条数上限、导入导出都在那个面板自己的「设置」页签里；五段用法说明默认折叠。本插件只做入口，不实现全局记忆。
- **项目自动记忆（0.6.0 新增，本插件实现）**：见下一节；与 dsh-auto-memory 的按 cwd 作用域相互独立。

</details>

<details>
<summary><b>项目文件中心</b></summary>

- **数据源**：项目主文件夹、本插件挂载的辅助目录（`folders.json`）、上游 `extraFolders`、知识库 `knowledge.json` 的文档条目、讨论串回报 `lastReport.changedFiles` 里提到的产出（只读，"能拿到多少算多少"，不解析自由文本）。
- **每条**：相对路径、文件名、是否目录、大小、mtime、来源徽标（主文件夹 / 辅助目录 / 上游辅助目录 / 知识库 / 产出）；**不下发 /Users 绝对路径**，知识库条目用 `knowledge/<id>`、产出路径会归一到挂载根相对路径或仅文件名。
- **安全边界**：只遍历已挂载根；**不跟随符号链接**（指向外部的链接直接跳过）；跳过 `node_modules/.git/.svn/.hg/.DS_Store/Thumbs.db/__pycache__/.cache/.venv/venv/.next/.turbo`；深度 `filesMaxDepth` 默认 4、总条目 `filesMaxEntries` 默认 500（超限 `truncated: true`）；不读文件内容。
- **界面**：右侧「项目看板」当前项目卡的「文件」折叠区：显示总文件数 / 目录数 / 总大小，文件名搜索，按名称 / 时间排序，☆/★ 置顶（每项目存 `projects/<id>/files.json`），点文件名复制相对路径（剪贴板不可用时显示路径）；没有宿主打开文件 API，所以不假装能打开。
- **接口**：`POST /project-hub/files`（`list` / `pin` / `unpin`，写操作要求 `x-project-hub: 1`）。

</details>

<details>
<summary><b>项目级自动记忆</b></summary>

- **为什么不是直接用 dsh-auto-memory**：只读核对了 desktop profile 的 `dsh-auto-memory@1.13.0`：它的「项目」记忆按会话 cwd 的 `projectKey(cwd)` 分目录（`$DSH_HOME/memory/<projectKey>/`），一个 dsh-threads 项目挂多个目录 / 用 worktree 时会分散，不能按项目 id 隔离。本插件因此提供按 projectId 隔离的项目记忆，并保留 dsh-auto-memory 的全部入口。
- **存储**：`<dataDir>/memories/<sanitized projectId>/MEMORY.md`（索引，每次写入自动重建）+ 每个记忆一个 `<name>.md`（frontmatter `name / description / updated` + Markdown 正文）。单文件 ≤ 40000 字、默认 ≤ 50 个文件；名称拒绝路径分隔符 / `..` / 保留名 `MEMORY`；原子写入。
- **给代理**：`project_memory_write`（name / description? / text，同名更新并自动更新索引）、`project_memory_read`（给 name 读全文，省略列出本项目记忆）；`/hub memory`、`/hub memory read <名称>`、`/hub memory write <名称> | <描述> | <正文>`。
- **注入**：主对话与每个讨论串都会收到 `MEMORY.md` 索引（预算 `memoryContextMaxChars` 默认 900），提示里写明读/写工具名；`context_brief` 也带上索引。
- **记忆页**：项目设置「记忆」页列出本项目记忆文件（名称、描述、更新日期、大小），点「预览」读全文；原有项目约定编辑与 dsh-auto-memory 入口不变。没有照搬 Claude 的「初始目标」字段。
- **局限**：上游 `thread_report` / 会话结束没有可挂的 hook，所以本版**不会**在会话结束时自动从对话里提炼记忆——自动的是索引维护与注入；写入要由模型调用工具或 `/hub memory write` 完成。

</details>

<details>
<summary><b>已有会话 / 讨论串归入、移出、项目间移动</b></summary>

- **普通会话 → 讨论串**：会话「…」菜单里新增「移至项目…」，选择目标项目后走 `threads.adopt`：在 `tables.threads[sessionId]` 写入完整讨论串记录（`status: idle`、`round: null`、`worktree: null`、编号 = 目标项目最大编号 + 1），上游随即给它装上讨论串工具（`thread_report` 等），侧栏把它按讨论串隐藏。
- **讨论串换项目**：打开讨论串后的面板头部（上游讨论串列表行没有行内 ⋮ 菜单）新增「移至项目…」，走 `threads.move`：改 `mainSessionId`、目标项目重新编号。
- **移出项目**：讨论串面板头部「移出项目」走 `threads.detach`：删除 thread 记录，会话回到普通会话列表（不再带讨论串工具），同时清掉主对话 inbox 里该讨论串的待投递 notes。
- **拒绝规则**：项目主对话不可移动/归入；已经是讨论串的会话不能再次归入；运行 / 启动中、带未清理 worktree 的讨论串不能移动/移出；目标项目已归档拒绝。每次成功后调 `projects.changed()` 刷新工具安装，本包刷新看板 / 注入 / 上游讨论串列表。
- **局限**：移动/归入只改项目归属（角色、提示注入、工具、沙箱授权、看板分组），不改会话已落盘的 cwd / DSH workspace；有 worktree 的讨论串拒绝移动（分支属于原仓库）；上游没有「无主讨论串」记录，移出后就是普通会话。

</details>

<details>
<summary><b>使用情况</b></summary>

- **四桶**：未命中输入 / 输出 / 缓存读 / 缓存写（来自 DSH 的 `tokenUsage` 投影，每个会话四桶累计）。
- **占比**：分母是**本项目全部讨论串之和**（不含主对话），每行显示「输出 · token · 占比」；数字过万用「万 / 亿」，悬停看精确值。
- **冷会话不阻塞**：读不到用量的讨论串先显示 `—`，宿主在后台通过 DSH 的会话查询补算，结果缓存到本项目的 `usage.json`；第二次打开直接有值，面板补算期间照常可用。
- 给不出数字就写 `—`（例如宿主没有用量投影），不编 0。

</details>

<details>
<summary><b>讨论串状态与自动已解决</b></summary>

- **看板顶部的「等待您处理」**：把真的在等你的东西收在同一组——待批准的请求、`needs_decision` 的讨论串回报、以及看板上状态为 `waiting` 的任务（含手动任务）。空态会说明它只收什么，不拿无关项凑数。
- **状态词**：等待您处理 / 运行中 / 空闲 / 已解决；行内细分为进行中、启动中、空闲、受阻、待决策、失败、已停止、已解决。
- **讨论串被明确要求**：需要用户拍板或补信息才能继续时，`thread_report` 的 `status` 用 `needs_decision`；做完且不需要用户做事就保持 `done`（这句随看板快照注入每个讨论串）。
- **自动已解决**：最后一次活动超过 N 天（默认 **3**，设置里 **1–30** 可调）且最后一次回报是「完成」的线程自动移入已解决，行上标「自动」；正在运行、待决策、受阻、已解决的**一律不动**；收到新消息自动退回空闲，不需要再点一次。
- **「设置」里的自动已解决**还带一行统计：「已自动解决 N 条（超过 M 天无活动的已完成线程）」。

</details>

<details>
<summary><b>上下文注入</b></summary>

- **项目目标**：上游把目标注入主对话；本插件**只补讨论串那一段**（主对话返回空），所以一个角色的 prompt 里**只有一段目标**，不重复。
- **项目约定**：注入主对话和**每个**讨论串。
- **看板快照 + 最近进展**：每个讨论串第一步就带上（含其它讨论串的回报），避免重复劳动。
- **知识库索引**：最多 `kbIndexMaxDocs`（默认 3）条 + 一条溢出提示，长文档交给 `kb_search`。
- **项目记忆索引**：`project-hub/memory` section，主对话与每个讨论串都收到本项目 `MEMORY.md`（预算 `memoryContextMaxChars` 默认 900；为空时不占字符），并写明 `project_memory_read` / `project_memory_write` 工具名。
- **挂载目录**：每个项目会话都拿到辅助文件夹的绝对路径与沙箱语义。
- 注入按字符截断（每段默认 700–900 字），每 10 秒与 agent 状态变化时重建快照。

</details>

<details>
<summary><b>辅助文件夹与主文件夹</b></summary>

- **辅助文件夹**：一个项目最多挂 8 个（可配），存本插件自己的 `projects/<id>/folders.json`；路径落盘前 `realpath` 归一化，非目录 / 读不到 / 符号链接拼写一律拒绝。
- **沙箱**：宿主对项目里每个存活会话登记 `registerWritableRoot`，`workspace-write` 下核心文件工具与 bash 都能写；`read-only` 不授予写权限；重启 / resume 后由 10 秒刷新循环重新登记。
- **`kb_add` 的 `path`** 只接受主文件夹与已挂载目录里的文件，其它路径报错并列出当前可用挂载。
- **切换主文件夹**：两处记录一起改（`dsh_threads.json` 的项目 `folder` + `workspace.json` 的 `workspaces[].path`），缺一不写；写前各留一份 `*.bak-mainfolder-<时间戳>`；写后读回校验，不一致或中途抛错就回滚两处记录，并把原因（含备份路径）显示在面板上。
- **拒绝的目录**：`/`、`/Applications`、`/System`、`/Library`、`/usr` 等系统目录，用户主目录本身、`~/.dsh`（含子目录）、`~/.ssh`、本插件自己的数据目录，以及已被另一个 DSH workspace 占用的目录。
- **生效边界（实话）**：DSH 把 workspace 记录缓存在进程内存里——**新会话和新讨论串要等 DSH 重启之后才用新文件夹；当前这个对话在重启前仍留在原目录**。面板与 `/hub folder` 的文案都按这个语义写，不说「立即生效」。
- **三个入口、同一条写入路径**：看板卡「更换…」+「辅助文件夹」、设置页逐项目一行的「项目文件夹管理」、dsh-threads 文件夹卡片里注入的「⚙ 更多文件夹⋯」——都打开同一个弹窗、走同一个 writer。设置页刻意**没有「批量改全部」**。
- **弹窗细节**：portal 到 `document.body`（不会被面板或上游 Modal 压住）、锁 body 滚动、Esc / 点遮罩关闭、成功只提示「已保存」两秒；「浏览…」走系统原生选择器（Electron `dialog.showOpenDialog` / 宿主 `pickDirectory()`），选中只填入输入框，仍要按「添加」；没有选择器时按钮不渲染，手输路径照旧。

</details>

<details>
<summary><b>知识库、任务与命令</b></summary>

| 工具 | 作用 |
|---|---|
| `kb_add` / `kb_list` / `kb_search` / `kb_get` / `kb_remove` | 项目知识库：加（同标题=替换）/ 列 / 中英混合检索 / 分页读 / 删。上限每项目 200 篇 / 400 万字 / 单篇 40 万字（可配） |
| `board_add` / `board_update` | 手动任务增 / 改（`b-<n>`，状态 pending / doing / blocked / done / waiting） |
| `board_list` | 合并视图：讨论串实时状态 + 手动任务，`all=true` 看已解决 / 已归档 |
| `hub_note` | 记一条项目级上下文（决策、约束），所有会话可见 |
| `context_brief` | 拼一份项目简报（含项目记忆索引），粘进 `thread_open.task` |
| `project_memory_write` | 写 / 更新一条项目级自动记忆（name / description? / text），同名更新，自动重建 `MEMORY.md` 索引 |
| `project_memory_read` | 读一条项目记忆全文，或省略 name 列出本项目所有记忆 |

```text
/hub status                  我在哪个项目、多少知识 / 任务
/hub board [--all]           看板（默认隐藏已解决 / 已归档）
/hub task <标题>              加一条手动任务
/hub done <b-N>              把任务标记为完成
/hub rm <b-N>                删除任务
/hub doctor                  自检：数据目录、讨论串存储、注入预算、挂载数
/hub kb [关键词]              知识库列表或检索
/hub memory                  列出项目自动记忆（read <名称> / write <名称> | <描述> | <正文>）
/hub brief                   项目简报
/hub note <文本>              记一条项目级上下文
/hub folders [add|rm <路径>]  辅助文件夹：列出 / 挂载 / 移除
/hub folder [<路径>]         看 / 切换项目主文件夹（重启后新会话才用新目录）
/hub add <标题> | <正文>      加一篇知识库文档
```

一次粘多行也可以：每条以 `/hub` 开头就逐行执行、逐条汇报；行尾的 `→ 说明` 当注释丢掉。

</details>

<details>
<summary><b>双语</b></summary>

- 面板、弹窗、设置页、注入按钮的文案都在 `src/client.js` 的 `MESSAGES.zh` / `MESSAGES.en` 两张表里，测试会校验两侧 key 一致、没有空文案、没有「表里有但没地方用」的 key。
- 语言来自 DSH 的 locale 服务：`ctx.locale.getLocale()` 读、`ctx.on("locale/change")` 跟随、`ctx.locale.register` 登记字典；切换后**当下重渲染**，不用刷新。也可在看板 ⚙ 里锁定中文或 English（手动选择优先，括号里显示当前应用语言）。
- 缺 key 的回退顺序：当前语言 → 英文 → 中文 → key 本身，所以漏翻译只会退回英文，不会露出 `board.section.others` 这种原始 key。

</details>

<details>
<summary><b>已修复的侧栏问题</b></summary>

内嵌那份 dsh-threads 修了上游的两个真实缺陷：

- **「项目」区块不再被 42% 截断**：上游把整块限高 `42%`，列表还自带内层 `overflow-y:auto`，而 DSH 侧栏的滚轮交接不转发给它——项目一多，42% 以下既看不到也滚不到。现在去掉限高、列表改 `overflow:visible`，随整列一起滚。
- **区块落位**：DSH 0.2.2 的侧栏滚动区是 CSS 网格，上游把区块插成面板 `<nav>` 的裸兄弟，会被放进 4px 前置轨道、塌成竖排文字盖住导航（就是「侧栏乱码」的成因）。现在优先塞进 `regionArea` 的最前面，取不到才回退到原来的位置。
- 移动端抽屉的 `max-height:120px` **故意不动**；三条修改都带 `/* [sidebar-flow] */` 标记，`npm test` 同时钉住上游原始哈希与修补后哈希。

</details>

<details>
<summary><b>兼容与冲突处理</b></summary>

- **运行环境**：DeepSeek Harness `>=0.2.1-rc.2 <0.4.0`；在 DSH 0.2.2 桌面版与 0.3.0-rc.4 桌面版上实测（0.3.0-rc.4 上确认了插件加载、内置讨论串宿主半边挂载与侧栏「项目」区恢复）。Web GUI（`desktop` / `web`）有侧栏，`tui` / headless 没有。
- **DSH 0.3.0-rc.4 兼容**：`@deepseek-ai/dsh-commands` 已移除 `./brand` 子路径；本插件与内置的讨论串宿主半边都不再依赖它（`definitionId` 直接用字符串，与 0.3.0-rc.4 包根导出的 `CommandDefinitionId` 运行时等价），`engines.dsh` 与 5 个可选 DSH peerDependencies 的上限放宽到 `<0.4.0`。`@deepseek-ai/schemastery`（`>=3.18.5 <4`，0.3.0-rc.4 自带 3.20.1）与 `zod`（`^4.4.3`，自带 4.6.6）范围不变。
- **内置的那份**：`@kyf-eng/dsh-threads@0.2.0`，来自 fork tag `v0.2.0-baseline` = 上游 release commit `469f32c`（逐字节核对，方法见 [`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)）。
- **装了别的版本**：看板上方出现一行提示「已安装的 dsh-threads 是 X；本插件只在 0.2.0 上验证过，行为可能不同」——只提示，不拦着用；读不到版本就什么都不说（不猜）。
- **不追上游**：上游以后发新版，本插件不会自动适配；要换版本按 [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md) 的「重新同步」重放 15 处内联补丁、3 条侧栏修补与 `dist/index.js` 的宿主补丁（`[project-hub-move]` 9 处标记 + 1 处 DSH 0.3.0-rc.4 命令 identity 兼容；`test/vendor-checks.mjs` 钉住原始/修补后哈希，`test/vendor-rpc-checks.mjs` 跑 RPC 回归）。
- **一键装上游**：只是**兜底**，默认不出现。只有「profile 清单里选了上游、但它实际没加载」（行被禁用 / 装坏）时，面板才提示并给按钮——DSH 自己跑 pnpm、写 `bundles`、失败回滚。正常用的人见不到它。

</details>

## 隐私与数据

- **会读**：`~/.dsh/storages/dsh_threads.json`（项目 / 讨论串 / 任务与回报的元数据）、运行中 profile 的
  `package.json` 与 cordis 配置（判断上游装没装、启没启用、按钮要不要露）、DSH 的用量投影（每个会话的 token 四桶），
  以及你**显式挂载**的工作区目录。
- **不会做**：没有任何外联、遥测或上报。内嵌的 dsh-threads 0.2.0 已逐行审计：**零**个 http 请求；唯一的 `fetch`
  是同源 `api/dsh-threads`；唯一的子进程是 `execFile('git')`（rev-parse / cat-file / worktree / branch）。
- **数据在哪**：全是本机文件，不上传；沙箱授权由 DSH 决定，插件不自行扩权（辅助文件夹只在 `workspace-write` 下拿可写根）。
- **一个诚实的边界**：`dsh_threads.json` 是**全局**的、不随 profile 隔离，所以本机所有项目的名称 / 路径 / 讨论串标题
  在这个插件进程里都可见（看板本来就要把它们铺出来）。介意就用不同的 `DSH_HOME` 分开跑。

## 安装细节

需要 DeepSeek Harness `>=0.2.1-rc.2 <0.4.0`（含 0.3.0-rc.4）。

### 桌面 App（`desktop` profile）

**不要**用 `dsh plugin --profile desktop ...`：`desktop` profile 由 Electron 独占，命令行会被无条件拒绝
（`profile "desktop" is managed exclusively by the Electron application`），和 App 有没有在运行无关。

两条可用路径：

1. **设置 → 插件 → 市场**，搜索 `dsh-claude-project-ui` 安装，然后完全退出 DSH 再启动。
2. **手工安装**（离线或私发 tarball 时）：

```sh
# 解到 profile 的 node_modules
mkdir -p ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui
tar xzf dsh-claude-project-ui-0.6.0.tgz -C /tmp/pkg
cp -R /tmp/pkg/package/. ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui/
```

然后编辑 `~/.dsh/profiles/desktop/package.json`：`dependencies` 里加 `"dsh-claude-project-ui": "^0.6.0"`，
`dsh.profile.bundles` 数组里追加 `"dsh-claude-project-ui"`，最后完全退出 DSH（⌘Q）再启动。

> 只加依赖、不加 `dsh.profile.bundles` 不会加载——DSH 只从 bundles 层挂载插件。

### 其他 profile（`web` / `tui` / 自建）

这些 profile 由 CLI 启动，可以正常用插件管理器：

```sh
dsh plugin --profile web add dsh-claude-project-ui
```

### 卸载与回滚

- **卸载**：桌面 App 从 `dependencies` 与 `dsh.profile.bundles` 里删掉，再删
  `~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui`，重启；其他 profile 用
  `dsh plugin --profile web remove dsh-claude-project-ui`。
- **数据不删**：项目数据在 `~/.dsh/project-hub/`，项目 / 讨论串在 `~/.dsh/storages/dsh_threads.json`；
  卸载不会删。要彻底清掉就自己删这两个位置。
- **回滚到上一版**：把 profile 里的版本改回 `0.4.4`（或 `npm i <路径>/dsh-claude-project-ui-0.4.4.tgz`）重启即可；
  0.5.x 只往存储里加字段，回滚不丢项目 / 讨论串。**但 0.4.4 没有内置上游**，回滚后讨论串能力回到「可选前置」，
  需要另装 `@kyf-eng/dsh-threads`（钉版命令见 CHANGELOG 的 0.5.0 段）。
- **不想用内置那份**：停用本插件、启用上游即可，数据同一份。

## 参考

配置项、数据位置、已知限制与开发说明。

<details>
<summary><b>配置</b></summary>

在 profile 的 `cordis.patch.yml` 里覆盖：

```yaml
- id: dsh-claude-project-ui
  name: "dsh-claude-project-ui"
  config:
    dataDir: ""                      # 默认 ~/.dsh/project-hub
    threadsStorage: ""               # 默认 ~/.dsh/storages/dsh_threads.json
    threadsProfilesDir: ""           # 默认 ~/.dsh/profiles：读「装的是哪个 dsh-threads 版本」用，只读
    workspaceStorage: ""             # 默认与 threadsStorage 同目录的 workspace.json（切换主文件夹时写）
    knowledgeIndexMaxChars: 280
    kbIndexMaxDocs: 3
    boardContextMaxChars: 700
    digestContextMaxChars: 700
    maxExtraFolders: 8
    foldersContextMaxChars: 600
    briefMaxChars: 4000
    maxNotes: 200
    maxDocs: 200
    maxKnowledgeChars: 4000000
    hideResolvedThreads: true        # 看板与注入里隐藏已解决 / 已归档的讨论串
    autoConvergeReports: true        # 把讨论串回报自动汇总成看板任务（幂等）
```

| 字段 | 默认值 | 影响 |
|---|---|---|
| `dataDir` | `~/.dsh/project-hub` | 知识库 / 任务 / 笔记的根目录；换掉就是另一套项目数据 |
| `threadsStorage` | `~/.dsh/storages/dsh_threads.json` | 只读；识别「哪些会话属于哪个项目」，格式变了静默降级为不注入。切换主文件夹时这一处也会被写 |
| `threadsProfilesDir` | `~/.dsh/profiles` | 只读；据此读出「本 profile 装的是哪个 dsh-threads 版本」，只用于版本不符的提示 |
| `workspaceStorage` | 与 `threadsStorage` 同目录的 `workspace.json` | 只在切换主文件夹时写：新会话的目录来自 `workspaces[].path`；指错会让切换失败并回滚 |
| `knowledgeIndexMaxChars` | `280` | 注入的知识库索引字符上限 |
| `kbIndexMaxDocs` | `3` | 索引里最多列几篇文档，其余交给 `kb_search` |
| `boardContextMaxChars` | `700` | 注入的看板快照字符上限 |
| `digestContextMaxChars` | `700` | 注入的「最近进展」字符上限 |
| `maxExtraFolders` | `8` | 一个项目最多挂几个辅助文件夹 |
| `foldersContextMaxChars` | `600` | 注入的挂载目录列表字符上限 |
| `briefMaxChars` | `4000` | `context_brief` / `/hub brief` 的单次输出上限 |
| `maxNotes` | `200` | 每个项目保留多少条 `hub_note` 进展笔记 |
| `maxDocs` | `200` | 每个项目允许的知识库文档数 |
| `maxKnowledgeChars` | `4000000` | 每个项目知识库总字符数上限 |
| `hideResolvedThreads` | `true` | **初始值**：⚙ 里「显示已解决 / 已归档的讨论串」；设置文件一旦存在以它为准 |
| `autoConvergeReports` | `true` | **初始值**：⚙ 里「自动把讨论串回报汇总成任务」 |

</details>

<details>
<summary><b>数据</b></summary>

```
~/.dsh/project-hub/settings.json          看板设置（语言 / 隐藏 / 汇总 / 卡片 / 排序 / 自动已解决天数）
~/.dsh/project-hub/projects/<projectId>/
  knowledge.json   知识库文档（项目约定也在里面）
  board.json       手动任务
  notes.json       项目上下文笔记
  folders.json     辅助文件夹挂载
  usage.json       按讨论串的用量快照（后台补算的结果）
```

全部是普通 JSON，原子写入（临时文件 + rename），可以手工备份或编辑。

切换主文件夹不改这里，而是改 `~/.dsh/storages/dsh_threads.json` 与 `~/.dsh/storages/workspace.json`
（写前各留一份 `*.bak-mainfolder-<时间戳>`）。

</details>

<details>
<summary><b>已知限制</b></summary>

- 只读识别 dsh-threads 的存储文件；它的存储格式若改变，项目识别会失效（静默降级为「不注入」，不报错）。
- 内置的那份是**钉版**：不追上游新版；上游发新版要先重放补丁（见 VENDORED.md）。
- 知识库是**词法检索**（CJK 二元组 + 英文词 + 词频归一化），没有向量检索，也没有 LLM 摘要；文档标题和关键词要自己写清楚。
- 摘要不是模型生成的：自动部分来自 dsh-threads 的 `lastReport`，手动部分来自 `hub_note`。
- 注入内容按字符截断（每段默认 700–900 字），不是按 token 精确计量。
- 面板除**文件夹增删 / 切换**、**约定编辑**、**目标编辑**、**改名 / 图标 / 归档**外是只读的：建 / 改 / 删任务用 `board_add` / `board_update` / `/hub task|done|rm`。
- 主文件夹切换依赖 `dsh_threads` / `workspace` 两个 storage domain 的私有字段；对不上时切换报错并回滚，不会写坏。
- 主文件夹切换**当前对话不搬家**：只有重启 DSH 之后新建的会话 / 讨论串才用新目录。
- 辅助文件夹的沙箱授权只在 `workspace-write` 生效；`read-only` 下核心工具本来也写不了。授权是运行时状态，重启 / resume 后最多延迟 10 秒重新登记。
- 自动已解决与注入快照都跟着 10 秒的刷新循环，最坏情况滞后约 10 秒；用量是快照（5 分钟内不重复补算）。
- 看板默认隐藏已解决 / 已归档的讨论串（⚙ 里可打开）；一次性看全部用 `board_list all=true` 或 `/hub board --all`。
- ⚙ 的「项目文件夹管理…」不跳转设置页（DSH 没有公开「打开设置页某个分节」的客户端 API），它在同一个面板里渲染同一个管理组件，逐行修改、没有批量。

</details>

<details>
<summary><b>开发（本仓库）</b></summary>

本仓库**没有编译步骤**：`exports` 直接指向 `src/`，浏览器半边就是手写的 `src/client.js`。
唯一由脚本生成的是它里面那段内嵌的上游代码。

```sh
npm test              # 宿主 + 浏览器半边 + 内嵌核对 + 打包守卫（131 项）
npm run sync-client   # 按 vendor/dsh-threads/dist/client.js 重新生成内联段（含 15 处补丁）
npm run check-client  # 只检查内联段是否过期（不写文件；prepublishOnly 会跑）
node test/spec-check.mjs  # 工具定义 vs 宿主 DSL
```

- **内联段的位置**：`src/client.js` 里 `BEGIN VENDORED …` / `END VENDORED …` 两行注释之间，**不要手改**。
- **改了会怎样**：手改内联段 → `npm test` 的「re-running the sync script changes nothing」会红；`vendor/dsh-threads/` 的文件被改 → 对应 sha256 检查会红。
- **补丁在哪**：`scripts/sync-client.mjs` 的 `PATCHES` 表，每条 = 一个只出现一次的锚点 + 为什么；上游换版本时锚点找不到就报错，不会静默少打一条。
- **换上游版本**：见 [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md) 的「重新同步」一节：拷新文件 → 重放 3 条侧栏修补 → `npm run sync-client` → 更新哈希 → `npm test`。

验收记录（2026-11-18 与 2026-12-01，本机 `desktop` profile、隔离 profile 实测）见 [`CHANGELOG.md`](CHANGELOG.md) 的对应版本段。

</details>

<details>
<summary><b>与 Team 模式的关系</b></summary>

Team 模式的任务板属于**单个会话的 subagent 树**；本插件的看板属于**一个 dsh-threads 项目**（主对话 + 它的所有讨论串）。两者互补，不会互相写入。

</details>

## 致谢 / Credits

**这里的「项目 → 讨论串 → 任务」工作流，基础来自 [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads)——
作者 fky（GitHub [Kyf-eng](https://github.com/Kyf-eng)，npm 维护者 `kyf-eng`），以 MIT 许可发布
（`Copyright (c) 2026 fky`）。这是社区插件的再分发，不是我们原创。** 没有它，这个看板根本无从谈起。

**从 0.5.1 起，本包内含它的代码**（真实的重分发，不是客套）：

- 来源：fork tag [`v0.2.0-baseline`](https://github.com/lanechenhku/dsh-threads/releases/tag/v0.2.0-baseline) =
  上游 release commit `469f32c3de8ccce61f88acdb527e5e0131c2ddd1` = npm `@kyf-eng/dsh-threads@0.2.0`；
- 许可：MIT，`Copyright (c) 2026 fky`，原文逐字节保存在 [`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE)；
- 逐文件 sha256、本地修改前后的哈希、以及**我们对它做的全部改动**（15 处内联补丁 + 3 条侧栏修补 + `[project-hub-move]` 宿主补丁）都在
  [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md)，第三方声明在 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)；
- 我们改了什么（摘要）：让「等待您处理」真的收到 `needs_decision` 与 `waiting` 任务、诚实空态、⋮ 菜单加「重命名」、
  设置页加「环境」页签、给注入器两个 data 锚点、保存后立刻重建注入文本、侧栏项目排序走本插件口径、
  以及侧栏「项目」区块的限高 / 落位修复；
- 本项目在它之上补的是：项目看板（一屏三态）、多辅助文件夹挂载、上下文简报与知识库、回报自动汇总成任务、
  中英双语与面板内设置——是**在其之上补**，不是重写。

## License

MIT（见 [LICENSE](LICENSE)）。内置的 `@kyf-eng/dsh-threads` 也是 MIT（`Copyright (c) 2026 fky`）。

## 更多文档

- [CHANGELOG.md](CHANGELOG.md) — 每个版本改了什么、为什么
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) — 第三方声明与改动清单
- [vendor/dsh-threads/VENDORED.md](vendor/dsh-threads/VENDORED.md) — 内嵌来源、哈希、15 处补丁、宿主补丁、重新同步步骤
- [docs/](docs/) — 可行性验证与决策记录（文件夹、原生选择器、内嵌、两装并存）
