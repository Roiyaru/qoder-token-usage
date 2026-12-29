# v0.13.1 · 模型用量统计

刷新内置模型 API 价格快照与人民币 / 美元汇率，并补齐新模型与别名映射：运行时仍完全离线读取 `server/model-prices.json`，不引入任何网络请求。

## 更新

- **价格快照（`server/model-prices.json`）**：
  - BOC 美元现汇卖出价 `6.6969 → 6.6889`（quote `669.69 → 668.89`，发布时间 `2026-12-29`，各档牌价与 `rate` / `quote` 一致）；`updatedAt` 刷新为 `2026-12-29`，`arenaDate` 刷新为 `2026-12-29T12:20:05+00:00`。
  - 快照统计：**114 个 Arena 模型 / 113 个可定价 / 44 个中国模型（CNY）/ 69 个国外模型（USD，58 个命中厂商官方供应商目录、11 个回退 Arena 标价快照）**；无 0 价与限免价。
- **新增模型**：`Ling 3.3 Flash`（InclusionAI，2026-12-26 发布）写入 `CNY_PRICES`：输入 ¥2.2 / 缓存命中 ¥0.22 / 输出 ¥8.8（每百万 Token），依据蚂蚁百灵官方定价页，source `official-cn`。
- **补齐定价**：`Muse Spark`（Meta，Arena 无版本号条目）新增 `OVERRIDES` 映射 `meta:muse-spark-1.3`（models.dev 官方目录，1.1 / 1.2 / 1.3 标价一致：$1.25 / $0.15 / $4.25），source `unavailable → official`。
- **别名映射**：`Qwen4 Max` 新增 `ALIASES`：`Qwen4.0-Max`、`qwen4.0-max`、`Qwen4.0 Max`、`Qwen 4.0 Max`、`Qwen-4.0-Max`，本机转录中的这些写法均解析到 `Qwen4 Max`（CNY 10 / 0.5 / 30，source `official-cn`）。
- **维持不变**：`Qwen3.6 Max` 无可靠官方刊例价（models.dev 无官方条目、阿里仅公布 `qwen3.6-max-preview` 阶梯价），保持 `unavailable`，不填 0 价。
- **文档统计同步**：`README.md` / `README.en.md` / `docs/FEATURES.md` / `skills/token-usage/SKILL.md` 中的快照统计（114 / 113 / 44 / 69）与 `.qoder-plugin/plugin.json` 描述同步更新；`docs/TESTING.md` 无计数断言。
- **版本**：`package.json`、`.qoder-plugin/plugin.json`、`server/index.mjs`、`app/usage.js`、`scripts/smoke.mjs` 版本统一升至 `0.13.1`，`README.md`、`docs/FEATURES.md`、`docs/TESTING.md` 版本引用同步。

## 验证

- `npm run check`：通过。
- `npm run smoke`：通过。新增覆盖：`Qwen4.0-Max` / `qwen4.0-max` / `Qwen4.0 Max` / `Qwen 4.0 Max` 四个别名均解析到 `Qwen4 Max`（CNY 10 / 0.5 / 30）且 `missing` 为空；既有价格快照、峰谷计价与模型匹配断言保持通过。
- 发布打包：`npm run package` 生成 `dist/qoder-token-usage-0.13.1.zip`（18 个源文件，112.0 KB，sha256 `3fb4732ffebec9a31927cc4643b5583c0c831ef944d81be3e3ca578f15db7780`），`dist/SHA256SUMS.txt` 已同步。

## 安装 / Install

下载下方 `qoder-token-usage-0.13.1.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.13.1.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
