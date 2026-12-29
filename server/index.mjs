// Qoder Token 用量统计 — MCP App server (stdio, line-delimited JSON-RPC).

import { readFile } from "node:fs/promises";
import { getUsageOverview, detectInterfaceLanguage } from "./usage.mjs";

const RESOURCE_URI = "ui://qoder-token-usage/usage.html";
const SERVER_INFO = { name: "qoder-token-usage", version: "0.14.0" };

let assetsPromise = null;
function buildPageHtml(html, script, lang = "zh") {
  const pageLang = lang === "en" ? "en" : "zh";
  const pageScript =
    `window.__USAGE_LANG__=${JSON.stringify(pageLang)};\n` +
    script.replaceAll("</script", "<\\/script");
  return html.replace("/* APP_SCRIPT */", () => pageScript);
}
function loadAssets() {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [html, script, iconPng] = await Promise.all([
        readFile(new URL("../app/usage.html", import.meta.url), "utf8"),
        readFile(new URL("../app/usage.js", import.meta.url), "utf8"),
        readFile(new URL("../assets/icon-256.png", import.meta.url)),
      ]);
      return {
        pageHtml: buildPageHtml(html, script, detectInterfaceLanguage()),
        iconDataUri: `data:image/png;base64,${iconPng.toString("base64")}`,
      };
    })().catch((error) => {
      assetsPromise = null;
      throw error;
    });
  }
  return assetsPromise;
}
async function readPageHtmlFresh() {
  const [html, script] = await Promise.all([
    readFile(new URL("../app/usage.html", import.meta.url), "utf8"),
    readFile(new URL("../app/usage.js", import.meta.url), "utf8"),
  ]);
  return buildPageHtml(html, script, detectInterfaceLanguage());
}

let toolsCache = null;
function buildTools() {
  if (toolsCache) return toolsCache;
  const lang = detectInterfaceLanguage();
  const tr = (zh, en) => (lang === "en" ? en : zh);
  const emptySchema = { type: "object", properties: {}, additionalProperties: false };
  const overviewSchema = {
    type: "object",
    properties: { force: { type: "boolean" } },
    additionalProperties: false,
  };
  return loadAssets().then(({ iconDataUri }) => {
  const TOOL_ICONS = [{ src: iconDataUri, mimeType: "image/png", sizes: ["256x256"] }];
  toolsCache = [
    {
      name: "open_token_usage",
      title: tr("Token 用量", "Token Usage"),
      description: tr(
        "查看 Qoder 本机模型 Token 用量与外部能力调用统计，并在独立视图中打开用量面板（顶部总览、Token 消耗概览、Token 用量趋势图、请求次数、月度用量，以及底部按会话展示模型 Token 与 API 价格估算，多模型协作会话自动合并分组并展示协作合计）。消耗概览按本地 Token 记录；API 价格按人民币估算（保留两位小数）：中国模型直接使用国内官网人民币标价，仅国外模型使用国际官网美元标价并按最近一次中国银行汇率离线折算，DeepSeek 模型按峰谷时段分段计价，不含限免类模型。本地只读统计，不联网。",
        "Show local Qoder model token usage and external capability calls, and open the usage dashboard in an independent view (summary cards, token consumption overview, token usage trend chart, request counts, monthly usage, and a bottom session card showing model tokens with estimated API cost; multi-model collaboration sessions are merged into a grouped view with a left accent band and combined totals). The overview is token-based; API cost is estimated in CNY to two decimals: Chinese models use official mainland-China CNY list prices directly, while only foreign models use international USD prices converted offline with the latest Bank of China exchange rate; DeepSeek peak/off-peak billing is applied and limited-free promotions are excluded. Local read-only stats, no network.",
      ),
      inputSchema: emptySchema,
      annotations: { readOnlyHint: true },
      icons: TOOL_ICONS,
      _meta: { ui: { resourceUri: RESOURCE_URI } },
    },
    {
      name: "open_token_usage_global",
      title: tr("用量统计", "Usage Stats"),
      description: tr(
        "在独立视图打开 Qoder 模型用量统计：顶部累计消耗（Credits 消耗与 Token 消耗）、Token 消耗概览、外部能力调用次数、Token 用量趋势图、请求次数、月度用量与底部按会话查看模型 Token 用量及 API 价格估算（人民币，保留两位小数；含总 Token 列；中国模型用国内官网人民币价，国外模型用国际官网美元价按最近一次中国银行汇率折算；DeepSeek 峰谷计价；多模型会话可点击展开其他模型；多模型协作会话自动合并为带左侧色带的协作组并展示协作合计）。用量数据来自本机只读统计，API 价格使用插件内置价格表离线估算，不含限免类模型，不联网。",
        "Open the Qoder model usage dashboard in an independent view: cumulative Credits and token consumption, token consumption overview, external capability calls, token usage trend chart, request counts, monthly usage and a bottom per-session card for model tokens with estimated API cost (CNY, two decimals; includes total-token column; Chinese models use mainland-China CNY list prices, foreign models use international USD prices converted with the latest Bank of China rate; DeepSeek peak/off-peak pricing; multi-model sessions expand on click; multi-model collaboration sessions merge into a group with a left accent band and combined totals). Usage data is read locally; API cost is estimated offline from the bundled price list, excluding limited-free promotions, no network.",
      ),
      inputSchema: emptySchema,
      annotations: { readOnlyHint: true },
      icons: TOOL_ICONS,
      _meta: {
        ui: { resourceUri: RESOURCE_URI, visibility: ["app"] },
        "qoder/ui": { entrypoints: [{ type: "global" }] },
      },
    },
    {
      name: "open_token_usage_thread",
      title: tr("会话用量", "Session Usage"),
      description: tr(
        "在对话右侧打开 Qoder Token 用量统计面板。",
        "Open the Qoder token usage dashboard beside the conversation.",
      ),
      inputSchema: emptySchema,
      annotations: { readOnlyHint: true },
      icons: TOOL_ICONS,
      _meta: {
        ui: { resourceUri: RESOURCE_URI, visibility: ["app"] },
        "qoder/ui": { entrypoints: [{ type: "thread" }] },
      },
    },
    {
      name: "token_usage_overview",
      title: tr("读取用量", "Read Usage"),
      description: tr(
        "读取最新的 Qoder 模型用量汇总（供用量页面每 5 分钟自动检查；无任务进行且数据未变化时返回上次快照，force=true 强制刷新）。",
        "Read the latest Qoder model usage overview (checked every 5 minutes by the dashboard; returns the last snapshot when no task is active and data is unchanged; force=true refreshes immediately).",
      ),
      inputSchema: overviewSchema,
      annotations: { readOnlyHint: true },
      _meta: { ui: { visibility: ["app"] } },
    },
  ];
  return toolsCache;
  });
}

let offersApps = false;

function fmtCount(n) {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(Number(n) || 0)));
}

function fmtCredits(n) {
  const value = Number(n) || 0;
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function summarize(data) {
  const t = data.totals;
  if (detectInterfaceLanguage() === "en") {
    return (
      `Qoder model usage (local stats): ${fmtCount(t.tokens)} tokens consumed ` +
      `(cached input ${fmtCount(t.inputCached)}, uncached input ${fmtCount(t.inputUncached)}, output ${fmtCount(t.output)}), ` +
      `${t.turns} turns / ${t.requests} requests across ${t.sessions} sessions, ` +
      `${fmtCount(t.externalCalls ?? 0)} external capability calls. ` +
      `Qoder credits recorded separately: ${fmtCredits(t.credits)} (counting only, no currency conversion). ` +
      "Token and cache splits are local estimates; only the latest 24 months are retained."
    );
  }
  return (
    `Qoder 模型用量（本地统计）：累计 ${fmtCount(t.tokens)} Token` +
    `（命中缓存 ${fmtCount(t.inputCached)} · 未命中缓存 ${fmtCount(t.inputUncached)} · 输出 ${fmtCount(t.output)}），` +
    `${t.turns} 轮 ${t.requests} 次请求，覆盖 ${t.sessions} 个会话，外部能力调用 ${fmtCount(t.externalCalls ?? 0)} 次；` +
    `另记录 Qoder 实扣 Credits ${fmtCredits(t.credits)}（仅计数，不换算成货币）。` +
    "Token 与缓存拆分为本地估算；仅保留最近 24 个月的数据。"
  );
}

async function usageResult(options = {}) {
  const data = await getUsageOverview(options);
  return { content: [{ type: "text", text: summarize(data) }], structuredContent: data };
}

const reply = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
const tr = (zh, en) => (detectInterfaceLanguage() === "en" ? en : zh);

async function handle(request) {
  if (!request || request.jsonrpc !== "2.0" || typeof request.method !== "string") {
    return reply({ id: null, error: { code: -32600, message: "Invalid request" } });
  }
  if (request.id === undefined) return;
  if (typeof request.id !== "string" && typeof request.id !== "number") {
    return reply({ id: null, error: { code: -32600, message: "Invalid request identifier" } });
  }
  const { id, method, params = {} } = request;
  const fail = (code, message) => reply({ id, error: { code, message } });
  if (!params || typeof params !== "object" || Array.isArray(params)) return fail(-32602, "Parameters must be an object");
  switch (method) {
    case "initialize": {
      const mimeTypes = params.capabilities?.extensions?.["io.modelcontextprotocol/ui"]?.mimeTypes;
      offersApps = Array.isArray(mimeTypes) && mimeTypes.includes("text/html;profile=mcp-app");
      return reply({
        id,
        result: {
          protocolVersion: ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"].includes(params.protocolVersion)
            ? params.protocolVersion
            : "2025-11-25",
          capabilities: { tools: {}, resources: {} },
          serverInfo: SERVER_INFO,
        },
      });
    }
    case "ping":
      return reply({ id, result: {} });
    case "tools/list": {
      const list = await buildTools();
      return reply({
        id,
        result: { tools: offersApps ? list : list.filter((tool) => !tool._meta["qoder/ui"]?.entrypoints) },
      });
    }
    case "resources/list":
      return reply({
        id,
        result: {
          resources: [
            {
              uri: RESOURCE_URI,
              name: detectInterfaceLanguage() === "en" ? "Token Usage Stats" : "Token 用量统计",
              mimeType: "text/html;profile=mcp-app",
            },
          ],
        },
      });
    case "resources/read": {
      if (params.uri !== RESOURCE_URI) return fail(-32602, "Resource not found");
      const pageHtml = await readPageHtmlFresh();
      return reply({
        id,
        result: {
          contents: [
            {
              uri: RESOURCE_URI,
              mimeType: "text/html;profile=mcp-app",
              text: pageHtml,
              _meta: {
                "qoder/ui": { availableDisplayModes: ["fullscreen"], preferredDisplayMode: "fullscreen" },
              },
            },
          ],
        },
      });
    }
    case "tools/call": {
      const args = params.arguments ?? {};
      if (!args || typeof args !== "object" || Array.isArray(args)) return fail(-32602, "Tool arguments must be an object");
      const { name } = params;
      const noArgs = Object.keys(args).length === 0;
      try {
        if (name === "open_token_usage") {
          if (!noArgs) {
            return reply({ id, result: { isError: true, content: [{ type: "text", text: tr("本工具不需要参数。", "This tool takes no arguments.") }] } });
          }
          return reply({ id, result: await usageResult() });
        }
        if (name === "open_token_usage_global" || name === "open_token_usage_thread") {
          if (!offersApps || !noArgs) {
            return reply({
              id,
              result: {
                isError: true,
                content: [
                  {
                    type: "text",
                    text: tr(
                      "当前宿主不支持该入口或参数无效。",
                      "This host does not support this entrypoint or the arguments are invalid.",
                    ),
                  },
                ],
              },
            });
          }
          return reply({ id, result: await usageResult() });
        }
        if (name === "token_usage_overview") {
          const keys = Object.keys(args);
          const validForce = args.force === undefined || typeof args.force === "boolean";
          if (keys.some((key) => key !== "force") || !validForce) {
            return reply({
              id,
              result: { isError: true, content: [{ type: "text", text: tr("参数无效：force 必须为布尔值。", "Invalid arguments: force must be a boolean.") }] },
            });
          }
          return reply({ id, result: await usageResult({ force: args.force === true }) });
        }
        return reply({ id, result: { isError: true, content: [{ type: "text", text: tr("未知工具。", "Unknown tool.") }] } });
      } catch (error) {
        return reply({
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: tr(`读取失败：${String(error?.message ?? error)}`, `Read failed: ${String(error?.message ?? error)}`),
              },
            ],
          },
        });
      }
    }
    default:
      return fail(-32601, "Method not supported");
  }
}

const maxLineBytes = 256 * 1024;
let buffer = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  let end;
  while ((end = buffer.indexOf(10)) !== -1) {
    const line = buffer.subarray(0, end);
    buffer = buffer.subarray(end + 1);
    if (line.length > maxLineBytes) {
      process.stderr.write("Request exceeds budget\n");
      process.exit(1);
    }
    if (!line.toString("utf8").trim()) continue;
    try {
      handle(JSON.parse(line.toString("utf8"))).catch((error) => process.stderr.write(`${String(error?.message ?? error)}\n`));
    } catch {
      reply({ id: null, error: { code: -32700, message: "Invalid JSON" } });
    }
  }
  if (buffer.length > maxLineBytes) {
    process.stderr.write("Request exceeds budget\n");
    process.exit(1);
  }
});

// 硬生命周期：Qoder 关闭（stdin 断开 / 父进程退出 / 终止信号）时立即退出，
// 不残留后台进程；父进程存活检测兜底处理管道未关闭的情况。
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exit(0);
}
process.stdin.on("end", shutdown);
process.stdin.on("close", shutdown);
process.stdout.on("error", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGHUP", shutdown);
const parentPid = Number(process.ppid) || 0;
if (parentPid > 0) {
  const parentWatch = setInterval(() => {
    try {
      process.kill(parentPid, 0);
    } catch {
      shutdown();
    }
  }, 2000);
  parentWatch.unref();
}
