# 商店文案 0.4.4：Claude Projects 定位（2026-12-01）

目标（用户原话）：「让用户想要 claude project ui 界面的时候，直接用我的插件就行了。」
所以四份对外文案统一成一个身份：**想要 Claude Projects 那种项目界面，在 DeepSeek Harness 里就是这个插件。**
`@kyf-eng/dsh-threads` 从「句首前提」降级为后段的**可选**兼容说明；不写「完全替代 Claude Projects」「比 Claude 好」这类比较句。

计数字段一律用 node 的 `[...s].length`（Unicode 字符数），不用 `wc` 估。

## A. `package.json` 的 `description`（商店卡片正文 / npm 首段）

卡片宽度参考：旧版约 110 汉字、占 4 行；下面按「汉字按 2、其余按 1」估了显示宽度，控制在旧版以内。

### 候选 1（**采用**，推荐）

**125 字符**（汉字 67，显示宽度约 192）

```text
想要 Claude Projects 的项目界面？DeepSeek Harness 里就有：侧栏「项目看板」页签把项目、讨论串与任务铺在一屏，每个项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务。中英双语，dsh-threads 可选。
```

推荐理由：第一句就是用户搜索时脑子里的那句话（「想要 Claude Projects 的项目界面」），第二句立刻给出答案，
搜索词与产品身份在同一行；后面三个卖点按重要性排（一屏 / 多文件夹 / 回报变任务），不出现「基于 dsh-threads」这种前置。

### 候选 2（陈述式，不提问）

**119 字符**（汉字 62，显示宽度约 181）

```text
Claude Projects 式的项目体验，搬进了 DeepSeek Harness：项目、讨论串、任务一屏看清，每个项目可挂多个文件夹（系统原生选择器），讨论串回报自动变任务；面板中英双语，设置面板直改。dsh-threads 可选。
```

### 候选 3（场景式，细节最多）

**104 字符**（汉字 64，显示宽度约 168）

```text
像 Claude Projects 那样管项目：侧栏「项目看板」页签铺开所有项目、讨论串与任务，当前项目置顶；每个项目可挂多个文件夹，走系统原生选择器；回报自动变任务。中英双语，dsh-threads 可选。
```

（已写入 `package.json`，**发布 0.4.4 后**商店卡片与 npm 首段才更新。）

## B. GitHub About（硬上限 350 字符）

**333 字符**（中文段 165 + 空格 1 + 英文段 167，node 实测；留 17 字符余量）

```text
想要 Claude Projects 的项目界面，就用它：DeepSeek Harness 侧栏「项目看板」页签把项目、讨论串与任务铺在一屏，每个项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语、设置面板直改。@kyf-eng/dsh-threads 可选，装了共存不冲突，没装也能用知识库、简报与文件夹。 Claude-Projects-style project UI for DSH: one page for projects, threads and tasks; extra folders per project; reports become tasks. dsh-threads optional, no conflict.
```

给 lead 的命令（**尚未执行**，等用户过目）：

```bash
gh repo edit lanechenhku/dsh-claude-project-ui --description "想要 Claude Projects 的项目界面，就用它：DeepSeek Harness 侧栏「项目看板」页签把项目、讨论串与任务铺在一屏，每个项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语、设置面板直改。@kyf-eng/dsh-threads 可选，装了共存不冲突，没装也能用知识库、简报与文件夹。 Claude-Projects-style project UI for DSH: one page for projects, threads and tasks; extra folders per project; reports become tasks. dsh-threads optional, no conflict."
```

要求覆盖：中文在前 / 英文在后；「想要 Claude Projects 的体验就用它」；`@kyf-eng/dsh-threads` 可选、共存不冲突。

## C. README 首屏（中英双语，已改）

新首屏顺序（两半完全镜像）：

1. **一句话**：「想要 Claude Projects 那种项目界面？在 DeepSeek Harness 里，这就是它。」+ 一段三句话的产品自述；
2. **「三个最能打的」**：项目/讨论串/任务一屏 · 每项目多文件夹走系统原生选择器 · 讨论串回报自动变成任务；
3. **「从 Claude Projects 过来，会看到什么」**：项目列表 / 会话 / project instructions / 单工作目录 / 待办 五项对照；
4. 原有的「强化了 lead 与 thread 的分工」「比 Claude Projects 多出的东西」表保持内容不动（只核对措辞）；
5. **「兼容性」一节**（放在安装前）：运行环境 + `@kyf-eng/dsh-threads` 是可选的（含没装时面板行为、探测方式、同时装不冲突）+ 和 dsh-threads 的分工表 + 版本与钉版；
6. 安装及之后各节顺序不变。

降级处理：原来的「和 dsh-threads 的关系：补强，不是替代」与「前置：…是可选的」「版本与兼容性」三节，合并成 `## 兼容性` 下的三个 `###` 小节，位置从首屏后移到安装之前；首屏不再出现「基于 dsh-threads」。

## D. 一致性检查

| 位置 | 现在的口径 |
|---|---|
| `package.json` description | 候选 1（Claude Projects 提问 + 三卖点 + 可选 dsh-threads） |
| README 中/英首屏 | 同一句话 + 三卖点 + 迁移对照；dsh-threads 只在兼容性节 |
| GitHub About | 同一身份 + 可选 dsh-threads（333 字符） |
| `docs/about-drafts.md` | 旧候选标为历史；文末换成本次 333 字符文本 |
| `CHANGELOG.md` 0.4.4 | 文档条目改为「商店文案重写：Claude Projects 定位」，不再写「description 292 字符」旧值 |
| README 文案条数 | 97 → **103**（与 `src/client.js` 的 `MESSAGES.zh/en` 实测一致） |
| 侧栏页签名 | 统一写「项目看板」（`src/client.js` 的 `tab.title`），不再把它写成 `▤` 按钮 |

## 没做 / 待决定

- 没有改 `version`（仍 0.4.4）、没有 npm publish、没有 commit/tag、没有动 GitHub；About 命令只给不跑。
- 商店卡片是读已发布包的 `description`，所以新文案要等 0.4.4 发布后才在卡片上出现。
