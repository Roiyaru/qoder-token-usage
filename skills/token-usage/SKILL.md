---
name: token-usage
description: 查看 Qoder 本机模型用量与外部能力调用：累计消耗（Credits 与 Token）、Token 消耗趋势、模型/会话/项目排行、Token 用量趋势图（Token 总消耗 / 单模型 Token 消耗）、请求次数趋势大卡、外部能力调用次数、月度用量，以及按会话查看模型 Token 明细与官方 API 价格估算。当用户提到 token 用量、用量统计、模型用量、用了多少 token、Credits 消耗、积分消耗、外部能力调用、月度用量、用量面板、按会话费用、API 价格、模型价格时使用。数据来自本机只读统计与内置 Arena 模型价格快照，运行时不联网，每 5 分钟检查、无任务进行不刷新，仅保留最近 24 个月。 / View local Qoder model usage and external capability calls: cumulative Credits and tokens, token consumption charts, model/session/project rankings, token usage trend chart (total and per-model views), request-count trend card, external capability calls, monthly usage, and a bottom per-session card with model tokens and estimated official API cost. Local read-only stats with a bundled Arena price snapshot, no runtime network, 5-minute checks that skip refresh when no task is active, rolling 24-month retention.
---

# 模型用量统计

在 Qoder 中打开「模型用量统计」全屏面板，统计本机所有历史会话的 Token 消耗与外部能力调用，只保留最近 24 个月的数据。

## 首选路径：客户端内面板

若当前会话可用 MCP 工具 `open_token_usage`（服务器 `token-usage`），直接调用它，Qoder 会在独立视图打开用量面板。页面自身按“每 5 分钟检查、有任务进行或数据有变化才刷新、无任务进行不刷新”的逻辑更新；点击右上角刷新按钮会以 `force:true` 立即强制刷新。

- 左侧「更多」菜单 → **模型用量统计**：直接打开全局面板。
- 当前会话右侧应用菜单 → **会话用量**：在对话旁打开面板。
- 命令 `/token-usage`：在对话中打开面板。

用户只要数字时，读取工具返回的 `structuredContent.totals` 并简要汇报：
`tokens`、`inputCached`、`inputUncached`、`output`、`externalCalls`、`credits`、`turns`、`requests`、`sessions`。

## 数据口径（汇报时须遵守）

- **消耗概览 / 用量统计 / 月度用量**：全部按本地 Token 记录，即使某任务由 Qoder Credits 完成，也以本地实际 Token 计入趋势、排行、用量曲线与占比；Credits 仅作计数，不换算成货币。
- **会话模型用量与 API 价格（页面最底部大卡，人民币）**：按会话分组展示最近一次使用的模型、输入 Token、输入缓存 Token、输入缓存命中率、输出 Token、总 Token 与估算 API 价格（¥，保留两位小数）；多模型会话单击后可展开同会话其他模型的数据与价格。属于同一多模型协作团队（共享 `discussionTeamContext.discussionTeamId`）的会话自动合并为带左侧强调色色带的协作组：组标题行汇总团队名、会话数、所用模型与组内全部会话 / 模型的输入、缓存、命中率、输出、总 Token 与 API 价格合计，按协作组合计价格参与排序，主会话排第一、成员缩进显示主会话 / 成员名称与合计；消耗概览的会话维度同样按合计 Token 合并展示协作组。价格来自插件内置的 Arena 评测模型官方价格快照（114 个模型、113 个可定价，免费 / 限免类不纳入）：中国模型直接使用国内官网人民币标价，仅国外模型使用国际官网美元标价并按最近一次中国银行（BOC）公布的美元现汇卖出价折算：`（未命中缓存输入 × 输入单价 + 命中缓存输入 × 缓存单价 + 输出 × 输出单价）÷ 1,000,000`（国外模型再乘以 BOC 汇率）。DeepSeek V4 系列按官方峰谷计价：高峰为北京时间工作日 09:00–12:00、14:00–18:00（中国法定节假日除外），高峰价为低谷价 2 倍，周末与节假日按低谷价，按每次记录时间自动分段计算。仅作参考估算，不代表实际账单；缓存价未公开时按输入价折算，未收录价格的模型不计入合计。
- **按日粒度与 4 周滚动**：用量趋势图与请求次数卡的数据始终以日为单位，即使顶部选择「年」也按全年每一天（365/366 个日点）绘制，横轴标注每月 1 日，悬停显示具体日期；月粒度且停留在当前自然月时改为 4 周滚动窗口（含当天的连续 4 个自然周，周一至周日共 28 个日点；仅跨周一 00:00 时左移一周，跨月本身不移动窗口，底部显示 `统计周期：起 ~ 止（4周滚动）`），选择历史月份恢复整月日点与 `统计周期：YYYY-MM`；月度用量与消耗概览在年粒度下仍按月汇总。
- **用量趋势图**：面板头部显示「Token 总消耗 / 单模型 Token 消耗 | 数值 Tokens」，右侧同名标签切换两种视图。`Token 总消耗` 用按模型堆叠柱 + 平滑总消耗折线呈现；`单模型 Token 消耗` 用模型下拉选择单个模型并显示该模型折线 / 面积图与数值。悬停提示框按内容自适应宽度并限制在视口内，数值列完整显示不截断。不再显示语言模型 / 语音识别模型 / 语音合成模型分类标签；当前月 4 周滚动窗口无数据时仍渲染 28 个 0 日点，非滚动模式（历史月 / 年）无数据时显示空态。
- **顶部累计消耗**：左侧卡片统一为「小标签在上、数值在下」；上方 `Credits 消耗` 为 Qoder 实扣 Credits 累计（仅计数，不换算成实际或虚拟货币），下方 `Token 消耗` 为本地 Token 消耗总量。左侧数值支持紧凑单位换算：Credits 超过 1 万显示 `xx.xxK`，Token 超过 1B 显示 `xxxx.xxM`；悬停标题可查看精确值。
- **外部能力调用次数**：统计模型本身不具备、需要调用其他插件或服务的能力次数。判定采用“核心内置工具白名单之外均计入”：MCP 工具（`mcp__*`、`mcp_call/get/list` 等）、插件工具、`WebSearch`/`WebFetch`、浏览器、图像/视频生成、音频转写、外部连接器等均计入；`Read/Write/Edit/Bash/Glob/Grep/Task/AskUserQuestion/Skill/Monitor/记忆与目标工具` 等 Qoder 本地核心工具不计入。匹配转录的轮次按转录 `tool_use` 计，仅数据库轮次按 `payload_json` 工具部分计。
- **Token 总量**：已完成轮次取 Qoder 应用数据库 `chat_session_messages.turn_total_tokens`（真实值）；进行中或数据库无总量的轮次，用本机转录内容本地估算并按上下文比例校准。
- **输入/输出拆分、缓存命中**：本地估算；有真实 `cache_read_input_tokens` 时使用真实值。
- **刷新逻辑**：页面每 5 分钟调用一次 `token_usage_overview`；服务端检测任务状态与源数据指纹：
  - 有任务进行中（某会话最新一轮用户提问尚无终态 assistant 回复）→ 重新统计并刷新；
  - 无任务进行且源数据未变化 → 返回上次快照，不重新统计、不更新时间；
  - 无任务进行但期间有任务完成导致源数据变化 → 本次检查刷新一次并捕获新数据，之后空闲检查继续跳过；
  - 手动点击刷新按钮 → 传 `force:true` 立即重新统计并执行 24 个月滚动清理。
- **更新时间**：面板右上角显示 `更新于 YYYY-MM-DD HH:mm:ss`（本机时区），并保留上一次实际刷新时间。
- **24 个月滚动保留**：插件自有聚合存储只保留当前自然月及之前 23 个自然月（共 24 个月）的数据。每次实际刷新写入 `~/.qoder-cn/token-usage/usage-store.json` 并删除早于窗口起始月份的桶；窗口外的转录轮次与数据库轮次不参与统计，解析缓存中的过期轮次同步裁剪。每个桶同时保存 Credits、Token 与外部能力调用次数。
- **布局自适应**：模型下拉按最长选项自动调整宽度（上限 380px 且不超过视口），长图例/长名称省略不撑破布局，大数值自动缩放字号；页面只在宽度变化时重绘，避免宿主高度自适应引发的反复重绘。
- **日期**：按本机时区划分自然日；面板默认显示当前月份，顶部总览卡片始终是保留窗口内全部累计。

汇报估算类数据时带一句“本地估算”；Credits 只作计数，不要写成货币金额。

## 隐私与卸载

全程只读本机 `~/.qoder-cn` 会话转录与 Qoder 应用数据库 `main.sqlite`，运行时不联网、不上传、不修改任何 Qoder 文件；API 价格使用随插件打包的 `server/model-prices.json` 离线匹配。唯一写入是插件自己的目录 `~/.qoder-cn/token-usage/`：`index.json` 解析缓存与 `usage-store.json` 近 24 个月聚合存储，均只含计数、时间戳、模型、会话标识与外部工具调用计数，不含提问正文；过期数据在每次实际刷新时自动清除。卸载 = 移除本插件并删除 `~/.qoder-cn/token-usage/`。
