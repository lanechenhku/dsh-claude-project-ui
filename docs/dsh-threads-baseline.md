# 基线：钉在 fork 的 v0.2.0-baseline（不改包名）

用户要求（2026-12-01）：**总是基于我的 fork，而不是原作者最新的**——因为上游以后更新可能与本插件冲突。
本文记录钉版事实、核对方法与安装写法，避免下次重新推一遍。

## 1. 钉的是什么

| 项 | 值 |
|---|---|
| 上游仓库 | https://github.com/Kyf-eng/dsh-threads |
| 我们的 fork | https://github.com/lanechenhku/dsh-threads（纯净镜像，未改任何文件） |
| 上游 release commit | `469f32c3de8ccce61f88acdb527e5e0131c2ddd1`（2026-11-10T19:34:13Z，`chore: release v0.2.0 (#59)`） |
| 上游 tag | `v0.2.0`（轻量 tag）→ 同一个 commit |
| **我们的钉版 tag** | **`v0.2.0-baseline`**（轻量 tag）→ 同一个 commit，2026-12-01 在 fork 上创建 |
| npm 包 | `@kyf-eng/dsh-threads@0.2.0`，2026-11-10T19:35:56.445Z 发布 |
| npm tarball sha512 | `sha512-BviNbnKCD0mp0gREfwjYGnv5fQ960lXeElB1CaF0PYXIFfvSZuAFhtr1f/F3tq5iMba/6kmJQhzlL0aJIGAT5Q==` |
| npm tarball sha1 | `bc09106a9776f063febb96aebc084c17c89c4dd9` |
| 上游 main HEAD（2026-12-01 查询） | `f16eb8072b1c3effbba9231edabc01cb236a525d`（2026-11-10T19:39:26Z） |

HEAD 比 release commit 晚 5 分钟，多 1 个 commit：`gh api repos/Kyf-eng/dsh-threads/compare/469f32c3...f16eb807...`
的结果是 `ahead_by: 1`，唯一改动是 `vitest.config.ts`（不在 npm 发布清单里）。
所以**钉的是 release commit `469f32c`，不是 HEAD**。

## 2. 「这个 commit 就是 npm 0.2.0 那份代码吗」——逐字节核对

方法：下载 npm tarball，对每个随包发布的文件算 git blob sha（`git hash-object`），
与 GitHub Contents API 在同一 commit 上返回的 blob sha 比对。

| 文件 | 结果 |
|---|---|
| `package.json` | 一致（`02c9ed25c51c3895c8f0448f2ca5ae7c647e9656`） |
| `dist/index.js` | 一致（`d716de96f017ceebd6f0fd6be54115e4cb3a5cf7`） |
| `dist/client.js` | 一致（`759a672930f074e080bc4af392d19b6216a86ffb`） |
| `cordis.patch.yml` | 一致（`124a1d5b9577eb7d547b3d28436d1069ea716593`） |
| `LICENSE` | 一致（`ecc66be5509114c784bd2fe0de9cdaaf86899f69`） |

tarball 自身的 sha512 与 npm registry 元数据一致（见上表）。

**结论**：npm 0.2.0 随包发布的 5 个文件与 commit `469f32c` 逐字节相同，所以钉这个 commit
= 钉 npm 0.2.0。**未核对**：仓库里其它文件（`src/`、`tests/`、`docs/` 等根本不在 npm 发布清单里）
没有逐棵比对——严格说法是「发布包内容一致」，不是「整棵树全等」。

注意：**不要拿本机 profile 里已安装的那份做比对**。本机对 `dist/index.js` / `dist/client.js` 打过
本地补丁（profile 里存在 `dist/index.js.bak-inject`），安装目录与上游 blob 不同是预期的；
核对只能用 npm tarball。

## 3. 包名不变：换的是安装来源，不是包名

fork 的 `package.json` 保持 `"name": "@kyf-eng/dsh-threads"`，**不要**改成 `@lanechen/...`。

理由：包名相同，DSH 眼里「我们的 fork」和「上游」是同一个包——用户只会装到一份，不会并存；
一旦改名就成了两个不同的包，反而会同时加载、抢同一个 `dsh_threads` 存储域
（DSH 的 domain 一进程只允许一个打开句柄），那才是真的冲突。

**一句话结论：以后要换源，换的是安装来源，不是包名。**

## 4. 想装钉版的写法（已核实）

### 4.1 推荐：pnpm 的 github shorthand + tag

```sh
dsh plugin --profile <name> add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'
```

或在 profile 的 `package.json` 里写：

```json
"@kyf-eng/dsh-threads": "github:lanechenhku/dsh-threads#v0.2.0-baseline"
```

核实（静态 + 隔离实测，**没有**装进任何 profile）：

1. **DSH 的安装解析器接受**：`dsh-plugin-manager` 的 `parseInstallSpec` 只看前缀
   （`GIT_SHORTHAND = /^(?:github|gitlab|bitbucket|gist):/i`，`lib/index.js:111`），
   `github:...` 直接归为 `kind: "git"`（`lib/index.js:178`）；它的 GitHub 连通性预检会把
   `#...` 去掉再 `git ls-remote <repo> HEAD`（只查可达性，`lib/index.js:1288`）。
2. **pnpm 能把 tag 解析成 commit**：在 `/tmp` 用 DSH 自带的 pnpm 11.28.5 + node 24 跑
   `pnpm install --lockfile-only`（store 也在 `/tmp`），lockfile 记录为：

   ```text
   '@kyf-eng/dsh-threads':
     specifier: github:lanechenhku/dsh-threads#v0.2.0-baseline
     version: https://codeload.github.com/lanechenhku/dsh-threads/tar.gz/469f32c3de8ccce61f88acdb527e5e0131c2ddd1(...)
   ```

   即 tag → 恰好是基线 commit，且包名 `@kyf-eng/dsh-threads` 与依赖键一致（名称不符 pnpm 会报错）。

### 4.2 备选：tarball / commit URL

```json
"@kyf-eng/dsh-threads": "https://codeload.github.com/lanechenhku/dsh-threads/tar.gz/469f32c3de8ccce61f88acdb527e5e0131c2ddd1"
```

DSH 的 `parseInstallSpec` 会把这类地址归为 git / tarball 之一，同样可用；缺点是不如 tag 可读。

### 4.3 桌面 App 的注意点

`desktop` profile 由 Electron 独占，CLI 连 `--dump-config` 都会被拒绝
（`profile "desktop" is managed exclusively by the Electron application`）。换源要改
`~/.dsh/profiles/desktop/package.json` 里那一行的值，再让 pnpm 重装，然后完全退出 DSH 重开。
本任务**没有**改这个 profile，也没在本机试装。

## 5. 版本不一致时的行为（代码里）

- 宿主每次看板快照读一次「本插件所在 profile 里安装的 dsh-threads 版本」：只认同时依赖本插件、
  且在 `dsh.profile.bundles` 里选了本插件的 profile；多个这样的 profile 版本不一致 → 读作
  `null`（不知道），绝不拿错的 profile 吓人。
- 快照字段：`threads: { installed, signals, projects, version, verified }`；
  `verified` 只在 `version === "0.2.0"` 时为 `true`，读不到为 `null`。
- 面板：`verified === false` 时在看板上方显示一行提示「已安装的 dsh-threads 是 X；本插件只在 0.2.0
  上验证过，行为可能不同（不阻断使用）」，**不报错、不拦、不隐藏看板**；读不到版本就什么都不说。
- 配置项 `threadsProfilesDir`（默认空 = `~/.dsh/profiles`）可改读取根目录，测试用它避免读真机。

## 6. 上游更新策略

- **不追**。上游发新版时，本插件不自动适配；否则「总是基于 fork」就失效了。
- 发现某版本不兼容：记在 CHANGELOG / 本文，欢迎开 issue；用户可退回钉版（§4 的写法）。
- 升级钉版是一次**显式**动作：核对新版 npm tarball 与 commit 的 blob（§2 的方法）→ 在 fork 上打新 tag →
  在本仓库跑全量测试 → 更新 `src/threads-probe.js` 的 `BASELINE_VERSION` 与 README 的「版本与兼容性」。
