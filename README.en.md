<div align="center">

<img src="docs/icon.png" alt="qoder-token-usage icon" width="96" />

# Qoder Model Usage · qoder-token-usage

**Local token usage and external capability call dashboard for Qoder CN — token-based trends, daily charts, 24-month rolling history, zero network access and no currency conversion.**

[简体中文](README.md) · [English](README.en.md) · [Features](docs/FEATURES.md) · [Testing Guide](docs/TESTING.md)

> UI style inspired by the Xiaomi MiMo Open Platform console（界面样式灵感来自于小米MIMO开放平台后台）

[![Release](https://img.shields.io/github/v/release/Roiyaru/qoder-token-usage?label=release)](https://github.com/Roiyaru/qoder-token-usage/releases/latest)
[![CI](https://github.com/Roiyaru/qoder-token-usage/actions/workflows/ci.yml/badge.svg)](https://github.com/Roiyaru/qoder-token-usage/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Qoder Marketplace](https://img.shields.io/badge/Qoder%20Marketplace-Listed-ff7a00.svg)](https://qoder.cn/marketplace/plugin?id=a886d5d6-c06e-45a0-8135-957f1b61daa7)

<img src="docs/preview.png" alt="Light theme preview" width="920" />

</div>

## Overview

`qoder-token-usage` is a standalone Qoder plugin (MCP App) that never modifies Qoder itself and does not depend on other plugins. It opens a full-screen "Model Usage" dashboard:

- **Cumulative consumption card** — unified `Credits 消耗` and `Token 消耗` blocks (small label on top, value below). Credits above 10,000 render as `xx.xxK`; tokens above 1B render as `xxxx.xxM`; hover shows the exact value.
- **Token history card** — cached input, uncached input, output tokens and input cache hit rate for both realtime and batch inference.
- **External capability calls** — counts tool calls outside Qoder's core local toolset: MCP/plugin tools, web search/fetch, browser, image/video generation, audio transcription, connectors, etc.
- **Usage overview** — total / model / session / project rankings, all token-based (no Credits columns). Model / session / project rankings use a three-column layout aligned with the header blocks, fill the middle gap with bars, scroll vertically inside the card, and show total tokens, cached input tokens and input cache hit rate on hover. In the session dimension, sessions that share a multi-model collaboration team (`discussionTeamContext.discussionTeamId`) are merged into one group: a vertical accent band runs down the group header and member rows, the header row shows the team name, session count and combined tokens / requests, the leader session comes first and member sessions are indented with their team member name and models, and groups are ranked by their combined tokens; single-session teams render like ordinary sessions.
- **Token usage chart** — `Token 总消耗` (stacked model bars + smooth total line) and `单模型 Token 消耗` (model dropdown + smooth line/area). Data is always daily: each day of the month in month mode, every day of the year (365/366 points) in year mode. When the granularity is Month and the selected month is the current local calendar month, the chart switches to a **4-week rolling window**: the 4 consecutive calendar weeks (Monday 00:00 – Sunday 23:59) containing today, i.e. `start` = this week's Monday minus 21 days and `end` = this week's Sunday — a closed 28-day interval with one point per day. The window shifts one week only when Monday 00:00 is crossed; crossing a month boundary alone does not move it (2026-12-31 → 2027-01-01 keeps `2026-12-07 ~ 2027-01-03`, only the selected period changes to 2027-01; 2027-01-04, a Monday, rolls to `2026-12-14 ~ 2027-01-10` and the earliest week drops out), and both changes apply on the next 5-minute poll or manual refresh. Header totals, single-model totals, the legend and the model dropdown only aggregate rows inside the window. The chart footer shows `Period: YYYY-MM-DD ~ YYYY-MM-DD (4-week rolling)` while rolling; a rolling window with no rows at all still renders 28 zero-valued points with that footer, while picking a historical month or switching to year granularity keeps the previous whole-month / whole-year behaviour and the empty state.
- **Request count chart** — same layout and the same total / single-model switch and dropdown, also always daily, including the same 4-week rolling window and `Period: ... (4-week rolling)` footer in current-month month mode.
- **Session model usage & API cost card** — at the very bottom of the page, all costs in CNY with two decimals, grouped by session with a session dropdown: shows the most recently used model by default (click a multi-model session to expand the other models below), input tokens, cached input tokens, cache hit rate, output tokens, total tokens and estimated API cost. Sessions of the same multi-model collaboration team are merged into one group with a vertical accent band on the left: the group header row lists the team name, session count, models used and the combined input / cached / hit rate / output / total tokens and API cost of all sessions and models in the group, groups are ranked by their combined cost, the leader session comes first and member rows are indented with the leader / member name and session total; the session dropdown lists collaboration groups by optgroup and lets you filter either the combined group total or a single member. Chinese models use official mainland-China CNY list prices directly; only foreign models use international USD list prices converted with the latest Bank of China USD spot selling rate. DeepSeek peak/off-peak pricing is applied per request timestamp; limited-free promotions are excluded.
- **Independent model filters** — the toolbar model filter only applies to Usage Overview and Monthly Usage. The Token Usage and Request Count panels always compute from all models and are controlled only by their own single-model dropdowns; the three filters never affect each other.
- **Monthly usage** — monthly Token chart/table; Credits never appear in trends, rankings or exports.
- **Rolling 24-month storage** — plugin-owned aggregate store keeps the current calendar month plus the previous 23 months and prunes expired buckets on every real refresh.
- **Chinese / English UI** — follows the Qoder interface language (or `QODER_TOKEN_USAGE_LANG=en`); English layout adapts card, toolbar, tab and bar-value widths. Chart tooltips hide zero-value models and tiny bars keep a visible minimum height.
- **Cross-platform** — Windows verified; macOS / Linux are theoretical adaptations (not tested on real devices) with automatic Qoder data-directory discovery and a platform adapter hook. Marketplace assets: `docs/FEATURES.md`, `docs/TESTING.md`, `docs/marketplace-icon.png` (512×512, < 100KB).

The dashboard primarily displays **model tokens** and **Qoder Credits**. Credits appear solely in the top cumulative card as actual Qoder deductions; usage overview, token charts, monthly usage, lists and exports remain token-based. The bottom **Session Model Usage & API Cost** card additionally estimates API cost in CNY (two decimals) from official list prices — mainland-China CNY prices for Chinese models, international USD prices converted with the latest BOC rate for foreign models — for reference only; it is not an actual Qoder bill.

## Refresh Logic

The period picker is read-only: click the field or the calendar icon on the right to choose a year/month from the popover (12-month grid with year navigation, or 12-year paging in year mode).

The page checks every 5 minutes (`REFRESH_MS = 5 * 60 * 1000`):

- A task is active when a session's latest user turn has no terminal assistant response.
- **Active task** → recompute and refresh (`reason: "task-active"`).
- **Idle and source unchanged** → return the last snapshot without parsing, writing storage or changing the updated time (`reason: "idle"`).
- **Idle but source changed** (a task completed between checks) → refresh once (`reason: "source-changed"`), then idle checks skip again.
- **Manual refresh** → sends `{ force: true }`, always recomputes and runs retention pruning (`reason: "manual"`).

The top-right timestamp reads `更新于 YYYY-MM-DD HH:mm:ss` in local time and only moves after an actual refresh.

## Data Sources & Methodology

Read-only local sources:

1. `~/.qoder-cn/projects/**/*.jsonl` — transcript chains used to estimate per-request input/output tokens and cache reuse.
2. Qoder app database `main.sqlite` — real per-turn `turn_total_tokens` and `turn_credits`, `payload_json` tool calls, context snapshots, model catalog; collaboration team display fields (team ID, role, team name, member name) are parsed from `discussionTeamContext` in `chat_sessions.extra_json` without reading or exposing internal leader instructions or member ID lists. Older databases without `extra_json` simply skip collaboration grouping.

| Metric | Source |
| --- | --- |
| Credits (top card only) | Real `turn_credits`, falling back to legacy transcript `usage.credits`. Counting only, never converted to currency. |
| Total tokens | Completed turns use real `turn_total_tokens`; in-progress or missing turns use local estimates calibrated against context snapshots. |
| Cached / uncached / output | Local estimate; real `cache_read_input_tokens` is used when present. |
| Input cache hit rate | cached ÷ (cached + uncached); `0.00%` when there is no input. |
| External capability calls | Core built-in allowlist exclusion; matched turns use transcript `tool_use`, DB-only turns use `payload_json` tool parts. |
| Audio / plugin services | Not exposed locally; removed from the dashboard. |
| API cost (bottom session card) | Aggregates tokens per session × model within the selected period and computes `uncached input × input rate + cached input × cached input rate + output × output rate` divided by 1,000,000. Chinese models use official mainland-China CNY list prices directly (`currency: "CNY"`, no FX conversion); only foreign models use international USD list prices multiplied by the latest Bank of China USD spot selling rate from the bundled snapshot. Results are shown in CNY with two decimals. The bundled `server/model-prices.json` holds 114 Arena models, 113 priced (44 Chinese models in native CNY, 69 foreign models in USD; free / limited-free zero-price promotions excluded). When a cache rate is unpublished, cached input is billed at the input rate; models without a listed price are excluded from the total. DeepSeek V4 models use official peak/off-peak pricing: peak hours are Monday–Friday 09:00–12:00 and 14:00–18:00 Beijing time (excluding Chinese statutory holidays), peak rates are 2× off-peak, and weekends/holidays are off-peak; each transcript request chain is bucketed by its own timestamp and the turn's final tokens are split proportionally; database-only turns without transcripts fall back to the turn timestamp. Multi-model sessions default to the most recently used model and expand the other models on click. Collaboration groups rank by their combined cost; a group total includes every session and model inside the group. Estimate only, not an actual bill. |

### Bundled Price Snapshot

`server/model-prices.json` ships inside the plugin and is read offline at runtime: 114 Arena models, 113 priced (44 Chinese models in native CNY and 69 foreign models in USD), the latest BOC USD spot selling rate and its quote time, the DeepSeek peak/off-peak schedule and the 2025–2026 Chinese statutory holiday calendar. Refresh it manually when prices, FX rates or holidays change:

```bash
node scripts/update-model-prices.mjs
```

The script fetches the Arena model inventory mirror, the models.dev official provider catalog and the Bank of China FX rate page, then rewrites the snapshot; the plugin makes no network requests at runtime.

## Storage & 24-Month Rolling Retention

The plugin writes only under `~/.qoder-cn/token-usage/`:

- `index.json` — transcript parse cache and payload output/external-call cache. No prompt bodies; turns outside the 24-month window are pruned.
- `usage-store.json` — aggregated daily buckets (`date × session × model`) with turns, requests, credits, token breakdown and `externalCalls`.

On every real refresh: compute the 24-calendar-month window → ignore older source turns → rebuild current source session-day buckets → keep stored history for vanished source sessions within the window → delete buckets older than the cutoff month → atomically write the store → build the dashboard solely from the cleaned store.

## Install

Requires Qoder CN Desktop and Node.js 22.5+ (built-in `node:sqlite`; without it the plugin degrades to transcript-only estimates).

### Option 1: Qoder Official Plugin Marketplace (Recommended)

Search for **模型用量统计** in the Qoder CN plugin marketplace, or install directly from the official listing:

**[Model Usage Statistics · Qoder Marketplace](https://qoder.cn/marketplace/plugin?id=a886d5d6-c06e-45a0-8135-957f1b61daa7)**

Enable it, then reload plugins or restart Qoder. Future updates are delivered through the official marketplace.

### Option 2: GitHub Releases

1. Download the latest `qoder-token-usage-<version>.zip` from [Releases](https://github.com/Roiyaru/qoder-token-usage/releases/latest) and verify it against `SHA256SUMS.txt`.
2. Import the ZIP in Qoder CN's Extensions / Plugins manager and enable it, then reload plugins or restart Qoder.

Or build from source:

```bash
git clone https://github.com/Roiyaru/qoder-token-usage.git
cd qoder-token-usage
npm run package
```

The generated `dist/qoder-token-usage-<version>.zip` is a runtime-only package (no previews or dev scripts).

## Usage

- Left sidebar **More** → **模型用量统计** opens the full-page dashboard.
- Session right-hand app menu → **会话用量** opens it beside the conversation.
- Command `/token-usage`, or ask the `token-usage` skill in natural language.

## Development & Tests

```bash
npm run check      # syntax checks for server, page, tests and packaging scripts
npm run smoke      # synthetic Qoder home + SQLite + retention, refresh and MCP tests
npm run preview    # standalone demo preview HTML
npm run package    # build lean dist ZIP + SHA256SUMS.txt
```

GitHub Actions runs `check` + `smoke` on push/PR (`ci.yml`), and publishes a GitHub Release on `v*` tags (`release.yml`).

## Privacy & Network

- Fully offline at runtime: no CDN, remote fonts, scripts or cloud calls. The model price snapshot is generated at development time by `scripts/update-model-prices.mjs` and bundled; the running plugin only reads the local snapshot.
- Qoder transcripts and `main.sqlite` are opened read-only.
- Only `~/.qoder-cn/token-usage/` is written; caches store counts, timestamps, model/session identifiers and external tool counts — no prompt text.
- Exported CSV is generated only on click and shown in a dialog for copy/download.
- Uninstall: remove the plugin and delete `~/.qoder-cn/token-usage/`.

Environment variables: `QODER_TOKEN_USAGE_HOME`, `QODER_TOKEN_USAGE_APPDATA`, `QODER_TOKEN_USAGE_CACHE` (`path` or `off`), `QODER_TOKEN_USAGE_STORE` (`path` or `off`), `QODER_TOKEN_USAGE_LANG=zh|en`, `QODER_TOKEN_USAGE_NOW` (tests only).

## Localization & Cross-Platform Support

- UI style inspired by the Xiaomi MiMo Open Platform console (also shown under the updated timestamp in the dashboard).

- Full Chinese / English UI: follows the Qoder interface language (or force English with `QODER_TOKEN_USAGE_LANG=en`), covering static labels, toolbar, chart tooltips, empty states, errors, tables and CSV headers. English layouts adapt to measured text widths for summary cards, toolbar, metric tabs and bar chart columns to avoid misalignment.
- Windows: verified on real hardware.
- macOS / Linux: theoretical adaptation only, NOT tested on real devices. What is adapted:
  - `.mcp.json` uses `${QODER_NODE_RUNTIME}` / `${QODER_PLUGIN_ROOT}` only, with no shell- or Windows-path assumptions;
  - Runtime paths are resolved by a platform adapter: Windows `%APPDATA%/<appId>`, macOS `~/Library/Application Support/<appId>`, Linux `$XDG_CONFIG_HOME/<appId>` or `~/.config/<appId>`, with dynamic discovery of directories matching `com.qoder*` / `qoder*`; Qoder home falls back between `~/.qoder-cn` and `~/.qoder`;
  - Language detection, LevelDB paths and SQLite access (built-in `node:sqlite`) all go through the same adapter.
- Dependency policy: no third-party npm dependencies on any platform; only Node.js built-in modules (`node:fs`, `node:path`, `node:os`, `node:sqlite`, Node.js >= 22.5 stable). A future-proof adaptation interface is reserved: `server/usage.mjs` exports `getPlatformAdapter()` to inspect resolved paths and `configurePlatformAdapter({ resolveHome, resolveAppData, resolveSqlite })` to override home / app-data / SQLite resolution without touching core code.

## Limitations

- Token splits and cache ratios are local estimates and do not include system prompts or tool definitions.
- External capability classification uses an exclusion allowlist; new built-in tools may be counted until added to the allowlist.
- The 24-month window is calendar-month based; pruning runs on the next real refresh.
- Requires DB tables/columns for real totals and Credits; missing schema degrades gracefully.
- macOS and Linux support is theoretical adaptation only (platform paths, Node built-ins and MCP env placeholders); it has not been tested on real macOS/Linux Qoder installations.
- Qoder Web does not host MCP Apps; the plugin targets desktop independent views.
- The 4-week rolling window of the Token usage / Request count cards is computed from the browser's local date (local `new Date(y, m, d)` arithmetic) and only applies in month granularity while the period is not manually pinned. The window shifts one week only when Monday 00:00 is crossed — crossing a month boundary alone does not move it (2026-12-31 → 2027-01-01 keeps `2026-12-07 ~ 2027-01-03`, only the period changes to 2027-01); both changes apply on the next 5-minute poll or manual refresh even when the server returns a cached snapshot with the same `generatedAt`. An empty rolling window renders 28 zero-valued points plus the rolling footer; empty historical months and empty year views keep the existing empty state.

## License

[MIT](./LICENSE)
