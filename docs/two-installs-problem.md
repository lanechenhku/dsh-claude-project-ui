# 两个包的问题：一次点击装齐（DSH 插件安装 API 调查）

> 结论先行：**落在 A 档**。DSH 把「装插件」整套流程做成了一个可调用的 Cordis 服务
> `pluginManager`（`installBundle` / `setBundleEnabled`），面板按钮直接调它，DSH 自己完成
> pnpm 安装、写 `dsh.profile.bundles`、失败回滚，并在桌面版通常**不需要重启**（HMR）。
> 没有该服务的宿主（headless、更老的 DSH）自动退回 C 档：显示固定的安装命令（桌面版 profile
> 没有可用命令，退回「插件市场」指引）。

## 0. 一句话

| 问题 | 答案 |
|---|---|
| 装插件背后是什么 | `pnpm add` + 写 profile 的 `dependencies` + 把包名追加进 `dsh.profile.bundles` + 重载 |
| 暴露成服务了吗 | **有**：Cordis 服务 `pluginManager`（`super(ctx, "pluginManager")`，方法带 `@Remote`） |
| 能从哪里调 | 任何宿主插件 `ctx.get("pluginManager")`（无需 `inject`，缺服务返回 `undefined`） |
| `dshmarketplace_install` 是谁 | 第三方包 `dshmarketplace-plugin@0.3.1`；它**不用**服务，而是起子进程跑 `dsh plugin --profile <p> add <spec>` |
| 装完要重启吗 | 有 HMR 的 profile（桌面版就是）通常 `applied` 即生效；否则 `restart-required` + 原因 |
| 本插件落在哪档 | **A 档**（拿不到服务时 C 档）；B 档（自己写 profile）**刻意不做**，理由见第 7 节 |

## 1. 问题：为什么要装两次

本插件的看板建立在 `@kyf-eng/dsh-threads` 之上。它**不是**本包的 dependency（用户自己装的那份
必须赢，版本也不能被我们钉死），所以装完本包，用户还得再去插件市场装一次 dsh-threads 才有
讨论串与任务——大多数新用户就停在这一步。缺的不是「文件」，而是**启用**：DSH 只加载
`profile/package.json` 里 `dsh.profile.bundles` 列出的 bundle。

## 2. 先纠正前提：「声明成 dependency 会重复加载」——**不成立**（已实测）

```text
依赖层面：@kyf-eng/dsh-threads: "0.2.0"   ← 仍然保存着
bundles 层面：把它从 dsh.profile.bundles 里删掉
```

在隔离的 `DSH_HOME=/tmp/probe-home`（desktop profile 的拷贝，真实 profile 一字未改）里用**桌面版自己的
运行时**（Electron 以 `ELECTRON_RUN_AS_NODE=1` 跑 asar 里的 `bin.js`，dsh 0.2.2-rc.5）跑
`--dump-config`：

| 组合 | 合成出来的 `dsh-threads` 行数 |
|---|---|
| 依赖有 + bundles 有 | 有（层注释 `# == @kyf-eng/dsh-threads`） |
| **依赖有 + bundles 没有** | **0 行** |

代码依据：`@deepseek-ai/dsh-app-boot/lib/index.js:1839-1841`（"Load a profile: resolve every
`dsh.profile.bundles` entry to its patch layer"）、`@deepseek-ai/dsh/lib/profile-boot-*.js:76-79`
（"stack its patch layers (bundle layers in `dsh.profile.bundles` order …)"）。

所以：**只有列进 bundles 的包才会被加载；嵌套/node_modules 里躺着的那份是惰性的，不会重复加载。**
仍然不把它写进 dependencies，理由换成了两个更实在的（见第 7 节）：换源会和 pnpm 的 hoisted 布局打架、
以及我们自己的安装会因此被拖上 git 构建风险。**推理变了，决定没变。**

## 3. DSH 装插件的真实步骤（带 文件:行 证据）

入口三条，底层是同一套代码：

1. CLI：`dsh plugin --profile <p> add <spec>` → `@deepseek-ai/dsh/lib/plugin-DC80YBt4.js:91-94`
   （desktop profile 外面加 `withFileLock`，然后调 `runProfilePnpm`）。
2. 插件市场 UI（Electron/Web）：`ui-plugin-manager` → `pluginManager.installBundle()`。
3. 模型工具 `plugin_manager`（action `install_bundle`）：`@deepseek-ai/dsh-plugin-manager/lib/types/tools.js:102,139`
   ——**它就是直接 `ctx.pluginManager.installBundle(target, opts)`**，和我们要做的一模一样。

`installBundle(spec, options)` 的真实步骤（`@deepseek-ai/dsh-plugin-manager/lib/types/index.js`）：

| # | 步骤 | 证据 |
|---|---|---|
| 1 | 读 profile 现有 `dependencies` 作为 before 快照 | `:999` |
| 2 | 已有同名依赖 + HMR → 直接拒 `already-installed`（不重复装） | `:1002-1004` |
| 3 | GitHub 连通性预检（只查可达性，认证/传输交给 pnpm） | `:1017-1044` |
| 4 | `pnpm add <spec>` 在 profile 目录里跑（顺带写 `package.json` + `pnpm-lock.yaml`） | `:1069` |
| 5 | 校验「正好变了一个依赖」+ 包必须声明 `dsh.bundle` + DSH 版本兼容 | `:1113-1133` |
| 6 | 把包名追加进 `dsh.profile.bundles` 并原子写回 `package.json` | `selectBundle` `:1318-1343`（`:1337` 追加、`:1341` `saveManifest`） |
| 7 | 重载：有 HMR 就现场 reconcile（`publishAndReload`），否则标记重启 | `:1149-1158`、`reload` `:1407-1417` |
| 8 | 任一步失败 → 把 `package.json` + `pnpm-lock.yaml` 还原成 before | `restoreFiles` `:1310-1317`，调用点 `:1137-1141` |

另外三条事实：

- **`already-installed` 只在 HMR 存在时触发**（`:1002`），这正是「桌面版重复装」会被拒、
  而不是把用户那份覆盖掉的机制。
- 步骤 4 之前还会算「这次能不能装」：`evaluatePluginCompatibility`（`:1129-1131`），
  `engines.dsh` 不满足 → `incompatible-version`，除非用户显式授权豁免。
- 安装可能被 pnpm 的构建脚本策略挡住（`build-blocked`）：钉版 `v0.2.0-baseline` 的
  `package.json` **没有** `prepare` / `install` / `postinstall`（只有 `build` / `test` 等手动脚本），
  所以正常情况**不需要**任何 `allowBuilds` 放行。

## 4. 有没有可调 API：**有，明确结论**

- **服务名**：`pluginManager`（`@deepseek-ai/dsh-plugin-manager/lib/index.js:2058`
  `super(ctx, "pluginManager")`，类 `PluginManager extends TypertRemoteService`）。
- **怎么拿**：`ctx.get("pluginManager")`。Cordis 的 `get` 注释写得很清楚：
  "Read a service from the store **without the inject requirement**"
  （`@deepseek-ai/cordis/lib/index.js:1347-1348`）——所以不必把它写进 `inject`，缺服务时返回
  `undefined` 而不是让本插件一直等（headless 宿主照常加载）。
- **谁会提供它**：`@deepseek-ai/dsh-base/cordis.patch.yml:20-22` 插入 `plugin-manager` 行，
  `disabled: !!js "!ctx.get('profileContext')"`。profile 启动时 **总是** `hostCtx.provide("profileContext", …)`
  （`@deepseek-ai/dsh/lib/profile-boot-*.js:315`），所以只要有 profile（桌面版、web、headless 都是）
  这个服务就在。
- **方法签名**（`@Remote` 只加 RPC 元数据，方法本身是普通类方法，宿主侧可直接调）：

| 方法 | 签名 | 用途 |
|---|---|---|
| `installBundle` | `(spec, options?)` → `ChangeResult` | 装包 + 保存依赖 + 追加 bundles + 重载 |
| `setBundleEnabled` | `(name, enabled)` → `ChangeResult` | 只切 bundles（包已在时用，不跑 pnpm） |
| `removeBundle` | `(name)` → `ChangeResult` | 卸载 + 从 bundles 移除 |
| `listBundles` / `listPlugins` | `()` → 行数组 | 面板/工具列表 |
| `waitForInstall` / `cancelInstall` | `(requestId)` | 长安装的进度与取消 |
| `listVersionExemptions` / `setVersionExemption` | … | 版本豁免（有风险，未使用） |

- `ChangeResult` 关键字段：`application` ∈ `applied | restart-required | cancelled | overridden | failed`，
  另有 `changed`、`bundle`、`version`、`restartReason`、`error.code`、`pendingBuilds`、`packageResult`。
- **`options` 只会用到默认值**：`{ enabled?: true, approvedBuilds?, registry?, saveExact?, requestId?, expected? }`。
  我们传 `{}`（默认就启用）。

## 5. `dshmarketplace_install` 是哪个包、底层调什么

- 提供者：**`dshmarketplace-plugin@0.3.1`**（第三方，DshMarketPlace；装在本机 profile 的
  `node_modules/dshmarketplace-plugin`）。它不是 DSH 核心。
- 它**没有**用 `pluginManager` 服务。它的安装是起子进程跑 CLI：
  `runner(execPath, [cliPath, "plugin", "--profile", profile, "add", target])`
  （`dshmarketplace-plugin/lib/index.js` 里的 `le()` / `y()`；同一文件里 `oe()` 用正则
  `/^dsh plugin(?: --profile [\w.-]+)? add (\S+)$/` 白名单校验安装命令）。
- 它确实读了一个叫 `pluginMarket` 的服务，但那个只管**索引源**（`setIndexes`），跟安装无关。
- 结论：市场插件和我们要做的事**同层但不同路**——它走 CLI 子进程，我们走服务。服务更好
  （不依赖子进程、能返回结构化的 `ChangeResult`、失败自动回滚）。

## 6. 要不要重启

**通常不用。** `change()` 的初值：有 `hmr` 服务 → `application: "applied"`，没有 →
`"restart-required" + restartReason: "no-hmr"`（`@deepseek-ai/dsh-plugin-manager/lib/types/index.js:1432-1433`）。base bundle 里的
`hmr` 行只要有 `profileContext` 就启用（`dsh-base/cordis.patch.yml:28-32`，`config.root: []`
只关掉「模块文件变更监听」，profile **配置**变更照常 reconcile）。

之后 `reload()` 会调 `hmr.reconcileProfile(requiredIds)`；只有它报 `restartReason`
（`host-module`：改到 DSH 自己加载的模块；`package-moved`：包解析到了别的目录；
`unmanaged-plugin` 等）才会变成 `restart-required`（`:1407-1417`、`:1438-1440`）。
**新增一个 bundle 一般落在 `applied`**；但脚本不承诺零重启——结果里 `restartRequired` 为真时，
面板文案是「需要重启一次」。

## 7. 我们落在哪档 + 实现

### A 档（已实现）

面板的「未检测到 dsh-threads」提示里多一个按钮（`src/threads-install.js` + 新路由）：

| profile 状态 | 分支 | 调什么 |
|---|---|---|
| 没有 dsh-threads 依赖 | `install` | `installBundle("github:lanechenhku/dsh-threads#v0.2.0-baseline", {})` |
| 依赖在、bundles 里没有 | `enable` | `setBundleEnabled("@kyf-eng/dsh-threads", true)`（不跑 pnpm、不联网） |
| 依赖在 + bundles 有 | `done` | **不调用**，只提示「已配置，重启 DSH 后生效」 |

- 状态是**读 profile 的 `package.json` 现算的**（`profileInstallState()`），不是猜的：
  所以「用户已经装过任何版本、任何来源」都会被识别为 `done` 并跳过（brief 的硬要求）。
- 路由 `POST /project-hub/threads-install`（带 `x-project-hub: 1` 头，防跨站简单请求；
  非 POST → 405；无服务 → 501 `no-api`；失败 → 400 + `code`/`kind`/`message`；
  并发点击 → 409 `busy`）。**永不抛到进程外**：服务拒答、抛异常、profile 不可写、pnpm 缺失
  都变成 JSON 答案。
- 面板按钮是两步：点一次 → 「确认安装：会写入本机 profile「…」」→ 再点一次才真的装。
  结果区分 `applied`（马上刷新看板）、`restart-required`（提示重启）、`skip`、
  失败（`build-blocked` 会点名待放行的脚本，`pnpm-missing` 单独一句，其他显示 DSH 原文）。

### 为什么仍然不写进 dependencies（前提纠了，决定没变）

既然「不会重复加载」已证伪了老担心，为什么不干脆声明成 dependency、让用户装一次就齐？

1. **换源会打架**：profile 用 `nodeLinker: hoisted`（本机 `pnpm-workspace.yaml`）。我们钉的是
   `github:lanechenhku/dsh-threads#v0.2.0-baseline`，用户可能自己装了 npm `0.2.0` 或别的源；
   hoisted 布局里同名包只能有一份落位，pnpm 要么把其中一份塞进嵌套目录（用户看不到、也不知
   哪份在跑），要么直接冲突。**让用户那份赢**，是这个包最基本的设计约束。
2. **会把我们自己的安装拖下水**：git 依赖装的时候会跑仓库的 `prepare` 构建脚本，pnpm 的策略
   随时可能拦下来（`allowBuilds`）——那会让**本插件**装不上，只为了一个「可选」的前置。
   现在本包永远能装，前置装不上只是少一个功能。

所以「一次点击」由面板按钮承担，不写进依赖图。

### 为什么不做 B 档（自己改 profile）

即使拿不到服务，我们也不接管 `profile/package.json`：DSH 自己在那里加文件锁、跑 pnpm、
失败还原（`restoreFiles`），我们在旁边再写一遍就是**和它抢同一个文件**，还会把它的回滚踩掉。
拿不到服务就退回 C 档，不硬做。

### C 档（兜底，已实现）

- 非桌面 profile：提示里直接给出**一条命令**并带「复制安装命令」按钮：
  `dsh plugin --profile <name> add 'github:lanechenhku/dsh-threads#v0.2.0-baseline'`。
- **桌面版没有可复制命令**：CLI 明确拒绝该 profile ——
  `error: profile "desktop" is managed exclusively by the Electron application`
  （`@deepseek-ai/dsh/lib/bin-*.js:34-35`；实测同上）。所以桌面版兜底文案是「从插件市场装，
  或点上面的按钮」，不甩一条注定失败的命令。

### 没走的那条路（记录备查）

base bundle 把模型工具 `plugin_manager` 默认关掉（`dsh-base/cordis.patch.yml:16-18`，
`ptc` 预设里也关）。给 profile patch 层加一行就能让模型自己装，但那需要 `danger-full-access`
与审批、而且对用户不是「一键」，所以我们走面板按钮。

## 8. 用户的完整操作路径

**新用户（绝大多数）：**

1. 装本插件（1 次）。
2. 打开侧栏「项目看板」→ 看到「未检测到 dsh-threads」+ 按钮。
3. 点按钮 → 再点「确认安装」（2 次点击）→ 等 pnpm（几十秒）。
4. 成功：`applied` → 看板自己刷新出讨论串与任务（**不用重启**）。若是 `restart-required`，
   面板说「需要重启一次」，再退出重开 DSH。

合计：**1 个包 + 2 次点击**（最坏再加 1 次重启），替代原来的「再去市场装第 2 个包」。

**已经装过包、只是在 bundles 里没启用**：同一条路径，按钮文案是「包已经在了，一键启用」，
不跑 pnpm、不联网，一般秒生效。
**已经装好并启用**：不显示按钮，只提示已配置（本机 desktop profile 现在就是这一态：
`dependency "0.2.0"` + `bundled: true` + `version "0.2.0"` → `mode: done`）。

## 9. 风险与边界

| 风险 | 现在的行为 |
|---|---|
| 宿主没有 `pluginManager` | 快照 `install.available: false`，面板只给命令/市场指引；点路由得 501 |
| profile 不可写 / pnpm 缺失 / 网络断 | 服务返回 `failed` + `code`/`kind`，面板显示原文；DSH 自己回滚 |
| 用户已有 dsh-threads（任何来源） | 读 `package.json` 判定 `done`，**不调用**安装 |
| 版本不兼容 | 服务 `incompatible-version` 拒绝，面板显示原因；不擅自授权豁免 |
| 别人替我们钉版本 | 只装 `github:lanechenhku/dsh-threads#v0.2.0-baseline`（我们自己的 fork tag） |
| 连点 / 并发 | 路由级 `busy`（409），服务自己还有 `withFileLock` |
| 隐私 | 路由只写本机 profile；不发任何网络请求（除 DSH 自己装包时的 registry/GitHub） |

**未验证**：没有在**正在运行的桌面进程**里点过这个按钮（改插件要重启 app，而重启会杀掉主会话；
本机 profile 也已经是 `done` 态，没有可装的东西）。证据链是：base bundle 装配 → `profileContext`
必然提供 → 第一方 `tools.js` 直接调 `installBundle` → 同样的调用在我们路由里被测试覆盖
（假服务，含无服务/已装/只差启用/失败/抛异常/以及「成功或失败都不自己写 profile」六种）。
真机第一次点击时，面板会如实显示结果或错误。

## 10. 怎么重新验证（隔离，不动真实 profile）

```sh
# 1) 拆 asar 看代码（只读）
npx --yes @electron/asar extract "/Applications/DeepSeek Harness.app/Contents/Resources/app.asar" /tmp/dsh-asar

# 2) 用桌面版自己的运行时，合成一份拷贝 profile 的配置（真实 profile 只被读）
rm -rf /tmp/probe-home && mkdir -p /tmp/probe-home/profiles/probe
cp ~/.dsh/profiles/desktop/{package.json,cordis.patch.yml} /tmp/probe-home/profiles/probe/
ln -s ~/.dsh/profiles/desktop/node_modules /tmp/probe-home/profiles/probe/node_modules
ELECTRON_RUN_AS_NODE=1 DSH_HOME=/tmp/probe-home \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  /tmp/dsh-asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js --profile probe --dump-config

# 3) 前提实验：依赖留着、bundles 删掉 → dsh-threads 的行数为 0
#    （改 /tmp/probe-home/profiles/probe/package.json 的 dsh.profile.bundles 后重跑 2）

# 4) CLI 拒 desktop
DSH_HOME=/tmp/probe-home dsh plugin --profile desktop add '@kyf-eng/dsh-threads@0.2.0'
# → error: profile "desktop" is managed exclusively by the Electron application
```

## 附注（顺带发现，与本任务无关）

同一份 dump 里，`@deepseek-ai/dsh-subagent-claude-code@0.2.2-rc.3` 与
`@deepseek-ai/dsh-subagent-codex@0.2.2-rc.3` 被跳过：它们要求 `0.2.2-rc.3` 的核心包，而运行时是
`0.2.2-rc.5`（"Running it may cause crashes or data loss"）。也就是说这两个子代理插件在本机
**没有加载**。要不要升级/授权是另一个决定，本任务没有碰它们。
