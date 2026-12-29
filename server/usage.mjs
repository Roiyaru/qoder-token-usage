// Local, read-only Qoder CN usage aggregation.
//
// Sources (never written):
//   ~/.qoder-cn/projects/<project>/<sessionId>.jsonl  per-chain token estimates, model, timing
//   app database main.sqlite: per-turn real token totals, real credits, context snapshots, model catalog
//
// Completed turns use the database's real turn_total_tokens and turn_credits. Input/output/cache
// splits and in-progress turns are local estimates. The plugin keeps its own parse cache and a
// rolling 24-month aggregate store under ~/.qoder-cn/token-usage/; older buckets are pruned on
// every refresh.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildModelPricing, isPeakTimestamp } from "./pricing.mjs";

const CACHE_VERSION = 3;
const STORE_VERSION = 1;
const RETENTION_MONTHS = 24;
const CJK_RE = /[\u2e80-\u2eff\u3000-\u303f\u3040-\u30ff\u31c0-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]/;

const KNOWN_APP_IDS = ["com.qodercn.app.stable", "com.qodercn.app", "com.qoder.app.stable", "com.qoder.app", "Qoder CN", "Qoder", "qoder-cn"];
const platformHooks = { resolveHome: null, resolveAppData: null, resolveSqlite: null };

export function configurePlatformAdapter(hooks = {}) {
  for (const key of Object.keys(platformHooks)) {
    if (typeof hooks[key] === "function") platformHooks[key] = hooks[key];
  }
}

function platformBaseDirs() {
  const home = os.homedir();
  if (process.platform === "win32") {
    return [process.env.APPDATA || path.join(home, "AppData", "Roaming")];
  }
  if (process.platform === "darwin") {
    return [path.join(home, "Library", "Application Support")];
  }
  return [
    process.env.XDG_CONFIG_HOME || path.join(home, ".config"),
    process.env.XDG_DATA_HOME || path.join(home, ".local", "share"),
  ];
}

function discoverAppDirs() {
  const out = [];
  const seen = new Set();
  const add = (dir) => {
    if (!dir || seen.has(dir)) return;
    seen.add(dir);
    out.push(dir);
  };
  const bases = platformBaseDirs();
  for (const base of bases) {
    for (const id of KNOWN_APP_IDS) {
      const dir = path.join(base, id);
      try {
        if (fs.existsSync(dir)) add(dir);
      } catch {
        // ignore
      }
    }
  }
  for (const base of bases) {
    let entries = [];
    try {
      entries = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    const matches = entries
      .filter((entry) => entry.isDirectory() && /^(com\.qoder|qoder)/i.test(entry.name))
      .map((entry) => {
        const full = path.join(base, entry.name);
        let mtime = 0;
        try {
          mtime = fs.statSync(full).mtimeMs;
        } catch {
          // ignore
        }
        return { full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);
    for (const item of matches) add(item.full);
  }
  return out;
}

let appDataCache = "";
function defaultAppDataDir() {
  if (process.env.QODER_TOKEN_USAGE_APPDATA) return process.env.QODER_TOKEN_USAGE_APPDATA;
  if (appDataCache) {
    try {
      if (fs.existsSync(appDataCache)) return appDataCache;
    } catch {
      // re-probe
    }
    appDataCache = "";
  }
  const dirs = discoverAppDirs();
  for (const dir of dirs) {
    try {
      if (fs.existsSync(path.join(dir, "main.sqlite")) || fs.existsSync(path.join(dir, "Local Storage", "leveldb"))) {
        appDataCache = dir;
        return dir;
      }
    } catch {
      // ignore
    }
  }
  if (dirs.length) {
    appDataCache = dirs[0];
    return dirs[0];
  }
  return path.join(platformBaseDirs()[0] || path.join(os.homedir(), ".config"), KNOWN_APP_IDS[0]);
}

function appDataDir() {
  return platformHooks.resolveAppData ? platformHooks.resolveAppData(defaultAppDataDir()) : defaultAppDataDir();
}

let homeCache = "";
export function qoderHome() {
  if (process.env.QODER_TOKEN_USAGE_HOME) return process.env.QODER_TOKEN_USAGE_HOME;
  if (platformHooks.resolveHome) return platformHooks.resolveHome(defaultQoderHome());
  return defaultQoderHome();
}

function defaultQoderHome() {
  if (homeCache) {
    try {
      if (fs.existsSync(homeCache)) return homeCache;
    } catch {
      // re-probe
    }
    homeCache = "";
  }
  const home = os.homedir();
  const candidates = [path.join(home, ".qoder-cn"), path.join(home, ".qoder")];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) {
        homeCache = dir;
        return dir;
      }
    } catch {
      // ignore
    }
  }
  return candidates[0];
}

export function getPlatformAdapter() {
  return {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    qoderHome: qoderHome(),
    appDataDir: appDataDir(),
    appDataCandidates: discoverAppDirs(),
    sqliteDriver: "node:sqlite",
    dependencyPolicy: "builtin-only",
    autoDetect: true,
  };
}

function cacheFile() {
  if (process.env.QODER_TOKEN_USAGE_CACHE) return process.env.QODER_TOKEN_USAGE_CACHE;
  return path.join(qoderHome(), "token-usage", "index.json");
}

function cacheDisabled() {
  return process.env.QODER_TOKEN_USAGE_CACHE === "off";
}

function storeFile() {
  if (process.env.QODER_TOKEN_USAGE_STORE) return process.env.QODER_TOKEN_USAGE_STORE;
  if (process.env.QODER_TOKEN_USAGE_CACHE) {
    return path.join(path.dirname(process.env.QODER_TOKEN_USAGE_CACHE), "usage-store.json");
  }
  return path.join(qoderHome(), "token-usage", "usage-store.json");
}

function storeDisabled() {
  if (process.env.QODER_TOKEN_USAGE_STORE) return process.env.QODER_TOKEN_USAGE_STORE === "off";
  return cacheDisabled();
}

function nowMs() {
  const raw = process.env.QODER_TOKEN_USAGE_NOW;
  if (raw) {
    const numeric = Number(raw);
    if (Number.isFinite(numeric) && numeric > 0) return numeric;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

export function estimateTokens(text) {
  if (!text) return 0;
  let cjk = 0;
  let ascii = 0;
  for (const char of String(text)) {
    if (CJK_RE.test(char)) cjk += 1;
    else ascii += 1;
  }
  const tokens = ascii / 4 + cjk / 1.6;
  return Math.max(tokens > 0 ? 1 : 0, Math.round(tokens));
}

// Core local/agent tools that do not represent an external capability. Any other tool
// (MCP tools, plugin tools, web search/fetch, image/video generation, browsers, connectors,
// audio transcription, etc.) counts as an external capability call.
const BUILTIN_TOOL_NAMES = new Set([
  "read", "write", "edit", "multiedit", "notebookedit", "glob", "grep", "ls", "bash", "bashoutput",
  "killshell", "killbashshell", "task", "taskoutput", "taskstop", "taskcreate", "taskget", "tasklist", "taskupdate",
  "agent", "sendmessage", "teamcreate", "teamdelete", "todowrite", "todoread", "enterplanmode", "exitplanmode",
  "askuserquestion", "skill", "slashcommand", "monitor", "sleep", "workflow", "reportprogress",
  "getmemory", "searchmemory", "updatememory", "deletememory", "creategoal", "getgoal", "updategoal",
  "listmcpresources", "readmcpresource", "searchworkspace",
  "createchatsession", "listchatsessions", "readchatsession", "renamechatsession", "forkchatsession",
  "sendmessagetochatsession", "waitchatsessions", "stopchatsession", "listagents", "listdevices", "listworkspaces",
  "loadworkspacedependencies", "presentvisualization", "deliverartifacts",
]);

function isExternalCapabilityTool(name) {
  const raw = typeof name === "string" ? name.trim() : "";
  if (!raw) return false;
  return !BUILTIN_TOOL_NAMES.has(raw.toLowerCase());
}

function countExternalToolUses(content) {
  let count = 0;
  const visit = (node) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node !== "object") return;
    if (node.type === "tool_use" && isExternalCapabilityTool(node.name)) count += 1;
    if (Array.isArray(node.content)) visit(node.content);
  };
  visit(content);
  return count;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round4(value) {
  return Math.round((Number(value) || 0) * 10000) / 10000;
}

function toEpochMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function toIso(ms) {
  const n = Number(ms);
  return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function localDayKey(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function monthKeyOfMs(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function shiftMonth(ym, delta) {
  const [year, month] = String(ym).split("-").map(Number);
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12 + 1;
  return `${nextYear}-${pad2(nextMonth)}`;
}

function retentionWindow(now) {
  const currentMonth = monthKeyOfMs(now);
  const cutoffMonth = shiftMonth(currentMonth, -(RETENTION_MONTHS - 1));
  return { currentMonth, cutoffMonth, cutoffDay: `${cutoffMonth}-01` };
}

function normalizeBucket(raw) {
  if (!raw || typeof raw !== "object") return null;
  const day = typeof raw.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.d) ? raw.d : null;
  const sessionId = typeof raw.sessionId === "string" && raw.sessionId.trim() ? raw.sessionId.trim() : null;
  if (!day || !sessionId) return null;
  const count = (value) => Math.max(0, Number(value) || 0);
  const turns = Math.round(count(raw.turns));
  const requests = Math.max(turns, Math.round(count(raw.requests)));
  const tokens = Math.round(count(raw.tokens));
  const inputCached = Math.round(count(raw.inputCached));
  const inputUncached = Math.round(count(raw.inputUncached));
  const output = Math.round(count(raw.output));
  return {
    d: day,
    sessionId,
    sessionTitle: typeof raw.sessionTitle === "string" && raw.sessionTitle.trim() ? raw.sessionTitle.trim() : sessionTitleOf(null, sessionId),
    project: typeof raw.project === "string" && raw.project.trim() ? raw.project.trim() : "本地项目",
    projectPath: typeof raw.projectPath === "string" && raw.projectPath ? raw.projectPath : null,
    model: typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : "未知模型",
    turns,
    requests,
    credits: round4(count(raw.credits)),
    tokens,
    inputCached,
    inputUncached,
    output,
    estimated: Math.round(count(raw.estimated)),
    externalCalls: Math.round(count(raw.externalCalls)),
    peakCached: Math.round(count(raw.peakCached)),
    peakUncached: Math.round(count(raw.peakUncached)),
    peakOutput: Math.round(count(raw.peakOutput)),
    lastTs: Math.max(0, Number(raw.lastTs) || 0),
  };
}

function bucketKey(bucket) {
  return `${bucket.d}|${bucket.sessionId}|${bucket.model}`;
}

function sessionDayKey(bucket) {
  return `${bucket.d}|${bucket.sessionId}`;
}

function emptyStore() {
  return { version: STORE_VERSION, retentionMonths: RETENTION_MONTHS, updatedAt: null, buckets: [] };
}

function readStore() {
  if (storeDisabled()) return emptyStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(storeFile(), "utf8"));
    if (parsed && parsed.version === STORE_VERSION && Array.isArray(parsed.buckets)) {
      const buckets = [];
      for (const raw of parsed.buckets) {
        const bucket = normalizeBucket(raw);
        if (bucket) buckets.push(bucket);
      }
      return { version: STORE_VERSION, retentionMonths: RETENTION_MONTHS, updatedAt: parsed.updatedAt || null, buckets };
    }
  } catch {
    // store is optional
  }
  return emptyStore();
}

function writeStore(store) {
  if (storeDisabled()) return false;
  try {
    const file = storeFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(store));
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

function readCache() {
  if (cacheDisabled()) return { version: CACHE_VERSION, files: {}, payloadOutput: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    if (parsed && parsed.version === CACHE_VERSION && parsed.files && parsed.payloadOutput) return parsed;
  } catch {
    // cache is optional
  }
  return { version: CACHE_VERSION, files: {}, payloadOutput: {} };
}

function writeCache(cache) {
  if (cacheDisabled()) return;
  try {
    const file = cacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, file);
  } catch {
    // cache failures must never break statistics
  }
}

const SKIP_DIRS = new Set(["node_modules", ".git", "canvases", "memory"]);

function scanTranscriptFiles() {
  const root = path.join(qoderHome(), "projects");
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth === 0 || !SKIP_DIRS.has(entry.name)) walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      const relPath = path.relative(root, full).split(path.sep).join("/");
      const parts = relPath.split("/");
      out.push({
        path: full,
        relPath,
        project: parts.length > 1 ? parts[0] : "unknown",
        sessionId: entry.name.slice(0, -".jsonl".length),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
      });
    }
  };
  walk(root, 0);
  out.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return out;
}

function collectText(content, parts) {
  if (content == null) return;
  if (typeof content === "string") {
    parts.push(content);
    return;
  }
  if (Array.isArray(content)) {
    for (const block of content) collectText(block, parts);
    return;
  }
  if (typeof content !== "object") return;
  if (typeof content.text === "string") parts.push(content.text);
  if (typeof content.thinking === "string") parts.push(content.thinking);
  if (content.type === "tool_use") {
    if (typeof content.name === "string") parts.push(content.name);
    if (content.input !== undefined) {
      try {
        parts.push(JSON.stringify(content.input));
      } catch {
        // unserializable tool input
      }
    }
  }
  if (content.type === "tool_result" && content.content !== undefined) collectText(content.content, parts);
  else if (content.content !== undefined && content.text === undefined) collectText(content.content, parts);
}

function extractText(content) {
  const parts = [];
  collectText(content, parts);
  return parts.join("\n");
}

function isToolResultEntry(entry) {
  if (entry.toolUseResult || entry.sourceToolAssistantUUID) return true;
  const content = entry?.message?.content;
  return Array.isArray(content) && content.some((block) => block && block.type === "tool_result");
}

function isHumanPrompt(entry) {
  if (isToolResultEntry(entry) || entry.isMeta) return false;
  const origin = entry.origin;
  if (origin && typeof origin === "object" && origin.kind && origin.kind !== "human") return false;
  return true;
}

function normalizeTs(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function parseTranscriptText(text, fileMeta) {
  const session = {
    model: null,
    modelHistory: [],
    contextWindow: 0,
    ctxTokens: 0,
    turns: [],
  };
  let prevInput = 0;
  let lastAssistantUuid = null;
  let chain = null;
  let curTurn = null;

  const addModel = (raw) => {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value || value.toLowerCase() === "auto") return;
    if (!session.modelHistory.includes(value)) session.modelHistory.push(value);
  };

  const createTurn = (turnId, ts, model, implicit) => {
    const turn = {
      turnId: turnId || null,
      firstTs: ts || null,
      lastTs: ts || null,
      inputEst: 0,
      outputEst: 0,
      cachedEst: 0,
      peakInputEst: 0,
      peakOutputEst: 0,
      peakCachedEst: 0,
      steps: 0,
      credits: 0,
      externalCalls: 0,
      model: model || session.model || null,
      implicit: Boolean(implicit),
      hasRecordedUsage: false,
    };
    session.turns.push(turn);
    curTurn = turn;
    return turn;
  };

  const flushChain = () => {
    const current = chain;
    chain = null;
    if (!current) return;
    if (current.outEst <= 0 && !current.hasUsage && !(current.externalCalls > 0)) return;
    let turn = curTurn;
    if (!turn || (current.turnId && turn.turnId && current.turnId !== turn.turnId)) {
      turn = current.turnId ? [...session.turns].reverse().find((item) => item.turnId === current.turnId) : null;
      if (!turn) turn = createTurn(current.turnId, current.ts, current.model, true);
    }
    const output = Math.max(0, current.hasUsage ? current.realOut : current.outEst);
    const input = Math.max(0, current.hasUsage ? current.realIn : current.inputEst);
    const cached = clamp(current.hasUsage ? current.realCacheRead : Math.max(0, current.inputEst - current.newEst), 0, input);
    turn.inputEst += input;
    turn.outputEst += output;
    turn.cachedEst += cached;
    if (isPeakTimestamp(current.ts)) {
      turn.peakInputEst += input;
      turn.peakOutputEst += output;
      turn.peakCachedEst += cached;
    }
    turn.steps += 1;
    turn.externalCalls += current.externalCalls || 0;
    if (current.ts) {
      if (!turn.firstTs || current.ts < turn.firstTs) turn.firstTs = current.ts;
      if (!turn.lastTs || current.ts > turn.lastTs) turn.lastTs = current.ts;
    }
    if (current.model) turn.model = current.model;
    if (current.hasUsage) {
      turn.hasRecordedUsage = true;
      turn.credits += Number.isFinite(current.credits) ? current.credits : 0;
    }
  };

  for (const rawLine of text.split("\n")) {
    if (!rawLine.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(rawLine);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    if (entry.type === "runtime-config") {
      if (typeof entry.model === "string" && entry.model && entry.model !== "auto") {
        session.model = entry.model;
        addModel(entry.model);
      }
      if (Number.isFinite(entry.contextWindow) && entry.contextWindow > 0) session.contextWindow = entry.contextWindow;
      continue;
    }
    if (entry.type !== "user" && entry.type !== "assistant") continue;
    const message = entry.message;
    if (!message || typeof message !== "object") continue;
    const ts = normalizeTs(entry.timestamp);
    const contentText = extractText(message.content);
    const contentTokens = estimateTokens(contentText);

    if (entry.type === "user") {
      if (isHumanPrompt(entry)) {
        flushChain();
        const model = (typeof entry.businessModelKey === "string" && entry.businessModelKey) || session.model || null;
        addModel(model);
        const turnId = typeof entry.requestSetId === "string" && entry.requestSetId ? entry.requestSetId : null;
        createTurn(turnId, ts, model, false);
      }
      if (!isToolResultEntry(entry) || contentTokens > 0) session.ctxTokens += contentTokens;
      lastAssistantUuid = entry.uuid ?? null;
      continue;
    }

    const continues = chain && entry.parentUuid && entry.parentUuid === lastAssistantUuid;
    if (!continues) {
      flushChain();
      const turnId = typeof entry.requestSetId === "string" && entry.requestSetId ? entry.requestSetId : curTurn?.turnId || null;
      chain = {
        inputEst: session.ctxTokens,
        newEst: Math.max(0, session.ctxTokens - prevInput),
        outEst: 0,
        ts,
        turnId,
        model: curTurn?.model || session.model || null,
        hasUsage: false,
        realIn: 0,
        realOut: 0,
        realCacheRead: 0,
        credits: 0,
        externalCalls: 0,
      };
      prevInput = session.ctxTokens;
    }
    chain.outEst += contentTokens;
    chain.externalCalls += countExternalToolUses(message.content);
    session.ctxTokens += contentTokens;
    lastAssistantUuid = entry.uuid ?? null;
    if (ts) chain.ts = ts;

    if (typeof message.model === "string" && message.model && message.model.toLowerCase() !== "auto") {
      chain.model = message.model;
      addModel(message.model);
    }
    const usage = message.usage && typeof message.usage === "object" ? message.usage : null;
    if (usage && !chain.hasUsage) {
      const cacheRead = Number(usage.cache_read_input_tokens) || 0;
      const cacheCreate = Number(usage.cache_creation_input_tokens) || 0;
      const inputTokens = Number(usage.input_tokens) || 0;
      const outputTokens = Number(usage.output_tokens) || 0;
      if (cacheRead + cacheCreate + inputTokens + outputTokens > 0) {
        chain.hasUsage = true;
        chain.realIn = inputTokens + cacheRead + cacheCreate;
        chain.realOut = outputTokens;
        chain.realCacheRead = cacheRead;
        chain.credits = Number.isFinite(usage.credits) ? usage.credits : 0;
      }
    }
    if (message.stop_reason) flushChain();
  }
  flushChain();
  return session;
}

function turnMonth(turn) {
  const ts = turn?.lastTs || turn?.firstTs;
  if (!ts) return null;
  const ms = Date.parse(ts);
  return Number.isFinite(ms) ? monthKeyOfMs(ms) : null;
}

function pruneParsedTurns(parsed, cutoffMonth) {
  if (!parsed || !Array.isArray(parsed.turns)) return parsed;
  const turns = parsed.turns.filter((turn) => {
    const month = turnMonth(turn);
    return Boolean(month) && month >= cutoffMonth;
  });
  return turns.length === parsed.turns.length ? parsed : { ...parsed, turns };
}

async function loadTranscripts(cache, cutoffMonth, files = scanTranscriptFiles()) {
  const seen = new Set();
  const list = [];
  let processed = 0;
  for (const file of files) {
    seen.add(file.relPath);
    const prev = cache.files[file.relPath];
    let entry = prev && prev.size === file.size && prev.mtimeMs === file.mtimeMs ? prev : null;
    if (!entry) {
      try {
        const text = await fs.promises.readFile(file.path, "utf8");
        entry = { size: file.size, mtimeMs: file.mtimeMs, parsed: parseTranscriptText(text, file) };
        cache.files[file.relPath] = entry;
      } catch {
        continue;
      }
    }
    const pruned = pruneParsedTurns(entry.parsed, cutoffMonth);
    if (pruned !== entry.parsed) {
      entry = { ...entry, parsed: pruned };
      cache.files[file.relPath] = entry;
    }
    list.push({ ...file, parsed: entry.parsed });
    processed += 1;
    if (processed % 16 === 0) await yieldToLoop();
  }
  for (const key of Object.keys(cache.files)) {
    if (!seen.has(key)) delete cache.files[key];
  }
  return list;
}

let sqlitePromise;
function loadSqlite() {
  if (!sqlitePromise) {
    if (platformHooks.resolveSqlite) {
      sqlitePromise = Promise.resolve()
        .then(() => platformHooks.resolveSqlite())
        .then((mod) => (mod && mod.DatabaseSync) || mod || null)
        .catch(() => null);
    } else {
      sqlitePromise = import("node:sqlite")
        .then((mod) => mod.DatabaseSync ?? null)
        .catch(() => null);
    }
  }
  return sqlitePromise;
}

// 多模型协作会话元数据：只解析可安全展示的字段，不暴露 leaderInstructions、
// memberIds、agent profile 原始 ID 等内部内容；字符串 trim 并截断，异常输入返回 null。
const TEAM_TEXT_MAX = 128;
function cleanTeamText(value, max = TEAM_TEXT_MAX) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.length > max ? text.slice(0, max).trim() || null : text;
}

export function parseTeamContext(extraJson) {
  let extra = extraJson;
  if (typeof extra === "string") {
    try {
      extra = JSON.parse(extra);
    } catch {
      return null;
    }
  }
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return null;
  const ctx = extra.discussionTeamContext;
  if (!ctx || typeof ctx !== "object" || Array.isArray(ctx)) return null;
  const teamId = cleanTeamText(ctx.discussionTeamId);
  if (!teamId) return null;

  const presentation =
    ctx.presentation && typeof ctx.presentation === "object" && !Array.isArray(ctx.presentation) ? ctx.presentation : null;
  const teamName = cleanTeamText(presentation?.name);
  const roleText = typeof ctx.role === "string" ? ctx.role.trim().toLowerCase() : "";
  const teamRole = roleText === "leader" ? "leader" : roleText === "member" ? "member" : null;
  const members = presentation && Array.isArray(presentation.members) ? presentation.members : [];
  const lastUsedAgent =
    extra.lastUsedAgent && typeof extra.lastUsedAgent === "object" && !Array.isArray(extra.lastUsedAgent)
      ? extra.lastUsedAgent
      : null;
  const agentId = lastUsedAgent && typeof lastUsedAgent.agentId === "string" ? lastUsedAgent.agentId : "";

  const memberOf = (entry) => {
    if (!entry || typeof entry !== "object") return null;
    const name = cleanTeamText(entry.name);
    const rawRole = typeof entry.role === "string" ? entry.role.trim().toLowerCase() : "";
    const role = rawRole === "leader" || rawRole === "member" ? rawRole : null;
    if (!name && !role) return null;
    return { name, role };
  };

  let matched = null;
  if (agentId) {
    for (const entry of members) {
      if (entry && typeof entry === "object" && entry.id === agentId) {
        matched = memberOf(entry);
        break;
      }
    }
  }
  if (!matched && teamRole === "leader") {
    for (const entry of members) {
      if (entry && typeof entry === "object" && typeof entry.role === "string" && entry.role.trim().toLowerCase() === "leader") {
        matched = memberOf(entry);
        break;
      }
    }
  }

  const teamMemberName = matched && matched.name ? matched.name : null;
  const teamMemberRole = matched && matched.role ? matched.role : teamRole;
  return { teamId, teamRole, teamName, teamMemberName, teamMemberRole };
}

function teamFieldsFromExtra(extraJson) {
  const team = parseTeamContext(extraJson);
  return {
    teamId: team ? team.teamId : null,
    teamRole: team ? team.teamRole : null,
    teamName: team ? team.teamName : null,
    teamMemberName: team ? team.teamMemberName : null,
    teamMemberRole: team ? team.teamMemberRole : null,
  };
}

function readDatabase(dbPath, DatabaseSync) {
  const out = {
    available: false,
    dbPath,
    sessions: [],
    rows: [],
    activityRows: [],
    contextPct: new Map(),
    prefs: new Map(),
    catalog: new Map(),
  };
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
  } catch {
    return out;
  }
  try {
    const readSessions = (columns) => {
      const rows = db.prepare(`select ${columns} from chat_sessions order by updated_at desc`).all();
      const withExtra = columns.includes("extra_json");
      return rows.filter((row) => row && typeof row.session_id === "string").map((row) => ({
        ...row,
        ...teamFieldsFromExtra(withExtra ? row.extra_json : null),
      }));
    };
    try {
      out.sessions = readSessions("session_id, title, cwd, model, created_at, updated_at, deleted_at, extra_json");
    } catch {
      try {
        out.sessions = readSessions("session_id, title, cwd, model, created_at, updated_at, deleted_at");
      } catch {
        try {
          out.sessions = readSessions("session_id, title, cwd, model, created_at, updated_at");
        } catch {
          out.sessions = [];
        }
      }
    }
    try {
      out.rows = db
        .prepare(
          "select session_id, turn_id, message_id, created_at, updated_at, turn_credits, turn_total_tokens, payload_hash, length(payload_json) as payload_len " +
            "from chat_session_messages where role = 'assistant' and turn_id is not null order by created_at asc",
        )
        .all();
    } catch {
      out.rows = [];
    }
    try {
      out.activityRows = db
        .prepare(
          "select session_id, turn_id, role, status, created_at, updated_at from chat_session_messages " +
            "where role in ('user', 'assistant') and turn_id is not null order by created_at desc limit 5000",
        )
        .all();
    } catch {
      try {
        out.activityRows = db
          .prepare(
            "select session_id, turn_id, role, created_at, updated_at from chat_session_messages " +
              "where role in ('user', 'assistant') and turn_id is not null order by created_at desc limit 5000",
          )
          .all()
          .map((row) => ({ ...row, status: "completed" }));
      } catch {
        out.activityRows = [];
      }
    }
    try {
      for (const row of db.prepare("select session_id, snapshot_json from chat_session_context_usage").all()) {
        if (!row || typeof row.session_id !== "string" || typeof row.snapshot_json !== "string") continue;
        try {
          const snapshot = JSON.parse(row.snapshot_json);
          const pct = Number(snapshot?.percentage);
          if (Number.isFinite(pct) && pct >= 0) out.contextPct.set(row.session_id, pct);
        } catch {
          // malformed snapshot
        }
      }
    } catch {
      // optional table
    }
    try {
      for (const row of db.prepare("select model_key, context_window from chat_model_preferences").all()) {
        if (!row || typeof row.model_key !== "string") continue;
        const value = Number(row.context_window);
        if (Number.isFinite(value) && value > 0) out.prefs.set(row.model_key, value);
      }
    } catch {
      // optional table
    }
    try {
      for (const row of db.prepare("select config_id, model_key from byok_model_capability_metadata").all()) {
        if (!row || typeof row.config_id !== "string") continue;
        out.catalog.set(row.config_id, {
          slug: typeof row.model_key === "string" ? row.model_key : null,
          displayName: null,
        });
      }
    } catch {
      // optional table
    }
    try {
      for (const row of db.prepare("select profile_id, model_key, model_display_name from byok_model_profiles").all()) {
        if (!row || typeof row.profile_id !== "string") continue;
        const prev = out.catalog.get(row.profile_id) || {};
        out.catalog.set(row.profile_id, {
          slug: prev.slug || (typeof row.model_key === "string" ? row.model_key : null),
          displayName:
            typeof row.model_display_name === "string" && row.model_display_name.trim()
              ? row.model_display_name.trim()
              : prev.displayName || null,
        });
      }
    } catch {
      // optional table
    }
    out.available = true;
    return out;
  } finally {
    try {
      db.close();
    } catch {
      // ignore close failure
    }
  }
}

async function loadDatabase() {
  const DatabaseSync = await loadSqlite();
  const result = {
    available: false,
    dbPath: path.join(appDataDir(), "main.sqlite"),
    sessions: [],
    rows: [],
    activityRows: [],
    contextPct: new Map(),
    prefs: new Map(),
    catalog: new Map(),
  };
  if (!DatabaseSync) return result;
  if (!fs.existsSync(result.dbPath)) return result;
  return readDatabase(result.dbPath, DatabaseSync);
}

const TERMINAL_TASK_STATUSES = new Set(["completed", "failed", "interrupted", "cancelled", "canceled"]);

function inspectActivity(db, files, now) {
  let active = false;
  let activeSessions = 0;
  let source = "database";
  let latestAt = 0;
  const rows = Array.isArray(db.activityRows) ? db.activityRows : [];
  if (rows.length) {
    const bySession = new Map();
    for (const row of rows) {
      if (!row || typeof row.session_id !== "string" || !row.turn_id) continue;
      const sid = row.session_id;
      const tid = String(row.turn_id);
      let session = bySession.get(sid);
      if (!session) {
        session = { latestUserAt: 0, latestTurnId: null, assistants: new Map() };
        bySession.set(sid, session);
      }
      const at = Math.max(toEpochMs(row.created_at), toEpochMs(row.updated_at));
      if (at > latestAt) latestAt = at;
      if (row.role === "user") {
        if (at >= session.latestUserAt) {
          session.latestUserAt = at;
          session.latestTurnId = tid;
        }
      } else if (row.role === "assistant") {
        const status = String(row.status || "completed").toLowerCase();
        const list = session.assistants.get(tid) || [];
        list.push({ terminal: TERMINAL_TASK_STATUSES.has(status), at });
        session.assistants.set(tid, list);
      }
    }
    for (const session of bySession.values()) {
      if (!session.latestTurnId) continue;
      const list = session.assistants.get(session.latestTurnId) || [];
      if (!list.some((item) => item.terminal)) activeSessions += 1;
    }
    active = activeSessions > 0;
  } else {
    source = "transcript";
    const maxMtime = files.reduce((max, file) => Math.max(max, Number(file.mtimeMs) || 0), 0);
    latestAt = maxMtime;
    active = maxMtime > 0 && now - maxMtime <= 10 * 60 * 1000;
    activeSessions = active ? 1 : 0;
  }
  return {
    active,
    activeSessions,
    source,
    latestActivityAt: latestAt > 0 ? new Date(latestAt).toISOString() : null,
    refreshIntervalSeconds: 300,
  };
}

async function inspectSource() {
  const files = scanTranscriptFiles();
  const db = await loadDatabase();
  const activity = inspectActivity(db, files, nowMs());
  const fileSig = files.map((file) => `${file.relPath}|${file.size}|${file.mtimeMs}`).join(";");
  const sessionSig = db.sessions
    .map(
      (row) =>
        `${row.session_id}|${row.title || ""}|${row.cwd || ""}|${row.model || ""}|${row.updated_at || ""}|${row.deleted_at || ""}|` +
        `${row.teamId || ""}|${row.teamRole || ""}|${row.teamName || ""}|${row.teamMemberName || ""}|${row.teamMemberRole || ""}`,
    )
    .join(";");
  const rowSig = db.rows
    .map(
      (row) =>
        `${row.session_id}|${row.turn_id}|${row.message_id || ""}|${row.created_at || ""}|${row.updated_at || ""}|${row.turn_credits ?? ""}|${row.turn_total_tokens ?? ""}|${row.payload_hash || ""}|${row.payload_len || 0}`,
    )
    .join(";");
  const activitySig = db.activityRows
    .map((row) => `${row.session_id}|${row.turn_id}|${row.role}|${row.status || ""}|${row.created_at || ""}|${row.updated_at || ""}`)
    .join(";");
  const contextSig = [...db.contextPct.entries()].map(([key, value]) => `${key}:${value}`).join(";");
  const fingerprint = `${fileSig}#${sessionSig}#${rowSig}#${activitySig}#${contextSig}`;
  return { files, db, activity, fingerprint };
}

const MODEL_BRANDS = {
  deepseek: "DeepSeek",
  qwen: "Qwen",
  glm: "GLM",
  kimi: "Kimi",
  mimo: "MiMo",
  claude: "Claude",
  gemini: "Gemini",
  gpt: "GPT",
  gpt5: "GPT-5",
};

function humanizeModelSlug(slug) {
  let text = String(slug || "").trim();
  text = text.replace(/[-_](?:tp|pg|intl|global)$/i, "");
  const parts = text.split(/[-_]+/).filter(Boolean);
  const formatted = parts.map((part) => {
    const lower = part.toLowerCase();
    for (const brand of Object.keys(MODEL_BRANDS)) {
      if (lower === brand) return MODEL_BRANDS[brand];
      if (lower.startsWith(brand) && /^[0-9.]/.test(lower.slice(brand.length))) {
        return MODEL_BRANDS[brand] + lower.slice(brand.length);
      }
    }
    if (/^v[0-9.]/.test(lower)) return "V" + part.slice(1);
    return part.charAt(0).toUpperCase() + part.slice(1);
  });
  return formatted.join("-") || "unknown";
}

let modelTextsCache = { stamp: "", names: new Map() };
function loadModelTexts() {
  let file = "";
  let stamp = "";
  try {
    file = path.join(qoderHome(), ".auth", "dynamic-texts.json");
    const stat = fs.statSync(file);
    stamp = `${file}|${stat.mtimeMs}|${stat.size}`;
  } catch {
    return modelTextsCache;
  }
  if (modelTextsCache.stamp === stamp) return modelTextsCache;
  const names = new Map();
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const locales = data && typeof data.locales === "object" ? data.locales : {};
    for (const localeKey of ["zh-CN", "zh", "en"]) {
      const locale = locales[localeKey];
      if (!locale || typeof locale !== "object") continue;
      for (const [key, value] of Object.entries(locale)) {
        if (typeof value !== "string") continue;
        const match = /^modelSelector\.item\.([^.]+)$/.exec(key);
        if (match && !names.has(match[1])) names.set(match[1], value);
      }
    }
  } catch {
    // fall back to humanized slugs
  }
  modelTextsCache = { stamp, names };
  return modelTextsCache;
}

function makeModelResolver(catalog, texts) {
  const cache = new Map();
  return (rawValue) => {
    const raw = typeof rawValue === "string" ? rawValue.trim() : "";
    if (!raw) return "未知模型";
    if (cache.has(raw)) return cache.get(raw);
    const norm = raw.replace(/^byok:/i, "");
    const entry = catalog.get(norm) || catalog.get(raw) || null;
    const slug = entry?.slug || norm;
    let display = entry?.displayName || null;
    if (!display) display = texts.get(slug) || texts.get(slug.toLowerCase()) || null;
    if (!display) display = texts.get(norm) || texts.get(norm.toLowerCase()) || null;
    if (!display) display = humanizeModelSlug(slug);
    cache.set(raw, display);
    return display;
  };
}

function resolveModelSlug(rawValue, catalog) {
  const raw = typeof rawValue === "string" ? rawValue.trim() : "";
  if (!raw) return "";
  const norm = raw.replace(/^byok:/i, "");
  const entry = catalog.get(norm) || catalog.get(raw) || null;
  return entry?.slug || norm;
}

function estimatePayload(parts) {
  let output = 0;
  let external = 0;
  for (const part of Array.isArray(parts) ? parts : []) {
    if (!part || typeof part !== "object") continue;
    if (part.type === "thinking" && typeof part.text === "string") {
      output += estimateTokens(part.text);
    } else if (part.type === "text" && typeof part.text === "string") {
      output += estimateTokens(part.text);
    } else if (part.type === "tool" && part.tool && typeof part.tool === "object") {
      if (isExternalCapabilityTool(part.tool.name)) external += 1;
      let text = typeof part.tool.name === "string" ? part.tool.name : "";
      if (part.tool.input !== undefined) {
        try {
          text += `\n${JSON.stringify(part.tool.input)}`;
        } catch {
          // ignore unserializable input
        }
      }
      output += estimateTokens(text);
    }
  }
  return { output, external };
}

function payloadInfoFromJson(json, payloadHash, payloadOutputCache) {
  if (!json) return { output: 0, requests: 1, external: 0 };
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { output: 0, requests: 1, external: 0 };
  }
  const { output, external } = estimatePayload(parsed?.parts);
  const requestsValue = Number(parsed?.turnMetrics?.turnCount);
  const requests = Number.isFinite(requestsValue) && requestsValue > 0 ? Math.round(requestsValue) : 1;
  if (payloadHash) payloadOutputCache[payloadHash] = { o: output, r: requests, x: external };
  return { output, requests, external };
}

async function fillPayloadInfo(dbData, needed, payloadOutputCache) {
  if (!needed.length) return;
  if (!dbData.available) {
    for (const item of needed) item.info = { output: 0, requests: item.requestsHint || 1, external: 0 };
    return;
  }
  const DatabaseSync = await loadSqlite();
  let db;
  try {
    if (!DatabaseSync) throw new Error("sqlite unavailable");
    db = new DatabaseSync(dbData.dbPath, { readOnly: true });
    const byMessage = db.prepare("select payload_json from chat_session_messages where message_id = ?");
    const byTurn = db.prepare(
      "select payload_json from chat_session_messages where session_id = ? and turn_id = ? and role = 'assistant' limit 1",
    );
    let count = 0;
    for (const item of needed) {
      let row = null;
      try {
        if (item.sessionId && item.turnId) row = byTurn.get(item.sessionId, item.turnId);
        if (!row && item.messageId) row = byMessage.get(item.messageId);
      } catch {
        row = null;
      }
      const json = row && typeof row.payload_json === "string" ? row.payload_json : "";
      item.info = payloadInfoFromJson(json, item.hash, payloadOutputCache);
      count += 1;
      if (count % 8 === 0) await yieldToLoop();
    }
  } catch {
    for (const item of needed) item.info = { output: 0, requests: item.requestsHint || 1, external: 0 };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

function projectNameFrom(cwd, fallback) {
  if (typeof cwd === "string" && cwd.trim()) {
    const clean = cwd.trim().replace(/[\\/]+$/, "");
    const parts = clean.split(/[\\/]/);
    const base = parts[parts.length - 1];
    if (base) return base;
  }
  return fallback || (detectInterfaceLanguage() === "en" ? "Local project" : "本地项目");
}

function sessionTitleOf(title, sessionId) {
  const clean = typeof title === "string" ? title.trim() : "";
  if (clean) return clean;
  return detectInterfaceLanguage() === "en"
    ? `Session ${String(sessionId || "").slice(0, 8)}`
    : `会话 ${String(sessionId || "").slice(0, 8)}`;
}

function dedupeDatabaseRows(sessionId, rows) {
  const map = new Map();
  for (const row of rows) {
    const turnId = String(row.turn_id || "");
    if (!turnId) continue;
    const key = turnId;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...row, session_id: sessionId, turn_id: turnId });
      continue;
    }
    if (prev.turn_credits == null && row.turn_credits != null) prev.turn_credits = row.turn_credits;
    if (!(Number(prev.turn_total_tokens) > 0) && Number(row.turn_total_tokens) > 0) {
      prev.turn_total_tokens = row.turn_total_tokens;
    }
    if (!prev.payload_hash && row.payload_hash) prev.payload_hash = row.payload_hash;
    if (!(Number(prev.payload_len) > 0) && Number(row.payload_len) > 0) {
      prev.payload_len = row.payload_len;
      prev.message_id = row.message_id || prev.message_id;
    }
    if (Number(row.created_at) > Number(prev.created_at || 0)) prev.created_at = row.created_at;
  }
  return [...map.values()].sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0));
}

function matchTurnIndexes(dbRows, trTurns) {
  const match = new Map();
  const used = new Set();
  dbRows.forEach((row, i) => {
    const id = String(row.turn_id || "");
    if (!id) return;
    let idx = trTurns.findIndex(
      (turn, j) =>
        !used.has(j) &&
        turn.turnId &&
        (turn.turnId === id || turn.turnId.startsWith(id.slice(0, 8)) || id.startsWith(turn.turnId.slice(0, 8))),
    );
    if (idx === -1 && i < trTurns.length && !used.has(i)) idx = i;
    if (idx !== -1) {
      used.add(idx);
      match.set(i, idx);
    }
  });
  return { match, used };
}

function sessionScale({ dbRows, trTurns, match, transcript, session, prefs, catalog }) {
  let realSum = 0;
  let estSum = 0;
  for (const [rowIndex, trIndex] of match) {
    const row = dbRows[rowIndex];
    const turn = trTurns[trIndex];
    const total = Number(row.turn_total_tokens);
    if (Number.isFinite(total) && total > 0) {
      realSum += total;
      estSum += Math.max(0, turn.inputEst) + Math.max(0, turn.outputEst);
    }
  }
  if (realSum > 0 && estSum > 0) return clamp(realSum / estSum, 1, 3);
  const pct = session.contextPct;
  if (pct != null && transcript && transcript.ctxTokens > 0) {
    const slug = resolveModelSlug(session.modelRaw, catalog);
    const contextWindow =
      (transcript.contextWindow > 0 ? transcript.contextWindow : 0) ||
      (session.modelRaw ? prefs.get(session.modelRaw) || 0 : 0) ||
      (slug ? prefs.get(slug) || 0 : 0) ||
      prefs.get("auto") ||
      0;
    if (contextWindow > 0) return clamp((pct * contextWindow) / transcript.ctxTokens, 1, 3);
  }
  return 1;
}

function splitTurnPeak(turn, cached, uncached, output) {
  const safeCached = Math.max(0, Number(cached) || 0);
  const safeUncached = Math.max(0, Number(uncached) || 0);
  const safeOutput = Math.max(0, Number(output) || 0);
  const rawInput = Math.max(0, Number(turn?.inputEst) || 0);
  const rawCached = clamp(Number(turn?.cachedEst) || 0, 0, rawInput);
  const rawUncached = Math.max(0, rawInput - rawCached);
  const rawOutput = Math.max(0, Number(turn?.outputEst) || 0);
  const peakInput = clamp(Number(turn?.peakInputEst) || 0, 0, rawInput);
  const peakCachedRaw = clamp(Number(turn?.peakCachedEst) || 0, 0, Math.min(rawCached, peakInput));
  const peakUncachedRaw = Math.max(0, Math.min(rawUncached, peakInput - peakCachedRaw));
  const peakOutputRaw = clamp(Number(turn?.peakOutputEst) || 0, 0, rawOutput);
  const inputRatio = rawInput > 0 ? peakInput / rawInput : 0;
  const cachedRatio = rawCached > 0 ? peakCachedRaw / rawCached : inputRatio;
  const uncachedRatio = rawUncached > 0 ? peakUncachedRaw / rawUncached : inputRatio;
  const outputRatio = rawOutput > 0 ? peakOutputRaw / rawOutput : 0;
  return {
    peakCached: Math.min(safeCached, Math.round(safeCached * cachedRatio)),
    peakUncached: Math.min(safeUncached, Math.round(safeUncached * uncachedRatio)),
    peakOutput: Math.min(safeOutput, Math.round(safeOutput * outputRatio)),
    peakTracked: true,
  };
}

const yieldToLoop = () => new Promise((resolve) => setImmediate(resolve));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function buildOverview(options = {}) {
  const startedAt = Date.now();
  const builtAt = nowMs();
  const { cutoffMonth, cutoffDay, currentMonth } = retentionWindow(builtAt);
  await yieldToLoop();
  const source = options.source || (await inspectSource());
  const { files, db, activity } = source;
  const cache = readCache();
  const transcripts = await loadTranscripts(cache, cutoffMonth, files);
  await yieldToLoop();
  const modelTexts = loadModelTexts();
  const resolveModel = makeModelResolver(db.catalog, modelTexts.names);

  const sessionMap = new Map();
  for (const row of db.sessions) {
    if (!row || typeof row.session_id !== "string") continue;
    sessionMap.set(row.session_id, {
      id: row.session_id,
      title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : null,
      cwd: typeof row.cwd === "string" ? row.cwd : null,
      modelRaw: typeof row.model === "string" ? row.model : null,
      updatedAt: toEpochMs(row.updated_at),
      contextPct: db.contextPct.has(row.session_id) ? db.contextPct.get(row.session_id) : null,
      teamId: row.teamId || null,
      teamRole: row.teamRole || null,
      teamName: row.teamName || null,
      teamMemberName: row.teamMemberName || null,
      teamMemberRole: row.teamMemberRole || null,
      dbRows: [],
      transcript: null,
      projectSlug: null,
    });
  }
  for (const item of transcripts) {
    let session = sessionMap.get(item.sessionId);
    if (!session) {
      session = {
        id: item.sessionId,
        title: null,
        cwd: null,
        modelRaw: null,
        updatedAt: item.mtimeMs,
        contextPct: null,
        teamId: null,
        teamRole: null,
        teamName: null,
        teamMemberName: null,
        teamMemberRole: null,
        dbRows: [],
        transcript: null,
        projectSlug: item.project,
      };
      sessionMap.set(item.sessionId, session);
    }
    session.transcript = item.parsed;
    session.projectSlug = item.project;
    if (!session.cwd && item.project) session.cwd = null;
  }
  for (const row of db.rows) {
    if (!row || typeof row.session_id !== "string") continue;
    const createdAt = toEpochMs(row.created_at);
    if (createdAt > 0) {
      const month = monthKeyOfMs(createdAt);
      if (!month || month < cutoffMonth) continue;
    }
    const session = sessionMap.get(row.session_id);
    if (session) session.dbRows.push(row);
  }

  const allRecords = [];
  const payloadNeeded = [];

  const sessionList = [...sessionMap.values()];
  for (let si = 0; si < sessionList.length; si += 1) {
    const session = sessionList[si];
    if (si > 0 && si % 40 === 0) await yieldToLoop();
    const transcript = session.transcript;
    const trTurns = Array.isArray(transcript?.turns) ? transcript.turns : [];
    const dbRows = dedupeDatabaseRows(session.id, session.dbRows);
    const { match, used } = matchTurnIndexes(dbRows, trTurns);
    const scale = sessionScale({ dbRows, trTurns, match, transcript, session, prefs: db.prefs, catalog: db.catalog });
    const project = projectNameFrom(session.cwd, session.projectSlug);
    const sessionTitle = sessionTitleOf(session.title, session.id);
    const fallbackModel = session.modelRaw || transcript?.model || trTurns[0]?.model || null;

    const pushRecord = (record) => {
      if (!record.ts || !record.day) return false;
      if (record.day < cutoffDay) return false;
      allRecords.push({
        ...record,
        externalCalls: Math.max(0, Math.round(Number(record.externalCalls) || 0)),
        sessionId: session.id,
        sessionTitle,
        project,
        projectPath: session.cwd || null,
        modelDisplay: resolveModel(record.modelRaw || fallbackModel),
      });
      return true;
    };

    dbRows.forEach((row, rowIndex) => {
      const trIndex = match.get(rowIndex);
      const tr = trIndex !== undefined ? trTurns[trIndex] : null;
      const rowTotal = Number(row.turn_total_tokens);
      const hasRealTotal = Number.isFinite(rowTotal) && rowTotal > 0;
      const rowCredits = row.turn_credits == null ? null : Number(row.turn_credits);
      const credits = Number.isFinite(rowCredits) ? round4(rowCredits) : tr && tr.credits > 0 ? round4(tr.credits) : null;
      const createdAt = toEpochMs(row.created_at);
      const ts = toIso(createdAt) || tr?.lastTs || tr?.firstTs || null;
      const day = ts ? localDayKey(Date.parse(ts)) : null;
      const modelRaw = tr?.model || fallbackModel;

      if (tr && (tr.inputEst > 0 || tr.outputEst > 0)) {
        const raw = Math.max(0, tr.inputEst) + Math.max(0, tr.outputEst);
        const total = hasRealTotal ? rowTotal : Math.round(raw * scale);
        const output = total > 0 && raw > 0 ? Math.min(total, Math.round(total * (tr.outputEst / raw))) : 0;
        const input = Math.max(0, total - output);
        const cacheHit = tr.inputEst > 0 ? clamp(tr.cachedEst / tr.inputEst, 0, 0.999) : 0;
        const cached = Math.round(input * cacheHit);
        const uncached = input - cached;
        const peak = splitTurnPeak(tr, cached, uncached, output);
        pushRecord({
          ts,
          day,
          modelRaw,
          credits,
          total,
          input,
          cached,
          uncached,
          output,
          peakCached: peak.peakCached,
          peakUncached: peak.peakUncached,
          peakOutput: peak.peakOutput,
          peakTracked: true,
          requests: Math.max(1, tr.steps || 1),
          externalCalls: tr.externalCalls || 0,
          totalReal: hasRealTotal || tr.hasRecordedUsage,
          estimated: true,
          cacheKnown: true,
          cachePending: false,
        });
        return;
      }

      const payloadHash = row.payload_hash || `${session.id}:${row.turn_id}:${Number(row.payload_len) || 0}`;
      const payloadLen = Number(row.payload_len) || 0;
      const cachedInfo = cache.payloadOutput[payloadHash] || null;
      const cachedExternal = cachedInfo ? Math.max(0, Number(cachedInfo.x) || 0) : Math.max(0, tr?.externalCalls || 0);
      const cachedRequests = cachedInfo ? Math.max(1, Number(cachedInfo.r) || 1) : 1;

      if (hasRealTotal) {
        const record = {
          ts,
          day,
          modelRaw,
          credits,
          total: rowTotal,
          input: rowTotal,
          cached: 0,
          uncached: rowTotal,
          output: 0,
          requests: cachedRequests,
          externalCalls: cachedExternal,
          totalReal: true,
          estimated: true,
          cacheKnown: false,
          cachePending: true,
        };
        if (!pushRecord(record)) return;
        const target = allRecords[allRecords.length - 1];
        if (cachedInfo) {
          const output = Math.min(rowTotal, Math.max(0, Number(cachedInfo.o) || 0));
          const input = rowTotal - output;
          target.output = output;
          target.input = input;
          target.uncached = input;
          target.requests = cachedRequests;
        } else if (payloadLen > 0) {
          payloadNeeded.push({
            target,
            sessionId: session.id,
            turnId: String(row.turn_id),
            messageId: row.message_id || null,
            hash: payloadHash,
            requestsHint: 1,
          });
        } else {
          target.input = rowTotal;
          target.uncached = rowTotal;
        }
        return;
      }

      // No usable transcript and no real total: payload still carries external tool calls and request count.
      const record = {
        ts,
        day,
        modelRaw,
        credits,
        total: 0,
        input: 0,
        cached: 0,
        uncached: 0,
        output: 0,
        requests: cachedRequests,
        externalCalls: cachedExternal,
        totalReal: false,
        estimated: true,
        cacheKnown: false,
        cachePending: false,
      };
      if (!pushRecord(record)) return;
      if (!cachedInfo && payloadLen > 0) {
        payloadNeeded.push({
          target: allRecords[allRecords.length - 1],
          sessionId: session.id,
          turnId: String(row.turn_id),
          messageId: row.message_id || null,
          hash: payloadHash,
          requestsHint: 1,
        });
      }
    });

    trTurns.forEach((tr, index) => {
      if (used.has(index)) return;
      const raw = Math.max(0, tr.inputEst) + Math.max(0, tr.outputEst);
      if (raw <= 0 && !(tr.credits > 0) && !(tr.externalCalls > 0)) return;
      const total = Math.round(raw * scale);
      const output = Math.min(total, Math.round(Math.max(0, tr.outputEst) * scale));
      const input = Math.max(0, total - output);
      const cacheHit = tr.inputEst > 0 ? clamp(tr.cachedEst / tr.inputEst, 0, 0.999) : 0;
      const cached = Math.round(input * cacheHit);
      const uncached = input - cached;
      const peak = splitTurnPeak(tr, cached, uncached, output);
      const ts = tr.lastTs || tr.firstTs || toIso(session.updatedAt) || null;
      pushRecord({
        ts,
        day: ts ? localDayKey(Date.parse(ts)) : null,
        modelRaw: tr.model || fallbackModel,
        credits: tr.credits > 0 ? round4(tr.credits) : null,
        total,
        input,
        cached,
        uncached,
        output,
        peakCached: peak.peakCached,
        peakUncached: peak.peakUncached,
        peakOutput: peak.peakOutput,
        peakTracked: true,
        requests: Math.max(1, tr.steps || 1),
        externalCalls: tr.externalCalls || 0,
        totalReal: tr.hasRecordedUsage,
        estimated: true,
        cacheKnown: true,
        cachePending: false,
      });
    });
  }

  // Fill payload-based output estimates for database turns without transcript files.
  if (payloadNeeded.length) {
    await fillPayloadInfo(db, payloadNeeded, cache.payloadOutput);
    for (const item of payloadNeeded) {
      const target = item.target;
      const info = item.info || { output: 0, requests: 1, external: 0 };
      const total = target.total;
      const output = Math.min(total, Math.max(0, Number(info.output) || 0));
      target.output = output;
      target.input = Math.max(0, total - output);
      target.uncached = target.input;
      target.requests = Math.max(1, Number(info.requests) || 1);
      target.externalCalls = Math.max(
        Math.max(0, Math.round(Number(target.externalCalls) || 0)),
        Math.max(0, Math.round(Number(info.external) || 0)),
      );
    }
  }

  let knownCached = 0;
  let knownInput = 0;
  for (const record of allRecords) {
    if (record.cacheKnown && record.input > 0) {
      knownCached += record.cached;
      knownInput += record.input;
    }
  }
  const defaultCacheRatio = knownInput > 0 ? clamp(knownCached / knownInput, 0, 0.99) : 0;

  for (const record of allRecords) {
    if (!record.cachePending) continue;
    const input = Math.max(0, record.input);
    const cached = Math.round(input * defaultCacheRatio);
    record.cached = cached;
    record.uncached = Math.max(0, input - cached);
    record.cachePending = false;
  }

  const freshBucketMap = new Map();
  for (const record of allRecords) {
    if (!record.day || record.day < cutoffDay) continue;
    if (!(record.total > 0) && !(record.credits > 0) && !(record.externalCalls > 0)) continue;
    const key = `${record.day}|${record.sessionId}|${record.modelDisplay}`;
    const bucket = freshBucketMap.get(key) || {
      d: record.day,
      sessionId: record.sessionId,
      sessionTitle: record.sessionTitle,
      project: record.project,
      projectPath: record.projectPath || null,
      model: record.modelDisplay,
      turns: 0,
      requests: 0,
      credits: 0,
      tokens: 0,
      inputCached: 0,
      inputUncached: 0,
      output: 0,
      estimated: 0,
      externalCalls: 0,
      peakCached: 0,
      peakUncached: 0,
      peakOutput: 0,
      lastTs: 0,
    };
    bucket.turns += 1;
    bucket.requests += record.requests;
    bucket.credits += record.credits || 0;
    bucket.tokens += record.total;
    bucket.inputCached += record.cached;
    bucket.inputUncached += record.uncached;
    bucket.output += record.output;
    if (record.peakTracked) {
      bucket.peakCached += Math.min(record.cached, Math.max(0, record.peakCached || 0));
      bucket.peakUncached += Math.min(record.uncached, Math.max(0, record.peakUncached || 0));
      bucket.peakOutput += Math.min(record.output, Math.max(0, record.peakOutput || 0));
    } else if (isPeakTimestamp(record.ts)) {
      bucket.peakCached += record.cached;
      bucket.peakUncached += record.uncached;
      bucket.peakOutput += record.output;
    }
    bucket.estimated += record.estimated ? 1 : 0;
    bucket.externalCalls += record.externalCalls || 0;
    const recordTs = record.ts ? Date.parse(record.ts) : 0;
    if (Number.isFinite(recordTs) && recordTs > bucket.lastTs) bucket.lastTs = recordTs;
    bucket.sessionTitle = record.sessionTitle || bucket.sessionTitle;
    bucket.project = record.project || bucket.project;
    bucket.projectPath = record.projectPath || bucket.projectPath;
    freshBucketMap.set(key, bucket);
  }
  const freshBuckets = [...freshBucketMap.values()]
    .map((bucket) => normalizeBucket({ ...bucket, credits: round4(bucket.credits) }))
    .filter(Boolean);
  const freshSessionDays = new Set(freshBuckets.map(sessionDayKey));

  const previousStore = readStore();
  const mergedMap = new Map();
  let prunedBuckets = 0;
  for (const bucket of previousStore.buckets) {
    if (bucket.d < cutoffDay) {
      prunedBuckets += 1;
      continue;
    }
    if (freshSessionDays.has(sessionDayKey(bucket))) continue;
    mergedMap.set(bucketKey(bucket), bucket);
  }
  for (const bucket of freshBuckets) mergedMap.set(bucketKey(bucket), bucket);
  const storeBuckets = [...mergedMap.values()].sort(
    (a, b) => a.d.localeCompare(b.d) || a.sessionId.localeCompare(b.sessionId) || a.model.localeCompare(b.model),
  );
  const nextStore = {
    version: STORE_VERSION,
    retentionMonths: RETENTION_MONTHS,
    updatedAt: new Date(builtAt).toISOString(),
    buckets: storeBuckets,
  };
  const storePersisted = storeDisabled() ? false : writeStore(nextStore);

  const totals = {
    credits: 0,
    tokens: 0,
    inputCached: 0,
    inputUncached: 0,
    output: 0,
    requests: 0,
    turns: 0,
    externalCalls: 0,
  };
  const modelTotals = new Map();
  const sessionTotals = new Map();
  const sessionModels = new Map();
  const sessionMeta = new Map();
  const projectTotals = new Map();
  for (const bucket of storeBuckets) {
    totals.credits += bucket.credits || 0;
    totals.tokens += bucket.tokens;
    totals.inputCached += bucket.inputCached;
    totals.inputUncached += bucket.inputUncached;
    totals.output += bucket.output;
    totals.requests += bucket.requests;
    totals.turns += bucket.turns;
    totals.externalCalls += bucket.externalCalls;
    modelTotals.set(bucket.model, (modelTotals.get(bucket.model) || 0) + bucket.tokens);
    projectTotals.set(bucket.project, (projectTotals.get(bucket.project) || 0) + bucket.tokens);
    sessionTotals.set(bucket.sessionId, (sessionTotals.get(bucket.sessionId) || 0) + bucket.tokens);
    const modelMap = sessionModels.get(bucket.sessionId) || new Map();
    modelMap.set(bucket.model, (modelMap.get(bucket.model) || 0) + bucket.tokens);
    sessionModels.set(bucket.sessionId, modelMap);
    const prev = sessionMeta.get(bucket.sessionId);
    if (!prev) {
      sessionMeta.set(bucket.sessionId, {
        id: bucket.sessionId,
        title: bucket.sessionTitle,
        project: bucket.project,
        projectPath: bucket.projectPath,
        lastDay: bucket.d,
      });
    } else if (bucket.d >= prev.lastDay) {
      prev.lastDay = bucket.d;
      prev.title = bucket.sessionTitle || prev.title;
      prev.project = bucket.project || prev.project;
      prev.projectPath = bucket.projectPath || prev.projectPath;
    }
  }

  const models = [...modelTotals.keys()].sort((a, b) => modelTotals.get(b) - modelTotals.get(a) || a.localeCompare(b));
  const modelIndex = new Map(models.map((name, index) => [name, index]));
  const primaryModel = (sessionId) => {
    const map = sessionModels.get(sessionId);
    if (!map || map.size === 0) return "未知模型";
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  };
  const sessions = [...sessionMeta.values()]
    .map((item) => {
      const live = sessionMap.get(item.id);
      return {
        ...item,
        modelDisplay: primaryModel(item.id),
        teamId: live?.teamId || null,
        teamRole: live?.teamRole || null,
        teamName: live?.teamName || null,
        teamMemberName: live?.teamMemberName || null,
        teamMemberRole: live?.teamMemberRole || null,
      };
    })
    .sort((a, b) => (sessionTotals.get(b.id) || 0) - (sessionTotals.get(a.id) || 0) || String(b.lastDay).localeCompare(String(a.lastDay)));
  const sessionIndex = new Map(sessions.map((item, index) => [item.id, index]));
  const projects = [...projectTotals.keys()].sort((a, b) => projectTotals.get(b) - projectTotals.get(a) || a.localeCompare(b));
  const projectIndex = new Map(projects.map((name, index) => [name, index]));

  const rows = [];
  for (const bucket of storeBuckets) {
    const s = sessionIndex.get(bucket.sessionId);
    const m = modelIndex.get(bucket.model);
    const p = projectIndex.get(bucket.project);
    if (s === undefined || m === undefined || p === undefined) continue;
    rows.push({
      d: bucket.d,
      s,
      m,
      p,
      n: bucket.turns,
      r: bucket.requests,
      c: round4(bucket.credits),
      t: bucket.tokens,
      ca: bucket.inputCached,
      u: bucket.inputUncached,
      o: bucket.output,
      e: bucket.estimated,
      x: bucket.externalCalls,
      pca: bucket.peakCached,
      pu: bucket.peakUncached,
      po: bucket.peakOutput,
      lt: bucket.lastTs || 0,
    });
  }
  rows.sort((a, b) => a.d.localeCompare(b.d) || a.s - b.s || a.m - b.m);

  const dayKeys = [...new Set(rows.map((row) => row.d))].sort();
  const months = [...new Set(dayKeys.map((day) => day.slice(0, 7)))].sort();
  const years = [...new Set(dayKeys.map((day) => day.slice(0, 4)))].sort();

  const now = new Date(builtAt);
  const generatedAt = now.toISOString();
  const cleanSessions = sessions.map((item) => ({
    id: item.id,
    title: item.title,
    project: item.project,
    projectPath: item.projectPath,
    model: item.modelDisplay,
    teamId: item.teamId || null,
    teamRole: item.teamRole || null,
    teamName: item.teamName || null,
    teamMemberName: item.teamMemberName || null,
    teamMemberRole: item.teamMemberRole || null,
  }));
  const fromMonth = storeBuckets.length ? storeBuckets[0].d.slice(0, 7) : cutoffMonth;
  const pricing = buildModelPricing(models);

  const overview = {
    schemaVersion: 1,
    locale: detectInterfaceLanguage() === "en" ? "en" : "zh",
    generatedAt,
    today: {
      year: String(now.getFullYear()),
      month: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`,
      date: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
    },
    retention: {
      months: RETENTION_MONTHS,
      cutoffMonth,
      currentMonth,
      fromMonth,
      toMonth: currentMonth,
      prunedBuckets,
      storedBuckets: storeBuckets.length,
      storeFile: storeDisabled() ? null : storeFile(),
      persisted: storePersisted,
    },
    activity,
    refresh: {
      performed: true,
      reason: options.refreshReason || "manual",
      checkedAt: new Date(builtAt).toISOString(),
      active: Boolean(activity?.active),
      intervalSeconds: 300,
    },
    totals: {
      credits: round4(totals.credits),
      tokens: totals.tokens,
      inputCached: totals.inputCached,
      inputUncached: totals.inputUncached,
      output: totals.output,
      requests: totals.requests,
      turns: totals.turns,
      externalCalls: totals.externalCalls,
      realtime: {
        tokens: totals.tokens,
        inputCached: totals.inputCached,
        inputUncached: totals.inputUncached,
        output: totals.output,
      },
      batch: { tokens: 0, inputCached: 0, inputUncached: 0, output: 0 },
      sessions: cleanSessions.length,
      models: models.length,
      projects: projects.length,
      transcriptFiles: transcripts.length,
      databaseTurns: db.rows.length,
      databaseAvailable: db.available,
      storedBuckets: storeBuckets.length,
      retentionMonths: RETENTION_MONTHS,
    },
    models,
    sessions: cleanSessions,
    projects,
    pricing,
    rows,
    months,
    years,
    build: {
      durationMs: Date.now() - startedAt,
      cacheFile: cacheDisabled() ? null : cacheFile(),
      storeFile: storeDisabled() ? null : storeFile(),
      freshBuckets: freshBuckets.length,
      prunedBuckets,
      storePersisted,
      refreshReason: options.refreshReason || "manual",
    },
  };

  cache.version = CACHE_VERSION;
  cache.files = cache.files || {};
  cache.payloadOutput = cache.payloadOutput || {};
  const payloadKeys = Object.keys(cache.payloadOutput);
  if (payloadKeys.length > 50000) {
    for (const key of payloadKeys.slice(0, payloadKeys.length - 50000)) delete cache.payloadOutput[key];
  }
  writeCache(cache);
  return overview;
}

let memoryCache = { at: 0, fingerprint: null, data: null, promise: null };
const SERVER_BOOT_AT = Date.now();

export async function getUsageOverview({ force = false } = {}) {
  if (memoryCache.promise) {
    if (!force) return memoryCache.promise;
    try {
      await memoryCache.promise;
    } catch {
      // a failed in-flight build must not block a manual refresh
    }
  }
  // 启动保护：Qoder 刚拉起插件时先让主程序完成界面加载，再开始首次数据构建，
  // 避免插件与主程序争抢资源导致启动卡顿。可通过环境变量调整等待时间（毫秒）。
  if (!force && !memoryCache.data) {
    const graceMs = Math.max(0, Number(process.env.QODER_TOKEN_USAGE_STARTUP_DELAY_MS ?? 5000) || 0);
    const remain = graceMs - (Date.now() - SERVER_BOOT_AT);
    if (remain > 0) await sleep(remain);
  }
  const run = async () => {
    const source = await inspectSource();
    if (!force && memoryCache.data && !source.activity.active && source.fingerprint === memoryCache.fingerprint) {
      return {
        ...memoryCache.data,
        refresh: {
          performed: false,
          reason: "idle",
          checkedAt: new Date(nowMs()).toISOString(),
          active: false,
          intervalSeconds: 300,
        },
      };
    }
    const refreshReason = force
      ? "manual"
      : !memoryCache.data
        ? "initial"
        : source.activity.active
          ? "task-active"
          : "source-changed";
    const data = await buildOverview({ source, refreshReason });
    memoryCache = { at: Date.now(), fingerprint: source.fingerprint, data, promise: null };
    return data;
  };
  let promise;
  promise = run().then(
    (result) => {
      if (memoryCache.promise === promise) memoryCache.promise = null;
      return result;
    },
    (error) => {
      if (memoryCache.promise === promise) memoryCache.promise = null;
      throw error;
    },
  );
  memoryCache.promise = promise;
  return promise;
}

let langCache = { value: "", at: 0 };

export function detectInterfaceLanguage() {
  const forced = (process.env.QODER_TOKEN_USAGE_LANG || "").toLowerCase();
  if (forced === "en" || forced === "zh") return forced;
  const now = Date.now();
  if (langCache.value && now - langCache.at < 5 * 60 * 1000) return langCache.value;
  let lang = "zh";
  try {
    const dir = path.join(appDataDir(), "Local Storage", "leveldb");
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".ldb") || name.endsWith(".log"))
      .map((name) => {
        const full = path.join(dir, name);
        let mtime = 0;
        try {
          mtime = fs.statSync(full).mtimeMs;
        } catch {
          // vanished
        }
        return { full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 3);
    const marker = Buffer.from("loop.language", "ascii");
    const zhBytes = Buffer.from("zh", "ascii");
    const enBytes = Buffer.from("en", "ascii");
    const TAIL_BYTES = 512 * 1024;
    for (const file of files) {
      let buf;
      try {
        const stat = fs.statSync(file.full);
        const start = Math.max(0, stat.size - TAIL_BYTES);
        const fd = fs.openSync(file.full, "r");
        try {
          buf = Buffer.alloc(stat.size - start);
          fs.readSync(fd, buf, 0, buf.length, start);
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        continue;
      }
      const idx = buf.lastIndexOf(marker);
      if (idx === -1) continue;
      const after = buf.subarray(idx + marker.length, idx + marker.length + 10);
      if (after.includes(zhBytes)) {
        lang = "zh";
        break;
      }
      if (after.includes(enBytes)) {
        lang = "en";
        break;
      }
    }
  } catch {
    // default zh
  }
  langCache = { value: lang, at: now };
  return lang;
}
