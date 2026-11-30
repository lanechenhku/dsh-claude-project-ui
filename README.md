# dsh-claude-project-ui

**简体中文** · [English](#english)

**想要 Claude Projects 那种项目界面？在 DeepSeek Harness 里，这就是它。**

右侧栏一个「项目看板」页签，把 **项目 · 讨论串 · 任务** 铺在同一屏：当前项目置顶，其余按最近活动排序，
点开一个项目，它名下的讨论串与任务就展开在下面，不用再进一层。每个项目还能挂**多个辅助文件夹**
（macOS 走系统原生文件夹选择器），讨论串的**回报自动汇总成看板任务**。面板中英双语、设置就在面板里改。

> **0.5.1 起，讨论串能力已经内含**（vendored `@kyf-eng/dsh-threads` 0.2.0，MIT）：装这一个包就有完整的
> 项目 / 讨论串 / 任务，**不用再装第二个包**。如果你自己也装了并**启用**了上游 `@kyf-eng/dsh-threads`，
> 本插件照常挂载并渲染我们的界面，同时在看板顶部提示「两个会冲突」并给一个**停用它**的按钮（要你点，不会自动停）——
> 见 [兼容性](#兼容性)。

## 致谢 / Credits

**这里的「项目 → 讨论串 → 任务」工作流，基础来自 [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads)——
作者 fky（GitHub [Kyf-eng](https://github.com/Kyf-eng)，npm 维护者 `kyf-eng`），以 **MIT** 许可发布
（`Copyright (c) 2026 fky`）。** 没有它，这个看板根本无从谈起。本项目在它之上补的是：项目看板
（一屏三态）、多辅助文件夹挂载、上下文简报与知识库、回报自动汇总成任务、中英双语与面板内设置——
是**在其之上补**，不是重写。

**从 0.5.1 起，本包内含它的代码**（真实的重分发，不是「在其之上」的客套）：`vendored at 469f32c`
（fork tag `v0.2.0-baseline` = npm `0.2.0`，逐个文件 sha256 核对），MIT，`Copyright (c) 2026 fky`。
许可原文逐字节保存在 [`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE)，来源、逐字节哈希与
**我们对它做的全部改动**（12 处内联补丁 + 2 条侧栏样式修复）清单在 [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md)，
完整的第三方声明在 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

为什么是「合并进我们唯一的 client bundle」而不是「直接作为第二个插件装进来」：DSH 一个包只能有一个
client 入口（`exports["./client"]`），所以上游的浏览器半边只能内联进我们的那一个 bundle；宿主半边则被
我们 `import` 后挂在自己的作用域里。技术原因与文件:行证据见
[`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md)。

## 三个最能打的

1. **项目 / 讨论串 / 任务一屏看完** —— 侧栏页签里当前项目置顶，其余按活跃度排序；讨论串状态、任务进度、最近活动时间都在同一屏，不点进去也看得清。
2. **每个项目可挂多个辅助文件夹** —— 主文件夹之外再加几个目录，走**系统原生选择器**选；每个会话把它们登记成沙箱可写根，新讨论串的提示里直接拿到绝对路径。
3. **讨论串回报自动变成任务** —— 每轮回报按 `threadId` 幂等汇总成看板任务（done / doing / pending / blocked），你看板就行，不用手工记账。

## 从 Claude Projects 过来，会看到什么

同一批需求，Claude Projects 有一套原设计；搬到 DeepSeek Harness 之后形状变了，但对应关系是清楚的：

| Claude Projects 里 | 这里 |
|---|---|
| 项目列表，进项目才看得到会话 | 侧栏「项目看板」一屏铺开所有项目：当前项目置顶卡，其余按活跃度倒序，每行带讨论串数 / 任务数 / 最近活动 |
| 项目里的会话 | 讨论串（讨论串能力随包自带，不需要另装；知识库、简报与文件夹也照常） |
| Project instructions / project knowledge | 项目说明注入每个讨论串 + 知识库 `kb_*` + 每轮带上来的项目简报 |
| 一个项目一个工作目录 | 主文件夹之外可挂多个辅助文件夹（系统原生选择器，按会话授权沙箱） |
| 自己记待办 | 看板任务；讨论串回报自动汇总，按 `threadId` 去重 |

这不是逐项复刻——两个是不同产品：本插件跑在 DeepSeek Harness 上，讨论串能力已内含（vendored `@kyf-eng/dsh-threads`，MIT）。
逐条差异见下文 [比 Claude Projects 多出的东西](#比-claude-projects-多出的东西)。

## 强化了 lead 与 thread 的分工

不只是补功能，还把这套分工调到位——**主对话当 lead，讨论串当手**：

- **主对话会主动开 thread**：默认不再先弹确认卡（`offerApproval: "open"`），判断该派活就直接派，
  开完立刻回来陪你，不等、不轮询
- **回报自动汇总**：讨论串每轮回报自动变成看板任务（按 `threadId` 幂等去重），不用手工记账
- **上下文自动交互**：项目说明、看板快照、其它讨论串的进展，每个新 thread 第一步就带上
- **并发上限 6 个讨论串**（dsh-threads 默认 3 个，满了会回「或者这件事在主对话里做」）
- 目标是把 **Claude Code（Opus 5.5 一代）**那套项目体验尽量搬过来：项目 → 讨论串 → 汇报 → 继续派活

### 让这套分工生效的两行配置

本插件不改 dsh-threads 的提示词；分工效果来自 dsh-threads 自己的 dispatcher prompt + 下面两个开关：

```yaml
- id: dsh-threads
  name: '@kyf-eng/dsh-threads'
  config:
    offerApproval: "open"   # 用户点名任务但没明说开 thread 时，直接开、不弹确认卡
    maxRunning: 6           # 同时最多 6 个讨论串（默认 3）
```

改完完全退出 DSH 再启动。

## 比 Claude Projects 多出的东西

同一件事（项目 / 讨论串 / 任务），Claude Projects 有一套原设计；在 DSH 里，这套东西的形状不太一样。
下表只列**代码里确实做到、并且和原设计有差别**的几处，每行一句，细节在下面各节。

| 能力 | Claude Projects | 本插件 |
|---|---|---|
| 项目总览 | 项目列表，进项目才看得到会话 | 侧栏一屏铺开所有项目：当前项目置顶卡（左侧强调条），其余按最近活动倒序，每行带讨论串数 / 任务数 / 最近活动时间 |
| 多目录挂载 | 一个项目一个工作目录 | 项目可再挂多个辅助文件夹：每个会话登记为沙箱可写根（宿主提供沙箱策略时），新会话的提示里直接给绝对路径，`kb_add` 只在主文件夹与已挂载目录里取文件 |
| 文件夹入口 | 项目设置一处 | 三个入口共用同一个弹窗、同一条写入路径：看板卡「更换…」、设置页逐项目一行、讨论串设置里的「⚙ 更多文件夹⋯」 |
| 看板设置 | 没有看板设置 | 看板右上 ⚙：语言、显示已解决/已归档、回报汇总、「其他项目」卡片默认折叠/展开、排序、文件夹管理——改完立即生效，存在本插件自己的 `settings.json` 里，不改配置、不重启 |
| 中英切换 | 界面语言跟随应用 | 119 条文案中英各一份，可在 ⚙ 里锁定中文或 English，切换当下重渲染，不用改 `cordis.yml` |
| 回报变任务 | 没有跨会话任务看板 | 讨论串每轮回报按 `threadId` 幂等汇总成任务（done / doing / pending / blocked），已解决的讨论串不再生成新任务 |
| 选文件夹 | 建项目或换目录时选一次 | 切换主文件夹、每次加辅助文件夹都能弹系统原生选择框（Desktop 走 Electron 对话框，其余环境走宿主 picker）；拿不到选择器就不渲染按钮，手输路径照旧 |

这不是「替代 Claude Projects」——两个是不同产品（本插件运行在 DeepSeek Harness 上，讨论串能力已内含），
表里只说明同类需求在这里怎么解；没有代码支撑的对比不写。

## 功能

### 知识库

| 工具 | 作用 |
|---|---|
| `kb_add` | 加一篇文档（同标题=替换）；正文可内联，也可给 `path` 读文件 |
| `kb_list` | 列出 id、标题、字数、标签 |
| `kb_search` | 中英混合检索（CJK 二元组 + 英文词），返回片段和文档 id |
| `kb_get` | 按 id 读全文，可分页（`offset`/`limit`） |
| `kb_remove` | 删除一篇 |

上限：每项目 200 篇 / 400 万字 / 单篇 40 万字（可在配置里调）。

### 看板

讨论串状态由 dsh-threads 持有，本插件只读：`#3 补文档 — 待决策 · dsh-threads/3-ab12cd`。
手动任务独立存放（`b-<n>`），可改状态 pending / doing / blocked / done。

| 工具 | 作用 |
|---|---|
| `board_add` / `board_update` | 增/改手动任务（讨论串也可以用来报自己的进度） |
| `board_list` | 合并视图：讨论串实时状态 + 手动任务 |
| `hub_note` | 记一条项目级上下文（决策、约束），所有会话可见 |

### 上下文

| 入口 | 作用 |
|---|---|
| `context_brief` 工具 / `/hub brief` | 生成项目简报，粘进 `thread_open.task` |
| 自动注入 | 每个项目会话（主对话 + 讨论串）都会收到：知识库索引、看板快照、最近进展（含其它讨论串的回报） |

### 命令

```
/hub status                  我在哪个项目、多少知识/任务
/hub board [--all]           看板（默认隐藏已解决/已归档的讨论串）
/hub task <标题>              加一条手动任务
/hub done <b-N>              把任务标记为完成
/hub rm <b-N>                删除任务
/hub doctor                  自检：数据目录、讨论串存储、注入预算
/hub kb [关键词]              知识库列表或检索
/hub brief                   项目简报
/hub note <文本>              记一条项目级上下文
/hub folders [add|rm <路径>]  辅助文件夹：列出 / 挂载 / 移除
/hub folder [<路径>]         看 / 切换项目主文件夹（当前对话不动，重启后新会话才用新目录）
/hub add <标题> | <正文>      加一篇知识库文档（正文可省略）
```

一次粘多行也可以：每条以 `/hub` 开头（或只是首行带 `/hub`），逐行执行、逐条汇报。
行尾的 `→ 说明` 会被当作注释丢掉。

## 看板面板（侧栏）

浏览器半会往**右侧栏**加一个「项目看板」页签，和 dsh-threads 的「讨论串」并列（会话头部还有一个「▤ 项目看板」按钮可以一键打开）。
版式是**两层**的，不再是一堆项目平铺：

- **顶部：当前项目**一张独立卡片。左侧 3px 强调色竖条 + 项目名 + monospace 小字路径；
  右上「切换文件夹⋯」打开共用弹窗，右侧箭头展开/收起讨论串与任务；卡片内还有「辅助文件夹（N）」折叠区。
  「当前项目」= 打开面板时所在那个对话所属的项目（面板把会话 id 发给宿主，宿主查 dsh-threads 记录解析）；
  解析不出来就不强行置顶，下面直接按活跃度排。
- **分隔**：一条 2px 粗分隔 + 文字「其他项目 · N」（英文 `Other projects · N`），**滚动时吸顶**。
- **其他项目**：按最近活动时间（项目记录与它所有讨论串里最新的那个）倒序，每个项目一行**紧凑卡片**
  （名称 + 讨论串/任务数量 + 最近活动时间），点开才展开讨论串与任务行；卡片之间是 1px 细线 + 12px 间距。
- **讨论串行** = 状态点（6px）+ `#编号` + 标题（单行省略）+ 右侧状态词。
  状态点颜色：进行中=蓝、待办=灰、受阻/待决策=橙、已完成/已解决=绿、空闲/已停止=浅灰。
- **任务行** = 状态 pill + 任务号 + 主题 + 右侧「+」（复制任务号，`/hub done <id>` 用）。
- 空状态只留一行浅色提示，不占大块；「刷新」重新拉取。
- 数据来自宿主半的 `POST /project-hub/board`，**只读**。
- 头部「刷新」左边有一个 **⚙ 看板设置**（同一套 portal 的紧凑面板，宽 360）：
  语言（跟随应用 / 中文 / English，手动选择优先于应用语言，括号里显示当前应用语言）、
  显示已解决 / 已归档的讨论串（默认关）、自动把讨论串回报汇总成任务（默认开）、
  「其他项目」卡片默认折叠 / 展开、排序（最近活动 / 名称）、以及「项目文件夹管理…」。
  **改完立刻生效并持久化**，不需要重启；存在本插件自己的 `settings.json` 里（不写 dsh-threads 的存储）。
  其中「隐藏讨论串」和「回报汇总」是宿主侧行为，所以宿主也读同一份设置。
- ⚙ 里新开一节 **项目约定 / Project conventions**（看板里也有入口，见下条）：列出当前项目的每一条约定（每条可删），
  底部一个输入框 +「添加」；一条都没有时给三条示例（「提交前先跑 npm test」「不要自动 commit」「回答用中文」），点一下就填进输入框。
  约定就是知识库的短条目——和 `kb_add`、`/hub add <标题> | <正文>` 写的是**同一份**（`knowledge.json`），
  所以模型工具加的也会出现在这里；保存后主对话和每个讨论串的注入立刻刷新。
  看板里也有一条同一入口的轻量行——**主入口在项目看板，不在设置**：没有约定时是「还没有项目约定 — 写一条…」，
  已有约定时是「项目约定 · N 条 — 点开编辑」；两处点开的是同一个编辑器，不是二选一。
- 项目行右上「⋮」→「设置」打开的是 **dsh-threads 原装的项目设置**；现在它的页签是
  **通用 / 记忆 / 环境 / 使用情况**（「环境」是我们补的，主文件夹与辅助目录从「通用」移了过去）。
  我们把三块内容分别注入到对应页签：「项目约定」→ 记忆（dsh-threads 的项目指令之后）、「使用情况」→ 使用情况页尾、
  「辅助目录」→ 环境（文件夹块之后），都用原装的节标题/说明/间距类名。⋮ 菜单里新增的「重命名」（带单色铅笔图标）
  打开同一个原装面板，并把光标放进它自己的名称输入框。目标、项目说明仍是上游原装控件。
  侧栏「项目」列表的排序：置顶在上（保持原顺序），其余按最近活跃倒序（讨论串与项目 `updatedAt` 取最大），并列按标题兜底。
  「设置 → 通用」里还有**自动已解决**：空闲超过 N 天（默认 3，可改 1–30）且最后一次回报是完成的线程会自动移入已解决，
  行上标「自动」；有新消息时自动退回空闲（不需要再点一次）。
  「通用」里的「你想做些什么」下面还有一行**目标生效状态**：保存后立刻重建注入文本，并如实写明分工——主对话的目标由
  dsh-threads 自己注入，讨论串那 N 个由本插件补，两边读同一个 `goal` 字段。
  「记忆」页签里还有一块**自动记忆**：装没装 `dsh-auto-memory`、装没装都看得出来；没装就一个「安装」、
  装了没启用就一个「启用」（都走 DSH 的插件通道）。已启用时是一个**打开记忆**按钮（走 DSH 的 `layout.selectPanel("auto-memory")`
  打开它自己的「记忆」面板；打不开就改显路径「左侧导航 → 记忆」），并如实写明**它没有独立的 DSH 设置项**——开关、条数上限、
  导入导出都在那个面板的「设置」页签里。五段用法说明默认折叠（「怎么用它（展开）」），不再铺一屏。我们只做入口，不实现记忆。
- **当前项目卡里一排项目入口**（都在看板里，不用进设置）：
  - **项目目标**：一个多行「你想做些什么？」字段，保存后写进 dsh-threads 的项目记录（就是 `context_brief` 里「目标：」那份，
    不另存），并注入主对话与每个讨论串；⌘/Ctrl+Enter 也能保存。
  - **文件夹 · N 个**：点开原来的文件夹弹窗（主文件夹切换、辅助文件夹增删都在里面）。
  - **使用情况**（折叠）：总计 + 四桶（未命中输入 / 输出 / 缓存读 / 缓存写），下面按讨论串列「输出 · token · 占比」；
    占比分母是**本项目所有讨论串之和**（不含主对话）。拿不到用量的讨论串先显示 `—`，宿主在后台用 DSH 的会话查询补算，
    结果缓存到本项目的 `usage.json`，第二次打开直接有值——补算期间面板照常可用。数字过万用「万/亿」，悬停看精确值。
  - **名称 / 图标、归档**：都走 dsh-threads 自己的接口（`projects.update` / `projects.archive`），归档要点两下确认，
    不改它的存储文件；它没有的接口就不做假按钮。图标用的是它那套**单色** `PROJECT_ICON_PATHS` id（不是 emoji）：
    手动选一个就优先用它；没选过（默认 `folder`）时按项目做稳定散列、从同一套里挑一个**排除 folder** 的图标，
    同一个项目每次打开都一样。

视觉规范（不改主题也深浅两套都能看）：8px 网格间距、圆角 10、边框 `rgba(127,127,127,0.18)`、
hover 背景 `rgba(127,127,127,0.06)`、**不用大阴影**、字号 12/13、路径用 monospace 11。

面板只在 Web GUI（`desktop` / `web` profile）出现；`tui` / headless 没有侧栏，
退化成 `/hub board` 命令和 `board_list` 工具。

## 辅助文件夹（多目录挂载）

一个项目除了主文件夹，还可以挂载多个**辅助文件夹**（类似 Claude Code 的 additional directories）。
在「▤ 项目看板」当前项目卡片的「辅助文件夹」折叠区里、或在文件夹弹窗里增删，也可以用命令：

```text
/hub folders                 列出已挂载的辅助文件夹
/hub folders add <绝对路径>   挂载一个（也接受 ~/ 开头的写法）
/hub folders rm <绝对路径>    移除一个
```

行为与边界：

- **存本插件自己的数据**：`projects/<id>/folders.json`。绝不写 dsh-threads 的 `dsh_threads.json`，
  两边各管各的存储，删掉任一插件另一边照常读。
- 路径落盘前归一化为**物理绝对路径**（`realpath`）：DSH 沙箱不接受用 symlink 拼写的额外根，
  非目录 / 读不到的路径直接拒绝。
- **系统提示**给每个项目会话（主对话 + 每个讨论串）列出挂载目录（`project-hub/folders` section）。
- **沙箱**：宿主半对项目里每个存活会话调用 `ctx.sandboxPolicy.registerWritableRoot(session, dir)`，
  所以 `workspace-write` 下核心文件工具与 bash 都能写这些目录。授权是**运行时、按会话**的：
  重启 / resume / fork 后由 10 秒的刷新循环重新登记；`read-only` 不授予写权限；
  Windows 上进程隔离不认额外根（只有 harness 的文件工具认）。
- **我们自己的文件工具认这些目录**：`kb_add` 的 `path` 只允许主文件夹和已挂载目录里的文件，
  其它路径会报错并列出当前可用的挂载（它用插件自己的权限读盘，所以这条校验必须自己兜住）。
- 授不到沙箱根时（宿主没有 `sandboxPolicy` 服务、目录被删、或不是目录）面板会**明确标注**，
  不会假装挂载可用。

## 切换主文件夹（重启后生效）

面板里「主文件夹」那一行的「切换文件夹…」按钮（或 `/hub folder <绝对路径>`）会打开系统的文件夹选择器；
没有选择器时可以在同一块里手填绝对路径。选完之后：

- **两处记录一起改，缺一不写**：
  - `~/.dsh/storages/dsh_threads.json` → `tables.projects[<id>].folder`：dsh-threads 渲染那栏 UI 用它，本插件面板也直接读它（不另存一份真相）；
  - `~/.dsh/storages/workspace.json` → `tables.workspaces[<workspaceId>].path`：**新会话的目录是从这里读的**。
    只改第一处会出现「面板显示新目录、新会话还在旧目录」的假切换，所以第二处写不进去时整次切换直接失败、什么都不改。
- **写之前备份**：两个存储文件各留一份 `<文件>.bak-mainfolder-<时间戳>`；
  写入走 dsh-threads / DSH 已经打开的那个 storage-domain（内存态是权威、写链串行），
  宿主没暴露该服务时退化为「重新读取 → 原子 rename」，并在面板上标注这次是直写文件。
- **校验**：目标必须存在且是目录，`realpath` 归一化（去尾斜杠、解 symlink）；
  拒绝 `/`、`/Applications`、`/System`、`/Library`、`/usr` 等系统目录，拒绝用户主目录本身、
  `~/.dsh`（含子目录）、`~/.ssh` 与本插件自己的数据目录；目标目录已被另一个 DSH workspace 占用时也拒绝
  （否则 DSH 启动时的 workspace 一致性检查会失败）。
- **失败不静默**：写后读回校验，不一致或中途抛错就回滚两处记录，并把原因（含备份路径）显示在面板上。
- **生效边界（实话）**：DSH 把 workspace 记录缓存在进程内存里，所以

  > **新会话和新讨论串要等 DeepSeek Harness 重启之后才用新文件夹；当前这个对话在你重启前仍留在原目录。**

  本插件的写入路径从不改活动会话的工作目录（`src/mainfolder.js` 里只写那两条记录），这就是「当前对话不动」的由来。
  面板与 `/hub folder` 的文案都按这个语义写，不会说「立即生效」。
- **耦合风险**：`dsh_threads`/`workspace` 的 domain 名与字段是 dsh-threads 和 DSH 的私有契约；
  上游 PR #61 合并后应改用它提供的官方入口。字段变了会在切换时直接报错并回滚（不会写坏记录）。
  详见 [`docs/folders-feasibility.md`](docs/folders-feasibility.md)。

## 文件夹的三个入口（同一套组件、同一条写入路径）

改文件夹有三处，行为一致：都打开**同一个弹窗**，都走宿主半 `src/mainfolder.js` 那一条写入路径
（备份 → realpath → 校验 → 串行 → 读回 → 失败回滚），没有第二套实现。

| 入口 | 位置 | 作用范围 |
| --- | --- | --- |
| **A** | 看板里**当前项目卡片**的「切换文件夹⋯」+「辅助文件夹」折叠区 | 只作用当前项目 |
| **B** | 设置页新分节「项目文件夹 / Project folders」 | **逐行**改任意一个项目或工作区 |
| **C** | dsh-threads 自己的「项目设置 → 通用 → 文件夹」卡片里注入的「⚙ 更多文件夹⋯」 | 打开的那个项目 |

三处都写明同一件事：

> 改动会写入 dsh-threads 的项目记录与 workspace 记录；dsh-threads 自己的设置面板要重启 DSH 之后才同步显示
> （它读自己的 client store，不订阅存储变更）。

细节：

- **B 刻意没有「批量改全部」**：一次误点就会冲掉十几个项目记录，所以只做逐个修改。
  项目行会同时改项目记录与工作区记录；工作区行只改工作区记录。
  已经被项目占用的工作区**不能**单独改——请求会被拒绝并提示去项目那一行改，两处记录必须一起动；
  没有项目用的工作区才可以单独改（只动 `workspace.json`，同样有备份 / 读回 / 回滚）。
- **C 的注入约束**：`MutationObserver` 在 dsh-threads 的文件夹卡片里找 `.dsht-setting-path` 锚点，
  找不到就**静默不注入**；重复触发**幂等**（同一个卡片永远只有一个按钮，文案跟着语言刷新）；
  所有 DOM 读写都包在 `try/catch` 里，dsh-threads 的 DOM 结构变了最多掉按钮，绝不抛到宿主、不会白屏。
  卡片里显示的是那个项目的文件夹路径，按钮据此在项目记录里认领项目再打开同一个弹窗。

### 文件夹弹窗（0.4.1 起）

三个入口打开的是同一个弹窗，结构固定，只有这几块：

```text
项目名（粗体）
当前主文件夹
/Users/me/code/app                       ✕
[更换…]  手动输入路径                       已保存（2 秒）
──────────────────────────────────────────────
辅助文件夹  (2)
  ▱ /Users/me/data              [移除]
  ▱ /Users/me/notes             [移除]
  [/Users/me/another____]  [浏览…]  [添加]
辅助文件夹会登记为每个会话的沙箱可写根；改动写入 dsh-threads 记录，其设置面板重启后同步。
```

- 弹窗**portal 到 `document.body`**（容器 `#project-hub-dialog-root`，`role="dialog"` / `aria-modal="true"`），
  所以不会被面板、设置页或 dsh-threads 自己的 Modal 压住——`position: fixed` 的 `z-index` 只在当前层叠上下文里比大小，
  而宿主的父级只要有一个 `transform` 就能把弹窗困在下面。
- 打开时锁 `body` 滚动；**Esc** 关闭、**点遮罩**关闭。
- 成功反馈只有「已保存」，2 秒后自己消失；没有 toast，没有 alert，没有大段说明。
- 路径单行省略，鼠标悬停显示全路径。
- **「浏览…」**（0.4.1 起，辅助文件夹那一行）：点了弹 DSH 自己用的原生文件夹选择器——Desktop 应用里走
  `window.__DSH_DIRECTORY_PICKER__`（Electron `dialog.showOpenDialog`），其余环境走宿主
  `uiWorkspace.pickDirectory()`。选中只把绝对路径**填进输入框**，仍要按「添加」才写入。
  宿主没有选择器时按钮**压根不渲染**；中途失败则静默收起，手输路径照旧。
  两条链路的证据（主进程 / preload / 渲染端消费点）见 [`docs/native-directory-picker.md`](docs/native-directory-picker.md)。
- 更长的解释（沙箱授权语义、重启边界、两处记录为什么要一起改）都在本文档下面的章节里，弹窗里只剩一行脚注。

## 双语（跟随应用语言）

**怎么切成英文**：侧栏底部「设置」→「通用」→「语言」那一行 → 选 `English`（语言项由 DSH 自己的
`dsh-client-locale` 提供，切换后其它插件与内核文案一起换）。切完**不用刷新**：本插件的面板、弹窗、
设置页、注入按钮会立刻重渲染。

面板、弹窗、设置页和注入按钮的**所有**文案都在 `src/client.js` 的 `MESSAGES.zh` / `MESSAGES.en` 两张表里
（各 119 个 key；测试会校验两侧 key 完全一致、没有空文案、并且没有「表里有但没地方用」的 key）：

- 语言来自 DSH 的 **locale 服务**（`dsh-client-locale`）：`ctx.locale.getLocale()` 读当前语言、
  `ctx.on("locale/change")` 跟随切换、`ctx.locale.register("project-hub", { zh, en })` 登记字典。
  切换语言后面板 / 弹窗 / 设置页**立刻**换文案，不用刷新。
- **缺 key 时的回退顺序：当前语言 → 英文 → 中文 → key 本身**。英文是兜底，所以漏翻译只会退回英文，
  不会露出 `board.section.others` 这种原始 key。
- 侧栏页签标题这类由宿主渲染的文字用 thunk 提供，宿主下次渲染时跟上新语言。

## 兼容性

**运行环境**：DeepSeek Harness `>=0.2.1-rc.2 <0.3.0`；Web GUI 有侧栏，`tui` / headless 退化成 `/hub board`。

### 两个档：内置那份 / 你自己装的上游

**默认（绝大多数人）：只装本插件就完整。** 本包内含 `@kyf-eng/dsh-threads` 0.2.0（vendored，MIT），
讨论串、项目、任务、侧栏讨论串列表全都在。

**第二档（自己装了并启用上游）：两个都挂，我们的界面照常出现，并在看板顶部提示你停用另一个。**
如果 profile 的 `package.json` 把 `@kyf-eng/dsh-threads` 列进了 `dsh.profile.bundles`，DSH 会加载它；
本插件**不再让路**，照样挂载自己那份、照常渲染我们看板。两个同时挂会抢同一个 `dsh_threads` 存储域
（第二个 `open` 直接 `DomainError('already-open')`），所以看板顶部会出现一条醒目提示：
「检测到官方 dsh-threads 也在运行，两个会冲突。停用它」，按钮走 DSH 的
`pluginManager.setBundleEnabled('@kyf-eng/dsh-threads', false)`，成功后显示「已停用，重启 DSH 生效」。
**我们不会自动停用别人的插件**——必须由你点。

| 档 | 谁提供讨论串 | 数据文件 | 为什么这样 |
|---|---|---|---|
| 只装本插件 | 本包内置的那份（0.2.0） | `~/.dsh/storages/dsh_threads.json` | DSH 一个包只能有一个 client 入口，所以内置那份合并进本包唯一的 bundle |
| 本插件 + 启用上游 | 两个都挂，看板提示停用上游 | **同一个文件、同一套格式** | 同一个域只许一个主人；点一下停用即只剩这份 |
| 本插件 + 上游装了但没启用 | 本包内置的那份 | 同上 | `dependencies` 里有、`bundles` 里没有 = 没启用，内置那份接管 |

**宿主怎么判定**（`src/threads-vendor.js` 的 `vendorDecision()`，纯函数、有测试）——四个分支都**照常挂载**，
区别只在是否把「上游已启用」报给面板：

1. `@kyf-eng/dsh-threads` 在 `dsh.profile.bundles` 里 → 挂载 + `upstream.enabled`（`profile-bundled`）；
2. `storageDomain.get("dsh_threads")` 已经有句柄 → 挂载 + `upstream.enabled`（`domain-open`）；
3. Cordis 注册表里已有 `dsh-threads` 运行时 → 挂载 + `upstream.enabled`（`runtime-registered`）；
4. 清单读不到 / 说不清 → 挂载（`profile-unknown`），不会有上游提示。

**真冲突长什么样**：两个都挂时第二个 `open` 抛 `already-open`。宿主捕获它（日志里一行可读原因），
面板**照常渲染骨架**，数据区显示「线程数据被另一个 dsh-threads 占用」+ 同一个「停用它」按钮——
不白屏，也不静默吞掉。

**浏览器半边怎么跟着走**：client bundle 里两套代码都在，所以它先读本插件自己的
`GET /project-hub/runtime`（`threads.owner` 是 `vendored` / `upstream` / `unknown`）。我们自带的讨论串 UI
只在宿主确认 `vendored` 时挂载（避免和上游双注册槽位）；看板本身始终是我们的。

**数据兼容**：内置那份与上游写同一个 `dsh_threads` 存储域、同一个文件、同一套表
（`threads` / `projects` / `mains` / `proposals`），所以两档之间切换不丢数据。隔离环境实测：
把真实的 388KB `dsh_threads.json` 拷进一个干净 profile，只装本包 → 看板读出 28 个项目、8 个有讨论串；
再装上并启用上游重启 → 同一份数据、同样 28 个项目。

**已知限制**：如果你的上游包在 `bundles` 里但 Loader 行被 `disabled: true` 了，本包会把「清单里选了上游」
当成已启用，于是在看板顶部提示你停用它。处理办法：点停用，或把那行/那项从 profile 里移除。


### 和 dsh-threads 的分工

两边各管一层，本插件不写它的项目与讨论串数据：

| 能力 | `@kyf-eng/dsh-threads` | 本插件 `dsh-claude-project-ui` |
|---|---|---|
| 项目 / 讨论串的创建与生命周期 | ✅ 拥有 | 只读识别，绝不写它的数据 |
| 主对话当 lead、主动开 thread | ✅ 提示词 + `thread_open` | — |
| 项目级说明（每个 thread 都看到） | ❌ 只有主对话自己的 instructions | ✅ 短约定注入主对话和所有讨论串 |
| 跨 thread 的看板 | ❌ | ✅ 侧栏面板 + `/hub board` 命令 + `board_list` 工具 |
| 开 thread 时的上下文简报 | 手写 `task` 文本 | ✅ `context_brief` 一键拼好 |
| 讨论串回报汇聚成任务 | ❌ | ✅ 幂等自动汇总（按 `threadId` 去重） |
| 讨论串建好时的启动上下文 | — | ✅ 自动注入项目说明 + 看板 + 他人进展 |
| 辅助文件夹（多目录挂载） | PR #61 在做，未发布 | ✅ 本插件自己存 + 提示注入 + 沙箱可写根 |
| 切换项目主文件夹 | PR #61 在做，未发布 | ✅ 本插件实现（写 dsh-threads 记录 + DSH workspace 记录，重启后新会话生效） |

两个插件通过**存储文件 + storage-domain 写链**解耦：本插件不 import dsh-threads 的模块，平时只读它的存储；
只有「切换主文件夹」这一条写路径（`src/mainfolder.js`）会动它的项目记录和 DSH 的 workspace 记录，
而且走 dsh-threads 已经打开的 domain 句柄、带备份与回滚。任何一个卸载，另一个照常工作；
dsh-threads 换存储格式时本插件静默降级为「不注入」，不会报错。

### 版本与兼容性

**我们只在 `@kyf-eng/dsh-threads` 0.2.0 上验证过**，而且钉的是我们 fork 的那一份：fork tag
[`v0.2.0-baseline`](https://github.com/lanechenhku/dsh-threads/releases/tag/v0.2.0-baseline) = 上游 release
commit `469f32c`（npm 0.2.0 发布包里的 5 个文件与它逐字节一致，核对方法见
[`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)）。截至 2026-12-01，npm 上最新仍是 0.2.0。

- **不追上游**：上游以后发新版，本插件不会自动适配——「总是基于我们的 fork」才成立。
- **装钉版（想要完整体验）**：
  `dsh plugin --profile <name> add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'`，
  或在 profile 的 `package.json` 里写 `"@kyf-eng/dsh-threads": "github:lanechenhku/dsh-threads#v0.2.0-baseline"`。
  包名不变，换的只是安装来源。
- **一键装上游：兜底，不是常规路径**。0.5.1 起讨论串能力已内含，所以这个入口**默认不出现**；
  只有一种异常态会露出来——一个 provider 都没有（既没有我们这份，上游也没真正加载，比如行被禁用、装坏了、
  或改了 `bundles` 没重启）。这时侧栏「项目看板」会显示「讨论串由你已启用的上游包提供，但它没有加载」，
  并给一个按钮：点两次（第二次是确认写入本机 profile）装好钉版并启用——
  DSH 自己跑 pnpm、写 `dsh.profile.bundles`、失败自动回滚。已经装过任何版本时按钮不出现（直接跳过）；
  只差「启用」时按钮变成「包已经在了，一键启用」。原理与证据见
  [`docs/two-installs-problem.md`](docs/two-installs-problem.md)。
- **装了别的版本**：看板上方会出现一行提示「已安装的 dsh-threads 是 X；本插件只在 0.2.0 上验证过，行为可能不同」——
  只是提示，不报错、不拦着用；读不到版本就什么都不说（不猜）。
- **发现不兼容**：欢迎开 issue，同时记进 CHANGELOG / `docs/dsh-threads-baseline.md`；回退到钉版即可。

## 隐私与数据

- **会读**：`~/.dsh/storages/dsh_threads.json`（项目 / 讨论串 / 任务与回报的元数据）、运行中 profile 的 `package.json` 与 cordis 配置（判断上游装没装、启没启用、一键安装按钮要不要露）、以及你**显式挂载**的工作区目录。
- **不会做**：没有任何外联、遥测或上报。内嵌的 dsh-threads 0.2.0 已逐行审计：**零**个 http 请求；唯一的 `fetch` 是同源 `api/dsh-threads`；唯一的子进程是 `execFile('git')`（rev-parse / cat-file / worktree / branch）。
- **数据在哪**：全是本机文件，不上传；沙箱授权由 DSH 决定，插件不自行扩权（辅助文件夹只在 `workspace-write` 下拿可写根）。
- **一个诚实的边界**：`dsh_threads.json` 是**全局**的、不随 profile 隔离，所以本机所有项目的名称 / 路径 / 讨论串标题在这个插件进程里都可见（看板本来就要把它们铺出来）。介意就用不同的 `DSH_HOME` 分开跑。

## 安装

需要 DeepSeek Harness 0.2.1-rc.2 到 0.3.0。

### 桌面 App（`desktop` profile）

**不要**用 `dsh plugin --profile desktop ...`：`desktop` profile 由 Electron 独占，命令行会被
无条件拒绝（`profile "desktop" is managed exclusively by the Electron application`），
和 App 有没有在运行无关。

两条可用路径：

1. **设置 → 插件 → 市场**，搜索 `dsh-claude-project-ui` 安装，然后重启。
2. **手工安装**（离线或私发 tarball 时）：

```sh
# 解到 profile 的 node_modules
mkdir -p ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui
tar xzf dsh-claude-project-ui-0.2.0.tgz -C /tmp/pkg
cp -R /tmp/pkg/package/. ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui/
```

然后编辑 `~/.dsh/profiles/desktop/package.json`：`dependencies` 里加
`"dsh-claude-project-ui": "^0.2.0"`，`dsh.profile.bundles` 数组里追加 `"dsh-claude-project-ui"`，
最后完全退出 DSH（⌘Q）再启动。

> 只加依赖、不加 `dsh.profile.bundles` 不会加载——DSH 只从 bundles 层挂载插件。

### 其他 profile（`web` / `tui` / 自建）

这些 profile 由 CLI 启动，可以正常用插件管理器：

```sh
dsh plugin --profile web add dsh-claude-project-ui
```

### 卸载

桌面 App：从 `dependencies` 和 `dsh.profile.bundles` 里删掉，再删
`~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui`，重启。
其他 profile：`dsh plugin --profile web remove dsh-claude-project-ui`。

数据留在 `~/.dsh/project-hub/`，卸载不会删；要彻底清掉就删这个目录。

## 快速开始（3 步）

装好并**完全退出 DSH 再启动**之后：

```text
/hub status        我在哪个项目、多少知识 / 任务
/hub note 发布前必须跑 node test/harness.mjs
/hub add 发布清单 | 1) 跑测试 2) npm pack 3) gh release
/hub brief         粘进 thread_open.task 的项目简报
```

右侧栏「项目看板」页签里应该能看到刚加的任务和讨论串状态；`tui` / headless 没有侧栏，用 `/hub board`。
开新讨论串时它第一步就会带上项目说明、看板快照和最近进展，不用你复制粘贴。

## 配置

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
    maxExtraFolders: 8               # 一个项目最多挂载几个辅助文件夹
    foldersContextMaxChars: 600      # 注入的挂载目录列表字符上限
    briefMaxChars: 4000
    maxNotes: 200
    maxDocs: 200
    maxKnowledgeChars: 4000000
    hideResolvedThreads: true        # 看板与注入里隐藏已解决/已归档的讨论串
    autoConvergeReports: true        # 把讨论串回报自动汇总成看板任务（幂等）
```

| 字段 | 默认值 | 影响 |
|---|---|---|
| `dataDir` | `~/.dsh/project-hub` | 知识库 / 任务 / 笔记的根目录；换掉就是另一套项目数据 |
| `threadsStorage` | `~/.dsh/storages/dsh_threads.json` | 只读；用来识别「哪些会话属于哪个项目」，格式变了会静默降级为不注入。切换主文件夹时这一处也会被写（见上） |
| `threadsProfilesDir` | `~/.dsh/profiles` | 只读；面板据此读出「本 profile 装的是哪个 dsh-threads 版本」，只用于「不在 0.2.0 上」的提示。读不到就不提示 |
| `workspaceStorage` | 与 `threadsStorage` 同目录的 `workspace.json` | 只在切换主文件夹时写：新会话的目录来自这里的 `workspaces[].path`；指错会让切换失败并回滚 |
| `knowledgeIndexMaxChars` | `280` | 注入的知识库索引字符上限；调大占提示词预算，调小了只列更少文档 |
| `kbIndexMaxDocs` | `3` | 索引里最多列几篇文档，其余提示用 `kb_search` 检索 |
| `boardContextMaxChars` | `700` | 注入的看板快照字符上限 |
| `digestContextMaxChars` | `700` | 注入的「最近进展」字符上限 |
| `maxExtraFolders` | `8` | 一个项目最多挂载几个辅助文件夹 |
| `foldersContextMaxChars` | `600` | 注入的辅助文件夹列表字符上限 |
| `briefMaxChars` | `4000` | `context_brief` / `/hub brief` 的单次输出上限 |
| `maxNotes` | `200` | 每个项目保留多少条 `hub_note` 进展笔记 |
| `maxDocs` | `200` | 每个项目允许的知识库文档数 |
| `maxKnowledgeChars` | `4000000` | 每个项目知识库总字符数上限 |
| `hideResolvedThreads` | `true` | **初始**值：⚙ 里「显示已解决 / 已归档的讨论串」；设置文件一旦存在以它为准。`board_list all=true` 单次仍可看全部 |
| `autoConvergeReports` | `true` | **初始**值：⚙ 里「自动把讨论串回报汇总成任务」（按 `threadId` 幂等） |

## 数据

```
~/.dsh/project-hub/settings.json          看板设置（语言/隐藏/汇总/卡片/排序；本插件自己的）
~/.dsh/project-hub/projects/<projectId>/
  knowledge.json   知识库文档
  board.json       手动任务
  notes.json       项目上下文笔记
  folders.json     辅助文件夹挂载（本插件自己的记录）
```

全部是普通 JSON，原子写入（临时文件 + rename），可以手工备份或编辑。

切换主文件夹不改这里，而是改 `~/.dsh/storages/dsh_threads.json` 与 `~/.dsh/storages/workspace.json`
（写前各留一份 `*.bak-mainfolder-<时间戳>`）。

## 已知限制

- 只读识别 dsh-threads 的存储文件；它的存储格式若改变，项目识别会失效（插件会静默降级为「不注入」而不是报错）。
- 知识库是**词法检索**（CJK 二元组 + 英文词 + 词频归一化），没有向量检索，也没有 LLM 摘要；文档要自己写清楚标题和关键词。
- 摘要不是模型生成的：自动部分来自 dsh-threads 的 `lastReport`，手动部分来自 `hub_note`。主对话自己没回报过的东西不会出现。
- 注入内容按字符截断（每段默认 700-900 字），不是按 token 精确计量。
- 面板除了**辅助文件夹增删**和**主文件夹切换**以外是只读的：建/改/删任务目前只能用
  `board_add` / `board_update` / `/hub task|done|rm`。
- 主文件夹切换依赖 `dsh_threads` / `workspace` 两个 storage domain 的私有字段（dsh-threads 与 DSH 的契约）。
  上游 PR #61 合并后应改用它提供的入口；字段变了对不上时切换会报错并回滚，不会静默写坏。
- 主文件夹切换**当前对话不搬家**：只有重启 DSH 之后新建的会话 / 讨论串才用新目录；面板与 `/hub folder` 都这么写。
- 辅助文件夹的沙箱授权只在 `workspace-write` 生效；`read-only` 下核心工具本来就写不了。
  授权是运行时状态，重启 / resume 后需要重新登记（刷新循环会自动做，最多延迟 10 秒）。
- 轮询刷新：每 10 秒 + agent 状态变化时刷新提示词快照，最坏情况看到的是 10 秒前的看板。
- 看板默认隐藏已解决/已归档的讨论串（⚙ 里可以打开）；一次性看全部用 `board_list all=true` 或 `/hub board --all`。
- 配置里的 `hideResolvedThreads` / `autoConvergeReports` 现在是**初始默认值**：⚙ 里一改就以设置文件为准。
- ⚙ 面板的「项目文件夹管理…」不跳转设置页：DSH 没有公开「打开设置页某个分节」的客户端 API，
  它在同一个面板里渲染**同一个**管理组件（逐行修改，没有批量）。

## 验收记录（2026-11-18，本机 desktop profile）

| 层 | 结论 | 证据 |
|---|---|---|
| 命令 | 通过 | 会话日志 `command/run` + `command/done`；多行 5 条、`add \| 正文` 均生效；`knowledge.json` 落盘 |
| 工具 | 通过 | 项目主对话里模型经 PTC 调用 `tools.kb_search({query:"release"})`，返回 `[k-1] 发布清单 score=0.343` |
| 注入 | 通过（知识库） | 真实 system prompt 中出现：`本项目共享知识库（主对话和每个讨论串都会收到这份索引）。\n## 项目知识库（1 篇…）` |
| 注入（看板/进展） | 通过 | 讨论串 #2 的请求体（`user/message` 记录，12.7KB）里逐字包含 `## 项目看板`、两行讨论串状态、`## 项目进展` 段；KB 则在 `system/message` 里（section vs context 两种注入通道） |
| schema 兼容 | 通过 | `node test/spec-check.mjs` 对照宿主 DSL 校验 10 个工具定义 |
| 逻辑 | 通过 | `node test/harness.mjs` 30 项（含 changedFiles、隐藏规则、汇总幂等、/hub doctor、extraFolders 持久化 / 提示注入 / kb_add 目录校验 / 文件夹路由鉴权、主文件夹切换（两处记录 / 备份 / 拒绝非法路径 / 并发不丢数据 / 回滚）/ `/hub folder` / 路由） |

2026-12-01（0.4.4）：`node test/harness.mjs` **61 项**全绿（新增 7 项：两个探测信号各自成立、无 dsh-threads 的宿主照常加载且零警告、patch id 不冲突、面板三态、槽位 id 不与上游重名、版本探测只看运行中的 profile、版本不符只提示不拦），`node test/spec-check.mjs` 通过。

## 开发（本仓库）

本仓库**没有编译步骤**：`exports` 直接指向 `src/`，浏览器半边就是手写的 `src/client.js`。
唯一由脚本生成的东西是它里面那段内嵌的上游代码：

```sh
npm test              # 宿主检查 + 浏览器半边检查 + 内嵌核对（test/harness.mjs, test/client-checks.mjs, test/vendor-checks.mjs）
npm run sync-client   # 按 vendor/dsh-threads/dist/client.js 重新生成内联段（含 12 处补丁）
npm run check-client  # 只检查内联段是否过期（不写文件；prepublishOnly 会跑）
node test/spec-check.mjs  # 工具定义 vs 宿主 DSL
```

- **内联段的位置**：`src/client.js` 里 `BEGIN VENDORED …` / `END VENDORED …` 两行注释之间，**不要手改**。
- **改了会怎样**：手改了内联段 → `npm test` 里 `vendor: re-running the sync script changes nothing` 失败；
  `vendor/dsh-threads/` 的文件被改 → 对应的 sha256 检查失败。
- **补丁在哪**：`scripts/sync-client.mjs` 的 `PATCHES` 表，每条 = 一个只出现一次的锚点 + 为什么。
  上游换版本时锚点找不到就报错，不会静默少打一条。
- **换上游版本**：见 [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md) 的「重新同步」一节：
  拷新文件 → `npm run sync-client` → `npm test`（哈希、漂移、补丁锚点会一起检查）。

## 与 Team 模式的关系

Team 模式的任务板属于**单个会话的 subagent 树**；本插件的看板属于**一个 dsh-threads 项目**（主对话 + 它的所有讨论串）。两者互补，不会互相写入。

## License

MIT（见 [LICENSE](LICENSE)）。

---

<a id="english"></a>

# dsh-claude-project-ui (English)

**Want the Claude Projects project UI? In DeepSeek Harness, this is it.**

One "Project board" tab in the right sidebar lays **projects · threads · tasks** out on a single page:
the current project pinned on top, the rest by recent activity, and each project's threads and tasks
expand right below it — no extra level to click through. A project can also mount **several extra
folders** (picked with the OS folder chooser), and each thread's **report rolls up into a board task**.
Bilingual panel; settings live in the panel.

> **Since 0.5.1 the thread capability is built in** (vendored `@kyf-eng/dsh-threads` 0.2.0, MIT): one
> package gives you the full project / thread / task experience, **no second install required**. If you also
> installed and enabled upstream `@kyf-eng/dsh-threads`, this plugin still mounts and renders ours, and the
> board offers a one-click "Disable it" (never automatic) — see [Compatibility](#compatibility).

## Credits

**The "project → thread → task" workflow here is built on top of [`@kyf-eng/dsh-threads`](https://github.com/Kyf-eng/dsh-threads),
by fky (GitHub [Kyf-eng](https://github.com/Kyf-eng); npm maintainer `kyf-eng`), released under **MIT**
(`Copyright (c) 2026 fky`).** None of this board would exist without it. What this project adds on top: the
project board (projects / threads / tasks on one page), multiple extra folders per project, context briefs and
the knowledge base, thread reports rolled into tasks, and the bilingual panel with in-app settings — added
**on top of** it, not a rewrite.

**Since 0.5.1 this package contains its code** — a real redistribution, not just "built on top":
`vendored at 469f32c` (fork tag `v0.2.0-baseline` = npm `0.2.0`, every file pinned by sha256), MIT,
`Copyright (c) 2026 fky`. The license text is kept byte for byte in
[`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE); the provenance, hashes and the **7 changes we
made** are listed in [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md), and the full
third-party statement is in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Why merge into our single client bundle instead of loading it as a second plugin: a DSH package can serve
exactly one client entry (`exports["./client"]`), so upstream's browser half can only live inside ours, while
the host half is `import`ed and mounted in our own scope. The file-and-line evidence is in
[`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md).

## Three things it does best

1. **Projects / threads / tasks on one page** — current project pinned, the rest ordered by activity; thread state, task progress and last-active time all visible without opening anything.
2. **Several extra folders per project** — add directories beyond the main folder with the **OS folder chooser**; every session gets them as writable sandbox roots, and new threads are handed the absolute paths.
3. **Thread reports become tasks** — each report rolls up into a board task, deduplicated by `threadId` (done / doing / pending / blocked); read the board, skip the bookkeeping.

## Coming from Claude Projects

Same needs, an existing shape in Claude Projects; in DeepSeek Harness the shape differs, but the mapping is direct:

| In Claude Projects | Here |
|---|---|
| A project list; sessions only after opening one | Every project on one "Project board" page: current project pinned on an accent card, the rest by last activity, each row carrying thread count / task count / last active |
| Sessions inside a project | Threads (built in, no second install; knowledge, briefs and folders work the same way) |
| Project instructions / knowledge | Project rules injected into every thread + the `kb_*` knowledge base + the brief attached to each thread |
| One working directory per project | Extra folders beyond the main folder (OS folder chooser, per-session sandbox grants) |
| Keeping your own todo list | Board tasks; thread reports roll up automatically, deduplicated by `threadId` |

Not a per-feature clone — two different products: this plugin runs on DeepSeek Harness and treats
`@kyf-eng/dsh-threads` as optional. Per-item differences are in [What goes beyond Claude Projects](#what-goes-beyond-claude-projects).

## A sharper lead / thread split

This is not only extra features — it tightens the division of labour so the **main conversation leads and
threads do the hands-on work**:

- **The main conversation opens threads on its own**: with `offerApproval: "open"` it no longer asks for
  confirmation first, delegates when it judges the work belongs in a thread, and returns to you immediately
  without waiting or polling
- **Reports roll up automatically**: each thread report becomes a board task (idempotent, keyed by
  `threadId`) — no manual bookkeeping
- **Context flows without you**: project brief, board snapshot and other threads' progress are attached to
  every new thread from its first step
- **Up to 6 concurrent threads** (dsh-threads defaults to 3, and at the cap it answers "or do the work in the
  main conversation")
- The goal is to bring the **Claude Code (the Opus 5.5 generation)** project experience over as closely as
  possible: project → threads → reports → keep delegating

### The two settings that make it behave this way

This plugin does not touch dsh-threads' prompt; the behaviour comes from that plugin's own dispatcher prompt
plus these two switches:

```yaml
- id: dsh-threads
  name: '@kyf-eng/dsh-threads'
  config:
    offerApproval: "open"   # open the thread right away instead of asking first
    maxRunning: 6           # up to 6 concurrent threads (default 3)
```

Quit DSH completely and start it again after editing.

## What goes beyond Claude Projects

The same job — projects, threads, tasks — but shaped a little differently in DSH. Only the differences the code
actually implements, one line each; the sections below carry the detail.

| Capability | Claude Projects | This plugin |
|---|---|---|
| Project overview | A project list; sessions appear after you open one | Every project on one sidebar page: the current project on a top card with an accent rail, the rest ordered by last activity, each row carrying thread count / task count / last active |
| Extra folders | One working directory per project | A project can mount extra folders: each session gets them as writable sandbox roots (when the host exposes a sandbox policy), new sessions are told the absolute paths, and `kb_add` only reads inside the main folder or a mounted one |
| Folder entry points | Project settings only | Three entries share one dialog and one write path: "Change…" on the board card, one row per project on the settings page, and "⚙ More folders…" in dsh-threads' own settings card |
| Board settings | None | ⚙ at the top of the board: language, show resolved/archived, roll reports into tasks, other cards collapsed/expanded by default, sort, folder management — applied immediately and stored in this plugin's own `settings.json`, no config edit, no restart |
| Bilingual | UI follows the app language | 119 strings in both tables; pin 中文 or English in ⚙ and the panel re-renders at once, no `cordis.yml` edit |
| Reports become tasks | No cross-session task board | Each thread report becomes a task, deduplicated by `threadId` (done / doing / pending / blocked); resolved threads stop creating new ones |
| Choosing a folder | Pick once when creating or moving a project | Both the main-folder switch and every "add extra folder" can open the OS folder chooser (Electron dialog on Desktop, the host picker elsewhere); with no chooser the button is not rendered and a typed path still works |

Not a claim of replacement: this plugin runs on DeepSeek Harness, and the thread capability is now built in (vendored `@kyf-eng/dsh-threads`, MIT).
The table only says how the same needs are solved here; anything without code behind it is left out.

## Features

### Knowledge base

| Tool | Purpose |
|---|---|
| `kb_add` | Add a document (same title = replace); inline body, or a `path` to read from disk |
| `kb_list` | List id, title, size and tags |
| `kb_search` | Mixed Chinese/English retrieval (CJK bigrams + English words); returns snippets and document ids |
| `kb_get` | Read one document by id, paginated (`offset` / `limit`) |
| `kb_remove` | Delete a document |

Limits: 200 documents, 4M characters and 400k characters per document, per project (configurable).

### Board

Thread state is owned by dsh-threads and read-only here:
`#3 write docs — needs decision · dsh-threads/3-ab12cd`. Manual tasks live separately
(`b-<n>`) with statuses pending / doing / blocked / done.

| Tool | Purpose |
|---|---|
| `board_add` / `board_update` | Create or update a manual task (threads can use it to report their own progress) |
| `board_list` | Merged view: live thread state plus manual tasks |
| `hub_note` | Record one line of project context (a decision, a constraint) visible to every session |

### Context

| Entry point | Purpose |
|---|---|
| `context_brief` tool / `/hub brief` | Compose the project brief and paste it into `thread_open.task` |
| Automatic injection | Every project session (main conversation and each thread) receives: the knowledge index, a board snapshot and recent progress from other threads |

### Commands

```
/hub status                  Which project am I in, how much knowledge / how many tasks
/hub board [--all]           The board (resolved/archived threads hidden by default)
/hub task <title>            Add a manual task
/hub done <b-N>              Mark a task done
/hub rm <b-N>                Delete a task
/hub doctor                  Self-check: data dir, thread storage, injection budget
/hub kb [query]              List the knowledge base, or search it
/hub brief                   Project brief
/hub note <text>             Record one line of project context
/hub folders [add|rm <path>] Auxiliary folders: list / mount / unmount
/hub folder [<path>]         Show / switch the project main folder (this conversation stays put; new sessions after a restart)
/hub add <title> | <body>    Add a knowledge document (body optional)
```

You can paste several lines at once: each line starts with `/hub` (or only the first line does),
and they run in order with a per-line report. A trailing `→ note` is treated as a comment.

## Board panel (sidebar)

The browser half registers a tab in the **right-hand sidebar pane**, next to dsh-threads' thread list (the
session header also gets a "▤ Project board" button that opens it). The layout has two layers instead of
one flat list of projects:

- **Top: the current project**, one card of its own. A 3px accent rail on the left, the project name, the
  path in 11px monospace; "Change folder…" in the top right opens the shared dialog, the chevron expands
  the thread and task rows, and an "Auxiliary folders (N)" section collapses underneath.
  "Current" means the project of the conversation the panel was opened next to: the panel sends its session
  id, the host resolves it against dsh-threads' records. When nothing resolves, no card is promoted and the
  list is simply ordered by activity.
- **Divider**: a 2px rule carrying "Other projects · N" that **sticks to the top while scrolling**.
- **Other projects** sort by newest activity (the newest of the project record and all its threads) and each
  is a compact card — name, thread and task counts, last active — that expands into its rows on click.
  Cards are separated by a 1px hairline plus 12px of space.
- **Thread row** = 6px status dot + `#n` + title (single line, ellipsised) + state word on the right.
  Dot colours: running = blue, to do = grey, blocked / needs a decision = orange, done / resolved = green,
  idle / stopped = light grey.
- **Task row** = status pill + task id + subject + a "+" on the right that copies the id for `/hub done <id>`.
- An empty state is one faint line, not a block; "Refresh" reloads.
- Data comes from the host half's `POST /project-hub/board` and is **read-only**.
- Left of "Refresh" there is a **⚙ board settings** popover (the same portal, 360px wide):
  language (follow the app / 中文 / English — a manual choice beats the app language, and the follow
  option shows the current app language in parentheses), show resolved and archived threads (off by
  default), roll thread reports into tasks (on by default), whether "other projects" cards start
  expanded, the sort order (last active / name), and "Manage project folders…".
  **Every change applies immediately and is persisted**, no restart: it lives in this plugin's own
  `settings.json`, never in dsh-threads' storage. Hiding threads and rolling up reports are host-side
  behaviours, so the host reads the same file.
- ⚙ carries a **Project conventions** section (the board has its own entry, below): it lists every convention of the current
  project (each removable) above an input and an "Add" button. With none written it offers three
  one-click examples ("Run npm test before committing", "Never commit on your own", "Answer in Chinese").
  A convention *is* a knowledge-base entry — the same store `kb_add` and `/hub add <title> | <body>` write —
  so documents added from the model side appear here too, and a save refreshes the text injected into the
  main conversation and every thread right away. The board is the primary entry, not the settings: with no
  convention it shows "No project conventions yet — write one…", with some it shows "Project conventions · N —
  open to edit". Both doors open the same editor — redundant on purpose, never either/or.
- A project row's ⋮ → **Settings** opens **dsh-threads' own settings dialog**; its tabs are now
  **General / Memory / Environment / Usage** (Environment is ours: the main folder and the auxiliary folders moved there
  from General). This plugin injects three blocks into the matching tabs: Project conventions → Memory (after
  dsh-threads' own instructions block), Usage → the end of the Usage tab, Auxiliary folders → Environment (after the
  folder block). All three are rendered with the dialog's own block/title/hint classes. The menu's new Rename item (with a
  monochrome pencil icon) opens that same dialog and puts the caret in its own name field. Goal and instructions remain
  upstream's controls. The Memory tab also carries an **Auto memory** block: whether `dsh-auto-memory` is missing,
  installed-but-disabled, or enabled; the first two get one button (through DSH's plugin manager). When enabled the primary
  action is **Open memory**, which calls DSH's `layout.selectPanel("auto-memory")` to jump to that package's own Memory
  panel (falling back to the literal path "left navigation → Memory" if this host cannot). The block says plainly that the
  package has **no separate DSH settings** — toggles, limits and import/export live in its panel's Settings tab — and the
  five usage paragraphs are folded behind "How to use it (expand)". This plugin is the entry point, never a memory system.
- **One row of project entries in the current-project card** (all in the board, no trip to settings):
  - **Project goal**: the multi-line "What are you trying to do?" field. Saving writes dsh-threads' own project record
    (the same `goal` field `context_brief` prints as "目标：", never a copy) and injects it into the main conversation
    and every thread; ⌘/Ctrl+Enter saves too.
  - **Folders · N**: opens the existing folder dialog (main-folder switch and auxiliary mounts live there).
  - **Usage** (collapsed): total plus the four buckets (uncached input / output / cache read / cache write), then one
    row per thread with "output · tokens · share". The share denominator is **the sum of this project's threads**
    (the main conversation is not one of them). A thread without numbers shows `—`; the host computes it in the
    background through DSH's session query and caches it in this project's `usage.json`, so the next visit is instant —
    the panel never waits for it. Counts above ten thousand read as 万/亿, with the exact number on hover.
  - **Name / icon, archive**: both go through dsh-threads' own API (`projects.update` / `projects.archive`); archive
    takes a second click, and its storage file is never rewritten. Where the API does not exist, no fake button.
    Icons are its **monochrome** `PROJECT_ICON_PATHS` ids (never emoji): a manual pick wins; with none (the default
    `folder`) a stable hash of the project picks one from the same set, folder excluded — the same project looks
    the same on every open.

Visual rules (both themes, without touching the theme): 8px spacing grid, radius 10, border
`rgba(127,127,127,0.18)`, hover wash `rgba(127,127,127,0.06)`, **no large shadows**, type at 12/13px,
paths in 11px monospace.

The panel only exists in the Web GUI (`desktop` / `web` profiles). `tui` and headless have no
sidebar and fall back to the `/hub board` command and the `board_list` tool.

## Mounted folders (additional directories)

A project can mount extra **auxiliary folders** on top of its main folder (Claude Code's additional
directories idea). Add or remove them in the current-project card's "Auxiliary folders" section, in the
folder dialog, or by command:

```text
/hub folders                 list mounted folders
/hub folders add <path>      mount one (absolute, or ~/…)
/hub folders rm <path>       unmount one
```

Behaviour and boundaries:

- **This plugin's own record**: `projects/<id>/folders.json`. It never writes dsh-threads'
  `dsh_threads.json`; each plugin owns its data and removing either leaves the other readable.
- Paths are stored as **physical absolute paths** (`realpath`): the DSH sandbox rejects an extra
  root spelled through a symlink; missing or non-directory paths are refused.
- **System prompt**: every project session (main conversation and each thread) gets the mount list
  as a `project-hub/folders` section.
- **Sandbox**: the host half calls `ctx.sandboxPolicy.registerWritableRoot(session, dir)` for every
  live session of the project, so under `workspace-write` the core file tools and bash can write
  those directories. Grants are runtime-only and per session: the 10-second sweep re-registers them
  after a restart / resume / fork. `read-only` grants no writes; on Windows process confinement
  ignores extra roots (the harness file tools honour them).
- **Our own file tool honours them**: `kb_add`'s `path` accepts files under the main folder and
  the mounted folders only; any other path fails with the available mounts listed (it reads with the
  plugin's own rights, so it enforces the boundary itself).
- When a grant cannot be made (no `sandboxPolicy` service, a deleted directory, a non-directory),
  the panel says so explicitly instead of pretending the mount works.

## Switching the main folder (effective after a restart)

The "Change folder…" button on the main-folder row (or `/hub folder <absolute path>`) opens the
system folder chooser; type a path in the same block when no chooser is available. Then:

- **Two records move together, or nothing does**:
  - `~/.dsh/storages/dsh_threads.json` → `tables.projects[<id>].folder`: what dsh-threads renders and
    what this panel reads directly (no second copy of the truth here);
  - `~/.dsh/storages/workspace.json` → `tables.workspaces[<workspaceId>].path`: **a new session's
    directory is read from here**. Writing only the first one would show a new folder while new
    sessions still opened the old one; so when the second write cannot be made, the whole switch fails
    and nothing changes.
- **Backup first**: each storage file gets a `<file>.bak-mainfolder-<timestamp>` copy. Writes go
  through the storage domain dsh-threads / DSH already opened (authoritative memory, serialised write
  chain); when the host exposes no such service the writer degrades to "re-read → atomic rename" and
  the panel says this switch wrote the files directly.
- **Validation**: the target must exist and be a directory and is canonicalised (`realpath`, no
  trailing slash, symlinks resolved). `/`, `/Applications`, `/System`, `/Library`, `/usr` and the
  other system roots are refused, as are the home directory itself, `~/.dsh` (and anything under it),
  `~/.ssh` and this plugin's own data directory. A directory another DSH workspace already claims is
  refused too (DSH's startup consistency check would fail).
- **No silent failure**: the writer reads both records back, and on any mismatch or error it rolls
  both back and shows the reason (including the backup paths) in the panel.
- **What actually changes, honestly**: DSH caches workspace records in process memory, therefore

  > **New sessions and threads use the new folder only once DeepSeek Harness restarts; this
  > conversation stays in its original folder until then.**

  The write path never touches a live session's working directory (it only writes those two records),
  which is exactly why the current conversation does not move. The panel and `/hub folder` say so;
  neither claims the switch is immediate.
- **Coupling risk**: the `dsh_threads` / `workspace` domain names and fields are dsh-threads' and
  DSH's private contracts. Once upstream PR #61 lands, this should switch to its official entry point.
  If a field stops matching, the switch fails and rolls back instead of corrupting a record.
  See [`docs/folders-feasibility.md`](docs/folders-feasibility.md).

## Three entry points for folders (one component set, one write path)

There are three places to change a folder and they behave the same way: all of them open the **same dialog**
and all of them go through the host half's single write path in `src/mainfolder.js` (backup → realpath →
validate → serialise → read back → roll back). There is no second implementation.

| Entry | Where | Scope |
| --- | --- | --- |
| **A** | "Change folder…" plus the "Auxiliary folders" section on the board's **current-project card** | the current project only |
| **B** | a new "Project folders" section on the settings page | **one row at a time**, any project or workspace |
| **C** | a "⚙ More folders…" button injected into dsh-threads' own "Project settings → General → Folder" card | the project that card belongs to |

All three state the same thing:

> Changes are written into dsh-threads' project record and the DSH workspace record; dsh-threads' own
> settings panel shows them only after a DSH restart (it reads its own client store and does not subscribe
> to storage changes).

Details:

- **B deliberately has no "change everything"**: one stray click must never rewrite a dozen project records,
  so it only edits one row at a time. A project row moves the project record and the workspace record
  together; a workspace row moves only the workspace record. A workspace a project owns **cannot** be edited
  on its own — the request is refused and points at the project row, because both records must move together.
  A workspace no project uses can be moved alone (workspace.json only, with the same backup / read-back /
  rollback).
- **C's injection contract**: a `MutationObserver` looks for the `.dsht-setting-path` anchor inside
  dsh-threads' folder card; no anchor means **no injection at all**; repeated triggers are **idempotent**
  (one button per card, its copy refreshed with the language); every DOM read and write is inside
  `try/catch`, so a changed DOM structure costs the button and never throws into the host or blanks the UI.
  The card shows that project's folder path, and the button resolves it back to a project record before
  opening the shared dialog.

### The folder dialog (from 0.4.1)

All three entries open the same dialog, and it has exactly these blocks:

```text
Project name (bold)
Current main folder
/Users/me/code/app                       ✕
[Change…]  Type a path                     Saved (2s)
──────────────────────────────────────────────
Auxiliary folders  (2)
  ▱ /Users/me/data              [Remove]
  ▱ /Users/me/notes             [Remove]
  [/Users/me/another____]  [Add]
Auxiliary folders become writable sandbox roots for every session; changes are written to dsh-threads
records, whose settings panel syncs after a restart.
```

- The dialog **portals into `document.body`** (container `#project-hub-dialog-root`, `role="dialog"`,
  `aria-modal="true"`), so neither the sidebar panel, the settings sheet nor dsh-threads' own modal can sit
  on top of it: a `z-index` on a `position: fixed` node is only ranked inside its own stacking context, and
  one `transform` on an ancestor is enough to trap it.
- Opening locks `body` scrolling; **Esc** closes and **clicking the scrim** closes.
- The only success feedback is "Saved", which clears itself after 2 seconds — no toast, no alert, no prose.
- Paths are single-line with an ellipsis; hover shows the full path.
- The longer explanations (sandbox grants, the restart boundary, why two records must move together) live in
  the sections below; the dialog keeps one footnote line.

## Bilingual (follows the app language)

**How to switch to English**: sidebar footer → Settings → General → the **Language** row → pick
`English` (the row comes from DSH's own `dsh-client-locale`, so the core and other plugins follow too).
No reload: this plugin's panel, dialog, settings page and injected button re-render immediately.

Every string the panel, the dialog, the settings page and the injected button show lives in the
`MESSAGES.zh` / `MESSAGES.en` tables in `src/client.js` (119 keys each; a test asserts both sides carry
exactly the same keys, no empty copy, and no key that nothing shows):

- The language comes from DSH's **locale service** (`dsh-client-locale`): `ctx.locale.getLocale()` reads the
  active language, `ctx.on("locale/change")` follows a switch, and `ctx.locale.register("project-hub",
  { zh, en })` registers the dictionaries. Switching the language re-renders the panel, dialog and settings
  page immediately — no reload.
- **Missing-key fallback order: active language → English → Chinese → the key itself.** English is the
  backstop, so an untranslated key degrades to English instead of showing `board.section.others`.
- Text rendered by the host (the sidebar tab label) is supplied as a thunk, so it follows the next host render.

## Compatibility

**Runtime**: DeepSeek Harness `>=0.2.1-rc.2 <0.3.0`; the sidebar exists in the Web GUI, and `tui` / headless fall back to `/hub board`.

### Two tiers: the built-in copy, or your own upstream

**Default (almost everyone): this package alone is complete.** It contains `@kyf-eng/dsh-threads` 0.2.0
(vendored, MIT) — threads, projects, tasks and the sidebar thread list are all here.

**Second tier (you installed and enabled upstream): both run, our UI stays, and the board offers to
disable the other copy.** When the profile's `package.json` lists `@kyf-eng/dsh-threads` in
`dsh.profile.bundles`, DSH loads it; this plugin **no longer steps aside** — it still mounts its own copy and
still renders our board. Two owners cannot share the `dsh_threads` storage domain (the second `open` fails
with `DomainError('already-open')`), so the top of the board shows a warning: "The official dsh-threads is
running too, and the two conflict. Disable it", with a button that calls
`pluginManager.setBundleEnabled('@kyf-eng/dsh-threads', false)` and then says "Disabled; restart DSH to
apply". **We never disable another plugin automatically** — you must click.

| Tier | Who provides threads | Data file | Note |
|---|---|---|---|
| Only this package | the built-in copy (0.2.0) | `~/.dsh/storages/dsh_threads.json` | a DSH package serves one client entry, so the built-in half is merged into our bundle |
| This package + upstream enabled | both mount; the board offers to disable upstream | **the same file, the same format** | one domain, one owner; one click leaves ours |
| This package + upstream installed but not enabled | the built-in copy | same | saved in `dependencies` but absent from `bundles` = not loaded, so ours takes over |

**How the host decides** (`vendorDecision()` in `src/threads-vendor.js`, a pure function with tests) —
**all four branches mount our copy**; they only differ in whether "upstream is enabled" is reported:

1. listed in `dsh.profile.bundles` → mount + `upstream.enabled` (`profile-bundled`);
2. `storageDomain.get("dsh_threads")` already has a handle → mount + `upstream.enabled` (`domain-open`);
3. a `dsh-threads` runtime is in the Cordis registry → mount + `upstream.enabled` (`runtime-registered`);
4. the manifest is unreadable / unclear → mount (`profile-unknown`), no upstream signal.

**What a real conflict looks like**: the second `open` throws `already-open`. The host catches it (one
readable line in the log), the panel **still renders the shell**, and the data area shows "The thread data is
held by another dsh-threads" with the same "Disable it" button — no blank page, no swallowed error.

**The browser half**: our bundled thread UI only mounts when the host confirms `owner=vendored` (registering
the same slots twice is the one thing to avoid); the board itself is always ours.

**Data compatibility**: both tiers write the same `dsh_threads` domain in the same file with the same tables
(`threads` / `projects` / `mains` / `proposals`), so switching tiers loses nothing. Verified in an isolated
profile: a copy of the real 388 KB `dsh_threads.json` with only this package installed gave 28 projects, 8
with threads; installing and enabling upstream on top gave the same 28 projects from the same file.

**Known limitation**: if your upstream package is in `bundles` but its loader row is `disabled: true`, this
plugin treats the manifest as "upstream enabled" and shows the disable banner. Fix: click disable, or remove
the package entry/row from the profile.

### What each plugin owns

Each side owns one layer; this plugin never writes its project or thread data:

| Capability | `@kyf-eng/dsh-threads` | This plugin `dsh-claude-project-ui` |
|---|---|---|
| Project / thread creation and lifecycle | ✅ owned there | Read-only detection, never writes its data |
| Main conversation as lead, opening threads | ✅ prompt + `thread_open` | — |
| Project-level instructions every thread sees | ❌ main conversation only | ✅ short rules injected into the main conversation and every thread |
| Cross-thread board | ❌ | ✅ sidebar panel + `/hub board` + `board_list` tool |
| Brief when opening a thread | hand-written `task` text | ✅ `context_brief` assembles it |
| Thread reports rolled up as tasks | ❌ | ✅ idempotent rollup keyed by `threadId` |
| Startup context for a new thread | — | ✅ project brief + board + other threads' progress |
| Auxiliary folders (additional directories) | PR #61, unreleased | ✅ own record + prompt list + sandbox writable roots |
| Switching the project main folder | PR #61, unreleased | ✅ implemented here (writes the dsh-threads project record + the DSH workspace record; new sessions follow after a restart) |

The two plugins are decoupled through **storage files plus a storage-domain write chain**: this plugin
never imports dsh-threads modules and normally only reads its storage. Exactly one write path —
switching the main folder (`src/mainfolder.js`) — touches dsh-threads' project record and DSH's
workspace record, through the domain handle dsh-threads already opened, with a backup and a rollback.
Uninstalling either leaves the other working; if dsh-threads changes its storage format, this plugin
silently degrades to "no injection" instead of throwing.

### Versions and compatibility

**This plugin was verified against `@kyf-eng/dsh-threads` 0.2.0 only**, and against our pinned fork: tag
[`v0.2.0-baseline`](https://github.com/lanechenhku/dsh-threads/releases/tag/v0.2.0-baseline) = upstream
release commit `469f32c` (the five files npm 0.2.0 publishes match it byte for byte; see
[`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)). As of 2026-12-01 npm still lists 0.2.0 as latest.

- **No chasing upstream**: a new upstream release does not automatically re-qualify this plugin — that is what
  keeps "always based on our fork" true.
- **Installing the pinned build**: `dsh plugin --profile <name> add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'`,
  or in the profile's `package.json`: `"@kyf-eng/dsh-threads": "github:lanechenhku/dsh-threads#v0.2.0-baseline"`.
  The package name stays the same; only the install source changes.
- **One-click install of upstream: a fallback, not the normal path.** Since 0.5.1 the thread capability is
  built in, so this entry point does **not** appear by default. It shows up in exactly one abnormal state:
  no provider at all (neither our copy nor a working upstream — row disabled, broken install, or `bundles`
  edited without a restart). The project board then says the threads come from your enabled upstream package,
  which is not loading, and offers a button: click twice (the second click confirms writing into this machine's
  profile) and the pinned build is installed and enabled —
  DSH runs pnpm, appends `dsh.profile.bundles`, rolls back on failure. If any version is already installed the
  button is not offered; when only "enable" is missing it reads "The package is here — enable it". See
  [`docs/two-installs-problem.md`](docs/two-installs-problem.md) for the evidence.
- **A different version installed**: one line appears above the board — "Installed dsh-threads is X; this plugin
  was verified on 0.2.0 only, behaviour may differ" — a heads-up, not an error, and it blocks nothing. An
  unreadable version says nothing at all.
- **Found an incompatibility**: open an issue, and we record it in CHANGELOG / `docs/dsh-threads-baseline.md`;
  falling back to the pinned tag always works.

## Privacy & data

- **What it reads**: `~/.dsh/storages/dsh_threads.json` (metadata for projects, threads, tasks and their reports), the running profile's `package.json` and cordis config (whether upstream is installed and enabled, whether the one-click install button applies), and the workspace directories you **explicitly mounted**.
- **What it never does**: no outbound calls, telemetry or reporting. The vendored dsh-threads 0.2.0 was audited line by line: **zero** http requests; its only `fetch` is the same-origin `api/dsh-threads`; its only child process is `execFile('git')` (rev-parse / cat-file / worktree / branch).
- **Where the data lives**: local files only, nothing is uploaded; sandbox grants are DSH's decision and this plugin never widens them (extra folders only become `workspace-write` roots).
- **One honest boundary**: `dsh_threads.json` is **global**, not per-profile, so every project's name, path and thread titles on this machine are visible to this plugin process (the board exists to lay them out). Run different identities under different `DSH_HOME` values if that matters.

## Install

Requires DeepSeek Harness 0.2.1-rc.2 through 0.3.0.

### Desktop app (`desktop` profile)

**Do not** use `dsh plugin --profile desktop ...`: that profile is owned exclusively by the
Electron app, and the CLI refuses unconditionally
(`profile "desktop" is managed exclusively by the Electron application`) whether or not the app is
running.

Two working paths:

1. **Settings → Plugins → Marketplace**, search `dsh-claude-project-ui`, install, restart.
2. **Manual install** (offline, or when handing over a tarball):

```sh
mkdir -p ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui
tar xzf dsh-claude-project-ui-0.2.0.tgz -C /tmp/pkg
cp -R /tmp/pkg/package/. ~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui/
```

Then edit `~/.dsh/profiles/desktop/package.json`: add
`"dsh-claude-project-ui": "^0.2.0"` to `dependencies` and append `"dsh-claude-project-ui"` to
`dsh.profile.bundles`, then quit DSH completely (⌘Q) and start it again.

> Adding the dependency without the `dsh.profile.bundles` entry does not load the plugin — DSH
> only mounts plugins from the bundles layer.

### Other profiles (`web` / `tui` / custom)

Those are started from the CLI, so the plugin manager works normally:

```sh
dsh plugin --profile web add dsh-claude-project-ui
```

### Uninstall

Desktop app: remove it from `dependencies` and `dsh.profile.bundles`, delete
`~/.dsh/profiles/desktop/node_modules/dsh-claude-project-ui`, restart.
Other profiles: `dsh plugin --profile web remove dsh-claude-project-ui`.

Data stays in `~/.dsh/project-hub/`; uninstalling does not delete it.

## Quick start (3 steps)

After installing and **quitting DSH completely and starting it again**:

```text
/hub status        which project am I in, how much knowledge / how many tasks
/hub note release gate is node test/harness.mjs
/hub add release checklist | 1) run tests 2) npm pack 3) gh release
/hub brief         a project brief to paste into thread_open.task
```

The "Project board" tab in the right pane should now show the task and thread state you just added; `tui` / headless
have no sidebar, so use `/hub board` there. When you open a new thread it starts with the project brief, the board
snapshot and recent progress already attached.

## Configuration

Override in the profile's `cordis.patch.yml`:

```yaml
- id: dsh-claude-project-ui
  name: "dsh-claude-project-ui"
  config:
    dataDir: ""                      # default ~/.dsh/project-hub
    threadsStorage: ""               # default ~/.dsh/storages/dsh_threads.json
    threadsProfilesDir: ""           # default ~/.dsh/profiles: read-only source for "which dsh-threads version is installed"
    workspaceStorage: ""             # default: workspace.json next to threadsStorage (written on a folder switch)
    knowledgeIndexMaxChars: 280
    kbIndexMaxDocs: 3
    boardContextMaxChars: 700
    digestContextMaxChars: 700
    maxExtraFolders: 8               # auxiliary folders a project may mount
    foldersContextMaxChars: 600      # cap for the injected mount list
    briefMaxChars: 4000
    maxNotes: 200
    maxDocs: 200
    maxKnowledgeChars: 4000000
    hideResolvedThreads: true        # hide resolved/archived threads in the board and injection
    autoConvergeReports: true        # roll thread reports up into board tasks (idempotent)
```

| Field | Default | Effect |
|---|---|---|
| `dataDir` | `~/.dsh/project-hub` | Root for knowledge, tasks and notes; pointing it elsewhere gives you a separate set of projects |
| `threadsStorage` | `~/.dsh/storages/dsh_threads.json` | Read-only for detection; also written when the main folder is switched (see above). A format change degrades to "no injection" |
| `threadsProfilesDir` | `~/.dsh/profiles` | Read-only; lets the panel learn which dsh-threads version this profile has, only to say "not verified on 0.2.0". Unreadable means no remark |
| `workspaceStorage` | `workspace.json` next to `threadsStorage` | Written only on a folder switch: a new session's directory comes from `workspaces[].path` here; a wrong value makes the switch fail and roll back |
| `knowledgeIndexMaxChars` | `280` | Character cap for the injected knowledge index |
| `kbIndexMaxDocs` | `3` | How many documents the index lists before pointing at `kb_search` |
| `boardContextMaxChars` | `700` | Character cap for the injected board snapshot |
| `digestContextMaxChars` | `700` | Character cap for the injected recent-progress digest |
| `maxExtraFolders` | `8` | Auxiliary folders a project may mount |
| `foldersContextMaxChars` | `600` | Character cap for the injected auxiliary-folder list |
| `briefMaxChars` | `4000` | Cap for one `context_brief` / `/hub brief` result |
| `maxNotes` | `200` | Progress notes kept per project |
| `maxDocs` | `200` | Knowledge documents allowed per project |
| `maxKnowledgeChars` | `4000000` | Total knowledge characters allowed per project |
| `hideResolvedThreads` | `true` | **Initial** value for the ⚙ "show resolved and archived threads"; once set, `settings.json` wins. `board_list all=true` always shows everything for one call |
| `autoConvergeReports` | `true` | **Initial** value for the ⚙ "roll thread reports into tasks" toggle (idempotent by `threadId`) |

## Data

```
~/.dsh/project-hub/settings.json          board settings (language / threads / cards / sort; ours)
~/.dsh/project-hub/projects/<projectId>/
  knowledge.json   knowledge documents
  board.json       manual tasks
  notes.json       project context notes
  folders.json     auxiliary folder mounts (this plugin's own record)
```

Plain JSON, written atomically (temp file + rename); safe to back up or edit by hand.

A main-folder switch does not touch this directory: it writes `~/.dsh/storages/dsh_threads.json` and
`~/.dsh/storages/workspace.json`, keeping a `*.bak-mainfolder-<timestamp>` copy of every file it changes.

## Known limitations

- Project detection reads dsh-threads' storage file. If that format changes, detection breaks and
  the plugin silently degrades to "no injection" rather than erroring.
- Retrieval is **lexical** (CJK bigrams + English words + term-frequency normalisation): no vector
  search and no LLM summarisation, so write clear titles and keywords.
- Summaries are not model-generated: the automatic part comes from dsh-threads' `lastReport`, the
  manual part from `hub_note`. Nothing the main conversation never reported will show up.
- Injection is truncated by characters (700–900 per section by default), not by tokens.
- The panel is read-only apart from **adding/removing auxiliary folders** and **switching the main
  folder**: creating, changing or deleting tasks today means `board_add` / `board_update` /
  `/hub task|done|rm`.
- Switching the main folder depends on the private fields of two storage domains (`dsh_threads` and
  `workspace`). Once upstream PR #61 lands this should move to its entry point; if a field stops
  matching, the switch errors out and rolls back rather than corrupting a record.
- Switching the main folder does **not** move the current conversation: only sessions and threads
  created after a DSH restart use the new directory, and the panel plus `/hub folder` say exactly that.
- Auxiliary folder grants only take effect under `workspace-write`; `read-only` grants nothing.
  Grants are runtime state that must be re-registered after a restart / resume (the sweep does it,
  so it can lag up to 10 seconds).
- Refreshes are polled: every 10 seconds plus on agent status changes, so a snapshot can be up to
  10 seconds stale.
- The board hides resolved/archived threads by default (the ⚙ popover can show them);
  `board_list all=true` or `/hub board --all` shows everything for one call.
- The ⚙ "Manage project folders…" does not jump into the settings page: DSH exposes no client API to open
  a specific settings section, so it renders the same manager component inside the popover instead
  (one row at a time, no bulk action).
- `hideResolvedThreads` / `autoConvergeReports` in the config are **initial defaults** only: once the panel
  toggle is used, the settings file decides.

## Verification record (2026-11-18, local desktop profile)

| Layer | Result | Evidence |
|---|---|---|
| Commands | Pass | Session log `command/run` + `command/done`; a 5-line paste and `add \| body` both worked; `knowledge.json` written |
| Tools | Pass | In the project's main conversation the model called `tools.kb_search({query:"release"})` through PTC; returned `[k-1] release checklist score=0.343` |
| Injection (knowledge) | Pass | Real system prompt contained the shared-knowledge section |
| Injection (board/progress) | Pass | Thread #2's request body (`user/message`, 12.7 KB) contained `## 项目看板`, two thread rows and `## 项目进展` verbatim; knowledge rode in `system/message` (section vs context channels) |
| Schema compatibility | Pass | `node test/spec-check.mjs` validates all 10 tool definitions against the host DSL |
| Logic | Pass | `node test/harness.mjs`, 30 checks (changedFiles, hiding rules, rollup idempotency, `/hub doctor`, extraFolders persistence / prompt injection / kb_add path boundary / folder route auth, main-folder switch (both records, backup, refused paths, concurrent writes, rollback), `/hub folder`, the route) |

2026-12-01 (0.4.4): `node test/harness.mjs` **61 checks** pass (7 new: each probe signal on its own, a host without dsh-threads loading with zero warnings, the patch id not colliding, the three panel states, slot ids that do not collide with upstream, the version probe trusting only the running profile, and a version mismatch warning without blocking), and `node test/spec-check.mjs` passes.

## Development (this repository)

There is **no compile step**: `exports` points straight at `src/`, and the browser half is the hand-written
`src/client.js`. The only generated thing is the vendored upstream block inside it:

```sh
npm test              # host checks + browser-half checks + vendored integrity
npm run sync-client   # regenerate the inlined block from vendor/dsh-threads/dist/client.js (+ the 12 patches)
npm run check-client  # check whether the block is stale (writes nothing; prepublishOnly runs it)
node test/spec-check.mjs  # tool definitions vs the host DSL
```

- **Where the block lives**: between the `BEGIN VENDORED …` / `END VENDORED …` comments in `src/client.js`.
  Do not hand-edit it.
- **If you do**: `npm test` fails on `vendor: re-running the sync script changes nothing`; editing anything under
  `vendor/dsh-threads/` fails the pinned sha256 checks.
- **Where the patches live**: the `PATCHES` table in `scripts/sync-client.mjs` — one unique anchor plus a reason
  each. A new upstream release that moves the code fails the script instead of silently shipping a half patch.
- **Updating the vendored release**: see the "re-sync" section of
  [`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md) — copy the new files, `npm run sync-client`,
  `npm test` (hashes, drift and patch anchors are all checked).

## Relationship to Team mode

A Team-mode task board belongs to **one session's subagent tree**; this plugin's board belongs to
**one dsh-threads project** (main conversation plus all of its threads). They complement each other
and never write to the same place.

## License

MIT — see [LICENSE](LICENSE).
