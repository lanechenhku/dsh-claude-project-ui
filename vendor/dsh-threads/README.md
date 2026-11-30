# vendor/dsh-threads

这个目录**只放上游的许可文件，不放代码**。

- 上游：`@kyf-eng/dsh-threads`（作者 fky / GitHub [Kyf-eng](https://github.com/Kyf-eng)），MIT，
  版权行 `Copyright (c) 2026 fky`。
- `LICENSE` 是从已安装的 `@kyf-eng/dsh-threads@0.2.0` 包里**逐字节原样复制**的（1060 字节，
  sha256 `4c80378da369def693d81b7da4ec7787624ec84099a106733ac5a2fa109db5c0`），与上游仓库根目录的
  `LICENSE` 完全一致。
- **没有把它的 `dist/` / `cordis.patch.yml` 等代码搬进来**：内嵌在客户端侧不可行。技术结论、
  三条 loader 问题的答案与文件:行证据见
  [`docs/vendoring-feasibility.md`](../../docs/vendoring-feasibility.md)；完整第三方声明见
  [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)。

将来如果真的内嵌（DSH 支持一个包多个 client 入口之后），代码就放这个目录，许可文件已经就位。
