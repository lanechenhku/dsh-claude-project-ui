# 内嵌（vendor）@kyf-eng/dsh-threads 是否可行

> **结论：不可行——但不是宿主侧不行，是客户端侧不行。**
> 宿主插件（Node 侧）可以用我们包内的子路径加载；**客户端（浏览器侧）只能一包一个
> client bundle**，拿不到第二条入口，除非改 DSH 本身或我们自己在打包期把两份 client 代码合并
> （那会在共存上直接冲突）。所以本轮**不搬运代码**，保留已实现的 A 档「一键安装」。

| 问题 | 答案 | 一句话证据 |
|---|---|---|
| 1. 宿主 `name:` 能否指到包内子路径 | **能**（要在 `exports` 里开口子） | loader 用 Node 解析：`EntryTree.import` 把裸说明符交给 `createResolve`/`internal.import`；实测未在 `exports` 里声明的子路径 → `ERR_PACKAGE_PATH_NOT_EXPORTED` |
| 2. `dsh.client` 能否声明子包 client 入口 | **不能** | client 半边是**按包**发现的：`exports["./client"]` 且 Loader 行名必须是**精确包名**；子路径行名直接没有 client 源 |
| 3. 内嵌后与上游版共存 | **互斥** | 同一包名两个活跃 Loader 源 → `client-modules` 直接抛「resolves from multiple active Loader sources」；存储域第二次 open → `DomainError('already-open')` |

## 0. 先给证据坐标

拆分出的 DSH 实现：`npx @electron/asar extract …/app.asar /tmp/dsh-asar`，然后：

- 宿主 loader：`@deepseek-ai/cordis-plugin-loader/lib/index.js`
- 客户端模块系统（Node 半边）：`@deepseek-ai/dsh-client-modules/lib/index.js`
- 存储域：`@deepseek-ai/dsh-storage-domain/lib/index.js`
- 配置组装：`@deepseek-ai/dsh-app-boot/lib/index.js`、`@deepseek-ai/dsh/lib/profile-boot-*.js`
- 本机桌面版运行时：`@deepseek-ai/dsh-desktop 0.2.2-rc.5`（`/tmp/dsh-asar/package.json`）

## 1. 宿主侧：**能**（有条件的“能”）

### 机制

配置里的每个 entry 只有 `name`（模块说明符）和 `config`，没有别的入口字段：

- `--dump-config-schema` 给出的 entry 属性只有 `id · name · config · group · disabled · inject · intercept · isolate`
  （`$defs/entryMetadata`）——**没有** `import` / `entry` / `path`。`path` 只属于 `include` 承载器
  （`$defs/includeConfig`，包含的是另一份 patch 配置，不是插件模块）。
- `name` 由 loader 的 `EntryTree.import(name, …)` 解析（`cordis-plugin-loader/lib/index.js:338-352`）：
  - `cordis:…` → 内建；
  - `.` 开头 → `new URL(name, this.ctx.baseUrl)`，**基准是 profile 目录**（`dsh-app-boot/lib/index.js:5297`
    把 `ctx.baseUrl` 设为配置文件所在目录），所以 `./vendor/…` 会指到 `<profile>/vendor/…` ——**不是**我们包里；
  - 其他（裸说明符）→ `createResolve(baseUrl)`（`import.meta.resolve` 走 Node ESM 解析）或
    Node 内部 loader 的 `internal.import(name, baseUrl)`——**按 Node 规则从 profile 目录解析**，
    也就是先找 `profiles/<p>/node_modules/dsh-claude-project-ui/`，再走我们的 `exports`。

### 实测（隔离 profile，只读）

在 `DSH_HOME=/tmp/probe-home` 的拷贝 profile 目录里用 `createRequire` 解析（等价于 loader 的裸说明符路径）：

```text
bare pkg      : OK  …/node_modules/@kyf-eng/dsh-threads/dist/index.js
declared sub  : OK  …/node_modules/@kyf-eng/dsh-threads/cordis.patch.yml
undeclared sub: ERR ERR_PACKAGE_PATH_NOT_EXPORTED
our bare pkg  : OK  …/dsh-claude-project-ui/src/index.js
our client sub: OK  …/dsh-claude-project-ui/src/client.js
our vendor sub: ERR ERR_PACKAGE_PATH_NOT_EXPORTED
```

**结论**：把 `"name": "dsh-claude-project-ui/vendor/dsh-threads/host.js"` 写进 `cordis.patch.yml` 是可行的，
**前提**是我们 `package.json` 的 `exports` 里加一条 `"./vendor/*": "./vendor/*"`；不加就是
`ERR_PACKAGE_PATH_NOT_EXPORTED`（我们现在的 `exports` 只有 `. `/`./client`/`./cordis.patch.yml`/`./package.json`）。

**宿主侧还有一个更省事的写法**：不用 patch 行，直接在我们 `src/index.js` 里 `import` 内嵌模块，
在 `apply` 里 `ctx.plugin(vendoredPlugin, config)`。但这绕过了 loader 的 `disabled`/`config` 治理，
且救不了第 2 条。

## 2. 客户端侧：**不能**（这条判死）

### 机制：client 半边是「按包」发现的，一包只能一个

1. 发现：`dsh-client-modules` 扫描 **Loader 行**，行长出包 manifest 且声明了 `dsh.client` 才有 client 半边
   （`lib/index.js:129-153` 模块注释：`"scans the host Loader's entries for packages declaring dsh.client"`）。
2. 解析：`resolveMeta(loaderName, baseUrl)` 只在行名是**精确包名**时才继续；子路径行名直接放弃：

   ```js
   const pathLike = loaderName.startsWith('.') || loaderName.startsWith('file:') || isAbsolute(loaderName);
   const expectedPackageName = pathLike ? void 0 : exactPackageSpecifier(loaderName);
   if (!pathLike && expectedPackageName === void 0) return void 0;   // ← 子路径行名：没有 client 源
   ```
   （`lib/index.js:815-819`；`exactPackageSpecifier` 对含 `/` 的说明符返回 `undefined`，见 `:107-113`）

   也就是说：`name: "dsh-claude-project-ui/vendor/dsh-threads/host.js"` 这一行**不会**贡献任何 client bundle——
   dsh-threads 那 13 条 client inject、它的页签与会话头部按钮都不会出现。
3. 取哪份脚本：只认**包自己的** `exports["./client"]`：

   ```js
   const client = exportsField['./client'];           // 只取 ./client 这一个子路径
   …
   clientPath: join(dirname(pkgPath), clientRel)
   ```
   （`lib/index.js:199-209`、`:790-801`）
4. `dsh.client` 声明本身**没有**入口字段，只有 `platform / inject / external / immediately`
   （`parseDshClient` `:86-100`）——**没有** `path`、`entry`、`modules` 之类可挂第二个 bundle 的地方。
5. 一包只能一份：`reconcilePackage` 以 `packageName` 为键，若同一个包名来自多个活跃 Loader 源就抛错
   （`:946-952`）；graph 行也是按 `packageName` 建的（`:957`）。
6. 浏览器侧 `require` 只认「graph 行」——即**本身是活跃 Loader 条目的包**（`客户端 manifest 注释
   `:41-56`：`require` 走「seed / memoized / graph row / registered factory」，否则抛错）。
   所以我们自己的 `client.js` 里 `require("@kyf-eng/dsh-threads/client")` **不成立**：dsh-threads
   不是 Loader 条目，就不是 graph 行。

### 唯一剩下的形态（不推荐，也说明为什么）

把 dsh-threads 的 `dist/client.js` 在**我们自己的打包阶段**合并进 `exports["./client"]` 指向的同一个
artifact：我们变成「一个包一份 client bundle，里面装两套 UI」，`inject` 取并集（它的 13 条 + 我们的 2 条），
我们 `apply` 里再调用它的 `apply`。技术上可行，但代价：

- 本包从此**必须**有构建步骤（现在发布的是源码，`exports` 直接指 `src/client.js`，零构建）；
- 上游每次改动都要手工再合并一次，等于替上游维护一个 fork；
- 与用户已装的上游版本**必然冲突**（见第 3 条：同一批槽位、同一个存储域）；
- 失去「用户自己那份赢」的设计前提。

所以：**内嵌需要改 DSH 本身（让一个包能声明多个 client 入口 / 让子路径行名带自己的 client bundle），
否则不能以内嵌形态成立。** 按追加指令的止损条件，本轮到此为止，不搬运代码。

## 3. 共存：**互斥**（不是“需要小心”，是硬冲突）

假设真的内嵌了（宿主用子路径行 + client 合并进我们的 bundle），然后用户又装了上游并启用：

| 层面 | 会发生什么 | 证据 |
|---|---|---|
| client 模块系统 | 若内嵌行是**路径型**行名（`./vendor/...` 或绝对路径），它的最近 package.json 是**我们的**，于是 `dsh-claude-project-ui` 出现两个活跃 Loader 源 → `client-modules` 抛 `resolves from multiple active Loader sources: …; remove one entry` | `dsh-client-modules/lib/index.js:946-952` |
| 存储域 | 两个 `dsh-threads` 实例都想 `open('dsh_threads')`，第二个直接 `DomainError('already-open', "domain 'dsh_threads' is already open")` | `dsh-storage-domain/lib/index.js:382` |
| 槽位 / 页签 | 两套 UI 代码各注册一次同名 slot/tab，最可能看到重复页签或重复按钮；**未能核实**重复注册的判定（`@deepseek-ai/dsh-client-ui-slots` 不在桌面版 asar 里，是 web shell 内建） | — |
| 配置层（entry id） | 两份 patch 都用同一个 id `dsh-threads` 时，**patch 按 id 定位、后者覆盖前者**——不会重复挂载，但「到底跑的是哪一份代码」由 `dsh.profile.bundles` 的顺序静默决定，两份实现共用一个存储 | `@deepseek-ai/dsh-base/cordis.patch.yml:1-6`（"later bundle patches … address these rows by id, with the last write winning per row"） |
| 我们的探测 | `registrySignal` 认 `name` 为 `dsh-threads` 的运行时；内嵌那份沿用同一个名字 → 探测结果与「用户装的是上游还是内嵌」无法区分 | `src/threads-probe.js:47,63-75` |

**让路机制评级**（从优到劣，逐条给结论）：

1. 宿主启动时检测到上游已装就不挂内嵌那份 —— **半可行**：宿主侧可用
   `ctx.get('storageDomain')` 看 `dsh_threads` 是否已被打开、或用 `ctx.registry` 找 `dsh-threads` 运行时
   （我们现在的探测就是这么做的），但只在**我们自己的 apply 里**生效；client 那半已经在浏览器里跑起来了，
   我们没有「按条件不加载自己的 client 代码」的开关（client bundle 是包级的，`dsh.client` 没有条件字段）。
2. 同一存储域只允许一个注册者 —— **已存在，但是报错而非让路**：`already-open` 是 `DomainError`，
   表现是其中一份插件起不来（错误日志 + 功能缺失），不是优雅降级。
3. 其它（把内嵌 id 改成第二个名字、把存储域改成 `dsh_threads_vendored`）—— **等于分叉**：用户已有的
   `dsh_threads.json` 不再被读，历史项目“消失”，比装两次更糟。

**结论：内嵌与共存互斥。** 不是“要小心”，是同包名 + 同存储域双重硬冲突。

> **后续修订（2026-12-01）**：产品决策改为「优先自己 + 一键停用上游」。上面这些冲突仍然真实存在，
> 处理方式变了：我们**总是挂载**内置那份；检测到上游启用时，看板顶部提示冲突并提供「停用它」按钮
> （`pluginManager.setBundleEnabled('@kyf-eng/dsh-threads', false)`，必须用户点）；第二个 `open` 的
> `already-open` 被捕获成面板里的错误态而不是白屏；讨论串 UI 那半边仍只在宿主确认 `owner=vendored` 时
> 挂载，避免双注册槽位。本文件下面「所以本轮做什么」记录的是 0.5.0 之前的决策，已被上述修订取代。

## 4. 所以本轮做什么

- **不内嵌代码**（不搬 `dist/index.js` / `dist/client.js` / `cordis.patch.yml`）。`vendor/dsh-threads/`
  只放上游的**许可文件**：`LICENSE` 是从已安装的 `@kyf-eng/dsh-threads@0.2.0` 包里逐字节原样复制的
  （1060 字节，sha256 `4c80378d…`，与上游仓库根目录那份一致），外加一个说明为什么要放它的 README。
  **目录里没有代码**，所以这里不构成对上游代码的再分发。
- 保留已实现的 **A 档**「一键安装」：面板按钮通过 `pluginManager.installBundle` 装钉版
  `github:lanechenhku/dsh-threads#v0.2.0-baseline`，已装则跳过、只差启用则只启用、
  桌面版不给 CLI 命令。细节见 [`docs/two-installs-problem.md`](two-installs-problem.md)。
- **合规与致谢照样做足**（见 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) 与 README 顶部的
  「致谢 / Credits」）：许可文件原样留档在 `vendor/dsh-threads/LICENSE`，MIT 全文与版权行同时抄在
  notices 的 §2，README 顶部写明「讨论串与项目工作流的基础来自 @kyf-eng/dsh-threads（作者 fky /
  Kyf-eng），MIT」。

## 5. 许可与署名（两处已定）

1. **上游带 MIT LICENSE**，版权行 `Copyright (c) 2026 fky`，作者写「fky（Kyf-eng）」。核对 2026-12-01：
   已安装的 `@kyf-eng/dsh-threads@0.2.0` 包内 `LICENSE`（1060 字节，sha256 `4c80378d…`）与上游仓库
   根目录那份**逐字节相同**；npm 元数据声明 `license: MIT`，维护者 `kyf-eng <ffyh5857@gmail.com>`，
   GitHub owner `Kyf-eng`（显示名 `WilliamsF`）。这份文件已原样复制到 `vendor/dsh-threads/LICENSE`。
2. **`package.json` 的 `description` 暂不动**：既然没有内嵌，现在那句「dsh-threads 可选」**仍然准确**；
   只有当将来真改成内嵌才需要一起改（到时一句话即可，不必现在改两遍）。

## 6. 怎么复核

```sh
# 1) 宿主：子路径是否被 exports 允许（在隔离 profile 目录里跑，只读）
cd /tmp/probe-home/profiles/probe
node --input-type=module -e "
import { createRequire } from 'node:module';
const req = createRequire(process.cwd() + '/cordis.yml');
for (const s of ['@kyf-eng/dsh-threads','@kyf-eng/dsh-threads/cordis.patch.yml','dsh-claude-project-ui/vendor/x.js'])
  try { console.log('OK ', s, req.resolve(s)); } catch (e) { console.log('ERR', s, e.code); }
"

# 2) 客户端：确认 client 半边只认精确包名 + exports['./client']
grep -n "exactPackageSpecifier\|exportsField\['./client'\]\|multiple active Loader sources" \
  /tmp/dsh-asar/dsh/node_modules/@deepseek-ai/dsh-client-modules/lib/index.js

# 3) 存储域：第二次 open 就是 already-open
grep -n "already-open" /tmp/dsh-asar/dsh/node_modules/@deepseek-ai/dsh-storage-domain/lib/index.js

# 4) entry 字段没有 import/entry/path
DSH_HOME=/tmp/probe-home dsh --profile probe --dump-config-schema | grep -A6 '"entryMetadata"'
```
