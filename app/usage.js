// Page side of the Qoder Token usage dashboard. Speaks the MCP Apps JSON-RPC
// bridge with the Qoder host, renders summary cards, filters and charts, and
// refreshes once a minute while visible.

const REFRESH_MS = 5 * 60 * 1000;

const EMPTY_ICON = `
<svg width="88" height="66" viewBox="0 0 88 66" fill="none" aria-hidden="true">
  <ellipse cx="44" cy="59" rx="27" ry="4" fill="currentColor" opacity=".10"/>
  <path d="M21 31.5 44 26l23 5.5-23 8.5-23-8.5Z" fill="#F6E8D8"/>
  <path d="M23 32.5 44 39v17.5l-21-7.5V32.5Z" fill="#F8EBDD" stroke="#C9AD90" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M65 32.5 44 39v17.5l21-7.5V32.5Z" fill="#F1D4B2" stroke="#C9AD90" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M21 31.5 28 25l15 3.5 7 7-8 3.5-23-7.5Z" fill="#FBF3EA" stroke="#C9AD90" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="m67 31.5-7-6.5-15 3.5-7 7 8 3.5 21-7.5Z" fill="#F6E5D1" stroke="#C9AD90" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M44 39v17.5" stroke="#C9AD90" stroke-width="1.3"/>
  <path d="M58 10.5c3.5-2.2 8-1.4 10.2 1.8 2.1 3.1 1 6.9-2 8.7" stroke="#B9AEA2" stroke-width="1.4" stroke-linecap="round"/>
  <circle cx="62.3" cy="8.8" r="1.2" fill="#B9AEA2"/>
  <circle cx="67.8" cy="18.8" r="1.1" fill="#B9AEA2"/>
  <circle cx="72" cy="15" r=".9" fill="#B9AEA2"/>
</svg>`;

const $ = (id) => document.getElementById(id);
const els = {
  app: $("app"),
  updatedAt: $("updated-at"),
  noteRetention: $("note-retention"),
  refreshBtn: $("refresh-btn"),
  totalCredits: $("total-credits"),
  leftTotalTokens: $("left-total-tokens"),
  totalTokens: $("total-tokens"),
  valRtCached: $("val-rt-cached"),
  valRtUncached: $("val-rt-uncached"),
  valRtOutput: $("val-rt-output"),
  valBatchCached: $("val-batch-cached"),
  valBatchUncached: $("val-batch-uncached"),
  valBatchOutput: $("val-batch-output"),
  valRtHit: $("val-rt-hit"),
  valBatchHit: $("val-batch-hit"),
  valExternal: $("val-external"),
  granSeg: $("gran-seg"),
  periodWrap: $("period-wrap"),
  periodInput: $("period-input"),
  periodBtn: $("period-btn"),
  periodPicker: $("period-picker"),
  kindSelect: $("kind-select"),
  modelSelect: $("model-select"),
  viewSeg: $("view-seg"),
  exportBtn: $("export-btn"),
  metricTabs: $("metric-tabs"),
  billMetricLabel: $("bill-metric-label"),
  billMetricValue: $("bill-metric-value"),
  billBody: $("bill-body"),
  billEmpty: $("bill-empty"),
  usageModeTabs: $("usage-mode-tabs"),
  usageModelWrap: $("usage-model-wrap"),
  usageModelSelect: $("usage-model-select"),
  usageMetricLabel: $("usage-metric-label"),
  usageMetricValue: $("usage-metric-value"),
  usageMetricUnit: $("usage-metric-unit"),
  usageBody: $("usage-body"),
  requestsMetricLabel: $("requests-metric-label"),
  requestsMetricValue: $("requests-metric-value"),
  requestsMetricUnit: $("requests-metric-unit"),
  requestsBody: $("requests-body"),
  requestsModeTabs: $("requests-mode-tabs"),
  requestsModelWrap: $("requests-model-wrap"),
  requestsModelSelect: $("requests-model-select"),
  tabUsage: $("tab-usage"),
  tabMonthly: $("tab-monthly"),
  monthlySummaryLabel: $("monthly-summary-label"),
  monthlySummaryValue: $("monthly-summary-value"),
  monthlyBody: $("monthly-body"),
  monthlyEmpty: $("monthly-empty"),
  sessionCostTotal: $("session-cost-total"),
  sessionCostCoverage: $("session-cost-coverage"),
  sessionCostSelect: $("session-cost-select"),
  sessionCostBody: $("session-cost-body"),
  chartTip: $("chart-tip"),
  toast: $("toast"),
  exportDialog: $("export-dialog"),
  exportText: $("export-text"),
  dialogClose: $("dialog-close"),
  dialogCloseX: $("dialog-close-x"),
  dialogCopy: $("dialog-copy"),
  dialogDownload: $("dialog-download"),
};

const state = {
  tab: "usage",
  gran: "month",
  monthPeriod: "",
  yearPeriod: "",
  // 手动选择历史周期时固定；未固定则自动跟随当前本地自然月 / 年。
  monthPinned: false,
  yearPinned: false,
  kind: "all",
  model: "all",
  view: "chart",
  metric: "total",
  usageMode: "total",
  usageModel: "all",
  requestMode: "total",
  requestModel: "all",
  sessionCostSession: "all",
  sessionCostExpanded: new Set(),
};
let periodPickerYear = null;
let lastRenderCtxKey = "";

let payload = null;
let sequence = 0;
let pending = new Map();
let ready = false;
let closed = false;
let busy = false;
let context = {};
let pollTimer = null;
let toastTimer = null;
let resizeTimer = null;
let lastLayoutWidth = typeof window !== "undefined" ? window.innerWidth : 0;
let previewMode = Boolean(window.__USAGE_PREVIEW__);
let pendingCSV = null;

const LANG =
  String(
    window.__USAGE_PREVIEW__?.lang ||
      window.__USAGE_LANG__ ||
      (typeof navigator === "object" && navigator.language && !String(navigator.language).toLowerCase().startsWith("zh") ? "en" : "zh"),
  ).toLowerCase() === "en"
    ? "en"
    : "zh";
const t = (zh, en) => (LANG === "en" ? en : zh);

const STATIC_EN = {
  "模型用量统计": "Model Usage Statistics",
  "所有数据来源本地简易统计，仅供参考，如有错误，具体调用数据以服务提供方后台数据为准。":
    "All data is locally estimated for reference only; if inaccurate, refer to your provider's backend data.",
  "刷新用量数据": "Refresh usage data",
  "界面样式灵感来自于小米MIMO开放平台后台": "UI style inspired by Xiaomi MiMo Open Platform console",
  "用量总览": "Usage overview",
  "累计消耗": "Cumulative consumption",
  "Credits 消耗": "Credits consumed",
  "Token 消耗": "Tokens consumed",
  "Token 历史消耗": "Token history",
  "实时推理": "Realtime inference",
  "批量推理": "Batch inference",
  "输入（命中缓存）Token": "Input (cache hit) tokens",
  "输入（未命中缓存）Token": "Input (cache miss) tokens",
  "输出 Token": "Output tokens",
  "输入缓存命中率": "Input cache hit rate",
  "外部能力调用次数": "External capability calls",
  "次": "times",
  "统计调用其他插件或服务的次数：MCP / 插件工具、联网搜索与抓取、浏览器、图像 / 视频生成、音频转写等模型本身不具备的能力。":
    "Counts calls to other plugins or services: MCP / plugin tools, web search & fetch, browser, image / video generation, audio transcription and other capabilities not built into the model.",
  "用量视图": "Usage views",
  "使用详情": "Usage Details",
  "月度用量": "Monthly Usage",
  "筛选与视图": "Filters and view",
  "时间粒度": "Time granularity",
  "年": "Year",
  "月": "Month",
  "选择统计周期": "Select period",
  "点击选择统计周期": "Click to select period",
  "选择月份": "Select month",
  "选择年月": "Select year and month",
  "推理类型": "Inference type",
  "全部推理类型": "All inference types",
  "模型": "Model",
  "请选择模型": "Select model",
  "展示方式": "Display mode",
  "图表": "Chart",
  "列表": "List",
  "导出": "Export",
  "日期为本地时区，数据来自本机 Qoder 会话记录，数据每5分钟刷新，无任务进行不刷新。":
    "Dates use local timezone. Data comes from local Qoder session records and refreshes every 5 minutes only while a task is active.",
  "消耗概览": "Consumption Overview",
  "总体 Token 消耗": "Total Token Usage",
  "模型 Token 消耗": "Model Token Usage",
  "会话 Token 消耗": "Session Token Usage",
  "项目 Token 消耗": "Project Token Usage",
  "用量统计": "Usage Statistics",
  "Token 总消耗": "Total Token Usage",
  "Token 消耗统计方式": "Token usage mode",
  "单模型 Token 消耗": "Single Model Token Usage",
  "选择单模型": "Select model",
  "请求次数": "Requests",
  "请求次数统计方式": "Request count mode",
  "单模型请求次数": "Single Model Requests",
  "选择单模型（请求次数）": "Select model (requests)",
  "年度 Token 消耗": "Annual Token Usage",
  "会话模型用量与 API 价格": "Session Model Usage & API Cost",
  "估算 API 价格（人民币）": "Estimated API cost (CNY)",
  "选择会话": "Select session",
  "导出 CSV": "Export CSV",
  "消耗概览维度": "Consumption overview dimensions",
  "关闭": "Close",
  "复制 CSV": "Copy CSV",
  "下载 CSV": "Download CSV",
};

function localizeStatic() {
  if (LANG !== "en") return;
  document.documentElement.lang = "en";
  document.title = STATIC_EN["模型用量统计"];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const edits = [];
  let node;
  while ((node = walker.nextNode())) {
    const raw = node.nodeValue;
    const key = raw.trim();
    if (key && Object.prototype.hasOwnProperty.call(STATIC_EN, key)) edits.push([node, raw.replace(key, STATIC_EN[key])]);
  }
  for (const [target, value] of edits) target.nodeValue = value;
  document.querySelectorAll("[title], [aria-label], [placeholder]").forEach((el) => {
    for (const attr of ["title", "aria-label", "placeholder"]) {
      const value = el.getAttribute(attr);
      if (value && Object.prototype.hasOwnProperty.call(STATIC_EN, value)) el.setAttribute(attr, STATIC_EN[value]);
    }
  });
}

const send = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => {
    if (ch === "&") return "&amp;";
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    if (ch === '"') return "&quot;";
    return "&#39;";
  });
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function monthLabel(month) {
  const n = Number(month) || 1;
  return LANG === "en" ? new Date(2000, n - 1, 1).toLocaleString("en-US", { month: "short" }) : `${n}月`;
}

function yearLabel(year) {
  return LANG === "en" ? String(year) : `${year} 年`;
}

function fmtInt(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
}

function fmtCredits(n, digits = 2) {
  const value = Number(n) || 0;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtCompactCredits(n) {
  const value = Number(n) || 0;
  if (value > 10000) return `${(value / 1000).toFixed(2)}K`;
  return fmtCredits(value);
}

function fmtCompactTokens(n) {
  const value = Math.max(0, Number(n) || 0);
  if (value > 1e9) return `${(value / 1e6).toFixed(2)}M`;
  return fmtInt(value);
}

function fmtHitRate(cached, uncached) {
  const c = Math.max(0, Number(cached) || 0);
  const u = Math.max(0, Number(uncached) || 0);
  const total = c + u;
  return `${total > 0 ? ((c / total) * 100).toFixed(2) : "0.00"}%`;
}

function cnyRate() {
  const rate = Number(payload?.pricing?.meta?.exchangeRate?.rate);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
}

function toCny(value, price) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  if (price?.currency === "CNY") return n;
  const rate = cnyRate();
  return rate > 0 ? n * rate : NaN;
}

function fmtCny(n) {
  const value = Number(n);
  if (!Number.isFinite(value)) return "—";
  return `¥${Math.max(0, value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPriceCny(value, price) {
  const cny = toCny(value, price);
  return Number.isFinite(cny) ? fmtCny(cny) : "—";
}

let measureCtx = null;

function fitSelectWidth(select, minWidth = 110, maxWidth = 380) {
  if (!select || !select.options || select.options.length === 0) return;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const style = getComputedStyle(select);
  if (measureCtx) measureCtx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  let widest = 0;
  for (const option of select.options) {
    const text = option.textContent || "";
    const width = measureCtx ? measureCtx.measureText(text).width : text.length * 8;
    if (width > widest) widest = width;
  }
  const chrome = 46;
  const viewportMax = Math.max(minWidth, Math.min(maxWidth, (document.documentElement.clientWidth || window.innerWidth) - 28));
  const width = Math.max(minWidth, Math.min(viewportMax, Math.ceil(widest + chrome)));
  select.style.width = `${width}px`;
  select.title = select.options[select.selectedIndex]?.textContent || "";
}

function fitValueText(el, minPx = 13) {
  if (!el) return;
  el.style.fontSize = "";
  let size = parseFloat(getComputedStyle(el).fontSize) || 24;
  let guard = 0;
  while (el.scrollWidth > el.clientWidth + 1 && size > minPx && guard < 24) {
    size -= 1;
    el.style.fontSize = `${size}px`;
    guard += 1;
  }
}

function fmtAxis(v) {
  if (v >= 1e9) return `${(v / 1e9).toFixed(v % 1e9 === 0 ? 0 : 1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(v % 1e6 === 0 ? 0 : 1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v % 1e3 === 0 ? 0 : 1)}k`;
  if (v >= 100) return String(Math.round(v));
  if (v >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

// 本地日期（零点）参考：真实模式取浏览器本地当天；预览模式可注入
// window.__USAGE_PREVIEW__.now 或 preview.data.today.date（YYYY-MM-DD）。
function referenceDay() {
  if (previewMode) {
    const injected = String(window.__USAGE_PREVIEW__?.now || payload?.today?.date || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(injected)) {
      const parts = injected.split("-").map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDayKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

// 本地时区逐日加减（new Date(y, m, d) 构造），避免 UTC 字符串 / 毫秒加法造成时区与 DST 偏移。
function addLocalDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function currentLocalMonthKey() {
  const day = referenceDay();
  return `${day.getFullYear()}-${pad2(day.getMonth() + 1)}`;
}

function currentLocalYear() {
  return String(referenceDay().getFullYear());
}

// 4 周滚动窗口：包含当前本地日期的连续 4 个自然周（周一 00:00 ~ 周日 23:59），
// start = 本周周一往前推 21 天，end = 本周周日，闭区间共 28 个自然日。
function rollingWindowRange() {
  const today = referenceDay();
  const monday = addLocalDays(today, -((today.getDay() + 6) % 7));
  return { start: formatDayKey(addLocalDays(monday, -21)), end: formatDayKey(addLocalDays(monday, 6)) };
}

// 仅「月粒度 + 未手动固定（即当前选中月份为当前自然月）」时启用滚动窗口。
function isRollingActive() {
  return state.gran === "month" && !state.monthPinned && Boolean(state.monthPeriod) && state.monthPeriod === currentLocalMonthKey();
}

function rollingRangeKey() {
  if (!isRollingActive()) return "";
  const range = rollingWindowRange();
  return `${range.start}~${range.end}`;
}

// 影响两张趋势大卡渲染的上下文：粒度 + 周期 + 滚动窗口；跨周 / 跨月时变化。
function renderCtxKey() {
  return `${state.gran}|${currentPeriod()}|${rollingRangeKey()}`;
}

// 未手动固定时自动跟随当前本地自然月 / 年，保证跨月后自动切换周期与滚动窗口。
function syncAutoPeriods() {
  if (!payload) return;
  const monthKey = currentLocalMonthKey();
  if (!state.monthPinned && state.monthPeriod !== monthKey) state.monthPeriod = monthKey;
  if (state.monthPinned) {
    if (!state.yearPinned) {
      const derived = state.monthPeriod.slice(0, 4);
      if (derived) state.yearPeriod = derived;
    }
  } else if (!state.yearPinned && state.yearPeriod !== monthKey.slice(0, 4)) {
    state.yearPeriod = monthKey.slice(0, 4);
  }
}

function toast(text) {
  els.toast.textContent = text;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2200);
}

function showErrorBanner(message) {
  let el = document.getElementById("load-error");
  if (!el) {
    el = document.createElement("div");
    el.id = "load-error";
    el.className = "fatal";
    el.setAttribute("role", "alert");
    els.app.insertBefore(el, els.app.firstChild);
  }
  el.innerHTML = `<strong>${t("无法读取用量数据", "Unable to read usage data")}</strong>${escapeHtml(message)}`;
}

function clearErrorBanner() {
  const el = document.getElementById("load-error");
  if (el) el.remove();
}

function firstText(result) {
  return typeof result?.content?.[0]?.text === "string" ? result.content[0].text : "";
}

function emptyHTML(extraClass = "") {
  return `<div class="empty ${extraClass}">${EMPTY_ICON}<span>${t("暂无数据", "No data")}</span></div>`;
}

function emptyAgg() {
  return {
    turns: 0,
    requests: 0,
    credits: 0,
    tokens: 0,
    cached: 0,
    uncached: 0,
    output: 0,
    peakCached: 0,
    peakUncached: 0,
    peakOutput: 0,
  };
}

function addRow(agg, row) {
  agg.turns += row.n;
  agg.requests += row.r;
  agg.credits += row.c;
  agg.tokens += row.t;
  agg.cached += row.ca;
  agg.uncached += row.u;
  agg.output += row.o;
  agg.peakCached += Math.max(0, Number(row.pca) || 0);
  agg.peakUncached += Math.max(0, Number(row.pu) || 0);
  agg.peakOutput += Math.max(0, Number(row.po) || 0);
}

function sumRows(rows) {
  const agg = emptyAgg();
  for (const row of rows) addRow(agg, row);
  return agg;
}

function currentPeriod() {
  return state.gran === "year" ? state.yearPeriod : state.monthPeriod;
}

function periodLabel() {
  return state.gran === "year" ? yearLabel(state.yearPeriod) : state.monthPeriod;
}

function filterRows(gran, period, predicate, model = state.model) {
  if (!payload || state.kind === "batch") return [];
  return (payload.rows || []).filter(
    (row) =>
      row.d.startsWith(period) &&
      (model === "all" || (payload.models[row.m] || "") === model) &&
      predicate(row),
  );
}

// 工具栏模型筛选只作用于消耗概览 / 月度用量；用量统计与请求次数各自独立筛选。
function rowsFor(gran, period) {
  return filterRows(gran, period, (row) => row.t > 0, state.model);
}

function baseRowsFor(gran, period) {
  return filterRows(gran, period, (row) => row.t > 0, "all");
}

function requestRowsFor(gran, period) {
  return filterRows(gran, period, (row) => row.r > 0, "all");
}

// 滚动窗口行：仅保留 [start, end] 闭区间内的行（YYYY-MM-DD 字符串可直接比较）。
function rangeRowsFor(range, predicate) {
  if (!payload || state.kind === "batch") return [];
  return (payload.rows || []).filter(
    (row) => row.d >= range.start && row.d <= range.end && predicate(row),
  );
}

function buildDaySeries(rows, ym) {
  const parts = String(ym).split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const count = year && month ? new Date(year, month, 0).getDate() : 31;
  const map = new Map();
  for (const row of rows) {
    let agg = map.get(row.d);
    if (!agg) {
      agg = emptyAgg();
      map.set(row.d, agg);
    }
    addRow(agg, row);
  }
  const out = [];
  for (let day = 1; day <= count; day += 1) {
    const key = `${ym}-${pad2(day)}`;
    out.push({ key, label: String(day), fullLabel: key, agg: map.get(key) || emptyAgg() });
  }
  return out;
}

function buildYearDaySeries(year) {
  const y = Number(year) || new Date().getFullYear();
  const out = [];
  for (let date = new Date(y, 0, 1); date.getFullYear() === y; date.setDate(date.getDate() + 1)) {
    const key = `${y}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    out.push({ key, label: key, fullLabel: key });
  }
  return out;
}

// 滚动窗口骨架：逐日生成 [start, end] 全部日点（含无数据 / 未来日期）。
function buildRangeDaySeries(range) {
  const [y, m, d] = String(range.start).split("-").map(Number);
  const out = [];
  if (!y || !m || !d) return out;
  for (let date = new Date(y, m - 1, d); out.length < 400 && formatDayKey(date) <= range.end; date = addLocalDays(date, 1)) {
    const key = formatDayKey(date);
    out.push({ key, label: key, fullLabel: key });
  }
  return out;
}

function buildMonthSeries(rows, year) {
  const map = new Map();
  for (const row of rows) {
    const key = row.d.slice(0, 7);
    let agg = map.get(key);
    if (!agg) {
      agg = emptyAgg();
      map.set(key, agg);
    }
    addRow(agg, row);
  }
  const out = [];
  for (let month = 1; month <= 12; month += 1) {
    const key = `${year}-${pad2(month)}`;
    out.push({ key, label: monthLabel(month), fullLabel: key, agg: map.get(key) || emptyAgg() });
  }
  return out;
}

function groupRows(rows, kind) {
  const map = new Map();
  for (const row of rows) {
    let key;
    let label;
    let sub = "";
    let team = null;
    if (kind === "model") {
      key = row.m;
      label = payload.models[row.m] || t("未知模型", "Unknown model");
    } else if (kind === "session") {
      const session = payload.sessions[row.s] || {};
      key = row.s;
      label = session.title || t(`会话 ${String(session.id || "").slice(0, 8)}`, `Session ${String(session.id || "").slice(0, 8)}`);
      sub = session.project || "";
      team = teamInfoOf(session);
    } else {
      key = row.p;
      label = payload.projects[row.p] || t("本地项目", "Local project");
    }
    let item = map.get(key);
    if (!item) {
      item = { key, label, sub, team, modelText: "", teamMemberLabel: "", agg: emptyAgg(), sessions: new Set(), models: new Set() };
      map.set(key, item);
    }
    addRow(item.agg, row);
    item.sessions.add(row.s);
    item.models.add(row.m);
  }
  const list = [...map.values()];
  for (const item of list) {
    const modelNames = [...item.models].map((idx) => payload.models[idx] || t("未知模型", "Unknown model"));
    if (kind === "model") item.sub = t(`${item.sessions.size} 个会话 · ${fmtInt(item.agg.turns)} 轮`, `${item.sessions.size} session${item.sessions.size === 1 ? "" : "s"} · ${fmtInt(item.agg.turns)} turns`);
    else if (kind === "session") {
      item.modelText = modelNames.join(" / ");
      item.teamMemberLabel = teamMemberText(item.team);
      item.sub = `${item.sub}${item.sub ? " · " : ""}${item.modelText}`;
    } else item.sub = t(`${item.sessions.size} 个会话 · ${modelNames.length} 个模型`, `${item.sessions.size} session${item.sessions.size === 1 ? "" : "s"} · ${modelNames.length} model${modelNames.length === 1 ? "" : "s"}`);
  }
  list.sort((a, b) => b.agg.tokens - a.agg.tokens || b.agg.requests - a.agg.requests || a.label.localeCompare(b.label));
  return list;
}

function teamInfoOf(session) {
  if (!session || typeof session !== "object") return null;
  const teamId = typeof session.teamId === "string" ? session.teamId.trim() : "";
  if (!teamId) return null;
  const clean = (value) => (typeof value === "string" ? value.trim() : "");
  const teamRole = session.teamRole === "leader" ? "leader" : session.teamRole === "member" ? "member" : null;
  const memberRole = session.teamMemberRole === "leader" || session.teamMemberRole === "member" ? session.teamMemberRole : teamRole;
  return {
    teamId,
    teamRole,
    teamName: clean(session.teamName),
    teamMemberName: clean(session.teamMemberName),
    teamMemberRole: memberRole,
  };
}

function teamTitleText() {
  return t("多模型协作会话", "Multi-model collaboration session");
}

function teamCountText(count) {
  return t(`${count} 个会话`, `${count} ${count === 1 ? "session" : "sessions"}`);
}

function teamMetaText(teamName, count) {
  return [teamName || "", teamCountText(count)].filter(Boolean).join(" · ");
}

function teamMemberText(team) {
  if (!team) return "";
  const name = team.teamMemberName || "";
  if (team.teamRole === "leader") return name ? t(`主会话 · ${name}`, `Leader · ${name}`) : t("主会话", "Leader");
  if (name) return name;
  return team.teamMemberRole === "member" ? t("成员", "Member") : "";
}

function usageMemberSub(item) {
  return [item.teamMemberLabel, item.modelText].filter(Boolean).join(" · ") || item.sub;
}

// 同一维度内共享 teamId 的会话（≥2 个）合并为协作组：主会话排第一，其余成员保持原有顺序；
// 单会话团队或缺少团队元数据的会话按普通条目展示。
function clusterByTeam(items) {
  const counts = new Map();
  for (const item of items) {
    const teamId = item.team?.teamId || "";
    if (teamId) counts.set(teamId, (counts.get(teamId) || 0) + 1);
  }
  const emitted = new Set();
  const clusters = [];
  for (const item of items) {
    const teamId = item.team?.teamId || "";
    if (!teamId || (counts.get(teamId) || 0) < 2) {
      clusters.push({ teamId: null, team: null, items: [item], agg: item.agg });
      continue;
    }
    if (emitted.has(teamId)) continue;
    emitted.add(teamId);
    const members = items.filter((other) => (other.team?.teamId || "") === teamId);
    const leader = members.find((other) => other.team?.teamRole === "leader");
    const ordered = leader ? [leader, ...members.filter((other) => other !== leader)] : members;
    const agg = emptyAgg();
    for (const member of ordered) mergeAgg(agg, member.agg);
    clusters.push({ teamId, team: (leader || ordered[0]).team, items: ordered, agg });
  }
  return clusters;
}

function sortUsageClusters(clusters) {
  clusters.sort(
    (a, b) =>
      b.agg.tokens - a.agg.tokens ||
      b.agg.requests - a.agg.requests ||
      String(a.team?.teamName || a.items[0].label).localeCompare(String(b.team?.teamName || b.items[0].label)),
  );
  return clusters;
}

function nameCell(main, sub) {
  return (
    `<td><span class="cell-main">${escapeHtml(main)}</span>` +
    (sub ? `<span class="cell-sub" title="${escapeHtml(sub)}">${escapeHtml(sub)}</span>` : "") +
    `</td>`
  );
}

function tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight) {
  const head = headers
    .map((header) => `<th class="${header.num ? "num" : ""}">${escapeHtml(header.label)}</th>`)
    .join("");
  return (
    `<div class="table-wrap"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>` +
    rowsHtml +
    (totalHtml ? `<tr class="total-row">${totalHtml}</tr>` : "") +
    `</tbody></table></div>` +
    `<div class="table-foot"><span>${escapeHtml(footLeft)}</span><span>${escapeHtml(footRight)}</span></div>`
  );
}

function setEmpty(body, emptyEl, message) {
  body.innerHTML = "";
  if (emptyEl) {
    emptyEl.innerHTML = `${EMPTY_ICON}<span>${escapeHtml(message || t("暂无数据", "No data"))}</span>`;
    emptyEl.hidden = false;
  }
}

function clearEmpty(emptyEl) {
  if (!emptyEl) return;
  emptyEl.hidden = true;
  emptyEl.innerHTML = "";
}

function renderSummary() {
  const tot = payload.totals;
  els.totalCredits.textContent = fmtCompactCredits(tot.credits);
  els.leftTotalTokens.textContent = fmtCompactTokens(tot.tokens);
  els.totalTokens.textContent = fmtInt(tot.tokens);
  const retentionMonths = Number(payload.retention?.months) || 24;
  els.noteRetention.textContent =
    LANG === "en"
      ? `This plugin keeps only the last ${retentionMonths} months of data; older records are rolled off automatically.`
      : `本插件只记录最近${retentionMonths}个月的数据，超出期限数据自动滚动清除。`;
  els.valRtCached.textContent = fmtInt(tot.realtime?.inputCached);
  els.valRtUncached.textContent = fmtInt(tot.realtime?.inputUncached);
  els.valRtOutput.textContent = fmtInt(tot.realtime?.output);
  els.valBatchCached.textContent = fmtInt(tot.batch?.inputCached);
  els.valBatchUncached.textContent = fmtInt(tot.batch?.inputUncached);
  els.valBatchOutput.textContent = fmtInt(tot.batch?.output);
  els.valRtHit.textContent = fmtHitRate(tot.realtime?.inputCached, tot.realtime?.inputUncached);
  els.valBatchHit.textContent = fmtHitRate(tot.batch?.inputCached, tot.batch?.inputUncached);
  els.valExternal.textContent = fmtInt(tot.externalCalls);
  const updated = fmtDateTime(payload.generatedAt);
  els.updatedAt.textContent = updated ? t(`更新于 ${updated}`, `Updated ${updated}`) : "";
  els.updatedAt.title =
    (LANG === "en"
      ? `Auto refresh: checks every 5 minutes, refreshes only while a task is active or data changed · `
      : `自动刷新：每5分钟检查一次，有任务进行或数据有更新时刷新，无任务进行不刷新 · `) +
    (LANG === "en"
      ? `${fmtInt(tot.sessions)} sessions · ${fmtInt(tot.models)} models · ${fmtInt(tot.turns)} turns / ${fmtInt(tot.requests)} requests · keeps the last ${retentionMonths} months`
      : `${fmtInt(tot.sessions)} 个会话 · ${fmtInt(tot.models)} 个模型 · ${fmtInt(tot.turns)} 轮 / ${fmtInt(tot.requests)} 次请求 · 仅保留最近 ${retentionMonths} 个月`);
  els.totalTokens.title = t(
    "已完成轮次取 Qoder 数据库真实总量；进行中轮次为本地估算并校准",
    "Completed turns use real totals from the Qoder database; in-progress turns are locally estimated and calibrated",
  );
  els.leftTotalTokens.title = t(
    `本地 Token 消耗精确值：${fmtInt(tot.tokens)}（${els.totalTokens.title}）`,
    `Exact local token consumption: ${fmtInt(tot.tokens)} (${els.totalTokens.title})`,
  );
  els.valRtCached.title = t("本地估算：后续请求重复使用的上下文", "Local estimate: context reused by later requests");
  els.valRtUncached.title = t("本地估算：每次请求新增的上下文", "Local estimate: context added by each request");
  els.valRtOutput.title = t("本地估算：模型生成的可见输出", "Local estimate: visible output generated by the model");
  const hitTitle = t(
    "输入缓存命中率 = 命中缓存 Token ÷（命中缓存 Token + 未命中缓存 Token）",
    "Input cache hit rate = cached input tokens ÷ (cached input tokens + uncached input tokens)",
  );
  els.valRtHit.title = hitTitle;
  els.valBatchHit.title = hitTitle;
  els.valExternal.title = t(
    "模型本身不具备的能力调用其他插件或服务的次数（MCP、插件、联网搜索、抓取、生成服务等）",
    "Calls to other plugins or services for capabilities not built into the model (MCP, plugins, web search, fetch, generation services, etc.)",
  );
  els.totalCredits.title = t(
    `Qoder 实扣 Credits 累计精确值：${fmtCredits(tot.credits)}（仅作计数，不换算成货币）`,
    `Exact total Qoder credits deducted: ${fmtCredits(tot.credits)} (counting only, no currency conversion)`,
  );
  fitValueText(els.totalCredits);
  fitValueText(els.leftTotalTokens);
}

function populateModels() {
  const names = Array.isArray(payload.models) ? payload.models : [];
  const current = state.model;
  els.modelSelect.innerHTML =
    `<option value="all">${t("请选择模型", "Select model")}</option>` +
    names.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  if (current !== "all" && names.includes(current)) {
    els.modelSelect.value = current;
  } else {
    state.model = "all";
    els.modelSelect.value = "all";
  }
  fitSelectWidth(els.modelSelect, 150, 380);
}

function syncControls() {
  const gran = state.gran;
  els.granSeg.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.gran === gran;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
  els.viewSeg.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.view === state.view;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  });
  document.querySelectorAll(".tab[data-tab]").forEach((btn) => {
    const on = btn.dataset.tab === state.tab;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.metricTabs.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.metric === state.metric;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.usageModeTabs.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.usageMode === state.usageMode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.usageModelWrap.hidden = state.usageMode !== "model";
  fitSelectWidth(els.modelSelect, 150, 380);
  els.requestsModeTabs.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.requestMode === state.requestMode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.requestsModelWrap.hidden = state.requestMode !== "model";
  fitSelectWidth(els.requestsModelSelect, 170, 380);

  const expected = gran === "year" ? state.yearPeriod : state.monthPeriod;
  const periodLabelText = gran === "year" ? t("选择年份", "Select year") : t("选择月份", "Select month");
  els.periodInput.value = expected;
  els.periodInput.setAttribute("aria-label", periodLabelText);
  els.periodInput.title = t(`点击${periodLabelText}`, `Click to ${periodLabelText.toLowerCase()}`);
  els.periodBtn.title = periodLabelText;
  els.periodBtn.setAttribute("aria-label", periodLabelText);
  els.tabUsage.hidden = state.tab !== "usage";
  els.tabMonthly.hidden = state.tab !== "monthly";
  els.exportBtn.disabled = !payload;
}

function hideChartTip() {
  els.chartTip.hidden = true;
}

function niceCeil(value) {
  if (!(value > 0)) return 1;
  const rawStep = value / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return step * 4;
}

function positionTip(clientX, clientY) {
  const tip = els.chartTip;
  const pad = 14;
  const rect = tip.getBoundingClientRect();
  let left = clientX + pad;
  let top = clientY - rect.height - 12;
  if (left + rect.width > window.innerWidth - 8) left = clientX - rect.width - pad;
  if (top < 8) top = clientY + pad;
  tip.style.left = `${Math.max(8, Math.min(window.innerWidth - rect.width - 8, left))}px`;
  tip.style.top = `${Math.max(8, Math.min(window.innerHeight - rect.height - 8, top))}px`;
}

function bindChartTooltip(svg, series) {
  if (!svg) return;
  const show = (idx, clientX, clientY) => {
    const item = series[idx];
    if (!item) return;
    els.chartTip.innerHTML =
      `<b>${escapeHtml(item.fullLabel)}</b><br>` +
      `${escapeHtml(t("Token 消耗", "Token usage"))}：${escapeHtml(fmtInt(item.agg.tokens))}<br>` +
      `${escapeHtml(t("请求次数", "Requests"))}：${escapeHtml(fmtInt(item.agg.requests))}<br>` +
      `${escapeHtml(t("轮次", "Turns"))}：${escapeHtml(fmtInt(item.agg.turns))}`;
    els.chartTip.hidden = false;
    positionTip(clientX, clientY);
  };
  svg.addEventListener("mousemove", (event) => {
    const bar = event.target && typeof event.target.closest === "function" ? event.target.closest("[data-idx]") : null;
    if (!bar) {
      hideChartTip();
      return;
    }
    show(Number(bar.dataset.idx), event.clientX, event.clientY);
  });
  svg.addEventListener("mouseleave", hideChartTip);
  svg.addEventListener("focusin", (event) => {
    const bar = event.target && typeof event.target.closest === "function" ? event.target.closest("[data-idx]") : null;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    show(Number(bar.dataset.idx), rect.left + rect.width / 2, rect.top);
  });
  svg.addEventListener("focusout", hideChartTip);
}

function drawTrendChart(container, series, options = {}) {
  if (!container) return;
  const width = Math.max(320, Math.floor(container.getBoundingClientRect().width || container.clientWidth || 900));
  const height = options.height || 286;
  const margin = { top: 18, right: 16, bottom: 34, left: 66 };
  const plotW = Math.max(60, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;
  const maxValue = Math.max(0, ...series.map((item) => item.agg.tokens));
  const niceMax = niceCeil(maxValue);
  const slot = plotW / Math.max(1, series.length);
  const barW = Math.max(4, Math.min(34, slot * 0.44));
  const baseY = margin.top + plotH;
  const parts = [];

  for (let i = 0; i <= 4; i += 1) {
    const y = margin.top + plotH - (i / 4) * plotH;
    parts.push(
      `<line class="chart-gridline" x1="${margin.left}" y1="${y.toFixed(1)}" x2="${width - margin.right}" y2="${y.toFixed(1)}"/>`,
    );
    parts.push(
      `<text class="chart-axis-text" x="${margin.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${escapeHtml(fmtAxis((niceMax * i) / 4))}</text>`,
    );
  }
  parts.push(
    `<line class="chart-axis-line" x1="${margin.left}" y1="${baseY}" x2="${width - margin.right}" y2="${baseY}"/>`,
  );

  let maxLabels = Math.max(2, Math.floor(plotW / 48));
  let labelStep = Math.max(1, Math.ceil(series.length / maxLabels));
  if (options.granularity === "month" && series.length > 20) labelStep = 5;

  series.forEach((item, i) => {
    const value = item.agg.tokens;
    const x = margin.left + i * slot + (slot - barW) / 2;
    if (value > 0) {
      const h = Math.max(2, (value / niceMax) * plotH);
      const y = baseY - h;
      const aria = t(
        `${item.fullLabel} Token 消耗 ${fmtInt(value)}，请求 ${fmtInt(item.agg.requests)} 次`,
        `${item.fullLabel} token usage ${fmtInt(value)}, ${fmtInt(item.agg.requests)} requests`,
      );
      parts.push(
        `<rect class="chart-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" data-idx="${i}" tabindex="0" role="img" aria-label="${escapeHtml(aria)}"><title>${escapeHtml(aria)}</title></rect>`,
      );
    }
    const showLabel = i === 0 || i === series.length - 1 || i % labelStep === 0;
    if (showLabel) {
      const cx = margin.left + i * slot + slot / 2;
      parts.push(
        `<text class="chart-axis-text" x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle">${escapeHtml(item.label)}</text>`,
      );
    }
  });

  container.innerHTML =
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escapeHtml(options.ariaLabel || t("Token 消耗柱状图", "Token usage bar chart"))}">` +
    parts.join("") +
    `</svg>`;
  bindChartTooltip(container.querySelector("svg"), series);
}

function hbarsHTML(clusters) {
  const max = Math.max(...clusters.map((cluster) => cluster.agg.tokens), 1e-9);
  const pctOf = (tokens) => Math.max(0.6, (tokens / max) * 100);
  const statsTitle = (label, agg) => {
    const hitRate = fmtHitRate(agg.cached, agg.uncached);
    return (
      `${label}\n` +
      `${t("Token 总数", "Total tokens")}：${fmtInt(agg.tokens)}\n` +
      `${t("输入缓存命中数", "Cached input tokens")}：${fmtInt(agg.cached)}\n` +
      `${t("输入缓存命中率", "Input cache hit rate")}：${hitRate}`
    );
  };
  const rowHTML = (item, sub, extraClass = "", titleLabel = item.label) =>
    `<div class="hbar-row${extraClass}" title="${escapeHtml(statsTitle(titleLabel, item.agg))}">` +
    `<div class="hbar-label">${escapeHtml(item.label)}<span class="hbar-sub">${escapeHtml(sub || "")}</span></div>` +
    `<div class="hbar-track"><div class="hbar-fill" style="width:${pctOf(item.agg.tokens).toFixed(2)}%"></div></div>` +
    `<div class="hbar-val">${escapeHtml(fmtInt(item.agg.tokens))}</div>` +
    `</div>`;
  const rows = clusters
    .map((cluster) => {
      if (!cluster.teamId) {
        const item = cluster.items[0];
        return rowHTML(item, item.sub);
      }
      const meta = teamMetaText(cluster.team?.teamName, cluster.items.length);
      const teamLabel = meta ? `${teamTitleText()} · ${meta}` : teamTitleText();
      const members = cluster.items
        .map((item) =>
          rowHTML(
            item,
            usageMemberSub(item),
            " hbar-team-member",
            item.teamMemberLabel ? `${item.label} · ${item.teamMemberLabel}` : item.label,
          ),
        )
        .join("");
      return (
        `<div class="hbar-team" data-team-id="${escapeHtml(cluster.teamId)}">` +
        `<div class="hbar-row hbar-team-row" title="${escapeHtml(statsTitle(teamLabel, cluster.agg))}">` +
        `<div class="hbar-label"><span class="team-title">${escapeHtml(teamTitleText())}</span><span class="hbar-sub">${escapeHtml(meta)}</span></div>` +
        `<div class="hbar-track"><div class="hbar-fill" style="width:${pctOf(cluster.agg.tokens).toFixed(2)}%"></div></div>` +
        `<div class="hbar-val">${escapeHtml(fmtInt(cluster.agg.tokens))}</div>` +
        `</div>` +
        members +
        `</div>`
      );
    })
    .join("");
  return `<div class="hbars-scroll"><div class="hbars">${rows}</div></div>`;
}

function dimensionTableHTML(clusters, total, labelHeader) {
  const headers = [
    { label: labelHeader },
    { label: t("请求次数", "Requests"), num: true },
    { label: t("命中缓存 Token", "Cached input tokens"), num: true },
    { label: t("未命中缓存 Token", "Uncached input tokens"), num: true },
    { label: t("输出 Token", "Output tokens"), num: true },
    { label: t("总 Token", "Total tokens"), num: true },
  ];
  const statCells = (agg) =>
    `<td class="num">${fmtInt(agg.requests)}</td>` +
    `<td class="num">${fmtInt(agg.cached)}</td>` +
    `<td class="num">${fmtInt(agg.uncached)}</td>` +
    `<td class="num">${fmtInt(agg.output)}</td>` +
    `<td class="num">${fmtInt(agg.tokens)}</td>`;
  const rowsHtml = clusters
    .map((cluster) => {
      if (!cluster.teamId) {
        const item = cluster.items[0];
        return `<tr>${nameCell(item.label, item.sub)}${statCells(item.agg)}</tr>`;
      }
      const meta = teamMetaText(cluster.team?.teamName, cluster.items.length);
      const head =
        `<tr class="team-head-row">` +
        `<td><span class="cell-main team-title">${escapeHtml(teamTitleText())}</span>` +
        `<span class="cell-sub">${escapeHtml(meta)}</span></td>` +
        statCells(cluster.agg) +
        `</tr>`;
      const members = cluster.items
        .map((item) => `<tr class="team-member-row">${nameCell(item.label, usageMemberSub(item))}${statCells(item.agg)}</tr>`)
        .join("");
      return head + members;
    })
    .join("");
  const totalHtml =
    `<td>${t("合计", "Total")}</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>`;
  const footLeft = t(
    `统计周期：${periodLabel()} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`,
    `Period: ${periodLabel()} · ${fmtInt(total.turns)} turns / ${fmtInt(total.requests)} requests`,
  );
  const footRight = t("Token 与缓存拆分为本地估算 · 不换算成货币", "Token and cache splits are local estimates · no currency conversion");
  return tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function trendListTableHTML(series, total) {
  const active = series.filter((item) => item.agg.turns > 0 || item.agg.tokens > 0);
  if (!active.length) return emptyHTML();
  const labelHeader = state.gran === "year" ? t("月份", "Month") : t("日期", "Date");
  const headers = [
    { label: labelHeader },
    { label: t("请求次数", "Requests"), num: true },
    { label: t("命中缓存 Token", "Cached input tokens"), num: true },
    { label: t("未命中缓存 Token", "Uncached input tokens"), num: true },
    { label: t("输出 Token", "Output tokens"), num: true },
    { label: t("总 Token", "Total tokens"), num: true },
  ];
  const rowsHtml = active
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.fullLabel)}</td>` +
        `<td class="num">${fmtInt(item.agg.requests)}</td>` +
        `<td class="num">${fmtInt(item.agg.cached)}</td>` +
        `<td class="num">${fmtInt(item.agg.uncached)}</td>` +
        `<td class="num">${fmtInt(item.agg.output)}</td>` +
        `<td class="num">${fmtInt(item.agg.tokens)}</td></tr>`,
    )
    .join("");
  const totalHtml =
    `<td>${t("合计", "Total")}</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>`;
  const footLeft = t(
    `统计周期：${periodLabel()} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`,
    `Period: ${periodLabel()} · ${fmtInt(total.turns)} turns / ${fmtInt(total.requests)} requests`,
  );
  const footRight = t("Token 与缓存拆分为本地估算 · 不换算成货币", "Token and cache splits are local estimates · no currency conversion");
  return tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function alignBillChart() {
  const body = els.billBody;
  body.style.removeProperty("--bill-col-label");
  body.style.removeProperty("--bill-inset-right");
  if (!body.querySelector(".bill-chart")) return;
  const head = body.closest(".bill-panel")?.querySelector(".panel-head");
  const summary = head?.querySelector(".panel-summary");
  const tabs = els.metricTabs;
  if (!head || !summary || !tabs) return;
  const bodyRect = body.getBoundingClientRect();
  const summaryRect = summary.getBoundingClientRect();
  const tabsRect = tabs.getBoundingClientRect();
  if (!bodyRect.width || tabsRect.top >= summaryRect.bottom - 4) return;
  const gap = 24;
  const labelCol = Math.max(0, summaryRect.right - bodyRect.left + gap);
  const rightInset = Math.max(0, bodyRect.right - tabsRect.left + gap - 10);
  if (bodyRect.width - labelCol - rightInset < 200) return;
  body.style.setProperty("--bill-col-label", `${Math.round(labelCol)}px`);
  body.style.setProperty("--bill-inset-right", `${Math.round(rightInset)}px`);
}

function renderUsageView() {
  const gran = state.gran;
  const period = currentPeriod();
  const rows = rowsFor(gran, period);
  const metric = state.metric;
  const metricName = {
    total: t("总体 Token 消耗", "Total Token Usage"),
    model: t("模型 Token 消耗", "Model Token Usage"),
    session: t("会话 Token 消耗", "Session Token Usage"),
    project: t("项目 Token 消耗", "Project Token Usage"),
  }[metric];
  els.billMetricLabel.textContent = metricName;

  const total = sumRows(rows);
  els.billMetricValue.textContent = fmtInt(total.tokens);
  hideChartTip();

  if (!rows.length || !(total.tokens > 0)) {
    setEmpty(els.billBody, els.billEmpty);
    return;
  }
  clearEmpty(els.billEmpty);

  if (metric === "total") {
    const series = gran === "year" ? buildMonthSeries(rows, period) : buildDaySeries(rows, period);
    if (state.view === "chart") {
      els.billBody.innerHTML = `<div class="chart-wrap" id="chart-wrap"></div>`;
      drawTrendChart(els.billBody.querySelector("#chart-wrap"), series, {
        granularity: gran,
        ariaLabel: t(`${periodLabel()} Token 消耗趋势`, `${periodLabel()} token usage trend`),
      });
    } else {
      els.billBody.innerHTML = trendListTableHTML(series, total);
    }
    return;
  }

  const kind = metric;
  const items = groupRows(rows, kind);
  const clusters =
    kind === "session"
      ? sortUsageClusters(clusterByTeam(items))
      : items.map((item) => ({ teamId: null, team: null, items: [item], agg: item.agg }));
  if (state.view === "chart") {
    els.billBody.innerHTML = `<div class="chart-wrap bill-chart">${hbarsHTML(clusters)}</div>`;
    alignBillChart();
    return;
  }
  const labelHeader = { model: t("模型", "Model"), session: t("会话", "Session"), project: t("项目", "Project") }[kind];
  els.billBody.innerHTML = dimensionTableHTML(clusters, total, labelHeader);
}

const USAGE_TOTAL_COLOR = "#58aaa6";
const USAGE_MODEL_COLORS = ["#9fd67a", "#8e82d8", "#f0b46a", "#67b6e6", "#e58fb0", "#7fcfc9"];
const USAGE_OTHER_COLOR = "#b8b8b8";
const USAGE_OTHER_NAME = "__other__";
// 横轴日期标签（YYYY-MM-DD，11.5px）保守所需像素宽度，间距不足时不允许追加标签。
const USAGE_AXIS_LABEL_MIN_PX = 70;

function usageModelColor(name, index) {
  if (name === USAGE_OTHER_NAME) return USAGE_OTHER_COLOR;
  return USAGE_MODEL_COLORS[index % USAGE_MODEL_COLORS.length];
}

function buildUsageChartData(rows, gran, period, metric = "tokens", range = null) {
  const field = metric === "requests" ? "r" : "t";
  const skeleton = range
    ? buildRangeDaySeries(range)
    : gran === "year"
      ? buildYearDaySeries(period)
      : buildDaySeries(rows, period);
  const byKey = new Map();
  const modelTotals = new Map();
  const colorTotals = new Map();
  // range 模式下 rows 已由调用方按窗口过滤；此处再按窗口收敛，防止窗口外行进入合计 / 图例 / 单模型下拉。
  const source = range ? rows.filter((row) => row.d >= range.start && row.d <= range.end) : rows;
  for (const row of source) {
    const key = row.d;
    const name = payload.models[row.m] || t("未知模型", "Unknown model");
    const value = Math.max(0, Number(row[field]) || 0);
    let bucket = byKey.get(key);
    if (!bucket) {
      bucket = { models: new Map(), total: 0, requests: 0, turns: 0 };
      byKey.set(key, bucket);
    }
    bucket.models.set(name, (bucket.models.get(name) || 0) + value);
    bucket.total += value;
    bucket.requests += row.r;
    bucket.turns += row.n;
    modelTotals.set(name, (modelTotals.get(name) || 0) + value);
    colorTotals.set(name, (colorTotals.get(name) || 0) + Math.max(0, Number(row.t) || 0));
  }
  const allModels = [...modelTotals.keys()].sort((a, b) => modelTotals.get(b) - modelTotals.get(a) || a.localeCompare(b));
  if (!allModels.length) return null;
  const colorOrder = [...colorTotals.keys()].sort((a, b) => colorTotals.get(b) - colorTotals.get(a) || a.localeCompare(b));
  const colorMap = new Map(colorOrder.map((name, index) => [name, usageModelColor(name, index)]));
  const displayModels = allModels.slice(0, 5);
  const hiddenModels = new Set(allModels.slice(5));
  if (hiddenModels.size > 0) {
    displayModels.push(USAGE_OTHER_NAME);
    colorMap.set(USAGE_OTHER_NAME, USAGE_OTHER_COLOR);
  }
  const points = skeleton.map((item) => {
    const bucket = byKey.get(item.key);
    const rawModels = bucket ? new Map(bucket.models) : new Map();
    const display = new Map();
    let other = 0;
    for (const [name, value] of rawModels.entries()) {
      if (hiddenModels.has(name)) other += value;
      else display.set(name, value);
    }
    if (hiddenModels.size > 0) display.set(USAGE_OTHER_NAME, other);
    return {
      key: item.key,
      fullLabel: item.fullLabel,
      total: bucket?.total || 0,
      requests: bucket?.requests || 0,
      turns: bucket?.turns || 0,
      rawModels,
      models: display,
    };
  });
  return { points, allModels, displayModels, colorMap, modelTotals, totalColor: USAGE_TOTAL_COLOR, metric, granularity: gran };
}

// 滚动窗口整段无数据：仍输出窗口内全部日点（值为 0）的图表数据，图例只保留总量折线项。
function buildEmptyUsageChartData(range, metric, gran) {
  const points = buildRangeDaySeries(range).map((item) => ({
    key: item.key,
    fullLabel: item.fullLabel,
    total: 0,
    requests: 0,
    turns: 0,
    rawModels: new Map(),
    models: new Map(),
  }));
  return {
    points,
    allModels: [],
    displayModels: [],
    colorMap: new Map(),
    modelTotals: new Map(),
    totalColor: USAGE_TOTAL_COLOR,
    metric,
    granularity: gran,
  };
}

function usageOtherLabel(name) {
  return name === USAGE_OTHER_NAME ? t("其他", "Other") : name;
}

function usageLineLabel(metric, mode, selectedModel) {
  if (mode === "model") return selectedModel;
  return metric === "requests" ? t("请求次数", "Requests") : t("Token 总消耗", "Total Token Usage");
}

function buildUsageLegendHTML(data, mode, selectedModel) {
  const item = (label, color, type) =>
    `<span class="usage-legend-item" style="--legend-color:${color}" title="${escapeHtml(usageOtherLabel(label))}"><span class="usage-legend-${type}"></span><span class="usage-legend-text">${escapeHtml(usageOtherLabel(label))}</span></span>`;
  if (mode === "model") {
    return item(selectedModel, data.colorMap.get(selectedModel) || USAGE_TOTAL_COLOR, "line");
  }
  return [
    item(usageLineLabel(data.metric, mode, selectedModel), data.totalColor, "line"),
    ...data.displayModels.map((name) => item(name, data.colorMap.get(name) || USAGE_MODEL_COLORS[0], "swatch")),
  ].join("");
}

function smoothPath(points, minY, maxY) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  const clampY = (value) => Math.min(maxY, Math.max(minY, value));
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function bindUsageTooltip(svg, data, mode, selectedModel, centerX, metric = "tokens") {
  if (!svg) return;
  const guide = svg.querySelector(".usage-guide");
  const show = (idx, clientX, clientY) => {
    const point = data.points[idx];
    if (!point) return;
    if (guide) {
      guide.setAttribute("x1", centerX[idx].toFixed(1));
      guide.setAttribute("x2", centerX[idx].toFixed(1));
      guide.style.display = "";
    }
    let rowsHtml = "";
    if (mode === "model") {
      const color = data.colorMap.get(selectedModel) || USAGE_TOTAL_COLOR;
      rowsHtml =
        `<div class="tip-row"><span class="tip-dot" style="background:${color}"></span>` +
        `<span class="tip-label" title="${escapeHtml(selectedModel)}">${escapeHtml(selectedModel)}</span>` +
        `<span class="tip-val">${escapeHtml(fmtInt(point.rawModels.get(selectedModel) || 0))}</span></div>`;
    } else {
      rowsHtml =
        `<div class="tip-row"><span class="tip-dot" style="background:${data.totalColor}"></span>` +
        `<span class="tip-label">${escapeHtml(usageLineLabel(metric, mode, selectedModel))}</span>` +
        `<span class="tip-val">${escapeHtml(fmtInt(point.total))}</span></div>`;
      rowsHtml += data.displayModels
        .map((name) => {
          const value = point.models.get(name) || 0;
          if (!(value > 0)) return "";
          const color = data.colorMap.get(name) || USAGE_MODEL_COLORS[0];
          const displayName = usageOtherLabel(name);
          return (
            `<div class="tip-row"><span class="tip-swatch" style="background:${color}"></span>` +
            `<span class="tip-label" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</span>` +
            `<span class="tip-val">${escapeHtml(fmtInt(value))}</span></div>`
          );
        })
        .join("");
    }
    els.chartTip.innerHTML = `<b>${escapeHtml(point.fullLabel)}</b><div class="tip-rows">${rowsHtml}</div>`;
    els.chartTip.hidden = false;
    positionTip(clientX, clientY);
  };
  const hide = () => {
    hideChartTip();
    if (guide) guide.style.display = "none";
  };
  svg.addEventListener("mousemove", (event) => {
    const hit = event.target && typeof event.target.closest === "function" ? event.target.closest("[data-idx]") : null;
    if (!hit) {
      hide();
      return;
    }
    show(Number(hit.dataset.idx), event.clientX, event.clientY);
  });
  svg.addEventListener("mouseleave", hide);
}

function drawUsageChart(container, data, mode, selectedModel, metric = "tokens") {
  if (!container) return;
  const width = Math.max(320, Math.floor(container.getBoundingClientRect().width || container.clientWidth || 1000));
  const height = 336;
  const margin = { top: 16, right: 18, bottom: 42, left: 74 };
  const plotW = Math.max(80, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;
  const points = data.points;
  const count = Math.max(1, points.length);
  const values = points.map((point) => (mode === "model" ? point.rawModels.get(selectedModel) || 0 : point.total));
  const maxValue = Math.max(0, ...values);
  const niceMax = niceCeil(maxValue);
  const baseY = margin.top + plotH;
  const slot = plotW / count;
  const granularity = data.granularity || "month";
  const lineColor = mode === "model" ? data.colorMap.get(selectedModel) || USAGE_TOTAL_COLOR : data.totalColor;
  const parts = [];
  const centerX = points.map((_, i) => margin.left + i * slot + slot / 2);
  const coords = points.map((_, i) => ({
    x: centerX[i],
    y: baseY - (values[i] / niceMax) * plotH,
  }));

  for (let i = 0; i <= 4; i += 1) {
    const y = margin.top + plotH - (i / 4) * plotH;
    parts.push(
      `<line class="chart-gridline" x1="${margin.left}" y1="${y.toFixed(1)}" x2="${width - margin.right}" y2="${y.toFixed(1)}"/>`,
    );
    parts.push(
      `<text class="chart-axis-text" x="${margin.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${escapeHtml(fmtAxis((niceMax * i) / 4))}</text>`,
    );
  }
  parts.push(
    `<line class="chart-axis-line" x1="${margin.left}" y1="${baseY}" x2="${width - margin.right}" y2="${baseY}"/>`,
  );

  if (mode === "total") {
    const barW = Math.max(granularity === "year" ? 1.2 : 3, Math.min(16, slot * (granularity === "year" ? 0.42 : 0.36)));
    points.forEach((point, i) => {
      let stackY = baseY;
      const x = margin.left + i * slot + (slot - barW) / 2;
      for (const name of data.displayModels) {
        const value = point.models.get(name) || 0;
        if (!(value > 0)) continue;
        const rawH = (value / niceMax) * plotH;
        const h = Math.min(plotH, Math.max(2, rawH));
        const y = stackY - h;
        const color = data.colorMap.get(name) || USAGE_MODEL_COLORS[0];
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(1.5, h / 2).toFixed(1)}" fill="${color}" opacity="0.74" pointer-events="none"/>`,
        );
        stackY = y;
      }
    });
  }

  const linePath = smoothPath(coords, margin.top, baseY);
  if (coords.length) {
    const areaPath =
      `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} ` +
      `L ${coords[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
    parts.push(
      `<defs><linearGradient id="usageAreaGrad" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0%" stop-color="${lineColor}" stop-opacity="0.28"/>` +
        `<stop offset="100%" stop-color="${lineColor}" stop-opacity="0"/>` +
        `</linearGradient></defs>`,
    );
    parts.push(`<path class="usage-area" d="${areaPath}" fill="url(#usageAreaGrad)" pointer-events="none"/>`);
    parts.push(`<path class="usage-line" d="${linePath}" stroke="${lineColor}" pointer-events="none"/>`);
    points.forEach((_, i) => {
      if (!(values[i] > 0)) return;
      parts.push(
        `<circle class="usage-point" cx="${coords[i].x.toFixed(1)}" cy="${coords[i].y.toFixed(1)}" r="3.1" style="stroke:${lineColor}" pointer-events="none"/>`,
      );
    });
  }

  const labelSet = new Set();
  if (granularity === "year") {
    const monthStarts = points.map((point, i) => (point.fullLabel.endsWith("-01") ? i : -1)).filter((i) => i >= 0);
    const maxMonthLabels = Math.max(2, Math.floor(plotW / 78));
    const monthStep = Math.max(1, Math.ceil(monthStarts.length / maxMonthLabels));
    const chosen = [];
    for (let i = 0; i < monthStarts.length; i += monthStep) chosen.push(monthStarts[i]);
    const lastMonth = monthStarts[monthStarts.length - 1];
    if (lastMonth !== undefined && !chosen.includes(lastMonth)) {
      if (chosen.length && lastMonth - chosen[chosen.length - 1] < monthStep * 0.9) chosen[chosen.length - 1] = lastMonth;
      else chosen.push(lastMonth);
    }
    for (const i of chosen) labelSet.add(i);
  } else {
    const maxLabels = Math.max(2, Math.floor(plotW / USAGE_AXIS_LABEL_MIN_PX));
    const step = Math.max(1, Math.ceil(count / maxLabels));
    const labelIndexes = [];
    for (let i = 0; i < count; i += step) labelIndexes.push(i);
    const lastIndex = count - 1;
    if (!labelIndexes.includes(lastIndex)) {
      const lastSelected = labelIndexes[labelIndexes.length - 1];
      const gapPx = (lastIndex - lastSelected) * slot;
      // 末尾按实际像素间距判定：放不下一段 YYYY-MM-DD 文本时替换最后一个已选标签，避免追加造成重叠。
      if (gapPx < USAGE_AXIS_LABEL_MIN_PX && labelIndexes.length > 1) {
        labelIndexes[labelIndexes.length - 1] = lastIndex;
      } else {
        labelIndexes.push(lastIndex);
      }
    }
    for (const i of labelIndexes) labelSet.add(i);
  }
  points.forEach((point, i) => {
    if (!labelSet.has(i)) return;
    parts.push(
      `<text class="chart-axis-text" x="${centerX[i].toFixed(1)}" y="${height - 12}" text-anchor="middle">${escapeHtml(point.fullLabel)}</text>`,
    );
  });

  parts.push(`<line class="usage-guide" x1="0" y1="${margin.top}" x2="0" y2="${baseY}" style="display:none"/>`);
  points.forEach((_, i) => {
    parts.push(
      `<rect class="usage-hit" data-idx="${i}" x="${(margin.left + i * slot).toFixed(2)}" y="${margin.top}" width="${slot.toFixed(2)}" height="${plotH}"/>`,
    );
  });

  const totalValue = mode === "model" ? data.modelTotals.get(selectedModel) || 0 : data.points.reduce((sum, point) => sum + point.total, 0);
  const trendName =
    mode === "model"
      ? metric === "requests"
        ? t(`${selectedModel} 请求次数`, `${selectedModel} requests`)
        : t(`${selectedModel} Token 消耗`, `${selectedModel} token usage`)
      : metric === "requests"
        ? t("请求次数", "Requests")
        : t("Token 总消耗", "Total Token Usage");
  const unit = metric === "requests" ? t("次", "times") : "Tokens";
  const ariaLabel = t(
    `${trendName}趋势图，合计 ${fmtInt(totalValue)} ${unit}`,
    `${trendName} trend chart, total ${fmtInt(totalValue)} ${unit}`,
  );
  container.innerHTML =
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">` +
    parts.join("") +
    `</svg>`;
  bindUsageTooltip(container.querySelector("svg"), data, mode, selectedModel, centerX, metric);
}

function rollingFootText(range) {
  return t(
    `统计周期：${range.start} ~ ${range.end}（4周滚动）`,
    `Period: ${range.start} ~ ${range.end} (4-week rolling)`,
  );
}

function renderUsageSection() {
  const rolling = isRollingActive();
  const range = rolling ? rollingWindowRange() : null;
  const rows = rolling ? rangeRowsFor(range, (row) => row.t > 0) : baseRowsFor(state.gran, currentPeriod());
  const total = sumRows(rows);
  const hasData = rows.length > 0 && total.tokens > 0;
  // 滚动窗口整段无数据时仍输出窗口内 28 个 0 日点与滚动脚注；非滚动模式（历史月份 / 年粒度）保持原空态。
  const data = hasData
    ? buildUsageChartData(rows, state.gran, currentPeriod(), "tokens", range)
    : rolling && range
      ? buildEmptyUsageChartData(range, "tokens", state.gran)
      : null;
  const modelNames = data ? data.allModels : [];
  if (!modelNames.includes(state.usageModel)) state.usageModel = modelNames[0] || "all";
  // 无模型时按总量渲染，避免把 `all` 或陈旧模型名当标签展示。
  const drawMode = modelNames.length ? state.usageMode : "total";

  els.usageModeTabs.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.usageMode === state.usageMode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.usageModelSelect.innerHTML = modelNames
    .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    .join("");
  if (state.usageModel !== "all") els.usageModelSelect.value = state.usageModel;
  els.usageModelWrap.hidden = state.usageMode !== "model" || !hasData;
  fitSelectWidth(els.usageModelSelect, 170, 380);
  els.usageMetricUnit.textContent = "Tokens";

  if (!data) {
    els.usageMetricLabel.textContent =
      state.usageMode === "model" ? t("单模型 Token 消耗", "Single Model Token Usage") : t("Token 总消耗", "Total Token Usage");
    els.usageMetricValue.textContent = "0";
    els.usageBody.innerHTML = emptyHTML("usage-empty");
    return;
  }

  if (state.usageMode === "model") {
    els.usageMetricLabel.textContent = t("单模型 Token 消耗", "Single Model Token Usage");
    els.usageMetricValue.textContent = fmtInt(data.modelTotals.get(state.usageModel) || 0);
  } else {
    els.usageMetricLabel.textContent = t("Token 总消耗", "Total Token Usage");
    els.usageMetricValue.textContent = fmtInt(total.tokens);
  }
  hideChartTip();
  const footText = rolling ? rollingFootText(range) : t(`统计周期：${periodLabel()}`, `Period: ${periodLabel()}`);
  els.usageBody.innerHTML =
    `<div class="usage-legend">${buildUsageLegendHTML(data, drawMode, state.usageModel)}</div>` +
    `<div class="usage-chart-wrap" id="usage-chart"></div>` +
    `<div class="usage-foot"><span>${escapeHtml(footText)}</span></div>`;
  drawUsageChart(els.usageBody.querySelector("#usage-chart"), data, drawMode, state.usageModel, "tokens");
}

function renderRequestsSection() {
  const rolling = isRollingActive();
  const range = rolling ? rollingWindowRange() : null;
  const rows = rolling ? rangeRowsFor(range, (row) => row.r > 0) : requestRowsFor(state.gran, currentPeriod());
  const total = sumRows(rows);
  const hasData = rows.length > 0 && total.requests > 0;
  const data = hasData
    ? buildUsageChartData(rows, state.gran, currentPeriod(), "requests", range)
    : rolling && range
      ? buildEmptyUsageChartData(range, "requests", state.gran)
      : null;
  const modelNames = data ? data.allModels : [];
  if (!modelNames.includes(state.requestModel)) state.requestModel = modelNames[0] || "all";
  const drawMode = modelNames.length ? state.requestMode : "total";

  els.requestsModeTabs.querySelectorAll("button").forEach((btn) => {
    const on = btn.dataset.requestMode === state.requestMode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  });
  els.requestsModelSelect.innerHTML = modelNames
    .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    .join("");
  if (state.requestModel !== "all") els.requestsModelSelect.value = state.requestModel;
  els.requestsModelWrap.hidden = state.requestMode !== "model" || !hasData;
  fitSelectWidth(els.requestsModelSelect, 170, 380);
  els.requestsMetricUnit.textContent = t("次", "times");

  if (!data) {
    els.requestsMetricLabel.textContent =
      state.requestMode === "model" ? t("单模型请求次数", "Single Model Requests") : t("请求次数", "Requests");
    els.requestsMetricValue.textContent = "0";
    els.requestsBody.innerHTML = emptyHTML("usage-empty");
    return;
  }

  if (state.requestMode === "model") {
    els.requestsMetricLabel.textContent = t("单模型请求次数", "Single Model Requests");
    els.requestsMetricValue.textContent = fmtInt(data.modelTotals.get(state.requestModel) || 0);
  } else {
    els.requestsMetricLabel.textContent = t("请求次数", "Requests");
    els.requestsMetricValue.textContent = fmtInt(total.requests);
  }
  hideChartTip();
  const footText = rolling ? rollingFootText(range) : t(`统计周期：${periodLabel()}`, `Period: ${periodLabel()}`);
  els.requestsBody.innerHTML =
    `<div class="usage-legend">${buildUsageLegendHTML(data, drawMode, state.requestModel)}</div>` +
    `<div class="usage-chart-wrap" id="requests-chart"></div>` +
    `<div class="usage-foot"><span>${escapeHtml(footText)}</span></div>`;
  drawUsageChart(els.requestsBody.querySelector("#requests-chart"), data, drawMode, state.requestModel, "requests");
}

function renderMonthlyView() {
  const gran = state.gran;
  const year = state.yearPeriod;
  const period = gran === "year" ? year : state.monthPeriod;
  const rows = rowsFor(gran, period);
  const total = sumRows(rows);
  els.monthlySummaryLabel.textContent = gran === "year" ? t("年度 Token 消耗", "Annual Token Usage") : t("月度 Token 消耗", "Monthly Token Usage");
  els.monthlySummaryValue.textContent = fmtInt(total.tokens);
  hideChartTip();

  if (!rows.length || !(total.tokens > 0)) {
    setEmpty(els.monthlyBody, els.monthlyEmpty);
    return;
  }
  clearEmpty(els.monthlyEmpty);

  let series;
  if (gran === "year") {
    series = buildMonthSeries(rows, year);
  } else {
    const monthNumber = Number(state.monthPeriod.slice(5, 7));
    series = [{ key: state.monthPeriod, label: monthLabel(monthNumber), fullLabel: state.monthPeriod, agg: total }];
  }

  if (state.view === "chart") {
    els.monthlyBody.innerHTML = `<div class="chart-wrap" id="monthly-chart"></div>`;
    drawTrendChart(els.monthlyBody.querySelector("#monthly-chart"), series, {
      granularity: "month",
      ariaLabel: t(`${gran === "year" ? year : period} 月度 Token 消耗`, `${gran === "year" ? year : period} monthly token usage`),
    });
    return;
  }

  const active = series.filter((item) => item.agg.turns > 0 || item.agg.tokens > 0);
  const headers = [
    { label: t("月份", "Month") },
    { label: t("请求次数", "Requests"), num: true },
    { label: t("命中缓存 Token", "Cached input tokens"), num: true },
    { label: t("未命中缓存 Token", "Uncached input tokens"), num: true },
    { label: t("输出 Token", "Output tokens"), num: true },
    { label: t("总 Token", "Total tokens"), num: true },
    { label: t("占比", "Share"), num: true },
  ];
  const rowsHtml = active
    .map((item) => {
      const share = total.tokens > 0 ? (item.agg.tokens / total.tokens) * 100 : 0;
      return (
        `<tr><td>${escapeHtml(item.fullLabel)}</td>` +
        `<td class="num">${fmtInt(item.agg.requests)}</td>` +
        `<td class="num">${fmtInt(item.agg.cached)}</td>` +
        `<td class="num">${fmtInt(item.agg.uncached)}</td>` +
        `<td class="num">${fmtInt(item.agg.output)}</td>` +
        `<td class="num">${fmtInt(item.agg.tokens)}</td>` +
        `<td class="num">${share.toFixed(1)}%</td></tr>`
      );
    })
    .join("");
  const totalHtml =
    `<td>${t("合计", "Total")}</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>` +
    `<td class="num">100.0%</td>`;
  const footLeft = t(
    `统计范围：${gran === "year" ? yearLabel(year) : state.monthPeriod} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`,
    `Range: ${gran === "year" ? year : state.monthPeriod} · ${fmtInt(total.turns)} turns / ${fmtInt(total.requests)} requests`,
  );
  const footRight = t("Token 与缓存拆分为本地估算 · 不换算成货币", "Token and cache splits are local estimates · no currency conversion");
  els.monthlyBody.innerHTML = tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function mergeAgg(target, source) {
  target.turns += source.turns;
  target.requests += source.requests;
  target.credits += source.credits;
  target.tokens += source.tokens;
  target.cached += source.cached;
  target.uncached += source.uncached;
  target.output += source.output;
  target.peakCached += Number(source.peakCached) || 0;
  target.peakUncached += Number(source.peakUncached) || 0;
  target.peakOutput += Number(source.peakOutput) || 0;
}

function sessionPriceFor(modelName) {
  return payload?.pricing?.byModel?.[modelName] || null;
}

function sessionPeakSplit(agg) {
  const cached = Math.max(0, Number(agg.cached) || 0);
  const uncached = Math.max(0, Number(agg.uncached) || 0);
  const output = Math.max(0, Number(agg.output) || 0);
  const peakCached = Math.min(cached, Math.max(0, Number(agg.peakCached) || 0));
  const peakUncached = Math.min(uncached, Math.max(0, Number(agg.peakUncached) || 0));
  const peakOutput = Math.min(output, Math.max(0, Number(agg.peakOutput) || 0));
  return {
    peak: { cached: peakCached, uncached: peakUncached, output: peakOutput },
    off: { cached: cached - peakCached, uncached: uncached - peakUncached, output: output - peakOutput },
  };
}

function sessionCostOf(agg, price) {
  if (!price) return null;
  const rate = price.currency === "CNY" ? 1 : cnyRate();
  if (!(rate > 0)) return null;
  const split = sessionPeakSplit(agg);
  const partCost = (part, rates) =>
    (part.uncached * Math.max(0, Number(rates.input) || 0) +
      part.cached * Math.max(0, Number(rates.cachedInput) || 0) +
      part.output * Math.max(0, Number(rates.output) || 0)) /
    1e6;
  let native = partCost(split.off, price);
  if (price.peak) native += partCost(split.peak, price.peak);
  return native * rate;
}

function buildSessionCostData(rows) {
  const pairMap = new Map();
  for (const row of rows) {
    const key = `${row.s}|${row.m}`;
    let item = pairMap.get(key);
    if (!item) {
      item = { s: row.s, m: row.m, agg: emptyAgg(), lastTs: 0, lastDay: "" };
      pairMap.set(key, item);
    }
    addRow(item.agg, row);
    const ts = Number(row.lt) || 0;
    if (ts > item.lastTs) item.lastTs = ts;
    if (typeof row.d === "string" && row.d > item.lastDay) item.lastDay = row.d;
  }
  const sessionMap = new Map();
  for (const item of pairMap.values()) {
    const meta = payload.sessions[item.s] || {};
    const modelName = payload.models[item.m] || t("未知模型", "Unknown model");
    const price = sessionPriceFor(modelName);
    const cost = sessionCostOf(item.agg, price);
    let session = sessionMap.get(item.s);
    if (!session) {
      session = {
        s: item.s,
        key: String(meta.id || item.s),
        title:
          meta.title ||
          t(`会话 ${String(meta.id || "").slice(0, 8)}`, `Session ${String(meta.id || "").slice(0, 8)}`),
        project: meta.project || "",
        team: teamInfoOf(meta),
        items: [],
        primary: null,
        others: [],
        agg: emptyAgg(),
        cost: 0,
      };
      sessionMap.set(item.s, session);
    }
    session.items.push({ ...item, modelName, price, cost });
    mergeAgg(session.agg, item.agg);
    if (cost != null) session.cost += cost;
  }
  const sessions = [...sessionMap.values()];
  for (const session of sessions) {
    session.items.sort(
      (a, b) =>
        b.lastTs - a.lastTs ||
        String(b.lastDay).localeCompare(String(a.lastDay)) ||
        b.agg.tokens - a.agg.tokens ||
        a.modelName.localeCompare(b.modelName),
    );
    session.primary = session.items[0];
    session.others = session.items.slice(1).sort(
      (a, b) =>
        (b.cost ?? -1) - (a.cost ?? -1) ||
        b.agg.tokens - a.agg.tokens ||
        a.modelName.localeCompare(b.modelName),
    );
  }
  sessions.sort(
    (a, b) => b.cost - a.cost || b.agg.tokens - a.agg.tokens || a.title.localeCompare(b.title),
  );
  return sessions;
}

// 会话 API 价格表按协作组聚合排序：协作组按组内全部会话与模型的总价参与排序，
// 组内主会话排第一，其余成员保持原成本降序；单会话团队按普通会话展示。
function clusterSessionCost(sessions) {
  const counts = new Map();
  for (const session of sessions) {
    const teamId = session.team?.teamId || "";
    if (teamId) counts.set(teamId, (counts.get(teamId) || 0) + 1);
  }
  const emitted = new Set();
  const clusters = [];
  for (const session of sessions) {
    const teamId = session.team?.teamId || "";
    if (!teamId || (counts.get(teamId) || 0) < 2) {
      clusters.push({
        key: `s:${session.key}`,
        teamId: null,
        team: null,
        sessions: [session],
        agg: session.agg,
        cost: session.cost,
        models: session.items.map((entry) => entry.modelName),
        label: session.title,
      });
      continue;
    }
    if (emitted.has(teamId)) continue;
    emitted.add(teamId);
    const members = sessions.filter((other) => (other.team?.teamId || "") === teamId);
    const leader = members.find((other) => other.team?.teamRole === "leader");
    const ordered = leader ? [leader, ...members.filter((other) => other !== leader)] : members;
    const agg = emptyAgg();
    let cost = 0;
    const modelTotals = new Map();
    for (const member of ordered) {
      mergeAgg(agg, member.agg);
      cost += member.cost;
      for (const entry of member.items) {
        modelTotals.set(entry.modelName, (modelTotals.get(entry.modelName) || 0) + entry.agg.tokens);
      }
    }
    const leadSession = leader || ordered[0];
    clusters.push({
      key: `team:${teamId}`,
      teamId,
      team: leadSession.team,
      sessions: ordered,
      agg,
      cost,
      models: [...modelTotals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name),
      label: leadSession.team?.teamName || teamTitleText(),
    });
  }
  clusters.sort((a, b) => b.cost - a.cost || b.agg.tokens - a.agg.tokens || a.label.localeCompare(b.label));
  return clusters;
}

function computeSessionCostTotals(sessions) {
  const total = emptyAgg();
  const pricedModels = new Set();
  const unpricedModels = new Set();
  let cost = 0;
  for (const session of sessions) {
    mergeAgg(total, session.agg);
    cost += session.cost;
    for (const item of session.items) {
      if (item.cost != null) pricedModels.add(item.modelName);
      else unpricedModels.add(item.modelName);
    }
  }
  return { total, cost, pricedModels, unpricedModels };
}

function rateLine(price, rates, cachePriced, labelZh, labelEn) {
  const fmt = (value) => fmtPriceCny(value, price);
  const cache = cachePriced
    ? t(`缓存 ${fmt(rates.cachedInput)}`, `cache ${fmt(rates.cachedInput)}`)
    : t(`缓存按输入价 ${fmt(rates.input)}`, `cache billed at input ${fmt(rates.input)}`);
  const zhPrefix = labelZh ? `${labelZh} ` : "";
  const enPrefix = labelEn ? `${labelEn} ` : "";
  return t(
    `${zhPrefix}输入 ${fmt(rates.input)} · ${cache} · 输出 ${fmt(rates.output)} / 1M`,
    `${enPrefix}in ${fmt(rates.input)} · ${cache} · out ${fmt(rates.output)} / 1M`,
  );
}

function modelPriceSub(price) {
  if (!price) return t("未收录官方价格", "Official price unavailable");
  if (price.peak) {
    const fmt = (value) => fmtPriceCny(value, price);
    const units = (rates) =>
      t(
        `入${fmt(rates.input)}/缓${fmt(rates.cachedInput)}/出${fmt(rates.output)}`,
        `in ${fmt(rates.input)}/cache ${fmt(rates.cachedInput)}/out ${fmt(rates.output)}`,
      );
    return t(
      `峰谷 低谷 ${units(price)} · 高峰 ${units(price.peak)} / 1M`,
      `peak/off-peak off ${units(price)} · peak ${units(price.peak)} / 1M`,
    );
  }
  return rateLine(price, price, price.cachePriced, "", "");
}

function sessionItemCostTitle(item) {
  if (!item.price || item.cost == null) return t("未收录官方价格", "Official price unavailable");
  const price = item.price;
  const fmt = (value) => fmtPriceCny(value, price);
  if (price.peak) {
    const { peak, off } = sessionPeakSplit(item.agg);
    const line = (labelZh, labelEn, part, rates, cachePriced) =>
      t(
        `${labelZh}：未命中输入 ${fmtInt(part.uncached)} × ${fmt(rates.input)}/1M，缓存输入 ${fmtInt(part.cached)} × ${fmt(rates.cachedInput)}/1M${cachePriced ? "" : "（按输入价）"}，输出 ${fmtInt(part.output)} × ${fmt(rates.output)}/1M`,
        `${labelEn}: uncached input ${fmtInt(part.uncached)} × ${fmt(rates.input)}/1M, cached input ${fmtInt(part.cached)} × ${fmt(rates.cachedInput)}/1M${cachePriced ? "" : " (billed at input)"}, output ${fmtInt(part.output)} × ${fmt(rates.output)}/1M`,
      );
    return [
      line("高峰时段", "Peak", peak, price.peak, price.cachePriced),
      line("低谷时段", "Off-peak", off, price, price.cachePriced),
    ].join("\n");
  }
  const agg = item.agg;
  return t(
    `未命中缓存输入：${fmtInt(agg.uncached)} × ${fmt(price.input)}/1M\n` +
      `缓存输入：${fmtInt(agg.cached)} × ${fmt(price.cachedInput)}/1M${price.cachePriced ? "" : "（按输入价）"}\n` +
      `输出：${fmtInt(agg.output)} × ${fmt(price.output)}/1M`,
    `Uncached input: ${fmtInt(agg.uncached)} × ${fmt(price.input)}/1M\n` +
      `Cached input: ${fmtInt(agg.cached)} × ${fmt(price.cachedInput)}/1M${price.cachePriced ? "" : " (billed at input)"}\n` +
      `Output: ${fmtInt(agg.output)} × ${fmt(price.output)}/1M`,
  );
}

function sessionCostDataCellsHTML(item) {
  const agg = item.agg;
  const costTitle = sessionItemCostTitle(item);
  const priceHtml =
    item.price && item.cost != null
      ? `<td class="num cost-value" title="${escapeHtml(costTitle)}">${fmtCny(item.cost)}</td>`
      : `<td class="num cost-missing" title="${escapeHtml(costTitle)}">—</td>`;
  const priceSub = modelPriceSub(item.price);
  return (
    `<td class="model-cell"><span class="cell-main" title="${escapeHtml(item.modelName)}">${escapeHtml(item.modelName)}</span>` +
    `<span class="cell-sub" title="${escapeHtml(priceSub)}">${escapeHtml(priceSub)}</span></td>` +
    `<td class="num" title="${escapeHtml(t(`未命中缓存 ${fmtInt(agg.uncached)}`, `Uncached ${fmtInt(agg.uncached)}`))}">${fmtInt(agg.cached + agg.uncached)}</td>` +
    `<td class="num">${fmtInt(agg.cached)}</td>` +
    `<td class="num">${fmtHitRate(agg.cached, agg.uncached)}</td>` +
    `<td class="num">${fmtInt(agg.output)}</td>` +
    `<td class="num">${fmtInt(agg.tokens)}</td>` +
    priceHtml
  );
}

function exchangeRateNote(meta) {
  const fx = meta?.exchangeRate;
  const rate = Number(fx?.rate);
  if (!Number.isFinite(rate) || !(rate > 0)) return "";
  const when = fx.publishedAt || "—";
  return t(
    `打包时内置汇率：1 USD = ¥${rate.toFixed(4)}（中国银行 ${when}）。`,
    `Bundled FX rate at packaging time: 1 USD = ¥${rate.toFixed(4)} (Bank of China ${when}).`,
  );
}

function peakPricingNote() {
  return t("部分模型有峰谷计费规则。", "Some models use peak/off-peak pricing.");
}

function sessionCostTableHTML(clusters, sessions, totals, meta, modelCount) {
  const headers = [
    { label: t("会话", "Session") },
    { label: t("模型", "Model") },
    { label: t("输入 Token", "Input tokens"), num: true },
    { label: t("输入缓存 Token", "Cached input tokens"), num: true },
    { label: t("输入缓存命中率", "Input cache hit rate"), num: true },
    { label: t("输出 Token", "Output tokens"), num: true },
    { label: t("总 Token", "Total tokens"), num: true },
    { label: t("API 价格", "API cost"), num: true },
  ];
  const caret = `<svg class="session-cost-caret" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
  const sessionRowHTML = (session, memberLabel = "") => {
    const primary = session.primary;
    const others = session.others;
    const expandable = others.length > 0;
    const expanded = expandable && state.sessionCostExpanded.has(session.key);
    const modelCountText = t(`${session.items.length} 个模型`, `${session.items.length} model${session.items.length === 1 ? "" : "s"}`);
    const totalText = t(`合计 ${fmtCny(session.cost)}`, `total ${fmtCny(session.cost)}`);
    const sessionSub = memberLabel
      ? [memberLabel, session.items.length > 1 ? modelCountText : "", totalText].filter(Boolean).join(" · ")
      : [session.project, modelCountText, totalText].filter(Boolean).join(" · ");
    const sessionTitleAttr = expandable
      ? `${session.title} · ${t("点击查看其他模型", "Click to show other models")}`
      : session.title;
    const mainRowClass = `session-cost-row${expandable ? " expandable" : ""}${expanded ? " expanded" : ""}${memberLabel ? " team-member-row" : ""}`;
    const rowAttrs = expandable
      ? ` data-session-cost-toggle="${escapeHtml(session.key)}" tabindex="0" role="button" aria-expanded="${expanded}"`
      : "";
    let html =
      `<tr class="${mainRowClass}"${rowAttrs}>` +
      `<td class="session-cell">` +
      `<span class="cell-main session-cost-title">` +
      `<span class="session-cost-caret-wrap">${expandable ? caret : ""}</span>` +
      `<span class="session-cost-title-text" title="${escapeHtml(sessionTitleAttr)}">${escapeHtml(session.title)}</span>` +
      `</span>` +
      `<span class="cell-sub" title="${escapeHtml(sessionSub)}">${escapeHtml(sessionSub)}</span></td>` +
      sessionCostDataCellsHTML(primary) +
      `</tr>`;
    if (expanded) {
      const otherRows = others.map((item) => `<tr>${sessionCostDataCellsHTML(item)}</tr>`).join("");
      html +=
        `<tr class="session-cost-detail-row${memberLabel ? " team-member-row" : ""}"><td colspan="8">` +
        `<div class="session-cost-detail">` +
        `<div class="session-cost-detail-label">${escapeHtml(
          t(
            `其他模型（${others.length}）· 默认展示最近一次使用的模型`,
            `Other models (${others.length}) · latest used model shown above`,
          ),
        )}</div>` +
        `<table class="data-table session-cost-subtable">` +
        `<thead><tr>${headers
          .slice(1)
          .map((header) => `<th class="${header.num ? "num" : ""}">${escapeHtml(header.label)}</th>`)
          .join("")}</tr></thead>` +
        `<tbody>${otherRows}</tbody></table></div></td></tr>`;
    }
    return html;
  };

  const rowsHtml = [];
  for (const cluster of clusters) {
    if (!cluster.teamId) {
      rowsHtml.push(sessionRowHTML(cluster.sessions[0]));
      continue;
    }
    const teamMeta = teamMetaText(cluster.team?.teamName, cluster.sessions.length);
    const modelsText = cluster.models.join(" / ");
    const agg = cluster.agg;
    rowsHtml.push(
      `<tr class="team-head-row">` +
        `<td class="session-cell">` +
        `<span class="cell-main team-title" title="${escapeHtml(teamTitleText())}">${escapeHtml(teamTitleText())}</span>` +
        `<span class="cell-sub" title="${escapeHtml(teamMeta)}">${escapeHtml(teamMeta)}</span>` +
        `</td>` +
        `<td class="model-cell team-models-cell" title="${escapeHtml(modelsText)}"><span class="team-models">${escapeHtml(modelsText)}</span></td>` +
        `<td class="num" title="${escapeHtml(t(`未命中缓存 ${fmtInt(agg.uncached)}`, `Uncached ${fmtInt(agg.uncached)}`))}">${fmtInt(agg.cached + agg.uncached)}</td>` +
        `<td class="num">${fmtInt(agg.cached)}</td>` +
        `<td class="num">${fmtHitRate(agg.cached, agg.uncached)}</td>` +
        `<td class="num">${fmtInt(agg.output)}</td>` +
        `<td class="num">${fmtInt(agg.tokens)}</td>` +
        `<td class="num cost-value" title="${escapeHtml(
          t("协作组合计：组内全部会话与模型的 API 价格合计", "Collaboration total: API cost of all sessions and models in the group"),
        )}">${fmtCny(cluster.cost)}</td>` +
        `</tr>`,
    );
    for (const session of cluster.sessions) {
      rowsHtml.push(sessionRowHTML(session, teamMemberText(session.team) || t("成员", "Member")));
    }
  }
  const total = totals.total;
  const totalHtml =
    `<td colspan="2">${escapeHtml(
      t(
        `合计（${sessions.length} 个会话 · ${modelCount} 个模型）`,
        `Total (${sessions.length} session${sessions.length === 1 ? "" : "s"} · ${modelCount} model${modelCount === 1 ? "" : "s"})`,
      ),
    )}</td>` +
    `<td class="num">${fmtInt(total.cached + total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtHitRate(total.cached, total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>` +
    `<td class="num">${fmtCny(totals.cost)}</td>`;
  const footLeft = t(
    `统计周期：${periodLabel()} · ${sessions.length} 个会话 · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`,
    `Period: ${periodLabel()} · ${sessions.length} session${sessions.length === 1 ? "" : "s"} · ${fmtInt(total.turns)} turns / ${fmtInt(total.requests)} requests`,
  );
  const footRight = t(
    `更新于 ${meta.updatedAt || "—"}`,
    `Updated ${meta.updatedAt || "—"}`,
  );
  const hasPeakPricing = sessions.some((session) => session.items.some((item) => item.price?.peak));
  const hasForeignPricing = sessions.some((session) =>
    session.items.some((item) => item.price && item.price.currency !== "CNY"),
  );
  const note = [
    t(
      "API 价格：插件不联网，价格与汇率在打包时抓取并内置，非实时数据，仅供参考。未收录价格不计入合计，缓存价未公开时按输入价折算。",
      "API cost: the plugin is offline; prices and FX rates are captured and bundled at packaging time, not real-time, for reference only. Models without a listed price are excluded from totals; unpublished cache prices fall back to the input price.",
    ),
    hasForeignPricing ? exchangeRateNote(meta) : "",
    hasPeakPricing ? peakPricingNote() : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    `<div class="session-cost-scroll">` +
    `<table class="data-table session-cost-table"><thead><tr>${headers
      .map((header) => `<th class="${header.num ? "num" : ""}">${escapeHtml(header.label)}</th>`)
      .join("")}</tr></thead>` +
    `<tbody>${rowsHtml.join("")}<tr class="total-row">${totalHtml}</tr></tbody></table></div>` +
    `<div class="table-foot"><span>${escapeHtml(footLeft)}</span><span>${escapeHtml(footRight)}</span></div>` +
    `<div class="session-cost-note">${escapeHtml(note)}</div>`
  );
}

function toggleSessionCost(key) {
  if (!key) return;
  if (state.sessionCostExpanded.has(key)) state.sessionCostExpanded.delete(key);
  else state.sessionCostExpanded.add(key);
  renderSessionCostSection();
}

function renderSessionCostSection() {
  if (!els.sessionCostBody) return;
  const rows = filterRows(state.gran, currentPeriod(), (row) => row.t > 0, "all");
  const sessions = buildSessionCostData(rows);
  const clusters = clusterSessionCost(sessions);
  for (const key of [...state.sessionCostExpanded]) {
    if (!sessions.some((session) => session.key === key)) state.sessionCostExpanded.delete(key);
  }
  const selected = state.sessionCostSession;
  const selectedTeam = typeof selected === "string" && selected.startsWith("team:") ? selected.slice(5) : "";
  if (selectedTeam) {
    if (!sessions.some((session) => session.team?.teamId === selectedTeam)) state.sessionCostSession = "all";
  } else if (selected !== "all" && !sessions.some((session) => String(session.s) === selected)) {
    state.sessionCostSession = "all";
  }
  let selectHtml = `<option value="all">${escapeHtml(t("全部会话", "All sessions"))}</option>`;
  for (const cluster of clusters) {
    if (!cluster.teamId) {
      const session = cluster.sessions[0];
      selectHtml += `<option value="${session.s}">${escapeHtml(session.title)}</option>`;
      continue;
    }
    const teamName = cluster.team?.teamName || "";
    const groupLabel = teamName ? `${teamTitleText()} · ${teamName}` : teamTitleText();
    const count = cluster.sessions.length;
    selectHtml += `<optgroup label="${escapeHtml(groupLabel)}">`;
    selectHtml += `<option value="team:${escapeHtml(cluster.teamId)}">${escapeHtml(
      t(`协作合计（${count} 个会话）`, `Combined total (${count} ${count === 1 ? "session" : "sessions"})`),
    )}</option>`;
    for (const session of cluster.sessions) {
      selectHtml += `<option value="${session.s}">${escapeHtml(session.title)}</option>`;
    }
    selectHtml += `</optgroup>`;
  }
  els.sessionCostSelect.innerHTML = selectHtml;
  els.sessionCostSelect.value = state.sessionCostSession;
  fitSelectWidth(els.sessionCostSelect, 190, 420);
  let visible;
  let visibleClusters;
  if (state.sessionCostSession === "all") {
    visible = sessions;
    visibleClusters = clusters;
  } else if (state.sessionCostSession.startsWith("team:")) {
    const teamId = state.sessionCostSession.slice(5);
    visible = sessions.filter((session) => session.team?.teamId === teamId);
    visibleClusters = clusterSessionCost(visible);
  } else {
    visible = sessions.filter((session) => String(session.s) === state.sessionCostSession);
    visibleClusters = clusterSessionCost(visible);
  }
  const totals = computeSessionCostTotals(visible);
  const modelCount = totals.pricedModels.size + totals.unpricedModels.size;
  els.sessionCostTotal.textContent = fmtCny(totals.cost);
  els.sessionCostCoverage.textContent =
    modelCount > 0
      ? t(
          `已匹配 ${totals.pricedModels.size}/${modelCount} 个模型价格`,
          `${totals.pricedModels.size}/${modelCount} model prices matched`,
        )
      : "";
  if (!visible.length) {
    els.sessionCostBody.innerHTML = emptyHTML("usage-empty");
    return;
  }
  els.sessionCostBody.innerHTML = sessionCostTableHTML(
    visibleClusters,
    visible,
    totals,
    payload.pricing?.meta || {},
    modelCount,
  );
}

function renderAll() {
  if (!payload) return;
  syncAutoPeriods();
  lastRenderCtxKey = renderCtxKey();
  lastLayoutWidth = window.innerWidth;
  renderSummary();
  syncControls();
  if (state.tab === "usage") {
    renderUsageView();
    renderUsageSection();
    renderRequestsSection();
  } else {
    renderMonthlyView();
  }
  renderSessionCostSection();
  hideChartTip();
}

function applyPayload(result) {
  if (result?.isError) throw new Error(firstText(result) || t("服务器返回错误。", "Server returned an error."));
  const data = result?.structuredContent;
  if (!data || typeof data !== "object" || !data.totals || !Array.isArray(data.rows) || !Array.isArray(data.models)) {
    throw new Error(t("用量数据无效。", "Invalid usage data."));
  }
  const changed = !payload || payload.generatedAt !== data.generatedAt;
  payload = data;
  // 未手动固定周期时自动跟随当前本地月 / 年；跨周或跨月导致滚动窗口 / 周期变化时，
  // 即使 generatedAt 相同（缓存快照）也要重绘两张趋势大卡。
  syncAutoPeriods();
  const ctxKey = renderCtxKey();
  const contextChanged = ctxKey !== lastRenderCtxKey;
  lastRenderCtxKey = ctxKey;
  if (changed) populateModels();
  if (changed || contextChanged) renderAll();
}

function applyHostContext(value) {
  context = { ...context, ...(value || {}) };
  if (["light", "dark"].includes(context.theme)) document.documentElement.dataset.theme = context.theme;
}

function receive(event) {
  if (event.source !== window.parent || closed) return;
  const message = event.data;
  if (!message || message.jsonrpc !== "2.0" || typeof message !== "object") return;
  if (!message.method && pending.has(message.id)) {
    const task = pending.get(message.id);
    if (!("error" in message) && !("result" in message)) return;
    pending.delete(message.id);
    clearTimeout(task.timer);
    if (message.error) task.reject(new Error(t("宿主未完成请求，稍后自动重试。", "Host did not complete the request; will retry later.")));
    else task.resolve(message.result);
    return;
  }
  if (message.method === "ui/notifications/tool-result") {
    try {
      applyPayload(message.params);
      clearErrorBanner();
    } catch (error) {
      showErrorBanner(error?.message || String(error));
    }
  } else if (message.method === "ui/notifications/host-context-changed") {
    applyHostContext(message.params ?? {});
  } else if (message.method === "ui/notifications/tool-cancelled") {
    toast(t("读取已取消，稍后自动重试。", "Read cancelled; will retry later."));
  } else if (message.id !== undefined) {
    if (message.method === "ping") send({ id: message.id, result: {} });
    else if (message.method === "ui/resource-teardown") {
      send({ id: message.id, result: {} });
      dispose();
    } else send({ id: message.id, error: { code: -32601, message: "Method not supported" } });
  }
}

function request(method, params, timeoutMs = 15000) {
  if (closed || pending.size >= 8) {
    return Promise.reject(new Error(t("页面不可用，请重新打开插件。", "Page unavailable; please reopen the plugin.")));
  }
  const id = `token-usage-${++sequence}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(t("宿主未响应，稍后自动重试。", "Host did not respond; will retry later.")));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try {
      send({ id, method, params });
    } catch {
      clearTimeout(timer);
      pending.delete(id);
      reject(new Error(t("无法连接宿主，请重新打开插件。", "Cannot connect to host; please reopen the plugin.")));
    }
  });
}

function pageHidden() {
  return typeof document.visibilityState === "string" && document.visibilityState !== "visible";
}

function scheduleFirstRefresh() {
  const kick = () =>
    setTimeout(() => {
      if (!closed) void refresh(false);
    }, 900);
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(kick, { timeout: 2000 });
  else kick();
}

async function refresh(manual) {
  if (closed) return;
  if (previewMode) {
    if (payload && manual) {
      renderAll();
      toast(t("已刷新", "Refreshed"));
    }
    return;
  }
  if (!ready || busy) return;
  if (!manual && pageHidden()) return;
  busy = true;
  if (manual) {
    els.refreshBtn.disabled = true;
    els.refreshBtn.classList.add("spinning");
  }
  try {
    const result = await request(
      "tools/call",
      {
        name: "token_usage_overview",
        arguments: manual ? { force: true } : {},
      },
      60000,
    );
    if (closed) return;
    applyPayload(result);
    clearErrorBanner();
    if (manual) toast(t("已刷新", "Refreshed"));
  } catch (error) {
    if (closed) return;
    if (manual) toast(t(`刷新失败：${error?.message || error}`, `Refresh failed: ${error?.message || error}`));
    else if (!payload) showErrorBanner(error?.message || String(error));
  } finally {
    busy = false;
    if (manual) {
      els.refreshBtn.disabled = false;
      els.refreshBtn.classList.remove("spinning");
    }
  }
}

function closePeriodPicker() {
  if (els.periodPicker.hidden) return;
  els.periodPicker.hidden = true;
  els.periodInput.setAttribute("aria-expanded", "false");
  periodPickerYear = null;
}

function positionPeriodPicker() {
  if (els.periodPicker.hidden) return;
  const rect = els.periodWrap.getBoundingClientRect();
  const width = els.periodPicker.offsetWidth || 276;
  const height = els.periodPicker.offsetHeight || 210;
  const maxLeft = Math.max(8, window.innerWidth - width - 8);
  const left = Math.min(Math.max(8, rect.left), maxLeft);
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
  els.periodPicker.style.left = `${Math.round(left)}px`;
  els.periodPicker.style.top = `${Math.round(top)}px`;
}

function renderPeriodPicker() {
  const gran = state.gran;
  const year = Number(periodPickerYear) || new Date().getFullYear();
  let title = "";
  let cells = "";
  if (gran === "year") {
    title = `${year} - ${year + 11}`;
    for (let i = 0; i < 12; i += 1) {
      const y = year + i;
      const active = String(y) === state.yearPeriod;
      cells += `<button type="button" class="picker-cell${active ? " active" : ""}" data-picker-year="${y}" role="option" aria-selected="${active}">${y}</button>`;
    }
  } else {
    title = yearLabel(year);
    for (let month = 1; month <= 12; month += 1) {
      const active = state.monthPeriod === `${year}-${pad2(month)}`;
      cells += `<button type="button" class="picker-cell${active ? " active" : ""}" data-picker-month="${month}" role="option" aria-selected="${active}">${monthLabel(month)}</button>`;
    }
  }
  els.periodPicker.innerHTML =
    `<div class="picker-head"><button type="button" class="picker-nav" data-picker-nav="-1" aria-label="${t("上一页", "Previous")}">‹</button>` +
    `<span class="picker-title">${escapeHtml(title)}</span>` +
    `<button type="button" class="picker-nav" data-picker-nav="1" aria-label="${t("下一页", "Next")}">›</button></div>` +
    `<div class="picker-grid" role="listbox" aria-label="${gran === "year" ? t("选择年份", "Select year") : t("选择月份", "Select month")}">${cells}</div>`;
}

function openPeriodPicker() {
  if (!payload) return;
  if (!els.periodPicker.hidden) {
    closePeriodPicker();
    return;
  }
  const selectedYear = Number((state.gran === "year" ? state.yearPeriod : state.monthPeriod).slice(0, 4)) || new Date().getFullYear();
  periodPickerYear = state.gran === "year" ? Math.floor((selectedYear - 2000) / 12) * 12 + 2000 : selectedYear;
  els.periodPicker.hidden = false;
  renderPeriodPicker();
  positionPeriodPicker();
  els.periodInput.setAttribute("aria-expanded", "true");
  const focusTarget = els.periodPicker.querySelector(".picker-cell.active") || els.periodPicker.querySelector(".picker-cell");
  focusTarget?.focus?.({ preventScroll: true });
}

function selectMonthFromPicker(month) {
  const year = Number(periodPickerYear) || new Date().getFullYear();
  state.monthPeriod = `${year}-${pad2(month)}`;
  state.yearPeriod = String(year);
  // 选中历史月份则固定（保持整自然月）；重新选中当前月恢复自动跟随与 4 周滚动。
  state.monthPinned = state.monthPeriod !== currentLocalMonthKey();
  state.yearPinned = state.yearPeriod !== currentLocalYear();
  closePeriodPicker();
  renderAll();
}

function selectYearFromPicker(year) {
  const value = String(year);
  state.yearPeriod = value;
  state.yearPinned = value !== currentLocalYear();
  if (state.monthPeriod.slice(0, 4) !== value) state.monthPeriod = `${value}-12`;
  state.monthPinned = state.monthPeriod !== currentLocalMonthKey();
  closePeriodPicker();
  renderAll();
}

function onDocumentPointerDown(event) {
  if (els.periodPicker.hidden) return;
  if (els.periodWrap.contains(event.target)) return;
  closePeriodPicker();
}

function onDocumentKeyDown(event) {
  if (event.key === "Escape" && !els.periodPicker.hidden) closePeriodPicker();
}

function switchTab(tab) {
  if (state.tab === tab || !["usage", "monthly"].includes(tab)) return;
  closePeriodPicker();
  state.tab = tab;
  if (tab === "monthly") {
    state.gran = "year";
    state.yearPeriod = state.monthPeriod.slice(0, 4) || state.yearPeriod;
  } else {
    state.gran = "month";
  }
  renderAll();
}

function setGran(gran) {
  if (!["year", "month"].includes(gran)) return;
  closePeriodPicker();
  state.gran = gran;
  renderAll();
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function buildCSV(rows, columns) {
  const lines = [columns.map((col) => csvCell(col.label)).join(",")];
  for (const row of rows) lines.push(columns.map((col) => csvCell(col.value(row))).join(","));
  return lines.join("\r\n");
}

function monthlySeriesForRows(rows, gran, period) {
  if (gran === "year") return buildMonthSeries(rows, period).filter((item) => item.agg.turns > 0 || item.agg.tokens > 0);
  const monthNumber = Number(period.slice(5, 7));
  return [{ key: period, label: monthLabel(monthNumber), fullLabel: period, agg: sumRows(rows) }];
}

function openExportDialog(csv, filename) {
  pendingCSV = { csv, filename };
  els.exportText.value = csv;
  if (typeof els.exportDialog.showModal === "function") {
    if (!els.exportDialog.open) els.exportDialog.showModal();
  } else {
    downloadPendingCSV();
  }
}

function downloadPendingCSV() {
  if (!pendingCSV) return;
  const { csv, filename } = pendingCSV;
  try {
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(t(`已开始下载 ${filename}`, `Downloading ${filename}`));
  } catch {
    toast(t("当前环境无法直接下载，请使用「复制 CSV」", "Direct download is unavailable here; use \"Copy CSV\" instead"));
  }
}

function exportCSV() {
  if (!payload) return;
  if (state.tab === "monthly") {
    const period = state.gran === "year" ? state.yearPeriod : state.monthPeriod;
    const rows = rowsFor(state.gran, period);
    if (!rows.length) {
      toast(t("当前筛选暂无可导出数据", "No data to export with the current filters"));
      return;
    }
    const series = monthlySeriesForRows(rows, state.gran, period);
    const total = sumRows(rows);
    const csv = buildCSV(series, [
      { label: t("月份", "Month"), value: (item) => item.fullLabel },
      { label: t("请求次数", "Requests"), value: (item) => item.agg.requests },
      { label: t("命中缓存Token", "Cached input tokens"), value: (item) => item.agg.cached },
      { label: t("未命中缓存Token", "Uncached input tokens"), value: (item) => item.agg.uncached },
      { label: t("输出Token", "Output tokens"), value: (item) => item.agg.output },
      { label: t("总Token", "Total tokens"), value: (item) => item.agg.tokens },
      { label: t("占比", "Share"), value: (item) => `${total.tokens > 0 ? ((item.agg.tokens / total.tokens) * 100).toFixed(1) : "0.0"}%` },
    ]);
    openExportDialog(csv, `qoder-token-usage-monthly-${period}.csv`);
    return;
  }

  const period = currentPeriod();
  const rows = rowsFor(state.gran, period);
  if (!rows.length) {
    toast(t("当前筛选暂无可导出数据", "No data to export with the current filters"));
    return;
  }
  const sorted = [...rows].sort((a, b) => b.d.localeCompare(a.d) || b.t - a.t || b.r - a.r);
  const csv = buildCSV(sorted, [
    { label: t("日期", "Date"), value: (row) => row.d },
    { label: t("模型", "Model"), value: (row) => payload.models[row.m] || t("未知模型", "Unknown model") },
    { label: t("会话", "Session"), value: (row) => payload.sessions[row.s]?.title || t(`会话 ${String(payload.sessions[row.s]?.id || "").slice(0, 8)}`, `Session ${String(payload.sessions[row.s]?.id || "").slice(0, 8)}`) },
    { label: t("项目", "Project"), value: (row) => payload.projects[row.p] || t("本地项目", "Local project") },
    { label: t("协作组", "Collaboration"), value: (row) => payload.sessions[row.s]?.teamName || "" },
    { label: t("请求次数", "Requests"), value: (row) => row.r },
    { label: t("轮次", "Turns"), value: (row) => row.n },
    { label: t("输入（命中缓存）Token", "Input (cache hit) tokens"), value: (row) => row.ca },
    { label: t("输入（未命中缓存）Token", "Input (cache miss) tokens"), value: (row) => row.u },
    { label: t("输出Token", "Output tokens"), value: (row) => row.o },
    { label: t("总Token", "Total tokens"), value: (row) => row.t },
  ]);
  openExportDialog(csv, `qoder-token-usage-${period}.csv`);
}

async function copyExportText() {
  const text = els.exportText.value;
  try {
    await navigator.clipboard.writeText(text);
    toast(t("已复制 CSV", "CSV copied"));
  } catch {
    els.exportText.focus();
    els.exportText.select();
    try {
      const ok = document.execCommand("copy");
      toast(ok ? t("已复制 CSV", "CSV copied") : t("复制失败，请手动复制", "Copy failed; please copy manually"));
    } catch {
      toast(t("复制失败，请手动复制", "Copy failed; please copy manually"));
    }
  }
}

function dispose() {
  if (closed) return;
  closed = true;
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  clearTimeout(resizeTimer);
  clearTimeout(toastTimer);
  for (const task of pending.values()) {
    clearTimeout(task.timer);
    task.reject(new Error(t("页面已关闭。", "Page closed.")));
  }
  pending.clear();
  window.removeEventListener("message", receive);
  window.removeEventListener("pagehide", dispose);
  window.removeEventListener("resize", onResize);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  document.removeEventListener("keydown", onDocumentKeyDown);
}

function onResize() {
  closePeriodPicker();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (closed || !payload) return;
    const width = window.innerWidth;
    if (width === lastLayoutWidth) return;
    lastLayoutWidth = width;
    try {
      renderAll();
    } catch (error) {
      showErrorBanner(t(`界面重绘失败：${error?.message || error}`, `UI redraw failed: ${error?.message || error}`));
    }
  }, 160);
}

function bindEvents() {
  document.querySelectorAll(".tab[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  els.granSeg.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-gran]");
    if (btn) setGran(btn.dataset.gran);
  });
  els.viewSeg.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-view]");
    if (!btn) return;
    state.view = btn.dataset.view === "list" ? "list" : "chart";
    renderAll();
  });
  els.metricTabs.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-metric]");
    if (!btn) return;
    state.metric = btn.dataset.metric;
    renderAll();
  });
  els.usageModeTabs.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-usage-mode]");
    if (!btn) return;
    state.usageMode = btn.dataset.usageMode === "model" ? "model" : "total";
    renderAll();
  });
  els.usageModelSelect.addEventListener("change", () => {
    state.usageModel = els.usageModelSelect.value || "all";
    renderUsageSection();
  });
  els.requestsModeTabs.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-request-mode]");
    if (!btn) return;
    state.requestMode = btn.dataset.requestMode === "model" ? "model" : "total";
    renderAll();
  });
  els.requestsModelSelect.addEventListener("change", () => {
    state.requestModel = els.requestsModelSelect.value || "all";
    renderRequestsSection();
  });
  els.kindSelect.addEventListener("change", () => {
    state.kind = els.kindSelect.value === "batch" ? "batch" : "all";
    renderAll();
  });
  els.modelSelect.addEventListener("change", () => {
    state.model = els.modelSelect.value || "all";
    renderAll();
  });
  els.sessionCostSelect.addEventListener("change", () => {
    state.sessionCostSession = els.sessionCostSelect.value || "all";
    renderSessionCostSection();
  });
  els.sessionCostBody.addEventListener("click", (event) => {
    const row = event.target?.closest?.("tr[data-session-cost-toggle]");
    if (!row) return;
    toggleSessionCost(row.dataset.sessionCostToggle);
  });
  els.sessionCostBody.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target?.closest?.("tr[data-session-cost-toggle]");
    if (!row) return;
    event.preventDefault();
    toggleSessionCost(row.dataset.sessionCostToggle);
  });
  els.periodInput.addEventListener("click", openPeriodPicker);
  els.periodInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPeriodPicker();
    } else if (event.key === "Escape") {
      closePeriodPicker();
    }
  });
  els.periodBtn.addEventListener("click", openPeriodPicker);
  els.periodPicker.addEventListener("click", (event) => {
    const nav = event.target.closest("button[data-picker-nav]");
    if (nav) {
      const step = state.gran === "year" ? 12 : 1;
      periodPickerYear = (Number(periodPickerYear) || new Date().getFullYear()) + step * Number(nav.dataset.pickerNav);
      renderPeriodPicker();
      positionPeriodPicker();
      const nextFocus = els.periodPicker.querySelector(".picker-cell.active") || els.periodPicker.querySelector(".picker-nav");
      nextFocus?.focus?.({ preventScroll: true });
      return;
    }
    const monthBtn = event.target.closest("button[data-picker-month]");
    if (monthBtn) {
      selectMonthFromPicker(Number(monthBtn.dataset.pickerMonth));
      return;
    }
    const yearBtn = event.target.closest("button[data-picker-year]");
    if (yearBtn) selectYearFromPicker(Number(yearBtn.dataset.pickerYear));
  });
  document.addEventListener("pointerdown", onDocumentPointerDown);
  document.addEventListener("keydown", onDocumentKeyDown);
  els.exportBtn.addEventListener("click", exportCSV);
  els.refreshBtn.addEventListener("click", () => void refresh(true));
  els.dialogClose.addEventListener("click", () => els.exportDialog.close());
  els.dialogCloseX.addEventListener("click", () => els.exportDialog.close());
  els.dialogCopy.addEventListener("click", () => void copyExportText());
  els.dialogDownload.addEventListener("click", downloadPendingCSV);
  els.exportDialog.addEventListener("click", (event) => {
    if (event.target === els.exportDialog) els.exportDialog.close();
  });
  window.addEventListener("resize", onResize);
}

window.addEventListener("message", receive);
window.addEventListener("pagehide", dispose);
localizeStatic();
bindEvents();

if (previewMode) {
  const preview = window.__USAGE_PREVIEW__;
  applyHostContext(preview.hostContext || {});
  applyPayload({ structuredContent: preview.data });
  window.__USAGE_READY__ = true;
} else if (window.parent === window) {
  els.updatedAt.textContent = "";
  showErrorBanner(t("请在 Qoder 中打开此插件；直接打开 HTML 无法连接宿主。", "Open this plugin inside Qoder; opening the HTML directly cannot connect to the host."));
} else {
  els.updatedAt.textContent = t("正在读取本地数据…", "Reading local data…");
  request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "qoder-token-usage", version: "0.14.0" },
    appCapabilities: { availableDisplayModes: ["fullscreen"] },
  })
    .then((result) => {
      if (closed) return;
      if (result?.protocolVersion !== "2026-01-26") {
        throw new Error(t("宿主协议版本不匹配，请更新客户端。", "Host protocol version mismatch; please update the client."));
      }
      ready = Boolean(result.hostCapabilities?.serverTools);
      applyHostContext(result.hostContext ?? {});
      send({ method: "ui/notifications/initialized", params: {} });
      if (!ready) {
        showErrorBanner(t("当前宿主不支持页面工具调用，无法自动读取用量数据。", "This host does not support page tool calls; cannot read usage data automatically."));
        return;
      }
      scheduleFirstRefresh();
      pollTimer = setInterval(() => {
        void refresh(false);
      }, REFRESH_MS);
    })
    .catch((error) => {
      if (!closed) {
        els.updatedAt.textContent = "";
        showErrorBanner(t(`连接失败：${error?.message || error}`, `Connection failed: ${error?.message || error}`));
      }
    });
}
