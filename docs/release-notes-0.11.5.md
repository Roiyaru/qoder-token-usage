# v0.11.5 · 模型用量统计

进程生命周期与启动保护：插件进程随 Qoder 退出而立即结束，并在 Qoder 启动阶段延迟重型统计，避免与主程序启动争抢资源。

## 修改

- **硬生命周期**：MCP 服务监听 stdin `end/close`、stdout 错误与 `SIGTERM/SIGINT/SIGHUP`，并每 2 秒检查父进程存活（`process.ppid`）；Qoder 关闭后插件进程自动退出，无需手动结束或重载。
- **启动保护**：首次非强制数据构建会等待服务启动后约 5 秒（`QODER_TOKEN_USAGE_STARTUP_DELAY_MS` 可调整，默认 5000ms），让 Qoder 主界面完成加载后再开始扫描本地数据，降低启动瞬间的 CPU / 磁盘竞争。
- 其余功能与 v0.11.4 一致。

## 验证

- `npm run check`、`npm run smoke` 通过。
- 模拟父进程关闭 stdin 后，插件服务约 0.3 秒内以退出码 0 结束。

## 安装 / Install

下载 `qoder-token-usage-0.11.5.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.11.5.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
