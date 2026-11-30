# 项目操作约定：发布与并发

> 本文件是本项目的操作约定，约束在本仓库里工作的所有 agent 会话与讨论串。
> 这里只写硬规则；每条规则背后的原因见 [`docs/release-and-concurrency.md`](docs/release-and-concurrency.md)。

## 发布

- 发布只从 tag 导出的干净目录进行：`git archive vX.Y.Z | tar -x -C /tmp/publish-X.Y.Z`，在该目录里发。
- **绝不在开发工作区执行 `npm publish`**：工作区是「正在改的东西」，tag 才是「已验证的东西」。
- `npm publish` 由人手动执行。agent 只负责 commit / tag / GitHub Release，以及导出并核对那个目录。
- 发布后核对 registry 的 `dist-tags`：`latest` 跟「最后发布的那个」走，不是版本号最大的——必须确认它指向新版本。

## 并发

- 工作树有未提交改动，或还有线程在写文件：不发布，也不新开写文件的线程。
- 默认只开一个写文件的线程；没有独立 worktree 的线程之间，不得修改同一批文件。
- 只读线程（审计、探测、只读检索）不写文件，可以任意并行。
- 提交前确认相关线程已经「停笔」：回报 done，或明确说不再改这些文件。

## 越权与检查

- 没有用户明确要求，不 commit、不 push、不改 GitHub、不打 tag。
- 不绕过任何检查：`--no-verify`、改 hook、改权限，一律不行。

## docs/

- `docs/` 会随 npm 包发布：不得出现 `/Users/<真实用户名>` 这类本机路径（`npm test` 里有打包守卫）。
