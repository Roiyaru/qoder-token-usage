# v0.14.0 · 模型用量统计

「用量统计」与「请求次数」两张趋势大卡在月粒度且停留当前自然月时改为 **4 周（28 天，周一至周日）滚动窗口**，跨周一自动左移；选择历史月份或切到年粒度时保持原有整月 / 全年行为。

## 更新

- **4 周滚动窗口**：仅在时间粒度为「月」且未手动固定历史周期时启用；窗口 = 包含当前本地日期的连续 4 个自然周（周一 00:00 至周日 23:59），`start` = 本周周一往前推 21 天、`end` = 本周周日，闭区间共 28 个自然日，每日一个日点（含无数据与未来日期的 0 值）。日期计算用 `new Date(y, m, d)` 本地构造逐日 format，不使用 UTC 字符串或毫秒加 24h。样例：2026-12-29（周二）→ `2026-12-07 ~ 2027-01-03`；2027-01-01（周五）仍为 `2026-12-07 ~ 2027-01-03`；2027-01-04（周一）→ `2026-12-14 ~ 2027-01-10`（12-07~12-13 移出、01-04~01-10 加入）。
- **窗口数据口径**：头部合计、单模型合计、图例与单模型下拉只统计窗口内 `row.t > 0`（用量统计）/ `row.r > 0`（请求次数）且为全部模型的行，窗口外数据不进入图表、合计与下拉；底部文案为 `统计周期：YYYY-MM-DD ~ YYYY-MM-DD（4周滚动）` / `Period: YYYY-MM-DD ~ YYYY-MM-DD (4-week rolling)`。
- **跨周 / 跨月**：只有跨周一 00:00 时窗口才左移一周；跨月本身不移动窗口（2026-12-31 → 2027-01-01 窗口仍为 `2026-12-07 ~ 2027-01-03`，仅周期由 2026-12 变为 2027-01）。两种变化都在下一次 5 分钟轮询、手动刷新或任意重绘时生效，即使服务端返回相同 `generatedAt` 的缓存快照也会重绘；周期未手动固定时自动跟随当前本地自然月，选择历史月份后固定，重新选中当前月恢复自动与滚动。
- **滚动空窗口**：窗口整段无数据时仍渲染 28 个 0 日点与滚动脚注，头部合计 0，图例只保留总量折线项，单模型下拉隐藏，不出现 `all` 或陈旧模型名，切换单模型 / 总消耗视图稳定；历史月份与年粒度无数据仍显示原「暂无数据」空态。
- **窄屏横轴标签**：非年粒度按实际像素间距判定末尾日期标签（`USAGE_AXIS_LABEL_MIN_PX = 70`），间距不足时替换最后一个已选标签而非追加，修复 620~760px 下末尾日期重叠；实测 620 / 650 / 700 / 740 / 760px 下 28 点滚动窗口横轴相邻标签间距均为正值（无重叠，修复前 650 / 700 / 740 / 760px 为负值），31 天历史月视图同样无重叠；年粒度标签逻辑未改动（与改动前逐字节一致）。
- **文档同步**：`README.md` / `README.en.md` / `docs/FEATURES.md` / `docs/TESTING.md` / `skills/token-usage/SKILL.md` / `commands/token-usage.md` 补充滚动窗口规则、跨周 / 跨月准确表述、空窗口行为与验收清单。
- **版本**：`package.json`、`.qoder-plugin/plugin.json`（`version` 及中英文 `description` / `descriptionZh` 补充 4 周滚动说明）、`server/index.mjs`、`app/usage.js`、`scripts/smoke.mjs` 版本统一升至 `0.14.0`，`README.md`、`docs/FEATURES.md`、`docs/TESTING.md` 版本引用同步。

## 验证

- `npm run check`：通过。
- `npm run smoke`：通过，`smoke ok: tokens=11800 credits=5.75 external=3 rows=2 models=DeepSeek-V4.1-Flash/Qwen3.8-Max sessions=2 rollover=11000/5/1 pruned=1`（含 `serverInfo.version === "0.14.0"` 断言）。
- 预览 + Edge headless（`--dump-dom`）实测 142 项断言全部通过：
  - 2026-12-29 预览：两卡 `统计周期：2026-12-07 ~ 2027-01-03（4周滚动）`、各 28 个日点、合计 `26,653,393` Tokens / `287` 次（12-01~12-06 不计入）；
  - 注入 `now=2027-04-06`（窗口 `2027-03-15 ~ 2027-04-11` 无数据）：两卡各 28 个 0 日点、合计 0、无空态文本、无 `all` / 旧模型残留、滚动脚注正确；英文界面 `Period: 2027-03-15 ~ 2027-04-11 (4-week rolling)` 同理；点击单模型视图后标签为「单模型 Token 消耗 / 单模型请求次数」、数值 0、下拉隐藏、仍 28 点；
  - 历史月 2026-11（无数据）仍为原空态且周期框 `2026-11`；历史月 2026-12（now=2027-01-04）为 31 个整月日点与 `统计周期：2026-12`；
  - 相同 `generatedAt` 快照下窗口前移仍触发重绘；悬停 tooltip 显示 `2026-12-17` 与模型明细；年视图 365 个日点、首尾 `2026-01-01` / `2026-12-01` 无回归；142 项断言覆盖 620/650/700/740/760px 标签间距均 ≥ 0。
- 发布打包：`npm run package` 生成 `dist/qoder-token-usage-0.14.0.zip`（18 个源文件，116.4 KB，sha256 `0945fb72927a0d359edce91d9a9e2c78f7104aefb56996349ed1692c71207430`），`dist/SHA256SUMS.txt` 与实测 sha256 一致；zip 内 `.qoder-plugin/plugin.json`、`package.json`、`server/index.mjs`、`app/usage.js` 版本均为 `0.14.0`，并包含 `buildEmptyUsageChartData` / `USAGE_AXIS_LABEL_MIN_PX` 等本轮改动。

## 安装 / Install

下载下方 `qoder-token-usage-0.14.0.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.14.0.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
