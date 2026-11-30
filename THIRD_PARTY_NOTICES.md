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
| 逐字节核对 | 每个文件在 `test/vendor-checks.mjs` 里用 sha256 钉住；`npm test` 每次都会核对 |

### 我们怎样使用它

- **宿主半边**：`src/threads-vendor.js` 动态 `import` `vendor/dsh-threads/dist/index.js`，再用 `ctx.plugin()` 挂到本插件的作用域里。它写自己的 `dsh_threads` 存储域，与用户自己安装上游时**同一个文件、同一套格式**（`~/.dsh/storages/dsh_threads.json`），两种装法之间切换不丢数据。
- **浏览器半边**：上游 `dist/client.js` 的 factory 函数体被内联进本包唯一的 `exports["./client"]`（`src/client.js`），由 `npm run sync-client` 生成、由 `test/vendor-checks.mjs` 逐字节核对。
- **让路**：用户自己装了并**启用**了上游包时，上面两处都不挂载（`src/threads-vendor.js` 的 `vendorDecision()`）——同一个存储域不允许两个注册者，同一套槽位也不允许两份 UI。

### 我们对上游代码的修改点

上游文件本身**一个字节都没改**；我们对它的改动全部是可枚举的补丁，写在
`scripts/sync-client.mjs` 的 `PATCHES` 表里，每条都有「为什么」，并被
`vendor/dsh-threads/VENDORED.md` 与 `test/vendor-checks.mjs` 逐条核对：

| # | 改了什么 | 为什么 |
|---|---|---|
| 1 | `list.waitingEmpty`（中文）改成「现在没有需要你拍板的事：这里只放真的在等你的——待批准的请求，和等你决定的讨论串回报。」 | 原文案「决策、审阅和权限请求。」承诺了这块**并没有**收集的「审阅 / 权限请求」，制造了「它好像有用」的错觉（用户原话：感觉从来没用过） |
| 2 | `list.waitingEmpty`（英文）同步 | 同上 |
| 3 | `glyphState()` 增加一行：报告的 `status === "needs_decision"` 时直接返回 `"waiting"` | 原实现先判 `running`，于是「报告了待决策、随后又跑起来」的讨论串会从等待组里消失 |
| 4 | `ThreadsListTab` 的等待组追加 `boardWaitingRows(groups.waiting)` | 把本插件看板上状态为「等你」(waiting) 的任务接进这一块（手动任务、以及讨论串回报里的待决策） |
| 5 | 等待组里由看板带来的行，点击改为打开项目看板 | 这类行没有自己的讨论串可开；点一条要能到「能处理它的地方」 |
| 6 | 这类行不显示 `#0`，改显示看板图标 | 它不是讨论串编号，不该编一个号 |
| 7 | 新增 `openBoardWaiting()` / `boardWaitingRows()` 两个小函数 | 上面两条的实现；它们只读本插件通过 `threadsWaitingBridge` 提供的真实数据 |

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
