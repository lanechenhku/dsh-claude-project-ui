# 成绩记录（metrics）

这里按周记录这个项目的「成绩」：npm 下载、最新版本、GitHub stars 与 14 天 clones。每一行都是当时跑脚本得到的快照；同一个日期重跑只会替换当天那一行，不改历史行。

## 怎么记

在仓库根目录执行（Node >= 20，纯 ESM，无第三方依赖）：

```sh
node scripts/stats.mjs            # 打印中文成绩单
node scripts/stats.mjs --append   # 打印，并把今天这一行写进本文件的成绩表（同一天重跑替换当天那行）
node scripts/stats.mjs --json     # 机器可读 JSON（可与 --append 同用）
node scripts/stats.mjs --help     # 选项与口径说明
```

如果装了本包的 npm script，也可以 `npm run stats` / `npm run stats -- --append`。

## 口径与数据来源

- **累计下载**：从 npm registry 的 `time.created`（包创建日）到今天，`api.npmjs.org/downloads/range` 返回的每日下载数求和。数据源只读：registry、api.npmjs.org、GitHub API。
- **本月 / 近 7 天 / 近 30 天**：以「最后有数据的一天」为 as-of 统计——npm 当天数据常有延迟（末尾若干天为 0），这些延迟日不计入窗口，as-of 会在输出里注明。
- **npm 下载数 ≠ 安装人数**：downloads 统计的是下载请求数，包含 CI、镜像、重试等，只能看趋势，不能当用户数。
- **为什么要每周存档**：npm downloads range API 单次最多只能查 18 个月，也回看不到创建日之前；脚本从创建日起按 18 个月分块拉取，但长期曲线要靠每周跑一次 `--append` 把当天一行留在表里。
- **最新版本**：npm registry 的 `dist-tags.latest` 及其发布日期（不一定是版本号最大的那个）。
- **GitHub stars**：`api.github.com/repos/lanechenhku/dsh-claude-project-ui`，匿名可读；限流或网络失败时该列显示 `—`。
- **GitHub 14 天 clones / views**：`gh api repos/lanechenhku/dsh-claude-project-ui/traffic/clones`（也可用 `GITHUB_TOKEN`），需要登录；拿不到时 clones 列显示 `—`，不影响其他列。views 只打印在成绩单里，不占表格列。
- **表中 clones 列**写作 `unique（共 count）`：括号外是 14 天内去重的克隆人数，括号内是克隆次数。

## 成绩表

| 日期 | 累计下载 | 本月 | 近 7 天 | GitHub 14天 clones(unique) | stars | 最新版本 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 2026-12-21 | 3101 | 1465 | 325 | 49（共 98） | 2 | 0.5.3（2026-12-08） |
| 2026-12-24 | 3408 | 1772 | 479 | 67（共 134） | 2 | 0.6.0（2026-12-20） |
