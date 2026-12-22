# v0.11.1 · 模型用量统计

修复 v0.11.0 页面脚本注入错误导致 Qoder 中插件界面一直显示「正在加载插件界面…」的问题。

## 修复

- 服务端生成页面时，语言引导脚本被错误地嵌套进主 `<script>` 标签内（形成 `<script><script>...`），浏览器解析为主脚本语法错误，导致页面脚本不执行、宿主沙盒等待超时（`McpAppStage` sandbox `TimeoutError`，约 20 秒）。
- 改为在同一 `<script>` 标签内首行注入 `window.__USAGE_LANG__ = "zh" | "en";`，再拼接页面脚本；已用 Edge 无头渲染校验无 JS 报错。

## 其余内容

与 v0.11.0 一致：消耗概览三段对齐与卡片内滚动、榜单悬停 Token 总数 / 输入缓存命中数 / 输入缓存命中率、趋势图弹窗隐藏零值模型、极小柱条保底高度、完整中英文界面、macOS / Linux 理论适配（无实机测试）、平台适配接口与启动性能优化。

## 安装 / Install

下载 `qoder-token-usage-0.11.1.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.11.1.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
