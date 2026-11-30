# 内嵌来源（vendored @kyf-eng/dsh-threads）

本目录是 **@kyf-eng/dsh-threads** 的原样副本（byte-exact），由 dsh-claude-project-ui
自带，用户不再需要单独安装上游包。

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
pnpm 11, which blocks prepare scripts`），所以 tag 里的 `dist/` 就是发布物本身。本目录的文件
与 tag `v0.2.0-baseline` 及 npm tarball **逐字节相同**，已核对：

```
738f2bd854953e50b514d051059afe0b9285adf2363c7c4816033e1530fd794e  dist/index.js
86a9b93b1122ef125d388d8a66e98acdea6d1fcc7d0c244a50392c3a290c2d95  dist/client.js
ce014f0a126461a9dc58aaf416780a9a389af90b6836ce5498323897da33edcf  locale/zh.json
b5dbed44361c7ca390188ac7e5dc87d8dbd84f4c3622a7e160f15733371ff622  locale/en.json
4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0  LICENSE
```

`test/vendor-checks.mjs` 每次 `npm test` 都会重新核对 `LICENSE` 与 `dist/index.js` 的
sha256，以及 `src/client.js` 内联段的逐字节一致，防止两手代码悄悄漂移。

## 本目录里的文件

| 文件 | 用途 |
|---|---|
| `dist/index.js` | 宿主半边（Cordis 插件）。由 `src/threads-vendor.js` 动态 `import` 后 `ctx.plugin()` 挂载。 |
| `dist/client.js` | 浏览器半边。**原样内联**进 `src/client.js` 的工厂函数（见下），不单独作为模块加载。 |
| `locale/zh.json`、`locale/en.json` | 上游的工具栏 / 设置页文案（宿主侧读取）。 |
| `cordis.patch.yml` | 上游的 bundle patch，**不使用**（我们不再插入第二行 Loader 条目）。留作来源记录。 |
| `package.json` | 上游清单，留作来源记录（版本、peerDependencies、client inject 名单）。 |
| `README.md`、`README.en.md`、`CHANGELOG.md`、`icon.svg` | 上游文档与图标原样保留，供对照。 |

## 我们对上游代码的改动

**这些文件本身一个字节都没改**（`test/vendor-checks.mjs` 用 sha256 钉住）。对上游的改动
全部在包住它的那一层，**逐条可查**：

1. **宿主**：`src/threads-vendor.js` 动态 `import` `vendor/dsh-threads/dist/index.js`，再用
   `ctx.plugin(mod, {})` 挂载到我们的插件作用域里。上游原来那行 `cordis.patch.yml`
   （`id: dsh-threads`）不再插入，所以一个 profile 里只有一行 Loader 条目（我们的）。
2. **浏览器**：上游 `dist/client.js` 的 factory 函数体被复制进 `src/client.js`，包成一个
   函数 `loadVendoredThreadsClient(require)`，由我们在自己的 `apply` 里按条件调用；我们
   自己的 bundle 仍然是 `exports["./client"]` 指向的唯一入口。
3. **让路**：用户自己装了并启用了上游包时，上面两处都不挂载（`src/threads-vendor.js`
   的 `vendorDecision()`），见 README 的「两个档」一节。

### 7 处补丁（`scripts/sync-client.mjs` 的 `PATCHES`）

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

这些改动不改变上游的行为语义：只是把「等待您处理」这块从「几乎恒为 0」接成「真的在等你的
东西」，并让空态说明它到底收了什么。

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
