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
  kind: "all",
  model: "all",
  view: "chart",
  metric: "total",
  usageMode: "total",
  usageModel: "all",
  requestMode: "total",
  requestModel: "all",
};
let periodPickerYear = null;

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

function todayMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function todayYear() {
  return String(new Date().getFullYear());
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
  el.innerHTML = `<strong>无法读取用量数据</strong>${escapeHtml(message)}`;
}

function clearErrorBanner() {
  const el = document.getElementById("load-error");
  if (el) el.remove();
}

function firstText(result) {
  return typeof result?.content?.[0]?.text === "string" ? result.content[0].text : "";
}

function emptyHTML(extraClass = "") {
  return `<div class="empty ${extraClass}">${EMPTY_ICON}<span>暂无数据</span></div>`;
}

function emptyAgg() {
  return { turns: 0, requests: 0, credits: 0, tokens: 0, cached: 0, uncached: 0, output: 0 };
}

function addRow(agg, row) {
  agg.turns += row.n;
  agg.requests += row.r;
  agg.credits += row.c;
  agg.tokens += row.t;
  agg.cached += row.ca;
  agg.uncached += row.u;
  agg.output += row.o;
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
  return state.gran === "year" ? `${state.yearPeriod} 年` : state.monthPeriod;
}

function filterRows(gran, period, predicate) {
  if (!payload || state.kind === "batch") return [];
  return (payload.rows || []).filter(
    (row) =>
      row.d.startsWith(period) &&
      (state.model === "all" || (payload.models[row.m] || "") === state.model) &&
      predicate(row),
  );
}

function rowsFor(gran, period) {
  return filterRows(gran, period, (row) => row.t > 0);
}

function requestRowsFor(gran, period) {
  return filterRows(gran, period, (row) => row.r > 0);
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
    out.push({ key, label: `${month}月`, fullLabel: key, agg: map.get(key) || emptyAgg() });
  }
  return out;
}

function groupRows(rows, kind) {
  const map = new Map();
  for (const row of rows) {
    let key;
    let label;
    let sub = "";
    if (kind === "model") {
      key = row.m;
      label = payload.models[row.m] || "未知模型";
    } else if (kind === "session") {
      const session = payload.sessions[row.s] || {};
      key = row.s;
      label = session.title || `会话 ${String(session.id || "").slice(0, 8)}`;
      sub = session.project || "";
    } else {
      key = row.p;
      label = payload.projects[row.p] || "本地项目";
    }
    let item = map.get(key);
    if (!item) {
      item = { key, label, sub, agg: emptyAgg(), sessions: new Set(), models: new Set() };
      map.set(key, item);
    }
    addRow(item.agg, row);
    item.sessions.add(row.s);
    item.models.add(row.m);
  }
  const list = [...map.values()];
  for (const item of list) {
    const modelNames = [...item.models].map((idx) => payload.models[idx] || "未知模型");
    if (kind === "model") item.sub = `${item.sessions.size} 个会话 · ${fmtInt(item.agg.turns)} 轮`;
    else if (kind === "session") item.sub = `${item.sub}${item.sub ? " · " : ""}${modelNames.join(" / ")}`;
    else item.sub = `${item.sessions.size} 个会话 · ${modelNames.length} 个模型`;
  }
  list.sort((a, b) => b.agg.tokens - a.agg.tokens || b.agg.requests - a.agg.requests || a.label.localeCompare(b.label));
  return list;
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
    emptyEl.innerHTML = `${EMPTY_ICON}<span>${escapeHtml(message || "暂无数据")}</span>`;
    emptyEl.hidden = false;
  }
}

function clearEmpty(emptyEl) {
  if (!emptyEl) return;
  emptyEl.hidden = true;
  emptyEl.innerHTML = "";
}

function renderSummary() {
  const t = payload.totals;
  els.totalCredits.textContent = fmtCompactCredits(t.credits);
  els.leftTotalTokens.textContent = fmtCompactTokens(t.tokens);
  els.totalTokens.textContent = fmtInt(t.tokens);
  const retentionMonths = Number(payload.retention?.months) || 24;
  els.noteRetention.textContent = `本插件只记录最近${retentionMonths}个月的数据，超出期限数据自动滚动清除。`;
  els.valRtCached.textContent = fmtInt(t.realtime?.inputCached);
  els.valRtUncached.textContent = fmtInt(t.realtime?.inputUncached);
  els.valRtOutput.textContent = fmtInt(t.realtime?.output);
  els.valBatchCached.textContent = fmtInt(t.batch?.inputCached);
  els.valBatchUncached.textContent = fmtInt(t.batch?.inputUncached);
  els.valBatchOutput.textContent = fmtInt(t.batch?.output);
  els.valRtHit.textContent = fmtHitRate(t.realtime?.inputCached, t.realtime?.inputUncached);
  els.valBatchHit.textContent = fmtHitRate(t.batch?.inputCached, t.batch?.inputUncached);
  els.valExternal.textContent = fmtInt(t.externalCalls);
  const updated = fmtDateTime(payload.generatedAt);
  els.updatedAt.textContent = updated ? `更新于 ${updated}` : "";
  els.updatedAt.title =
    `自动刷新：每5分钟检查一次，有任务进行或数据有更新时刷新，无任务进行不刷新 · ` +
    `${fmtInt(t.sessions)} 个会话 · ${fmtInt(t.models)} 个模型 · ${fmtInt(t.turns)} 轮 / ${fmtInt(t.requests)} 次请求 · 仅保留最近 ${retentionMonths} 个月`;
  els.totalTokens.title = "已完成轮次取 Qoder 数据库真实总量；进行中轮次为本地估算并校准";
  els.leftTotalTokens.title = `本地 Token 消耗精确值：${fmtInt(t.tokens)}（${els.totalTokens.title}）`;
  els.valRtCached.title = "本地估算：后续请求重复使用的上下文";
  els.valRtUncached.title = "本地估算：每次请求新增的上下文";
  els.valRtOutput.title = "本地估算：模型生成的可见输出";
  const hitTitle = "输入缓存命中率 = 命中缓存 Token ÷（命中缓存 Token + 未命中缓存 Token）";
  els.valRtHit.title = hitTitle;
  els.valBatchHit.title = hitTitle;
  els.valExternal.title = "模型本身不具备的能力调用其他插件或服务的次数（MCP、插件、联网搜索、抓取、生成服务等）";
  els.totalCredits.title = `Qoder 实扣 Credits 累计精确值：${fmtCredits(t.credits)}（仅作计数，不换算成货币）`;
  fitValueText(els.totalCredits);
  fitValueText(els.leftTotalTokens);
}

function populateModels() {
  const names = Array.isArray(payload.models) ? payload.models : [];
  const current = state.model;
  els.modelSelect.innerHTML =
    `<option value="all">请选择模型</option>` +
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
  els.periodInput.value = expected;
  const periodLabelText = gran === "year" ? "选择年份" : "选择月份";
  els.periodInput.setAttribute("aria-label", periodLabelText);
  els.periodInput.title = `点击${periodLabelText}`;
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
      `Token 消耗：${escapeHtml(fmtInt(item.agg.tokens))}<br>` +
      `请求次数：${escapeHtml(fmtInt(item.agg.requests))}<br>` +
      `轮次：${escapeHtml(fmtInt(item.agg.turns))}`;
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
      const aria = `${item.fullLabel} Token 消耗 ${fmtInt(value)}，请求 ${fmtInt(item.agg.requests)} 次`;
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
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escapeHtml(options.ariaLabel || "Token 消耗柱状图")}">` +
    parts.join("") +
    `</svg>`;
  bindChartTooltip(container.querySelector("svg"), series);
}

function hbarsHTML(items, maxItems = 10) {
  const shown = items.slice(0, maxItems);
  const max = Math.max(...shown.map((item) => item.agg.tokens), 1e-9);
  const rows = shown
    .map((item) => {
      const pct = Math.max(0.6, (item.agg.tokens / max) * 100);
      const title = `${item.label} · ${fmtInt(item.agg.tokens)} Token · ${fmtInt(item.agg.requests)} 次请求`;
      return (
        `<div class="hbar-row" title="${escapeHtml(title)}">` +
        `<div class="hbar-label">${escapeHtml(item.label)}<span class="hbar-sub">${escapeHtml(item.sub || "")}</span></div>` +
        `<div class="hbar-track"><div class="hbar-fill" style="width:${pct.toFixed(2)}%"></div></div>` +
        `<div class="hbar-val">${escapeHtml(fmtInt(item.agg.tokens))}</div>` +
        `</div>`
      );
    })
    .join("");
  const note =
    items.length > maxItems
      ? `<div class="hbar-note">仅显示前 ${maxItems} 项，共 ${items.length} 项；切换「列表」查看全部。</div>`
      : "";
  return `<div class="hbars">${rows}</div>${note}`;
}

function dimensionTableHTML(items, total, labelHeader) {
  const headers = [
    { label: labelHeader },
    { label: "请求次数", num: true },
    { label: "命中缓存 Token", num: true },
    { label: "未命中缓存 Token", num: true },
    { label: "输出 Token", num: true },
    { label: "总 Token", num: true },
  ];
  const rowsHtml = items
    .map(
      (item) =>
        `<tr>${nameCell(item.label, item.sub)}` +
        `<td class="num">${fmtInt(item.agg.requests)}</td>` +
        `<td class="num">${fmtInt(item.agg.cached)}</td>` +
        `<td class="num">${fmtInt(item.agg.uncached)}</td>` +
        `<td class="num">${fmtInt(item.agg.output)}</td>` +
        `<td class="num">${fmtInt(item.agg.tokens)}</td></tr>`,
    )
    .join("");
  const totalHtml =
    `<td>合计</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>`;
  const footLeft = `统计周期：${periodLabel()} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`;
  const footRight = "Token 与缓存拆分为本地估算 · 不换算成货币";
  return tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function trendListTableHTML(series, total) {
  const active = series.filter((item) => item.agg.turns > 0 || item.agg.tokens > 0);
  if (!active.length) return emptyHTML();
  const labelHeader = state.gran === "year" ? "月份" : "日期";
  const headers = [
    { label: labelHeader },
    { label: "请求次数", num: true },
    { label: "命中缓存 Token", num: true },
    { label: "未命中缓存 Token", num: true },
    { label: "输出 Token", num: true },
    { label: "总 Token", num: true },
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
    `<td>合计</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>`;
  const footLeft = `统计周期：${periodLabel()} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`;
  const footRight = "Token 与缓存拆分为本地估算 · 不换算成货币";
  return tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function renderUsageView() {
  const gran = state.gran;
  const period = currentPeriod();
  const rows = rowsFor(gran, period);
  const metric = state.metric;
  const metricName = { total: "总体 Token 消耗", model: "模型 Token 消耗", session: "会话 Token 消耗", project: "项目 Token 消耗" }[metric];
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
        ariaLabel: `${periodLabel()} Token 消耗趋势`,
      });
    } else {
      els.billBody.innerHTML = trendListTableHTML(series, total);
    }
    return;
  }

  const kind = metric;
  const items = groupRows(rows, kind);
  if (state.view === "chart") {
    els.billBody.innerHTML = `<div class="chart-wrap">${hbarsHTML(items, 10)}</div>`;
    return;
  }
  const labelHeader = { model: "模型", session: "会话", project: "项目" }[kind];
  els.billBody.innerHTML = dimensionTableHTML(items, total, labelHeader);
}

const USAGE_TOTAL_COLOR = "#58aaa6";
const USAGE_MODEL_COLORS = ["#9fd67a", "#8e82d8", "#f0b46a", "#67b6e6", "#e58fb0", "#7fcfc9"];
const USAGE_OTHER_COLOR = "#b8b8b8";
const USAGE_OTHER_NAME = "其他";

function usageModelColor(name, index) {
  if (name === USAGE_OTHER_NAME) return USAGE_OTHER_COLOR;
  return USAGE_MODEL_COLORS[index % USAGE_MODEL_COLORS.length];
}

function buildUsageChartData(rows, gran, period, metric = "tokens") {
  const field = metric === "requests" ? "r" : "t";
  const skeleton = gran === "year" ? buildYearDaySeries(period) : buildDaySeries(rows, period);
  const byKey = new Map();
  const modelTotals = new Map();
  const colorTotals = new Map();
  for (const row of rows) {
    const key = row.d;
    const name = payload.models[row.m] || "未知模型";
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

function usageLineLabel(metric, mode, selectedModel) {
  if (mode === "model") return selectedModel;
  return metric === "requests" ? "请求次数" : "Token 总消耗";
}

function buildUsageLegendHTML(data, mode, selectedModel) {
  const item = (label, color, type) =>
    `<span class="usage-legend-item" style="--legend-color:${color}" title="${escapeHtml(label)}"><span class="usage-legend-${type}"></span><span class="usage-legend-text">${escapeHtml(label)}</span></span>`;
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
          const color = data.colorMap.get(name) || USAGE_MODEL_COLORS[0];
          return (
            `<div class="tip-row"><span class="tip-swatch" style="background:${color}"></span>` +
            `<span class="tip-label" title="${escapeHtml(name)}">${escapeHtml(name)}</span>` +
            `<span class="tip-val">${escapeHtml(fmtInt(point.models.get(name) || 0))}</span></div>`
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
        const h = (value / niceMax) * plotH;
        const y = stackY - h;
        const color = data.colorMap.get(name) || USAGE_MODEL_COLORS[0];
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${color}" opacity="0.74" pointer-events="none"/>`,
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
    const maxLabels = Math.max(2, Math.floor(plotW / 66));
    const step = Math.max(1, Math.ceil(count / maxLabels));
    const labelIndexes = [];
    for (let i = 0; i < count; i += step) labelIndexes.push(i);
    const lastIndex = count - 1;
    if (!labelIndexes.includes(lastIndex)) {
      if (labelIndexes.length && lastIndex - labelIndexes[labelIndexes.length - 1] < step * 0.55) {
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
        ? `${selectedModel} 请求次数`
        : `${selectedModel} Token 消耗`
      : metric === "requests"
        ? "请求次数"
        : "Token 总消耗";
  const unit = metric === "requests" ? "次" : "Tokens";
  const ariaLabel = `${trendName}趋势图，合计 ${fmtInt(totalValue)} ${unit}`;
  container.innerHTML =
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">` +
    parts.join("") +
    `</svg>`;
  bindUsageTooltip(container.querySelector("svg"), data, mode, selectedModel, centerX, metric);
}

function renderUsageSection() {
  const rows = rowsFor(state.gran, currentPeriod());
  const total = sumRows(rows);
  const hasData = rows.length > 0 && total.tokens > 0;
  const data = hasData ? buildUsageChartData(rows, state.gran, currentPeriod(), "tokens") : null;
  const modelNames = data ? data.allModels : [];
  if (!modelNames.includes(state.usageModel)) state.usageModel = modelNames[0] || "all";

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

  if (!hasData || !data) {
    els.usageMetricLabel.textContent = state.usageMode === "model" ? "单模型 Token 消耗" : "Token 总消耗";
    els.usageMetricValue.textContent = "0";
    els.usageBody.innerHTML = emptyHTML("usage-empty");
    return;
  }

  if (state.usageMode === "model") {
    els.usageMetricLabel.textContent = "单模型 Token 消耗";
    els.usageMetricValue.textContent = fmtInt(data.modelTotals.get(state.usageModel) || 0);
  } else {
    els.usageMetricLabel.textContent = "Token 总消耗";
    els.usageMetricValue.textContent = fmtInt(total.tokens);
  }
  hideChartTip();
  els.usageBody.innerHTML =
    `<div class="usage-legend">${buildUsageLegendHTML(data, state.usageMode, state.usageModel)}</div>` +
    `<div class="usage-chart-wrap" id="usage-chart"></div>` +
    `<div class="usage-foot"><span>统计周期：${escapeHtml(periodLabel())}</span><span>Token 与缓存拆分为本地估算 · 不换算成货币</span></div>`;
  drawUsageChart(els.usageBody.querySelector("#usage-chart"), data, state.usageMode, state.usageModel, "tokens");
}

function renderRequestsSection() {
  const rows = requestRowsFor(state.gran, currentPeriod());
  const total = sumRows(rows);
  const hasData = rows.length > 0 && total.requests > 0;
  const data = hasData ? buildUsageChartData(rows, state.gran, currentPeriod(), "requests") : null;
  const modelNames = data ? data.allModels : [];
  if (!modelNames.includes(state.requestModel)) state.requestModel = modelNames[0] || "all";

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
  els.requestsMetricUnit.textContent = "次";

  if (!hasData || !data) {
    els.requestsMetricLabel.textContent = state.requestMode === "model" ? "单模型请求次数" : "请求次数";
    els.requestsMetricValue.textContent = "0";
    els.requestsBody.innerHTML = emptyHTML("usage-empty");
    return;
  }

  if (state.requestMode === "model") {
    els.requestsMetricLabel.textContent = "单模型请求次数";
    els.requestsMetricValue.textContent = fmtInt(data.modelTotals.get(state.requestModel) || 0);
  } else {
    els.requestsMetricLabel.textContent = "请求次数";
    els.requestsMetricValue.textContent = fmtInt(total.requests);
  }
  hideChartTip();
  els.requestsBody.innerHTML =
    `<div class="usage-legend">${buildUsageLegendHTML(data, state.requestMode, state.requestModel)}</div>` +
    `<div class="usage-chart-wrap" id="requests-chart"></div>` +
    `<div class="usage-foot"><span>统计周期：${escapeHtml(periodLabel())}</span><span>按模型请求次数统计 · 与用量统计同一筛选条件</span></div>`;
  drawUsageChart(els.requestsBody.querySelector("#requests-chart"), data, state.requestMode, state.requestModel, "requests");
}

function renderMonthlyView() {
  const gran = state.gran;
  const year = state.yearPeriod;
  const period = gran === "year" ? year : state.monthPeriod;
  const rows = rowsFor(gran, period);
  const total = sumRows(rows);
  els.monthlySummaryLabel.textContent = gran === "year" ? "年度 Token 消耗" : "月度 Token 消耗";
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
    series = [{ key: state.monthPeriod, label: `${monthNumber}月`, fullLabel: state.monthPeriod, agg: total }];
  }

  if (state.view === "chart") {
    els.monthlyBody.innerHTML = `<div class="chart-wrap" id="monthly-chart"></div>`;
    drawTrendChart(els.monthlyBody.querySelector("#monthly-chart"), series, {
      granularity: "month",
      ariaLabel: `${gran === "year" ? year : period} 月度 Token 消耗`,
    });
    return;
  }

  const active = series.filter((item) => item.agg.turns > 0 || item.agg.tokens > 0);
  const headers = [
    { label: "月份" },
    { label: "请求次数", num: true },
    { label: "命中缓存 Token", num: true },
    { label: "未命中缓存 Token", num: true },
    { label: "输出 Token", num: true },
    { label: "总 Token", num: true },
    { label: "占比", num: true },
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
    `<td>合计</td>` +
    `<td class="num">${fmtInt(total.requests)}</td>` +
    `<td class="num">${fmtInt(total.cached)}</td>` +
    `<td class="num">${fmtInt(total.uncached)}</td>` +
    `<td class="num">${fmtInt(total.output)}</td>` +
    `<td class="num">${fmtInt(total.tokens)}</td>` +
    `<td class="num">100.0%</td>`;
  const footLeft = `统计范围：${gran === "year" ? `${year} 年` : state.monthPeriod} · 共 ${fmtInt(total.turns)} 轮 / ${fmtInt(total.requests)} 次请求`;
  const footRight = "Token 与缓存拆分为本地估算 · 不换算成货币";
  els.monthlyBody.innerHTML = tableHTML(headers, rowsHtml, totalHtml, footLeft, footRight);
}

function renderAll() {
  if (!payload) return;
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
  hideChartTip();
}

function applyPayload(result) {
  if (result?.isError) throw new Error(firstText(result) || "服务器返回错误。");
  const data = result?.structuredContent;
  if (!data || typeof data !== "object" || !data.totals || !Array.isArray(data.rows) || !Array.isArray(data.models)) {
    throw new Error("用量数据无效。");
  }
  const changed = !payload || payload.generatedAt !== data.generatedAt;
  payload = data;
  if (!state.monthPeriod) {
    state.monthPeriod = typeof data.today?.month === "string" && /^\d{4}-\d{2}$/.test(data.today.month) ? data.today.month : todayMonth();
    state.yearPeriod = state.monthPeriod.slice(0, 4) || todayYear();
  }
  if (changed) {
    populateModels();
    renderAll();
  }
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
    if (message.error) task.reject(new Error("宿主未完成请求，稍后自动重试。"));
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
    toast("读取已取消，稍后自动重试。");
  } else if (message.id !== undefined) {
    if (message.method === "ping") send({ id: message.id, result: {} });
    else if (message.method === "ui/resource-teardown") {
      send({ id: message.id, result: {} });
      dispose();
    } else send({ id: message.id, error: { code: -32601, message: "Method not supported" } });
  }
}

function request(method, params) {
  if (closed || pending.size >= 8) {
    return Promise.reject(new Error("页面不可用，请重新打开插件。"));
  }
  const id = `token-usage-${++sequence}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("宿主未响应，稍后自动重试。"));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    try {
      send({ id, method, params });
    } catch {
      clearTimeout(timer);
      pending.delete(id);
      reject(new Error("无法连接宿主，请重新打开插件。"));
    }
  });
}

function pageHidden() {
  return typeof document.visibilityState === "string" && document.visibilityState !== "visible";
}

async function refresh(manual) {
  if (closed) return;
  if (previewMode) {
    if (payload && manual) {
      renderAll();
      toast("已刷新");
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
    const result = await request("tools/call", {
      name: "token_usage_overview",
      arguments: manual ? { force: true } : {},
    });
    if (closed) return;
    applyPayload(result);
    clearErrorBanner();
    if (manual) toast("已刷新");
  } catch (error) {
    if (closed) return;
    if (manual) toast(`刷新失败：${error?.message || error}`);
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
    title = `${year} 年`;
    for (let month = 1; month <= 12; month += 1) {
      const active = state.monthPeriod === `${year}-${pad2(month)}`;
      cells += `<button type="button" class="picker-cell${active ? " active" : ""}" data-picker-month="${month}" role="option" aria-selected="${active}">${month}月</button>`;
    }
  }
  els.periodPicker.innerHTML =
    `<div class="picker-head"><button type="button" class="picker-nav" data-picker-nav="-1" aria-label="上一页">‹</button>` +
    `<span class="picker-title">${escapeHtml(title)}</span>` +
    `<button type="button" class="picker-nav" data-picker-nav="1" aria-label="下一页">›</button></div>` +
    `<div class="picker-grid" role="listbox" aria-label="${gran === "year" ? "选择年份" : "选择月份"}">${cells}</div>`;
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
  closePeriodPicker();
  renderAll();
}

function selectYearFromPicker(year) {
  const value = String(year);
  state.yearPeriod = value;
  if (state.monthPeriod.slice(0, 4) !== value) state.monthPeriod = `${value}-12`;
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
  return [{ key: period, label: `${monthNumber}月`, fullLabel: period, agg: sumRows(rows) }];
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
    toast(`已开始下载 ${filename}`);
  } catch {
    toast("当前环境无法直接下载，请使用「复制 CSV」");
  }
}

function exportCSV() {
  if (!payload) return;
  if (state.tab === "monthly") {
    const period = state.gran === "year" ? state.yearPeriod : state.monthPeriod;
    const rows = rowsFor(state.gran, period);
    if (!rows.length) {
      toast("当前筛选暂无可导出数据");
      return;
    }
    const series = monthlySeriesForRows(rows, state.gran, period);
    const total = sumRows(rows);
    const csv = buildCSV(series, [
      { label: "月份", value: (item) => item.fullLabel },
      { label: "请求次数", value: (item) => item.agg.requests },
      { label: "命中缓存Token", value: (item) => item.agg.cached },
      { label: "未命中缓存Token", value: (item) => item.agg.uncached },
      { label: "输出Token", value: (item) => item.agg.output },
      { label: "总Token", value: (item) => item.agg.tokens },
      { label: "占比", value: (item) => `${total.tokens > 0 ? ((item.agg.tokens / total.tokens) * 100).toFixed(1) : "0.0"}%` },
    ]);
    openExportDialog(csv, `qoder-token-usage-monthly-${period}.csv`);
    return;
  }

  const period = currentPeriod();
  const rows = rowsFor(state.gran, period);
  if (!rows.length) {
    toast("当前筛选暂无可导出数据");
    return;
  }
  const sorted = [...rows].sort((a, b) => b.d.localeCompare(a.d) || b.t - a.t || b.r - a.r);
  const csv = buildCSV(sorted, [
    { label: "日期", value: (row) => row.d },
    { label: "模型", value: (row) => payload.models[row.m] || "未知模型" },
    { label: "会话", value: (row) => payload.sessions[row.s]?.title || `会话 ${String(payload.sessions[row.s]?.id || "").slice(0, 8)}` },
    { label: "项目", value: (row) => payload.projects[row.p] || "本地项目" },
    { label: "请求次数", value: (row) => row.r },
    { label: "轮次", value: (row) => row.n },
    { label: "输入（命中缓存）Token", value: (row) => row.ca },
    { label: "输入（未命中缓存）Token", value: (row) => row.u },
    { label: "输出Token", value: (row) => row.o },
    { label: "总Token", value: (row) => row.t },
  ]);
  openExportDialog(csv, `qoder-token-usage-${period}.csv`);
}

async function copyExportText() {
  const text = els.exportText.value;
  try {
    await navigator.clipboard.writeText(text);
    toast("已复制 CSV");
  } catch {
    els.exportText.focus();
    els.exportText.select();
    try {
      const ok = document.execCommand("copy");
      toast(ok ? "已复制 CSV" : "复制失败，请手动复制");
    } catch {
      toast("复制失败，请手动复制");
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
    task.reject(new Error("页面已关闭。"));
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
      showErrorBanner(`界面重绘失败：${error?.message || error}`);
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
bindEvents();

if (previewMode) {
  const preview = window.__USAGE_PREVIEW__;
  applyHostContext(preview.hostContext || {});
  applyPayload({ structuredContent: preview.data });
  window.__USAGE_READY__ = true;
} else if (window.parent === window) {
  els.updatedAt.textContent = "";
  showErrorBanner("请在 Qoder 中打开此插件；直接打开 HTML 无法连接宿主。");
} else {
  els.updatedAt.textContent = "正在读取本地数据…";
  request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "qoder-token-usage", version: "0.10.0" },
    appCapabilities: { availableDisplayModes: ["fullscreen"] },
  })
    .then((result) => {
      if (closed) return;
      if (result?.protocolVersion !== "2026-01-26") {
        throw new Error("宿主协议版本不匹配，请更新客户端。");
      }
      ready = Boolean(result.hostCapabilities?.serverTools);
      applyHostContext(result.hostContext ?? {});
      send({ method: "ui/notifications/initialized", params: {} });
      if (!ready) {
        showErrorBanner("当前宿主不支持页面工具调用，无法自动读取用量数据。");
        return;
      }
      void refresh(false);
      pollTimer = setInterval(() => {
        void refresh(false);
      }, REFRESH_MS);
    })
    .catch((error) => {
      if (!closed) {
        els.updatedAt.textContent = "";
        showErrorBanner(`连接失败：${error?.message || error}`);
      }
    });
}
