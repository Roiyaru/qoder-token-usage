# v0.11.3 · 模型用量统计

界面精简：移除用量统计与请求次数图表右下角的说明文字。

## 修改

- 「用量统计」图表：移除右下角「Token 与缓存拆分为本地估算 · 不换算成货币」说明，仅保留统计周期。
- 「请求次数」图表：移除右下角「按模型请求次数统计 · 与用量统计同一筛选条件」说明，仅保留统计周期。
- 英文界面同步移除对应英文说明。

## 验证

- `npm run check`、`npm run smoke` 通过；预览中两处图表底部仅显示统计周期。

## 安装 / Install

下载 `qoder-token-usage-0.11.3.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.11.3.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
