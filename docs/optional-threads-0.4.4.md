# dsh-threads 是可选的：探测、共存与可复现证据（0.4.4）

问题来自用户：「如果用户装了 dsh-thread 包，也不会冲突。它不想装，也没问题。」
上一轮考虑过把 `@kyf-eng/dsh-threads` 声明成本插件的 `dependency` 一起装——**放弃**，理由见 §1。

结论：

1. dsh-threads 从「必须的前置」变成「可选的增强」；没装时面板给出真实状态（不是「还没有项目」），
   知识库、`context_brief`、`hub_note`、项目文件夹照常。
2. 两个包同时装：entry id 与客户端槽位 key 都不重名，组合出的 profile 树**零重复 id**（§5 有可复现命令）。
3. **不改名**：我们的 patch id 本来就叫 `dsh-claude-project-ui`，和上游的 `dsh-threads` 不撞（§3）。

## 1. 为什么不做成 dependency

把 dsh-threads 写进本插件的依赖，等于在用户 profile 里再装一份。dsh-threads 自己持有
`dsh_threads` 存储域（DSH 的 domain 一进程只允许一个打开句柄），两份会被它自己的
`already-open` 保护挡住；版本不同还会把用户自己装的版本挤掉。这和「装了也不冲突」正好相反，
所以走**共存 + 探测**。

## 2. 探测：两个信号，都不看存储文件

代码：`src/threads-probe.js`；宿主接线：`src/index.js` 的 `runtime.threads()` 与 board 快照。

| 信号 | 读到什么 | 覆盖的场景 |
|---|---|---|
| `storageDomain.get("dsh_threads")` | dsh-threads 在 `apply` 里 `open()` 并持有的域句柄 | 「装好、跑起来了」——这是最权威的一条 |
| `ctx.registry`（Cordis 插件注册表）里有没有 `name` 为 `dsh-threads` 的运行时 | 该 bundle 的插件回调已注册（loader 把模块的 `name` 导出交给 Cordis） | 「entry 在、apply 还没跑完 / 失败」那段窗口 |

为什么不看 `~/.dsh/storages/dsh_threads.json`：

- 装了但**还没建项目**：文件不存在 → 会被误判成「没装」；
- 卸载之后：文件**还在** → 会被误判成「装着」；
- 所以它只作为佐证（`signals.storageFile`）和「磁盘上还有 N 条历史记录」的计数来源，不参与判断。

任一信号为真即 `installed: true`；两个都读不到按「没装」处理。两个读取都包在 try/catch 里，
宿主缺少服务、registry 拒绝迭代、domain 句柄抛错，一律读成 `false`，**不会**抛异常或刷警告日志
（harness 有一条「host loads with no dsh-threads at all」专门验这个）。

上游事实核对（2026-12-01，`@kyf-eng/dsh-threads` 0.2.0 的 `dist/index.js`）：
它 `normalize` 出一个名为 `dsh_threads` 的 domain，并 `export { ..., name }`，`name = "dsh-threads"`。
旧记录里「上游没有 LICENSE 文件」已过时：仓库根目录有 `LICENSE`（MIT，Copyright 2026 fky），
npm 包里也有同一份。

## 3. patch id 对比（结论：不重名，不改名）

| 包 | `cordis.patch.yml` 的 entry id | name |
|---|---|---|
| `@kyf-eng/dsh-threads` | `dsh-threads` | `@kyf-eng/dsh-threads` |
| 本插件 | `dsh-claude-project-ui` | `dsh-claude-project-ui` |

cordis 的 patch id 是全局的，撞了会互相覆盖；这两个不撞，所以**不改名**。

改名影响评估（如果哪天要改）：用户 profile 的 `cordis.patch.yml` 是按 id 定位条目的
（例如别人的 profile 里可能写着 `- id: dsh-claude-project-ui` 去覆盖配置），id 一改，
那条覆盖就找不到目标。本机 desktop patch 层实测**没有**针对本插件 id 的覆盖
（`grep -n "dsh-claude-project-ui" ~/.dsh/profiles/desktop/cordis.patch.yml` 无输出），
所以今天改名不会丢配置；但没有理由为一个已经唯一的 id 承担这个风险。

## 4. 客户端槽位对比（结论：不重名，各渲染一次）

两个插件都往 `sidebar.right.pane.tab` / `conversation.session.header.actions` / `shell.overlay` 注入，
所以 key/id 必须不同。上游的值取自安装包的 `dist/client.js`：

| 槽位 | 上游 | 本插件 |
|---|---|---|
| `sidebar.right.pane.tab` 的 key | `@kyf-eng/dsh-threads`、`@kyf-eng/dsh-threads/chat` | `project-hub` |
| `conversation.session.header.actions` 的 id | `dsh-threads` | `project-hub` |
| `shell.overlay` 的 id | `dsh-threads-sidebar-projects` | `project-hub-folders` |
| `sidebar.panellist` 的 id | `dsh-threads-projects` | （不注册） |
| locale 命名空间 | `dshThreads` | `project-hub` |
| `settings.section` 的 id | （不注册） | `project-folders` |

复核命令：

```sh
cd ~/.dsh/profiles/desktop/node_modules/@kyf-eng/dsh-threads
grep -oE '(CHAT_TAB_ID|LIST_TAB_ID|NS|PANEL_ID) *= *"[^"]*"' dist/client.js | sort -u
```

`test/client-checks.mjs` 里有一条检查把这组上游值当常量，断言我们四个 id 都不在其中、且都以
`project-` 开头——以后谁把 id 改成上游的值，测试直接红。

## 5. 可复现证据

### 5.1 测试

```sh
cd /Users/lanechen/Documents/deepseek-harness/default-workspace/dsh-claude-project-ui
node test/harness.mjs     # 61 条，含探测两信号 / 无 dsh-threads 宿主零警告 / patch id 不撞 / 面板三态 / 槽位 id 不撞 / 版本探测 / 版本不符只提示
node test/spec-check.mjs  # 10 个工具定义对照宿主 DSL
```

### 5.2 隔离 profile 组合（不碰 ~/.dsh/profiles，不重启 App）

复制 desktop 的依赖解析（symlink node_modules），但只选 4 个 bundle，dump 出组合后的 entry 树：

```sh
iso=/tmp/dsh-dual-home
mkdir -p "$iso/profiles/dual"
ln -sfn ~/.dsh/profiles/desktop/node_modules "$iso/profiles/dual/node_modules"
node -e '
const fs=require("node:fs");
const desktop=JSON.parse(fs.readFileSync(process.env.HOME+"/.dsh/profiles/desktop/package.json","utf8"));
const wanted=["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","@kyf-eng/dsh-threads","dsh-claude-project-ui"];
const dependencies={};
for (const n of wanted) dependencies[n]=desktop.dependencies[n] || "*";
fs.writeFileSync("/tmp/dsh-dual-home/profiles/dual/package.json",
  JSON.stringify({name:"dsh-profile-dual",private:true,dependencies,dsh:{profile:{bundles:wanted}}},null,2)+"\n");
'
printf '[]\n' > "$iso/profiles/dual/cordis.patch.yml"
DSH_HOME="$iso" dsh --profile dual --dump-config > "$iso/tree.yml"
grep -n -B1 -A2 'dsh-threads' "$iso/tree.yml" | tail -12
```

2026-12-01 实测结果：组合树 1251 行、**198 个 entry、0 个重复 id**，
`dsh-threads` 与 `dsh-claude-project-ui` 各出现一次（相邻，`dsh-threads` 在前）。

### 5.3 保险：fork

`lanechenhku/dsh-threads` 是 `Kyf-eng/dsh-threads` 的纯净 fork（2026-11-18 建，未改动、未同步）。
只作「上游哪天删库」的保险，不参与本插件的加载。

## 6. 没有验证的

- **没有**在真实 DSH 里同时跑这两个插件并看界面：那需要完全退出并重启正在使用的桌面 App
  （会杀掉当前会话），按任务要求没做。组合树与槽位 id 是静态证据 + 单元测试，不是真机运行证据。
- **没有**在浏览器里看过那条「未检测到 @kyf-eng/dsh-threads」提示的实际渲染：组件与文案接线
  由 `boardState()` 的三态测试 +「每个 key 都有调用点」的检查覆盖，视觉样式要重启后才看得到。
- 上游若把 domain 名从 `dsh_threads` 改掉，信号 1 会失效——但信号 2（注册表 `name`）仍能兜住；
  两个都改才需要跟进 `src/threads-probe.js`。

## 7. 钉版与版本提示（2026-12-01 追加）

用户追加要求「总是基于我的 fork」后：

- fork 上的 `v0.2.0-baseline`（= 上游 release commit `469f32c`，与 npm 0.2.0 发布包逐字节一致）
  成为唯一基线，详见 [`dsh-threads-baseline.md`](dsh-threads-baseline.md)；
- 本插件**不**把 dsh-threads 写进 `dependencies`（会挤掉用户自己的版本），只在 README 里给出钉版安装写法；
- 面板对「装了但不是 0.2.0」只显示一行提示，不报错、不拦；读不到版本就什么都不说。
