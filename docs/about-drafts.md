# GitHub About：最终文本与历史候选

> **2026-12-01（0.5.1）：本文件已过时。** 0.5.1 起讨论串能力内置，About 与 description 的口径
> 换成「Claude Projects 式的项目界面，一个包搞定……内置 dsh-threads（MIT），不用另装」，
> 最终三份文案见 [`store-copy-0.5.1.md`](store-copy-0.5.1.md)。下面 0.4.4 的 333 字符版
> 只作历史留档，**不要再贴到 GitHub / npm**。
>
> **2026-12-01（0.4.4）**：定位改为「想要 Claude Projects 的项目界面，就用它」。
> 0.4.1 的三条旧候选（都写 `built on dsh-threads` / `Needs dsh-threads`）**已废除**，仅留在文末作历史；
> 当前文本见下面「0.4.4 最终 About（333 字符）」。

仓库：`lanechenhku/dsh-claude-project-ui`。GitHub About 描述**硬上限 350 字符**（超了直接拒）。
下面这条 **333 字符**，中文在前、英文在后、单行、0 个 emoji。

## 0.4.4 最终 About（333 字符 / 上限 350）

```text
想要 Claude Projects 的项目界面，就用它：DeepSeek Harness 侧栏「项目看板」页签把项目、讨论串与任务铺在一屏，每个项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语、设置面板直改。@kyf-eng/dsh-threads 可选，装了共存不冲突，没装也能用知识库、简报与文件夹。 Claude-Projects-style project UI for DSH: one page for projects, threads and tasks; extra folders per project; reports become tasks. dsh-threads optional, no conflict.
```

计数（node，Unicode 字符数）：

```bash
node -e 'console.log([...process.argv[1]].length)' "<上面的文本>"
# → 333（中文段 165 + 空格 1 + 英文段 167）
```

覆盖到的点：先答「想要 Claude Projects 的项目界面」→ 一屏看板 / 多文件夹 + 原生选择器 / 回报变任务 / 中英双语；
再明确 `@kyf-eng/dsh-threads` **可选**：装了共存不冲突，没装也能用知识库、简报和文件夹。

给 lead 执行（**尚未执行**，等用户过目）：

```bash
gh repo edit lanechenhku/dsh-claude-project-ui --description "想要 Claude Projects 的项目界面，就用它：DeepSeek Harness 侧栏「项目看板」页签把项目、讨论串与任务铺在一屏，每个项目可挂多个辅助文件夹（系统原生选择器），讨论串回报自动变任务，中英双语、设置面板直改。@kyf-eng/dsh-threads 可选，装了共存不冲突，没装也能用知识库、简报与文件夹。 Claude-Projects-style project UI for DSH: one page for projects, threads and tasks; extra folders per project; reports become tasks. dsh-threads optional, no conflict."
```

建议同时确认 topics 至少包含：
`deepseek-harness`、`dsh-plugin`、`claude-projects`、`project-board`、`threads`、`bilingual`、`folders`。

## 历史候选（0.4.1，全部废除）

以下三条都把自己写成「在 dsh-threads 之上 / 需要 dsh-threads」，与现在「可选前置」的口径冲突。留档备查，**不要再用**：

```text
A（227 字符）Claude-style project UI for DeepSeek Harness, built on dsh-threads: a project board for threads and tasks, extra folders mounted per project, a bilingual (zh/en) panel, and thread reports rolled into tasks, all editable in-app.

B（207 字符）DeepSeek Harness plugin that goes past a project list: one project board over threads and tasks, extra folders with per-session sandbox grants, bilingual UI, and reports rolled into tasks. Needs dsh-threads.

C（200 字符）A project board for DeepSeek Harness: every project, its threads and tasks on one sidebar page, extra folders per project, a bilingual panel, and progress reports turned into tasks. Needs dsh-threads.
```

## 不要写进 About 的话

- 「完全替代 Claude Projects」——不准确，也不同产品。
- 「比 Claude 好」这类比较句——About 只描述自己做了什么。
- 「基于 / built on dsh-threads」当前置——它只是可选的兼容性一句。
- emoji 堆砌（上限 1 个，这里刻意用 0 个）。
