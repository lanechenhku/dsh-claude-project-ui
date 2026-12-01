# 商店文案 0.5.1：Claude Projects 式的项目界面，一个包搞定（2026-12-01）

0.5.1 改变了产品身份的一句话：**讨论串能力已经内置，不存在「可选前置」了。**
三处对外文案（npm `description` / GitHub 仓库 About / README 首屏）统一成同一个口号：

> **Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。**

口号后面才是产品说明：DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，内置
`@kyf-eng/dsh-threads`（MIT），**不用另装第二个包**。

0.4.4 那套「dsh-threads 可选，装了共存不冲突」的话不再准确（0.5.1 起两个同时**启用**会抢同一个存储域，
看板会提示停用上游），**全部替换**。计数字段一律用 node 的 `[...s].length`（Unicode 字符数）。

## A. `package.json` 的 `description`（商店卡片正文 / npm 首段）

**127 字符**（上限 160，留 33 字符余量；汉字按 1 计）

```text
Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语。内置 dsh-threads（MIT），不用另装。
```

计数：

```bash
node -e 'console.log([...process.argv[1]].length)' "Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语。内置 dsh-threads（MIT），不用另装。"
# → 127
```

写进 `package.json` 的 `description`（**已改**，0.5.1 发版后商店卡片才跟着变）。

为什么这么写：

- 第一句就是用户脑子里的那句话（「Claude Projects 式的项目界面，一个包搞定」），第二句是这次要的
  对比句「而且比A社的更好」——**一字不改**，它就是口号本身；
- 三个卖点按重要性排：一屏看板 → 多文件夹（原生选择器）→ 回报变任务，再加中英双语；
- **「内置 dsh-threads（MIT），不用另装」放在最后一句**，是结论不是前提；不出现「需要 / 可选 / 基于上游」；
- 不用 emoji。

## B. GitHub 仓库 About（硬上限 350 字符）

**323 字符**（上限 350，留 27 字符余量；中文在前、英文在后、单行、0 个 emoji）

```text
Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，回报自动变任务，项目可挂多个辅助文件夹（系统原生选择器），中英双语。已内置 @kyf-eng/dsh-threads（MIT），不用另装；装了上游会提示并一键停用。 Claude-Projects-style project UI for DSH: projects, threads and tasks on one board, extra folders, reports become tasks. Better than the one from A. Built-in dsh-threads (MIT) — no second install.
```

计数：

```bash
node -e 'console.log([...process.argv[1]].length)' "Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，回报自动变任务，项目可挂多个辅助文件夹（系统原生选择器），中英双语、设置面板直改。已内置 @kyf-eng/dsh-threads（MIT），不用另装；装了上游会提示并一键停用。 Claude-Projects-style project UI for DSH: projects, threads and tasks on one board, extra folders, reports become tasks. Built-in dsh-threads (MIT) — no second install."
# → 323
```

给 lead 执行（**本轮没有执行**；改 GitHub 仓库需要用户点头）：

```bash
gh repo edit lanechenhku/dsh-claude-project-ui --description "Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。DSH 侧栏「项目看板」把项目、讨论串与任务铺在一屏，回报自动变任务，项目可挂多个辅助文件夹（系统原生选择器），中英双语、设置面板直改。已内置 @kyf-eng/dsh-threads（MIT），不用另装；装了上游会提示并一键停用。 Claude-Projects-style project UI for DSH: projects, threads and tasks on one board, extra folders, reports become tasks. Built-in dsh-threads (MIT) — no second install."
```

建议 topics（GitHub repo topics）：`deepseek-harness`、`dsh-plugin`、`claude-projects`、`project-board`、
`threads`、`bilingual`、`folders`。

## C. README 首屏

`README.md` 第一屏（**已改**）：

```text
> **Claude Projects 式的项目界面，一个包搞定。而且比A社的更好。**

侧栏一个「项目看板」页签，把 **项目 · 讨论串 · 任务** 铺在同一屏：当前项目置顶，其余按最近活动排序，
点开一个项目，它名下的讨论串与任务就展开在下面。每个项目还能挂**多个辅助文件夹**（macOS 走系统原生
文件夹选择器），讨论串的**回报自动汇总成看板任务**，项目目标与项目约定自动注入主对话和每个讨论串。
面板中英双语，设置就在面板里改。

**状态**：v0.5.1 · 运行环境 DSH >=0.2.1-rc.2 <0.3.0 · 内置 @kyf-eng/dsh-threads@0.2.0（MIT）
```

`README.en.md` 第一屏（**已改**）：

```text
> **Claude Projects-style project UI, all in one package — and better than the one from A.**

One "Project board" tab in the right sidebar lays **projects · threads · tasks** out on a single page:
the current project pinned on top, the rest by recent activity ... Bilingual panel; settings live in the panel.
```

中文 README 结尾另有一段 10 行的 English 摘要（指向 `README.en.md`），所以只读 `README.md` 的非中文用户
也能拿到定位、内置说明与安装指针。

## D. 三处口径对照

| 位置 | 字符数 | 第一句 | 内置的说法 | 上游并存的说法 |
|---|---|---|---|---|
| `package.json` `description` | 127 | Claude Projects 式的项目界面，一个包搞定。而且比A社的更好 | 内置 dsh-threads（MIT），不用另装 | 不出现（卡片太短，留给 README） |
| GitHub About | 323 | 同上 | 已内置 @kyf-eng/dsh-threads（MIT），不用另装 | 装了上游会提示并一键停用 |
| README 首屏（中） | — | 同上（引用块） | 「已内置上游：不用装两个」整节 + 10 行对比表 | 同上，另有一张四行对照表 |
| README 首屏（英） | — | Claude Projects-style project UI, all in one package — and better than the one from A | The thread half is built in — no second package | same |

三处**不出现**的旧说法：`dsh-threads 可选`、`需要另装`、`装了共存不冲突`、`基于 dsh-threads`、
`完全替代 Claude Projects`。

## E. 图片与对比表

- **两张成品**（`docs/media/`，只放 GitHub，不进 npm 包）：
  - `projects-board.png` —— 900×1012，左侧项目列表 + 「⋮」菜单，右侧项目看板顶部（提示条 / 项目卡 / 目标 / 按钮 / 辅助文件夹 / 讨论串）；
  - `threads-settings.png` —— 1338×1029，项目设置「环境」页 + 右侧讨论串页签。
- **脱敏**：左侧列表与右侧看板里的所有项目名逐行高斯模糊（只留图标 / 置顶星 / 线程数）；
  「环境」页里的 4 条路径（输入框、当前主文件夹、`/private/tmp`、`.../Desktop/claude data`）全部模糊；
  中间对话区整块隐去（B 图里消息气泡填成背景色、左缘对话内容清掉）。
  两张成品都用 macOS Vision OCR 复查过：没有 `lanechen`，也没有任何项目名。
- **旧的四张已删**：`board.png`、`sidebar-menu.png`、`settings-general.png`、`settings-memory.png`。
- **对比表**：两个 README 各有一节「与上游 `@kyf-eng/dsh-threads` 的对比」，10 行
  （项目看板页签 / 侧栏排序 / 折叠规则 / 项目设置页签 / 自动记忆接入 / 使用情况统计 / 自动已解决 /
  目标注入范围 / 与上游同开时的行为 / 安装方式），列是「能力 | 上游 0.2.0 | 本包 0.5.1」。

## F. 没做 / 待用户决定

- **没有** `gh repo edit`：改 GitHub 仓库描述属于远端改动，等用户点头（命令见 B 节）。
- **没有** commit / tag / publish；`package.json` 的 `description` 已改，商店卡片要等 0.5.1 发版。
- 图片不随 npm 包发布：`files` 里加了 `"!docs/media"`，`npm pack` 不包含 `docs/media/`。
