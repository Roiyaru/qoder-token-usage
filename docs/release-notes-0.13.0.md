# v0.13.0 · 模型用量统计

完善多模型协作会话的统计展示：将共享同一团队协作上下文的会话合并为带左侧强调色色带的协作组，在「消耗概览 · 会话 Token 消耗」与「会话模型用量与 API 价格」中同时展示协作组合计与主会话优先的成员明细。

## 新增

- **数据层（`server/usage.mjs`）**：
  - 新增并导出纯函数 `parseTeamContext(extraJson)`：从 `chat_sessions.extra_json` 的 `discussionTeamContext` 安全解析展示字段 `teamId / teamRole / teamName / teamMemberName / teamMemberRole`；仅当 `discussionTeamId` 非空时返回，字符串 `trim` 并截断至 ≤128 字符；`lastUsedAgent.agentId` 匹配 `presentation.members[].id` 取成员名，主会话匹配不到时回退 `presentation` 中 `role=leader` 的成员；不读取也不返回 `leaderInstructions`、`memberIds`、agent profile 原始 ID 等内部内容，损坏 JSON / 缺少字段 / 未知角色安全返回 `null`。
  - `chat_sessions` 查询增加 `extra_json`，旧库缺少该列时逐级回退（先无 `extra_json`、再无 `deleted_at`），回退后团队字段为 `null`。
  - `overview.sessions` 每项新增 `teamId / teamRole / teamName / teamMemberName / teamMemberRole` 字段；会话指纹同步纳入团队展示字段，团队信息变化时自动触发刷新；团队字段来自实时数据库会话，不写入 24 个月聚合存储。
- **消耗概览 · 会话维度（`app/usage.js` / `app/usage.html`）**：
  - 聚合条目携带团队元数据；`clusterByTeam` 将同一维度内共享 `teamId` 的 ≥2 个会话合并为一个协作组：组放在首位成员出现的位置后按组内合计 Token（其次请求次数）排序，主会话（`leader`）排第一，其余成员保持原有用量降序；单会话团队与缺少团队元数据的会话保持普通条目。
  - 图表视图（横向柱条）：协作组渲染为 `.hbar-team` 容器，左侧以 `var(--accent)` 3px 圆角竖向色带贯穿组标题行与全部成员行；组标题行显示「多模型协作会话」+ `团队名 · N 个会话`，并展示按协作组合计 Token 绘制的合计柱条与加粗总计数值（悬停显示合计 Token 总数、输入缓存命中数与命中率）；成员行缩进显示「主会话 · 成员名」或成员名与所用模型，柱条比例沿用全榜统一刻度（含协作组合计）。
  - 列表视图：协作组首行为 `team-head-row` 合计行（名称 + 团队名 · N 个会话，请求次数 / 命中缓存 / 未命中缓存 / 输出 / 总 Token 列均为组内合计），成员行为 `team-member-row`，左侧 3px `var(--accent)` 色带连续贯穿整组，首列缩进 26px。
  - 英文文案：`Multi-model collaboration session`、`Leader · <name>`、`<n> sessions` 等。
- **会话模型用量与 API 价格（`app/usage.js` / `app/usage.html`）**：
  - `clusterSessionCost` 将协作组按组内全部会话与全部模型的合计 API 价格参与排序（其次总 Token）；主会话排第一，其余成员按成本降序；单会话团队按普通会话展示。
  - 组标题行（`team-head-row`）左侧显示「多模型协作会话」与 `团队名 · N 个会话`，模型列列出协作使用的模型（超出省略并悬停显示完整列表），输入 Token / 输入缓存 Token / 输入缓存命中率 / 输出 Token / 总 Token / API 价格六列为组内全部会话与全部模型的合计（API 价格加粗，悬停提示协作组合计口径）。
  - 成员行缩进并标注 `主会话 · 成员名` 或成员名（紧随「合计 ¥X」；多模型成员显示 `N 个模型`），多模型成员点击（或键盘 Enter / 空格）展开的「其他模型」明细行、展开态行均带同一左侧色带；普通会话、单模型会话与无团队元数据的会话展示不变。
  - 会话下拉按 `多模型协作会话 · 团队名` 分组（`optgroup`）：首项「协作合计（N 个会话）」可筛选整组并同步头部总价、模型价格匹配数与合计行；其后为各成员会话，仍可单独筛选；普通会话保持平铺。
- **导出与版本**：工具栏 CSV 导出新增「协作组」列（协作会话填团队名，普通会话为空）；`package.json`、`.qoder-plugin/plugin.json`、`server/index.mjs`、`app/usage.js` 版本统一升至 `0.13.0`，工具描述、`README.md` / `README.en.md`、`docs/FEATURES.md`、`docs/TESTING.md`、`commands/token-usage.md` 与 `skills/token-usage/SKILL.md` 同步补充多模型协作分组说明。

## 数据来源

- `main.sqlite` → `chat_sessions.extra_json` 的 `discussionTeamContext`（`discussionTeamId`、`role`、`presentation.name`、`presentation.members[]`）与 `extra_json.lastUsedAgent.agentId`。
- 仅读取本机文件（只读），不联网、不修改 Qoder 数据；页面仅展示安全字段，Token / Credits / 价格统计口径不变（总量仍包含全部会话）。

## 验证

- `npm run check`：通过。
- `npm run smoke`：通过。新增覆盖：`parseTeamContext` 的 member 解析、仅返回安全展示字段、leader 回退与 128 字符截断、损坏 JSON / 空团队 ID / 未知 role；合成会话 `extra_json` 下 leader 与 member 会话的团队字段、内部指令与成员 ID 不外泄、24 个月滚动后保留会话仍带团队字段；页面多模型协作分组标记与 CSS 规则断言。
- 本机数据只读抽查：3 个协作会话共享 `teamId=1fa6893b…`、`teamName=编程开发`；主会话 `为token状态栏添加首字延迟显示` 为 leader / `Qoder · lan`，成员 `新增首字延迟 TTFT 功能` 为 `软件开发专家团 · 全栈工程师`，`审查 TTFT 改动` 为 `软件开发专家团 · 代码审查员`，其余会话团队字段为 `null`。
- 本地预览 + Edge headless（中文深色 / 英文深色 / 中文浅色 1600px、英文 960px、中文 760px 及演示数据 / 合成多模型协作数据）：无水平溢出；协作组在柱图、列表与价格表中正确合并并显示色带、合计与成员明细；多模型成员展开「其他模型」后色带延续；会话下拉「协作合计」与单成员筛选、CSV「协作组」列均符合预期。
- 发布打包：`npm run package` 生成 `dist/qoder-token-usage-0.13.0.zip`（18 个源文件，111.8 KB，sha256 `b7e654c13465b2d8bf1ce57993770dba2bec23e032745dadbf933c28e8f95ec2`），`dist/SHA256SUMS.txt` 已同步。

## 安装 / Install

下载下方 `qoder-token-usage-0.13.0.zip`，在 Qoder CN 的扩展 / 插件管理中以本地插件 ZIP 导入并启用，然后重载插件或重启 Qoder。
Download `qoder-token-usage-0.13.0.zip` and import it in Qoder CN's Extensions / Plugins manager, then reload plugins or restart Qoder.
