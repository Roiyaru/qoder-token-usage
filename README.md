<div align="center">

<img src="docs/icon.png" alt="qoder-token-usage icon" width="96" />

# 模型用量统计 · qoder-token-usage

**在 Qoder 中查看本机模型 Token 消耗与外部能力调用；消耗趋势、排行、明细与月度用量全部按本地 Token 记录，仅保留最近 24 个月数据。**

[简体中文](README.md) · [English](README.en.md) · [功能说明](docs/FEATURES.md) · [测试说明](docs/TESTING.md)

> 界面样式灵感来自于小米MIMO开放平台后台

[![Release](https://img.shields.io/github/v/release/Roiyaru/qoder-token-usage?label=release)](https://github.com/Roiyaru/qoder-token-usage/releases/latest)
[![CI](https://github.com/Roiyaru/qoder-token-usage/actions/workflows/ci.yml/badge.svg)](https://github.com/Roiyaru/qoder-token-usage/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Qoder Marketplace](https://img.shields.io/badge/Qoder%20Marketplace-已上架-ff7a00.svg)](https://qoder.cn/marketplace/plugin?id=a886d5d6-c06e-45a0-8135-957f1b61daa7)
[![Qoder CN Plugin](https://img.shields.io/badge/Qoder%20CN-Plugin-2ea44f.svg)](https://github.com/Roiyaru/qoder-token-usage)
[![Local only](https://img.shields.io/badge/network-offline-success.svg)](#隐私与网络)

<img src="docs/preview.png" alt="浅色主题预览" width="920" />

</div>

## 简介

`qoder-token-usage` 是一个独立的 Qoder 插件（MCP App），不改动 Qoder 客户端文件，也不依赖其他插件。它在独立全屏视图中提供「模型用量统计」：

- 顶部左侧「累计消耗」卡片：`Credits 消耗` 与 `Token 消耗` 采用统一的两段式样式（小标签在上、数值在下），分别展示 Qoder 实扣 Credits 累计与本地 Token 消耗总量；大数值自动换算显示（Credits 超过 1 万显示为 `xx.xxK`，Token 超过 1B 显示为 `xxxx.xxM`），悬停标题保留精确值；
- 顶部中间「Token 历史消耗」：总量与实时推理 / 批量推理的命中缓存、未命中缓存、输出 Token 明细，两列各自显示输入缓存命中率；
- 顶部右侧「外部能力调用次数」：整列拉通显示，统计 MCP / 插件工具、联网搜索与抓取、浏览器、图像 / 视频生成、音频转写等模型本身不具备的能力调用；已移除原「音频转写总时长」卡片；
- 使用详情 / 月度用量视图切换；
- 年 / 月粒度、推理类型、模型筛选，图表 / 列表切换，CSV 导出（弹窗支持复制 / 下载）；工具栏、用量统计、请求次数三处模型选择相互独立，各自保存状态，互不联动；
- 消耗概览：总体 / 模型 / 会话 / 项目四种维度，全部按 **本地 Token** 绘制柱状趋势与横向排行，移除所有 Credits 列；模型 / 会话 / 项目榜单采用左标签、中间柱条、右数值三段布局，与顶部左右文字对齐，柱条占满中间空白，支持卡片内纵向滚动，悬停显示 Token 总数、输入缓存命中数与输入缓存命中率；会话维度中，属于同一多模型协作团队（共享 `discussionTeamContext.discussionTeamId`）的会话自动合并为一个协作组：左侧以主题强调色竖向色带贯穿组标题与成员条目，组标题行显示团队名、会话数与协作组合计 Token / 请求次数，主会话排第一、成员会话按用量降序缩进展示成员名称与模型，协作组按组内合计 Token 参与排序；单会话团队按普通会话展示；
- 完整中文 / English 界面：跟随 Qoder 界面语言（或 `QODER_TOKEN_USAGE_LANG=en`），英文下卡片、工具栏、tabs 与柱图列宽自适应；
- 跨平台：Windows 已实机验证；macOS / Linux 理论适配（无实机测试），自动探测 Qoder 数据目录并预留平台适配接口；
- 用量统计下方新增「请求次数」趋势大卡：参照用量趋势图样式，显示请求次数总量、按模型堆叠柱、请求次数平滑折线与悬停明细；
- 页面最底部新增「会话模型用量与 API 价格」大卡：全部按人民币计费、保留两位小数；按会话（可下拉筛选单个会话）查看使用过的模型与 Token 明细（输入、输入缓存、输入缓存命中率、输出、总 Token），并按插件内置的 Arena 评测模型官方价格快照估算对应 API 价格；中国模型直接使用国内官网人民币标价，仅国外模型使用国际官网美元标价并按最近一次中国银行（BOC）公布的美元现汇卖出价折算；多模型会话默认展示最近一次使用的模型，点击会话可在下方展开同会话其他模型的数据与价格；属于同一多模型协作团队的会话自动合并为一个协作组（左侧主题强调色竖向色带）：组标题行汇总组内全部会话与全部模型的输入 / 输入缓存 / 命中率 / 输出 / 总 Token 与 API 价格并列出协作模型，按协作组合计价格参与排序，主会话排第一，成员会话缩进显示「主会话 / 成员名称 + 合计」；会话下拉以分组列出协作组及成员，可直接选择「协作合计」或单个成员筛选；DeepSeek 模型内置峰谷计价（按每次请求的北京时间自动分段计算），限免类模型不纳入价格表；
- 用量统计：Token 消耗趋势图，支持「Token 总消耗 / 单模型 Token 消耗」两种视图，堆叠柱 + 平滑折线 + 数据点 + 图例与悬停明细；不再显示语言模型 / 语音识别模型 / 语音合成模型分类标签；悬停提示框按内容自适应宽度、限制在视口内并保持数值列完整显示；数据始终基于全部模型，不受工具栏模型筛选影响；图表底部仅保留统计周期，已移除说明文字；月粒度且停留在当前自然月时按 **4 周滚动窗口**出图（含当前日期的连续 4 个自然周，周一至周日共 28 个日点；窗口仅在跨周一 00:00 时左移一周，跨月本身不移动窗口），底部改为 `统计周期：YYYY-MM-DD ~ YYYY-MM-DD（4周滚动）`，选择历史月份或切到年粒度时保持整月 / 全年行为；
- 自有聚合存储仅保留最近 24 个自然月，每次实际刷新自动滚动清除超过期限的数据；
- 自动跟随 Qoder 明暗主题；页面每 5 分钟检查一次，有任务进行或源数据变化时刷新，无任务进行不刷新；右上角更新时间显示到年月日时分秒（`更新于 YYYY-MM-DD HH:mm:ss`）。

插件主体只展示 **模型 Token** 与 **Qoder Credits** 两类计数。其中 Credits 只出现在顶部「累计消耗」卡片，作为 Qoder 实扣 Credits 累计展示，所有消耗概览、用量统计、月度用量、图表、列表与导出均只按本地 Token 记录，即使某任务由 Qoder Credits 完成，也按本地实际 Token 统计。页面最底部的「会话模型用量与 API 价格」卡片额外按官方标价估算人民币 API 价格（中国模型用国内官网人民币价，国外模型用国际官网美元价按 BOC 汇率折算，保留两位小数），仅作参考，不代表 Qoder 实际账单。

## 界面预览

浅色主题（演示数据，非真实账号）：

![浅色主题](docs/preview.png)

深色主题：

![深色主题](docs/preview-dark.png)

页面标题下方固定显示两行说明：

- 所有数据来源本地简易统计，仅供参考，如有错误，具体调用数据以服务提供方后台数据为准。
- 本插件只记录最近24个月的数据，超出期限数据自动滚动清除。

## 功能特性

| 模块 | 说明 |
| --- | --- |
| 顶部总览 | 累计消耗（`Credits 消耗` + `Token 消耗`，统一标签在上、数值在下；Credits > 1 万 → `xx.xxK`，Token > 1B → `xxxx.xxM`）、Token 历史消耗（实时推理 / 批量推理各自的命中 / 未命中缓存、输出、输入缓存命中率）、外部能力调用次数（整列拉通） |
| 筛选工具栏 | 年 / 月切换、只读周期框（不能直接输入；点击字段或右侧日历按钮弹出年月选择器：月模式显示年份切换 + 12 个月，年模式显示 12 年分页选择；周期未手动固定时自动跟随当前本地自然月，选择历史月份后固定为该月整月，重新选择当前月恢复自动跟随与 4 周滚动）、全部推理类型 / 批量推理、按模型筛选（仅作用于消耗概览与月度用量；模型下拉与单模型下拉按最长模型名自适应宽度，窄屏不超过视口）、图表 / 列表、导出 CSV（弹窗支持复制 / 下载） |
| 独立模型筛选 | 工具栏模型筛选只影响消耗概览与月度用量；用量统计、请求次数各自基于全部模型计算，并只由各自面板的单模型下拉控制，互不影响 |
| 消耗概览 | 周期内 Token 消耗汇总；总体 / 模型 / 会话 / 项目四个维度全部按 Token 绘图与排行；模型 / 会话 / 项目榜单支持卡片内纵向滚动与悬停指标提示；列表视图展示 Token 明细表；会话维度自动将同一多模型协作团队的会话合并为带左侧强调色竖向色带的协作组，组标题行展示团队名与协作组合计，主会话优先、成员缩进展示（成员名称 + 模型），协作组按合计 Token 参与排序；无 Token 数据时显示空态 |
| 请求次数 | 位于用量统计下方的大卡，同样始终以**日**为单位（月周期当月每天、年周期全年每天；月粒度且停留在当前自然月时改为 4 周滚动窗口，输出窗口内 28 个日点）：头部 `请求次数 / 单模型请求次数 | N 次`，右侧切换两种视图并在单模型视图显示模型下拉；总视图为按模型堆叠柱 + 请求次数平滑折线，单模型视图为所选模型折线 / 面积图；居中图例、数据点、完整日期横轴与悬停明细；底部仅保留统计周期（滚动时为 `统计周期：YYYY-MM-DD ~ YYYY-MM-DD（4周滚动）`，英文 `Period: ... (4-week rolling)`） |
| 会话模型用量与 API 价格 | 页面最底部大卡：全部按人民币计费、保留两位小数；按会话分组展示每个会话最近一次使用的模型及输入 Token（含未命中缓存）、输入缓存 Token、输入缓存命中率、输出 Token、总 Token 与估算 API 价格（¥）；头部显示周期内估算总价与模型价格匹配数，右侧可筛选全部会话、协作合计或单个会话；多模型协作团队的会话自动合并为带左侧强调色竖向色带的协作组，组标题行显示团队名、会话数、所用模型与组内全部会话 / 模型的合计数值及 API 价格，按协作组合计价格参与排序，主会话排第一、成员会话缩进显示「主会话 / 成员名称 · 合计」；多模型会话行可点击（或键盘 Enter / 空格）展开下方「其他模型」面板，展示同会话其余模型的数据与价格；模型列副标题显示输入 / 缓存 / 输出单价（¥ / 百万 Token），DeepSeek 模型同时显示低谷与高峰两档单价，价格单元格悬停显示按 Token 与峰谷时段拆分的计算式；中国模型使用国内官网人民币标价，仅国外模型使用国际官网美元标价并按最近一次中国银行公布的美元现汇卖出价折算；未收录价格的模型显示 — 且不计入合计 |
| 用量统计 | 数据始终以**日**为单位：月周期为当月每天，年周期为全年每天（365/366 个日点，横轴按每月 1 日标注，悬停显示具体日期）；月粒度且停留在当前自然月时改为 **4 周滚动窗口**：包含当前本地日期的连续 4 个自然周（周一 00:00 至周日 23:59），`start` = 本周周一往前推 21 天、`end` = 本周周日，闭区间 28 个日点，跨年后窗口跨年（例：2026-12-29 → `2026-12-07 ~ 2027-01-03`，2027-01-04 → `2026-12-14 ~ 2027-01-10`，最早一周移出），头部合计、单模型合计、图例与单模型下拉均只统计窗口内数据；与消耗概览同款面板头部：左侧显示「Token 总消耗 / 单模型 Token 消耗 | 数值 Tokens」，右侧切换两种视图；总消耗视图按模型堆叠柱 + 平滑 Token 总消耗折线，单模型视图显示选中模型的折线 / 面积图与模型下拉选择；图例居中，悬停显示日期与各序列 Token 数值并隐藏零值模型；已移除语言模型 / 语音识别 / 语音合成分类标签；底部仅保留统计周期 |
| 月度用量 | 年粒度下展示 12 个月的 Token 消耗柱状图 / 明细表（含占比），月粒度下展示单月用量 |
| 外部能力调用 | 统计核心内置工具之外的所有工具调用：MCP 工具、插件工具、联网搜索 / 抓取、浏览器、图像 / 视频生成、音频转写、外部连接器等 |
| 24 个月滚动保留 | 自有聚合存储 `usage-store.json` 按自然月保留当前月 + 之前 23 个月；每次实际刷新合并新数据并删除早于窗口起始月份的历史桶 |
| 主题与刷新 | 读取宿主 `theme` 切换明暗变量；每 5 分钟检查一次，有任务进行或源数据变化时刷新，无任务进行不刷新；右上角更新时间包含年月日与时分秒；更新时间下方显示「界面样式灵感来自于小米MIMO开放平台后台」 |
| 趋势图交互 | 悬停弹窗隐藏零值模型；极小数值柱条保底可见高度；按日粒度绘制，年周期覆盖全年每天 |
| 多语言 | 完整中文 / English，英文布局自适应不重叠；`docs/FEATURES.md`、`docs/TESTING.md`、`docs/marketplace-icon.png`（512×512，< 100KB）供市场使用 |

## 数据口径

数据全部来自本机只读来源：

1. `~/.qoder-cn/projects/**/*.jsonl`：会话转录。按 assistant 片段链还原请求，估算输入上下文与输出 Token，并读取模型、耗时、工具调用与旧版 `message.usage`。
2. Qoder 应用数据库 `main.sqlite`（Windows：`%APPDATA%\com.qodercn.app.stable\main.sqlite`，macOS / Linux 对应配置目录）：读取 `chat_session_messages` 的每轮真实 `turn_total_tokens` 与 `turn_credits`、`payload_json` 中的工具调用、上下文快照、会话标题与模型映射、模型目录；并从 `chat_sessions.extra_json` 的 `discussionTeamContext` 解析多模型协作团队的展示字段（团队 ID、角色、团队名、成员名），不读取或输出团队内部指令与成员 ID 列表。旧版数据库缺少 `extra_json` 字段时自动跳过协作分组。

| 指标 | 口径 |
| --- | --- |
| 累计消耗 · Credits（仅顶部卡片） | 数据库 `turn_credits` 实扣值；无数据库记录时回退旧版转录 `usage.credits`。**真实值，仅作计数，不换算成货币** |
| 累计消耗 · Token / Token 历史消耗 | 已完成轮次取数据库 `turn_total_tokens`；进行中或数据库无总量的轮次按转录本地估算，并用上下文快照校准。**混合口径** |
| 消耗概览 / 用量统计 / 月度用量 | 全部使用本地 Token 数据；消耗概览按模型 / 会话 / 项目 / 日期聚合，用量统计按日期输出 Token 总消耗与单模型曲线，均不使用 Credits |
| 输入缓存命中率 | 命中缓存 Token ÷（命中缓存 Token + 未命中缓存 Token）；实时推理与批量推理分别计算，无输入时显示 0.00% |
| 命中缓存 / 未命中缓存 / 输出 | 按转录估算的输出占比拆分输入与输出；缓存命中优先使用真实 `cache_read_input_tokens`，否则按“上一请求上下文可复用”估算，并用于数据库独有轮次的缓存拆分。**本地估算** |
| 外部能力调用次数 | 采用“核心内置工具白名单之外均计入”的判定：`Read/Write/Edit/Bash/Glob/Grep/Task/AskUserQuestion/Skill/Monitor/记忆与目标工具` 等核心内置工具不计；`mcp__*`、`mcp_call/mcp_get/mcp_list`、WebSearch / WebFetch、ImageGen / ImageSearch / VideoGen、浏览器、插件与连接器工具、音频转写及其他未知工具均计入。匹配转录的轮次按转录 `tool_use` 统计，仅数据库轮次按 `payload_json` 的 `tool` 部分统计 |
| API 价格估算（底部会话卡） | 按会话 × 模型聚合同一周期内的 Token，分别以「未命中缓存输入 × 输入单价 + 命中缓存输入 × 缓存输入单价 + 输出 × 输出单价」除以 1,000,000 计算。中国模型（DeepSeek、智谱、阿里千问、MiniMax、小米 MiMo、月之暗面 Kimi、腾讯混元、字节 Seed、StepFun、蚂蚁 Ling 等）直接使用国内官网人民币标价（`currency: "CNY"`，不再换汇）；仅国外模型使用国际官网美元标价，并乘以最近一次中国银行公布的美元现汇卖出价（以快照内 `exchangeRate` 为准）折算为人民币。结果统一保留两位小数。价格来自插件内置的 `server/model-prices.json`：Arena 当前收录 114 个模型、113 个可定价（44 个中国模型使用国内官网人民币标价，69 个国外模型使用国际标价），免费 / 限免类（0 价）模型不纳入；缓存价未公开时按输入价折算，未收录价格的模型不计入合计。DeepSeek V4 系列按官方峰谷规则分段计价：高峰为北京时间周一至周五 09:00–12:00、14:00–18:00（中国法定节假日除外），高峰价为低谷价的 2 倍，周末与节假日按低谷价；解析本机转录时按每条模型请求链的独立时间戳累计高峰 / 低谷 Token 后按比例拆分，无转录的数据库轮次回退到轮次时间。该数值为估算，不等于任何服务商实际账单 |
| 已删除历史会话 | 数据库仍保留且在 24 个月窗口内的 Token、Credits 与外部调用会计入总览与统计 |
| 日期 | 按本机时区划分为自然日；顶部总览始终为保留窗口内全部历史累计，下方按筛选周期统计 |

> Token 与缓存拆分为本地估算，不含系统提示词与工具定义等隐藏上下文，不等于服务端计费口径；Credits 以 Qoder 实际扣除为准且仅作计数；API 价格为按官方标价与本地 Token 估算的参考值，不构成实际账单。

### 模型价格快照

`server/model-prices.json` 随插件打包，运行时完全离线读取。当前快照包含 Arena 收录的 114 个模型、113 个可定价模型：44 个中国模型直接记录国内官网人民币标价（`currency: "CNY"`），69 个国外模型记录国际官网美元标价（58 个匹配厂商官方供应商目录、11 个回退 Arena 标价快照）；免费 / 限免类 0 价模型已排除；另含最近一次中国银行公布的美元现汇卖出价（含各档牌价与发布时间），以及 DeepSeek 峰谷计价规则与 2025–2026 年中国法定节假日表。需要更新价格表或汇率时手动运行：

```bash
node scripts/update-model-prices.mjs
```

脚本会拉取 Arena 模型清单镜像、models.dev 官方供应商价格目录与中国银行外汇牌价页，重新生成快照（节假日表随脚本更新）；插件运行期间不会发起任何网络请求。

## 存储与 24 个月滚动清除

插件只在自己的目录 `~/.qoder-cn/token-usage/` 下写入两个文件：

- `index.json`：转录解析缓存（按文件大小 + 修改时间复用），只含计数、时间戳、模型等聚合信息，不保存提问正文；解析后超过 24 个月窗口的轮次会同步裁剪。`payloadOutput` 缓存保存数据库轮次的输出估算、请求数与外部调用计数。
- `usage-store.json`：按「日期 × 会话 × 模型」聚合的用量存储，每桶字段为日期、会话标识与标题、项目名与路径、模型名、轮次、请求次数、Credits、命中/未命中/输出/总 Token、外部能力调用次数、估算标记。

每次实际刷新（有任务进行、检测到源数据变化，或手动刷新）执行：

1. 计算 24 个自然月窗口：当前自然月及之前 23 个月；窗口起始月份记为 `cutoffMonth`。
2. 源数据中早于窗口起始月的转录轮次与数据库轮次直接忽略，不进入聚合，也不写入缓存。
3. 对窗口内每个「日期 × 会话」从最新源数据重建桶（含外部能力调用次数）；若源数据中该会话当日记录已消失，则保留存储中已有的历史桶，直到其滚出窗口。
4. 读取旧存储，丢弃 `日期 < cutoffMonth-01` 的过期桶，再合并本次新桶并原子写回。
5. 面板只从合并、清理后的存储桶构建总览、Token 图表、排行与外部调用计数，确保展示数据与磁盘保留范围一致。

示例：当前为 2026-12，则保留 2025-01 至 2026-12；到 2027-07 刷新时窗口变为 2025-08 至 2027-07，2025-07 及更早的桶被删除。`structuredContent.retention` 会返回 `months`、`cutoffMonth`、`fromMonth`、`toMonth`、`prunedBuckets`、`storedBuckets`、`persisted` 等状态。

## 刷新逻辑

页面提示语「日期为本地时区，数据来自本机 Qoder 会话记录，数据每5分钟刷新，无任务进行不刷新。」对应以下实际实现：

1. 页面每隔 5 分钟（`REFRESH_MS = 5 * 60 * 1000`）调用一次 `token_usage_overview`（不传 `force`）；页面隐藏时跳过该次调用，回到可见后仍按 5 分钟节拍检查，不再在可见性变化时额外刷新。
2. 服务端每次检查会先读取轻量源指纹（转录文件大小 / 修改时间、会话与消息元数据、上下文快照）并判断任务状态：若某会话最新一轮用户提问还没有终态 assistant 回复（`completed / failed / interrupted / cancelled`），或存在非终态 assistant 记录，则视为“有任务进行中”；数据库不可用时退化为最近 10 分钟内有转录文件更新。
3. 自动检查时：
   - **有任务进行** → 重新统计并刷新，`refresh = { performed: true, reason: "task-active" }`；
   - **无任务进行且源指纹未变** → 直接返回上次快照，不重新解析、不重写存储、不更新时间，`refresh = { performed: false, reason: "idle" }`；
   - **无任务进行但源指纹已变化**（例如任务在两次检查之间完成）→ 本次刷新一次并捕获新数据，`refresh = { performed: true, reason: "source-changed" }`，之后的空闲检查继续跳过。
4. 点击右上角刷新按钮时页面传入 `{ force: true }`，服务端立即重新统计并执行 24 个月滚动清理，`refresh = { performed: true, reason: "manual" }`。
5. 右上角「更新于」只显示最近一次实际刷新时间，格式为 `YYYY-MM-DD HH:mm:ss`（本机时区）；空闲跳过不会改变该时间。

`structuredContent.refresh` 返回 `performed`、`reason`、`checkedAt`、`active`、`intervalSeconds`；`structuredContent.activity` 返回 `active`、`activeSessions`、`source`、`latestActivityAt`、`refreshIntervalSeconds`。

## 安装

前置要求：Qoder CN 桌面版（Windows / macOS；Linux 桌面版可运行 MCP 服务器，页面能力取决于宿主），Node.js 22.5+（使用内置 `node:sqlite` 读取应用数据库；不可用时自动退化为仅转录统计）。

### 方式一：Qoder 官方插件市场（首选）

在 Qoder CN 插件市场搜索「模型用量统计」，或直接打开官方市场页面安装：

**[模型用量统计 · Qoder 官方插件市场](https://qoder.cn/marketplace/plugin?id=a886d5d6-c06e-45a0-8135-957f1b61daa7)**

安装并启用后重载插件或重启 Qoder 即可使用，后续版本通过官方市场自动更新。

### 方式二：GitHub Releases

1. 打开 [Releases](https://github.com/Roiyaru/qoder-token-usage/releases/latest)，下载最新 `qoder-token-usage-<版本>.zip`，并用 `SHA256SUMS.txt` 校验。
2. 在 Qoder CN 的扩展 / 插件管理中导入该 ZIP，启用后重载插件或重启 Qoder 即可使用。

### 方式三：从源码打包

```bash
git clone https://github.com/Roiyaru/qoder-token-usage.git
cd qoder-token-usage
npm run package
```

生成的 `dist/qoder-token-usage-<版本>.zip` 与 `dist/SHA256SUMS.txt` 可直接导入 Qoder。

### 方式四：手动安装

将插件目录复制到 `~/.qoder-cn/plugins/cache/local/qoder-token-usage/0.14.0/`，并在已安装插件配置中登记 `qoder-token-usage@local`、启用插件。

## 使用

- 左侧「更多」菜单 → **模型用量统计**：打开全屏用量面板（全局入口）。
- 当前会话右侧应用菜单 → **会话用量**：在对话右侧打开面板（会话入口）。
- 命令 `/token-usage`，或由技能 `token-usage` 触发的自然语言请求（如“看看这个月 token 用了多少”）：调用 `open_token_usage` 打开面板。
- 面板每 5 分钟检查一次，有任务进行或数据有变化时刷新，无任务进行不刷新；点击右上角刷新按钮立即强制重新读取并执行滚动清理。

## 架构

```text
qoder-token-usage/
├── .qoder-plugin/plugin.json      # 插件清单（name/displayName/version/commands/skills）
├── .mcp.json                      # MCP 服务声明：token-usage
├── app/
│   ├── usage.html                 # 单页样式与结构（无外部资源）
│   └── usage.js                   # MCP Apps 桥接、筛选、Token 聚合、SVG 柱状 / 趋势图、导出
├── server/
│   ├── index.mjs                  # stdio JSON-RPC MCP 服务器与 4 个工具
│   ├── usage.mjs                  # 转录解析、数据库读取、外部能力计数、24 个月聚合存储
│   ├── pricing.mjs                # 离线读取模型价格快照并匹配 Qoder 模型名
│   └── model-prices.json          # Arena 评测模型官方 API 价格快照（构建时生成）
├── assets/                        # 入口图标
├── commands/token-usage.md        # /token-usage 命令
├── skills/token-usage/SKILL.md    # 自然语言触发技能
├── scripts/
│   ├── smoke.mjs                  # 合成数据 + 外部调用 + 任务刷新逻辑 + 24 个月滚动清理 + 价格匹配 + MCP 冒烟测试
│   ├── preview.mjs                # 生成独立预览 HTML（demo 或本机数据）
│   ├── update-model-prices.mjs    # 手动更新 server/model-prices.json 价格快照
│   └── package.mjs                # 零依赖跨平台打包：生成精简插件 ZIP 与 SHA256SUMS
├── .github/workflows/
│   ├── ci.yml                     # push / PR 自动运行 check + smoke
│   └── release.yml                # 推送 v* 标签自动创建 GitHub Release
├── docs/                          # 预览图、图标与发布说明（release-notes-<版本>.md）
├── dist/                          # 可导入 ZIP 与校验文件（仅包含运行时文件）
├── package.json
├── README.md
└── README.en.md
```

MCP 工具：

| 工具 | 可见性 / 入口 | 说明 |
| --- | --- | --- |
| `open_token_usage` | 模型可调用 | 打开全屏用量面板并返回汇总文本 |
| `open_token_usage_global` | App / `global` | 左侧「更多」菜单入口 |
| `open_token_usage_thread` | App / `thread` | 会话右侧应用菜单入口 |
| `token_usage_overview` | App | 每 5 分钟检查并读取汇总（`force=true` 强制刷新；同时更新 24 个月存储） |

页面通过宿主 `postMessage` 桥接调用 `token_usage_overview`，并监听 `ui/notifications/host-context-changed` 同步主题。页面资源只声明 `fullscreen` 显示模式。

## 隐私与网络

- 全程离线：插件运行时无任何网络请求，不加载 CDN、字体或远程脚本；无云端依赖。模型价格快照在开发阶段由 `scripts/update-model-prices.mjs` 生成并随插件打包，运行时只读本地快照。
- 只读 Qoder 文件：会话转录与 `main.sqlite` 仅以只读方式打开，不修改任何 Qoder 文件。
- 自有目录 `~/.qoder-cn/token-usage/`：`index.json` 解析缓存与 `usage-store.json` 近 24 个月聚合存储；只含计数、时间戳、模型、会话标识与外部工具调用计数，不含提问正文；过期数据每次实际刷新自动清除。
- 面板展示会话标题与项目名（本机使用）；导出 CSV 仅在用户点击时生成并显示在弹窗中，可选择复制或下载。
- 卸载：移除插件并删除 `~/.qoder-cn/token-usage/` 即无残留。

环境变量：`QODER_TOKEN_USAGE_HOME`（覆盖 `~/.qoder-cn`）、`QODER_TOKEN_USAGE_APPDATA`（覆盖应用数据目录）、`QODER_TOKEN_USAGE_CACHE`（解析缓存路径或 `off`）、`QODER_TOKEN_USAGE_STORE`（聚合存储路径或 `off`）、`QODER_TOKEN_USAGE_LANG=zh|en`（工具文本语言）、`QODER_TOKEN_USAGE_NOW`（仅测试用，覆盖当前时间）。

## 兼容性与已知限制

- 依赖 Qoder 应用数据库结构（`chat_session_messages.turn_total_tokens` / `turn_credits` / `payload_json` 等）；表或列缺失时自动跳过对应能力并退化为转录统计。
- 外部能力调用采用内置工具白名单排除法：若 Qoder 新增内置工具且未加入白名单，可能被计入外部能力调用；若某第三方插件复用核心内置工具同名，则不会被计入。
- 数据库独有轮次需要读取 `payload_json` 以估算输出占比与外部工具调用；首次刷新会遍历相关 payload（有按哈希的持久缓存），历史体量很大时首次耗时略增。
- Node.js < 22.5 或 `node:sqlite` 不可用时，数据库相关指标（真实总量、Credits、外部调用）不可用，仅保留转录估算；任务状态退化为按转录文件最近 10 分钟是否有更新判断。
- 24 个月窗口按自然月计算（当前月 + 之前 23 个月），不是按天滑动；每月 1 日及之后的下一次实际刷新（任务进行、源数据变化或手动刷新）会清除整个最旧月份；长时间完全空闲且无手动刷新时不会主动触发清理。
- Token 与缓存比例均为本地估算；进行中轮次按上下文比例校准，可能高于或低于真实值。
- 源数据中已消失的会话历史会由 `usage-store.json` 兜底保留至滚出窗口；若删除该存储目录，则只能重建源数据仍存在且位于窗口内的部分。旧版本存储中缺失的 `externalCalls` 字段按 0 处理，待源数据刷新覆盖。
- 页面适配 Qoder 桌面端独立视图；是否渲染取决于宿主对 MCP Apps 的支持，Qoder Web 不支持 MCP App 容器。
- 「用量统计」「请求次数」两张大卡的 4 周滚动窗口按浏览器本地日期（`new Date(y, m, d)` 本地构造）计算，仅在月粒度且未手动选择历史月份时启用；**只有跨周一 00:00 时窗口才左移一周，跨月本身不移动窗口**（例：2026-12-31 → 2027-01-01 窗口仍为 `2026-12-07 ~ 2027-01-03`，仅周期由 2026-12 变为 2027-01；2027-01-04 周一才滚到 `2026-12-14 ~ 2027-01-10`），两种变化都在下一次 5 分钟轮询（或手动刷新 / 任意重绘）时生效，即使服务端返回相同 `generatedAt` 的缓存快照也会重绘；滚动模式窗口整段无数据时仍显示 28 个 0 日点与滚动脚注，历史月份与年粒度无数据时保持原有空态。
- 实际插件安装后的宿主内渲染 / 导入交互需在 Qoder 中确认；本仓库已完成独立预览、Edge 交互测试与 MCP 协议冒烟测试。
- 自适应与稳定性：模型下拉 / 单模型下拉按选项最长文本动态计算宽度并限制在视口内；图例与长名称省略不撑破布局；大数值卡片自动缩放字号；窗口仅高度变化时不重建 DOM（仅宽度变化才重绘图表），空闲快照不重复渲染；服务端对并发构建串行化、按索引读取数据库 payload 并限制缓存规模。

## 多语言与跨平台适配

- 界面样式灵感来自于小米MIMO开放平台后台（页面右上角更新时间下方同步标注）。

- 界面完整支持中文 / English：跟随 Qoder 界面语言（亦可用 `QODER_TOKEN_USAGE_LANG=en` 强制英文），包括静态文案、工具栏、图表 tooltip、空状态、错误提示、表格与 CSV 表头；英文下汇总卡片、工具栏、指标 tabs 与柱图列宽会按实际文本宽度自适应，避免错位。
- Windows：已实机验证。
- macOS / Linux：理论适配，无实机测试。适配内容：
  - `.mcp.json` 使用 `${QODER_NODE_RUNTIME}` / `${QODER_PLUGIN_ROOT}`，不依赖 shell 或 Windows 路径分隔符；
  - 运行时路径通过平台适配层自动探测：Windows `%APPDATA%/<appId>`、macOS `~/Library/Application Support/<appId>`、Linux `$XDG_CONFIG_HOME/<appId>` 或 `~/.config/<appId>`，并会动态扫描匹配 `com.qoder*` / `qoder*` 的目录；Qoder 主目录在 `~/.qoder-cn` 与 `~/.qoder` 间自动回退；
  - 语言检测、LevelDB 路径、SQLite 读取（内置 `node:sqlite`）均走同一平台适配层。
- 依赖策略：三端均不引入任何第三方 npm 依赖，只使用 Node.js 官方内置模块（`node:fs` / `node:path` / `node:os` / `node:sqlite`，要求 Node.js >= 22.5 稳定版）。为面向未来预留自动适配接口：`server/usage.mjs` 导出 `getPlatformAdapter()` 查看当前探测结果，并提供 `configurePlatformAdapter({ resolveHome, resolveAppData, resolveSqlite })` 钩子，可在不修改核心代码的情况下覆盖路径 / SQLite 解析逻辑；Qoder 数据目录名或表结构变化时可在此层补充适配。

## 开发与测试

```bash
# 语法检查
npm run check

# 合成数据测试：临时 Qoder 目录 + SQLite + 外部能力计数 + MCP stdio + 24 个月滚动清理
npm run smoke

# 生成独立预览 HTML（演示数据，不含真实用量）
node scripts/preview.mjs --data demo --out preview.html

# 生成英文预览 HTML
node scripts/preview.mjs --data demo --lang en --out preview-en.html

# 用本机真实数据生成预览（文件仅保存在本机，注意不要外发）
node scripts/preview.mjs --data local --out local-preview.html

# 重新打包精简插件 ZIP 与 SHA256SUMS.txt
npm run package
```

### 发布流程

1. 同步更新 `.qoder-plugin/plugin.json`、`package.json`、`server/index.mjs` 与 `app/usage.js` 中的版本号。
2. 更新 `docs/release-notes-<版本>.md` 并运行 `npm run check && npm run smoke && npm run package`。
3. 提交并推送 `main`，再推送 `v<版本>` 标签；`Release` workflow 会读取已提交的 ZIP 与发布说明并创建 GitHub Release。

问题与建议请通过 [Issues](https://github.com/Roiyaru/qoder-token-usage/issues) 反馈。

## License

[MIT](./LICENSE)
