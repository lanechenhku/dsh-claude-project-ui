# Third-party notices

本文件记录本项目使用、依赖或借鉴的第三方代码与它们的许可。**本项目不重新分发（不 vendor）
`@kyf-eng/dsh-threads` 的代码**：它由用户自己安装、版本由用户自己决定（见
[`docs/vendoring-feasibility.md`](docs/vendoring-feasibility.md)，内嵌在客户端侧不可行）。
它的许可文件已**逐字节原样**保存在 [`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE)
（1060 字节，sha256 `4c80378d…`，与已安装包里那份、上游仓库根目录那份三者一致）——那个目录里
**只有许可文件，没有代码**。

## 1. 讨论串与项目工作流的基础：@kyf-eng/dsh-threads

| 项 | 值（2026-12-01 核对） |
|---|---|
| npm 包 | `@kyf-eng/dsh-threads`，版本 `0.2.0`（npm 上最新） |
| 来源仓库 | <https://github.com/Kyf-eng/dsh-threads> |
| 作者 | **fky（Kyf-eng）**——MIT 版权行 `Copyright (c) 2026 fky`；npm 维护者 `kyf-eng <ffyh5857@gmail.com>`；GitHub owner `Kyf-eng`（显示名 `WilliamsF`） |
| 许可 | **MIT**。许可证随包发布（已安装的 `@kyf-eng/dsh-threads@0.2.0` 包内有 `LICENSE`，1060 字节，sha256 `4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0`；与上游仓库根目录那份一致）。npm 元数据同样声明 `license: MIT`；本文 §2 是它的原文，[`vendor/dsh-threads/LICENSE`](vendor/dsh-threads/LICENSE) 是逐字节副本 |
| 本项目钉定的版本 | 我们 fork 的 tag `v0.2.0-baseline` → commit `469f32c3de8ccce61f88acdb527e5e0131c2ddd1`（= 上游 release commit，与 npm 0.2.0 发布包里的 5 个文件逐字节一致，核对见 [`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)） |
| 安装写法 | <code>dsh plugin --profile &lt;name&gt; add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'</code>，或在面板里点「一键安装」（见 [`docs/two-installs-problem.md`](docs/two-installs-problem.md)） |

### 它提供了什么，我们补了什么

- **它提供**：讨论串（thread）调度、「项目 → 讨论串」的存储（`dsh_threads` 存储域）、讨论串页签、
  会话头部的讨论串入口，以及跨讨论串的项目工作流。
- **我们补**：项目看板（项目 / 讨论串 / 任务一屏）、每个项目多个辅助文件夹（系统原生选择器 +
  按会话沙箱授权）、上下文简报与知识库、讨论串回报自动汇总成看板任务、中英双语与面板内设置。
- **我们改它吗**：不改代码、不 vendored。全项目只有一处**写**它的数据：切换项目主文件夹
  （`src/mainfolder.js`）通过它已经打开的 `storageDomain` 句柄写项目记录的 `folder` 字段，
  并同时写 DSH 的 workspace 记录——这是为了让「面板里改的目录」与「新会话落地的目录」一致。
  其余全部只读。

### 版本策略

我们只在 `0.2.0` 上验证过；上游发新版**不自动追**（「总是基于我们的 fork」是刻意的，见
[`docs/dsh-threads-baseline.md`](docs/dsh-threads-baseline.md)）。用户装的是别的版本时，面板只在
看板上方提示一句「未在此版本上验证」，不报错、不阻断。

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
`@kyf-eng/dsh-threads` 之外，本项目不包含其它第三方代码；它在运行时还会用到 DSH 自身与各插件市场
插件提供的服务（`pluginManager`、`storageDomain`、`webServer` 等），那些包由 DSH 安装、各自遵循
自己的许可。

发现署名或许可信息有误，请开 issue 或在 PR 里直接改本文件——这类修正不设门槛。
