# 测试说明 · Testing Guide

适用版本：v0.11.5

> 界面样式灵感来自于小米MIMO开放平台后台（打开面板后可在右上角更新时间下方核对）。

## 1. 自动化检查

```bash
npm run check   # Node 语法检查（服务端、前端脚本、工具脚本）
npm run smoke   # 合成数据端到端测试：临时 Qoder 目录 + SQLite + MCP stdio + 24 个月滚动清理
node scripts/preview.mjs --data demo --lang zh --out preview-zh.html
node scripts/preview.mjs --data demo --lang en --out preview-en.html
npm run package # 生成 dist/qoder-token-usage-0.11.5.zip 与 SHA256SUMS.txt
```

预期：`check` 无报错；`smoke` 输出 `smoke ok: ...`；预览 HTML 可直接用浏览器打开（演示数据）；打包输出 0.11.5 压缩包与 SHA-256。

## 2. 功能验收清单

### 2.1 顶部总览

- [ ] 左侧「累计消耗」卡片同时展示 `Credits 消耗` 与 `Token 消耗`，大数值按 K / M 缩写，悬停可见精确值。
- [ ] 中间「Token 历史消耗」展示实时推理 / 批量推理的命中缓存、未命中缓存、输出 Token 与输入缓存命中率。
- [ ] 右侧「外部能力调用次数」数值与说明文字正常显示。
- [ ] 右上角显示 `更新于 YYYY-MM-DD HH:mm:ss`，下方显示「界面样式灵感来自于小米MIMO开放平台后台」。

### 2.2 消耗概览

- [ ] 总体 / 模型 / 会话 / 项目 四个维度可切换。
- [ ] 模型 / 会话 / 项目三个视图：标签列左对齐顶部汇总文字、数值列右对齐顶部 tabs 左侧，柱条占满中间空白区域。
- [ ] 柱图悬停显示：Token 总数、输入缓存命中数、输入缓存命中率。
- [ ] 条目超过约 5 行时出现卡片内纵向滚动条，卡片高度不再增长。
- [ ] 图表 / 列表切换正常；列表表头、合计行与 CSV 导出内容正确。

### 2.3 趋势图与请求次数

- [ ] 「Token 总消耗 / 单模型 Token 消耗」与「请求次数 / 单模型请求次数」切换正常。
- [ ] 悬停弹窗只列出数值大于 0 的模型，零值模型不显示。
- [ ] 低用量日期的柱条仍有可见高度（保底 2px），不出现“有数据但无柱子”。
- [ ] 年 / 月粒度、推理类型、模型筛选与日期选择器工作正常。
- [ ] 模型筛选互相独立：工具栏选择模型只影响消耗概览与月度用量；用量统计、请求次数仍显示全部模型，且各自单模型下拉互不影响。
- [ ] 用量统计与请求次数图表底部仅显示统计周期，不再显示「Token 与缓存拆分为本地估算 · 不换算成货币」及「按模型请求次数统计 · 与用量统计同一筛选条件」。

### 2.4 英文界面

- [ ] 将 Qoder 界面语言切换为 English，或设置 `QODER_TOKEN_USAGE_LANG=en` 后打开面板。
- [ ] 页面标题、说明、卡片、工具栏、tabs、图表 tooltip、空状态、错误提示与导出 CSV 表头均为英文。
- [ ] 英文下汇总卡片三列、指标 tabs、周期框、下拉框、柱图数值列与提示框无重叠、无溢出、无截断错位。
- [ ] 窄窗口（≤ 1180px / ≤ 760px）下卡片与工具栏正确换行。

### 2.5 刷新与存储

- [ ] 页面每 5 分钟检查一次；无任务进行且数据未变化时不更新时间。
- [ ] 点击刷新按钮强制刷新并显示「已刷新 / Refreshed」。
- [ ] `~/.qoder-cn/token-usage/` 仅生成 `index.json` 与 `usage-store.json`，不写入 Qoder 原文件。
- [ ] 超过 24 个自然月的数据在下一次实际刷新后被清除。

## 3. 性能与启动

- [ ] 服务端 `initialize` / `tools/list` / `resources/read` 响应应在 1 秒内完成（本机 Windows 实测约 140–160ms）。
- [ ] 数据首次构建约数百毫秒，后续检查命中内存快照时显著更快。
- [ ] Qoder 重启后插件可正常连接，无卡死或长时间空白。

## 4. 平台兼容性

| 平台 | 状态 | 说明 |
| --- | --- | --- |
| Windows | 已实机验证 | Windows 11，Qoder CN 0.6.11 |
| macOS | 理论适配，无实机测试 | 自动探测 `~/Library/Application Support/<appId>` 与 `~/.qoder-cn` / `~/.qoder` |
| Linux | 理论适配，无实机测试 | 自动探测 `$XDG_CONFIG_HOME/<appId>` / `~/.config/<appId>` 与 `~/.qoder-cn` / `~/.qoder` |

macOS / Linux 上需重点确认：Qoder 数据目录名称是否匹配 `com.qoder*` / `qoder*`、`main.sqlite` 表结构、Node 运行时是否支持内置 `node:sqlite`（Node ≥ 22.5）。可通过 `QODER_TOKEN_USAGE_HOME`、`QODER_TOKEN_USAGE_APPDATA` 覆盖路径，或在代码中调用 `configurePlatformAdapter({ resolveHome, resolveAppData, resolveSqlite })` 自定义适配。

## 5. 隐私与安全

- [ ] 断网状态下全部功能可用，无外部网络请求。
- [ ] 仅以只读方式打开 Qoder 转录与 `main.sqlite`。
- [ ] 导出 CSV 仅在用户点击后生成，包含日期、模型、会话、项目与 Token 计数，不含提问正文。

## 6. 已知限制

- Token 与缓存拆分为本地估算，最终数据以服务提供方后台为准。
- Credits 仅作计数展示，不换算成货币。
- 数据库结构变化时自动跳过缺失表/列并退化为转录统计。
- Qoder Web 不支持 MCP App，需在桌面端使用。
