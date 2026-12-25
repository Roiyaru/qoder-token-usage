# v0.12.2 · 模型用量统计

修复峰谷计价的高峰/低谷 Token 归类精度问题。

## 修复

- **按请求链时间戳拆分峰谷**：旧逻辑按整轮数据库 `created_at` 判断高峰/低谷，而一轮对话中的多次模型请求可能跨越时段边界或跨小时。现改为在解析本机转录时，按每条 assistant 请求链的独立时间戳累计 `peakInputEst / peakCachedEst / peakOutputEst`，再按比例拆分该轮最终 Token；无转录的数据库轮次才回退到轮次时间。
- **解析缓存升级**：`CACHE_VERSION` 升级为 3，旧解析缓存自动失效并重新解析转录，确保已有会话立即获得正确的峰谷拆分。
- **回归测试**：冒烟测试构造一轮内跨峰谷边界的混合请求链，断言高峰未命中/输出 Token 介于 0 与总量之间。
- 其余功能与 v0.12.1 一致。

## 验证

- `npm run check`、`npm run smoke` 通过。
- 使用本机会话验证：同一会话中上午高峰请求与夜间低谷请求按各自请求时间分别计入高峰/低谷 Token，页面费用按 `低谷价 / 高峰价` 分段计算正确。

## 安装 / Install

下载 `qoder-token-usage-0.12.2.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.12.2.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
