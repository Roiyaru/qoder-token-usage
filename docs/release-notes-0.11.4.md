# v0.11.4 · 模型用量统计

消耗概览榜单标签自适应：会话 / 模型 / 项目标签与副标题不再强制单行截断，较长文本与多模型列表自动换行显示。

## 修改

- 柱状榜单左侧标签列（`.hbar-label` / `.hbar-sub`）由单行省略改为自动换行，支持完整显示多个模型名、长会话标题等文本。
- 标签换行后行高自动增长，卡片内滚动条继续限制整体高度，不撑高卡片。

## 验证

- `npm run check`、`npm run smoke` 通过；长副标题在预览中完整换行显示。

## 安装 / Install

下载 `qoder-token-usage-0.11.4.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.11.4.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
