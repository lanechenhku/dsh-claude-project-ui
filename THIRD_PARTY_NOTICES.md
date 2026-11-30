# Third-party notices

本文件记录本项目使用、依赖或借鉴的第三方代码与它们的许可。

**从 0.5.0 起，本项目重新分发（vendor）`@kyf-eng/dsh-threads` 的代码**：为了让用户
「装一个包就拿到完整体验」，我们不要求用户另外安装上游包，而是把它逐字节内嵌在
[`vendor/dsh-threads/`](vendor/dsh-threads/) 里，并把它的浏览器半边合并进本包唯一的
client bundle（见 [`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md) 与
[`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md)）。

它的许可是 **MIT**，版权行 `Copyright (c) 2026 fky` 原样保留：许可原文逐字节存放在
[`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE)，本文 §2 也抄了一份。MIT 要求
「许可与版权声明随每一份副本或实质部分」，本文件、`vendor/dsh-threads/LICENSE`、
README 顶部的致谢都为此存在。

## 1. 讨论串与项目工作流的基础：@kyf-eng/dsh-threads（已内嵌）

```text
vendored at 469f32c (tag v0.2.0-baseline) = npm @kyf-eng/dsh-threads@0.2.0
Copyright (c) 2026 fky — MIT
```

| 项 | 值（2026-12-01 核对） |
|---|---|
| npm 包 | `@kyf-eng/dsh-threads`，版本 `0.2.0` |
| 上游仓库 | <https://github.com/Kyf-eng/dsh-threads> |
| 我们取用的来源 | fork <https://github.com/lanechenhku/dsh-threads> 的 tag `v0.2.0-baseline` → commit `469f32c3de8ccce61f88acdb527e5e0131c2ddd1`（= 上游 release commit；`dist/` 在该仓库里是提交过的，所以 tag 里的构建产物与 npm 包逐字节一致） |
| 作者 / 版权 | **fky（Kyf-eng）**——MIT 版权行 `Copyright (c) 2026 fky`；npm 维护者 `kyf-eng <ffyh5857@gmail.com>`；GitHub owner `Kyf-eng`（显示名 `WilliamsF`） |
| 许可 | **MIT**（§2）。原文逐字节副本：[`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE)（1060 字节，sha256 `4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0`） |
| 内嵌的文件 | `vendor/dsh-threads/dist/index.js`（宿主半边）、`dist/client.js`（浏览器半边）、`locale/*.json`、`cordis.patch.yml`、`package.json`、`README.md` / `README.en.md` / `CHANGELOG.md` / `icon.svg`（来源记录与许可要求） |
| 逐字节核对 | 除 `dist/client.js` 的两条 CSS 与一处区块落位外，每个文件在 `test/vendor-checks.mjs` 里用 sha256 钉住；`dist/client.js` 钉「上游原始 + 修补后」两个哈希，并断言三条 `[sidebar-flow]` 标记在、两条缺陷样式与「裸 `nav.after()`」都不在，`npm test` 每次都会核对 |

### 我们怎样使用它

- **宿主半边**：`src/threads-vendor.js` 动态 `import` `vendor/dsh-threads/dist/index.js`，再用 `ctx.plugin()` 挂到本插件的作用域里。它写自己的 `dsh_threads` 存储域，与用户自己安装上游时**同一个文件、同一套格式**（`~/.dsh/storages/dsh_threads.json`），两种装法之间切换不丢数据。
- **浏览器半边**：`dist/client.js`（上游原文 + 两条侧栏 CSS + 一处区块落位，见下）的 factory 函数体被内联进本包唯一的 `exports["./client"]`（`src/client.js`），由 `npm run sync-client` 生成、由 `test/vendor-checks.mjs` 核对（内联段必须等于 `dist/client.js` 加上 `scripts/sync-client.mjs` 的补丁）。
- **让路**：用户自己装了并**启用**了上游包时，上面两处都不挂载（`src/threads-vendor.js` 的 `vendorDecision()`）——同一个存储域不允许两个注册者，同一套槽位也不允许两份 UI。

### 我们对上游代码的修改点

我们对上游的改动分两类，**分开记录**，因为它们的机制和重新同步时要做的事不一样。

#### 内联层补丁（9 处，不改上游文件）

只在把 `dist/client.js` 内联进 `src/client.js` 时应用，写在 `scripts/sync-client.mjs` 的
`PATCHES` 表里，每条都有「为什么」，并被 `vendor/dsh-threads/VENDORED.md` 与
`test/vendor-checks.mjs` 逐条核对：

| # | 改了什么 | 为什么 |
|---|---|---|
| 1 | `list.waitingEmpty`（中文）改成「现在没有需要你拍板的事：这里只放真的在等你的——待批准的请求，和等你决定的讨论串回报。」 | 原文案「决策、审阅和权限请求。」承诺了这块**并没有**收集的「审阅 / 权限请求」，制造了「它好像有用」的错觉（用户原话：感觉从来没用过） |
| 2 | `list.waitingEmpty`（英文）同步 | 同上 |
| 3 | `glyphState()` 增加一行：报告的 `status === "needs_decision"` 时直接返回 `"waiting"` | 原实现先判 `running`，于是「报告了待决策、随后又跑起来」的讨论串会从等待组里消失 |
| 4 | `ThreadsListTab` 的等待组追加 `boardWaitingRows(groups.waiting)` | 把本插件看板上状态为「等你」(waiting) 的任务接进这一块（手动任务、以及讨论串回报里的待决策） |
| 5 | 等待组里由看板带来的行，点击改为打开项目看板 | 这类行没有自己的讨论串可开；点一条要能到「能处理它的地方」 |
| 6 | 这类行不显示 `#0`，改显示看板图标 | 它不是讨论串编号，不该编一个号 |
| 7 | 新增 `openBoardWaiting()` / `boardWaitingRows()` 两个小函数 | 上面两条的实现；它们只读本插件通过 `threadsWaitingBridge` 提供的真实数据 |
| 8 | 项目 ⋮ 菜单的「设置」改为优先调用 `globalThis.__dshProjectHubSettings`（本包注册的五节项目设置对话框），没有 bridge 时回退上游对话框 | 用户要看到 Claude 式五节设置，而不是上游那三节；槽位到不了 dsh-threads 自己的 ⋮ 菜单，所以只能改这一处行为 |
| 9 | 新增 ⋮ 菜单的「重命名 / Rename」项（中英文案 + 菜单项 + act 分支） | 用户截图里菜单第一条是重命名；点它打开同一个设置对话框并聚焦名称输入框（`openSettings(project, "name")`） |

#### 内嵌文件上的逐字节修改（3 条，`dist/client.js`）

这是**唯一**改到上游字节的地方：两条 CSS 直接落在 `vendor/dsh-threads/dist/client.js` 的样式表里
（来源是本机补丁 `sidebar-projects-flow-patch/`），一条是「项目」区块的挂载点。三条都带
`/* [sidebar-flow] */` 标记：

| 位置 | 改了什么 | 为什么 |
|---|---|---|
| `.dsht-side` | 去掉 `max-height:42%` | 上游把侧栏「项目」区块整体限高 42%，项目一多下半截就看不到 |
| `.dsht-side-list` | `overflow-y:auto` → `overflow:visible` | 内层滚动条吃不到滚轮——DSH 的侧栏滚轮交接不会转给它，列表自滚等于下半截不可达；配合上一条让「项目」行随侧栏视口整列滚动 |
| `SidebarProjectsHost` | `nav.after(element)` → 塞进「工作区」区（`[class*="regionArea"]`）的最前面，取不到才回退 | DSH 0.2.2-rc.3 把侧栏滚动区改成 CSS 网格：面板 `<nav>` 的裸兄弟节点会被自动放进 4px 前置轨道，区块塌到 ~11px、文字逐字竖排盖在导航和会话列表上（用户看到的「侧栏乱码」） |

移动端抽屉 `@media (pointer:coarse) and (max-height:520px)` 里的 `max-height:120px` 保持原样。
该文件的上游原始 / 修补后 sha256 与「重新同步时必须重放、上游自修后怎么撤」见
[`vendor/dsh-threads/VENDORED.md`](vendor/dsh-threads/VENDORED.md)。

### 版本策略

我们只在 `0.2.0` 上验证过；上游发新版**不自动追**。用户选自己装上游时，若版本不是
`0.2.0`，面板只在看板上方提示一句「未在此版本上验证」，不报错、不阻断。

## 2. MIT 许可原文（上游随包发布的那一份）

```text
MIT License

Copyright (c) 2026 fky

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 3. 其它

本包本身的许可是 MIT（见 [`LICENSE`](LICENSE)，`Copyright (c) 2026 lanechen`）。除
`@kyf-eng/dsh-threads` 之外，本项目不包含其它第三方代码；它在运行时还会用到 DSH 自身与
各插件市场插件提供的服务（`pluginManager`、`storageDomain`、`webServer` 等），那些包
由 DSH 安装、各自遵循自己的许可。

发现署名或许可信息有误，请开 issue 或在 PR 里直接改本文件——这类修正不设门槛。
