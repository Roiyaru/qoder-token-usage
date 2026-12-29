// Deterministic smoke test on a synthetic Qoder home + SQLite database.
// Uses only temporary directories and never touches real user data.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { buildModelPricing, isPeakTimestamp } from "../server/pricing.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "qoder-token-usage-smoke-"));
const qoderHome = path.join(root, "qoder-home");
const appData = path.join(root, "appdata");
const cachePath = path.join(qoderHome, "token-usage", "index.json");
const projectDir = path.join(qoderHome, "projects", "D--work-demo");
const sessionId = "demo-session-0001";
const oldSessionId = "old-session-0002";
const midSessionId = "mid-session-0003";
const storePath = path.join(path.dirname(cachePath), "usage-store.json");

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function writeFiles() {
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(appData, { recursive: true });
  const lines = [
    { type: "runtime-config", sessionId, model: "byok:cfg-1", contextWindow: 100000, timestamp: "2026-12-01T09:59:59.000Z" },
    {
      type: "user",
      uuid: "u1",
      timestamp: "2026-12-01T10:00:00.000Z",
      requestSetId: "turn-1",
      origin: { kind: "human" },
      businessModelKey: "byok:cfg-1",
      message: { role: "user", content: [{ type: "text", text: "请检查支付模块的缓存命中情况" }] },
    },
    {
      type: "assistant",
      uuid: "a1",
      parentUuid: "u1",
      timestamp: "2026-12-01T02:00:01.000Z",
      message: {
        role: "assistant",
        model: "byok:cfg-1",
        stop_reason: "tool_use",
        content: [
          { type: "thinking", thinking: "先读取支付模块的统计文件" },
          { type: "tool_use", name: "Read", input: { file_path: "src/pay/usage.ts" } },
        ],
      },
    },
    {
      type: "user",
      uuid: "u2",
      parentUuid: "a1",
      timestamp: "2026-12-01T10:00:03.000Z",
      message: { role: "user", content: [{ type: "tool_result", content: "export const usage = { cached: 42 };" }] },
    },
    {
      type: "assistant",
      uuid: "a2",
      parentUuid: "u2",
      timestamp: "2026-12-01T10:00:05.000Z",
      message: {
        role: "assistant",
        model: "byok:cfg-1",
        stop_reason: "end_turn",
        content: [{ type: "text", text: "已读取文件，缓存命中统计位于 src/pay/usage.ts。" }],
      },
    },
    {
      type: "user",
      uuid: "u3",
      timestamp: "2026-12-01T10:00:10.000Z",
      requestSetId: "turn-2",
      origin: { kind: "human" },
      businessModelKey: "byok:cfg-1",
      message: { role: "user", content: [{ type: "text", text: "再给一个简短结论" }] },
    },
    {
      type: "assistant",
      uuid: "a3",
      parentUuid: "u3",
      timestamp: "2026-12-01T10:00:12.000Z",
      message: {
        role: "assistant",
        model: "byok:cfg-1",
        stop_reason: "end_turn",
        content: [
          { type: "text", text: "结论：缓存命中率正常。" },
          { type: "tool_use", name: "WebSearch", input: { query: "prompt cache hit rate" } },
        ],
        usage: {
          input_tokens: 100,
          cache_read_input_tokens: 400,
          cache_creation_input_tokens: 50,
          output_tokens: 20,
          credits: 1.25,
        },
      },
    },
  ];
  fs.writeFileSync(path.join(projectDir, `${sessionId}.jsonl`), `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);

  const db = new DatabaseSync(path.join(appData, "main.sqlite"));
  db.exec(`
    create table chat_sessions (
      session_id text primary key, title text, cwd text, model text,
      created_at integer, updated_at integer, deleted_at integer, extra_json text
    );
    create table chat_session_messages (
      session_id text, message_id text, turn_id text, role text,
      created_at integer, updated_at integer,
      turn_credits real, turn_total_tokens integer,
      payload_hash text, payload_json text
    );
    create table chat_session_context_usage (session_id text primary key, snapshot_json text);
    create table chat_model_preferences (model_key text primary key, context_window integer, reasoning_effort text);
    create table byok_model_capability_metadata (config_id text primary key, model_key text, efforts_json text);
    create table byok_model_profiles (profile_id text primary key, model_key text, model_display_name text, efforts_json text);
  `);
  const insertSession = db.prepare("insert into chat_sessions values (?, ?, ?, ?, ?, ?, ?, ?)");
  const teamExtra = (role, agentId) =>
    JSON.stringify({
      discussionTeamContext: {
        discussionTeamId: "team-smoke-0001",
        role,
        memberIds: ["internal-member-1", "internal-member-2"],
        leaderInstructions: "internal leader instructions must not leak",
        presentation: {
          name: "编程开发",
          members: [
            { id: "agent:default", name: "Qoder · lan", role: "leader" },
            { id: "agent:fullstack", name: "软件开发专家团 · 全栈工程师", role: "member" },
          ],
        },
      },
      lastUsedAgent: { agentId },
    });
  insertSession.run(sessionId, "支付用量排查", "D:\\work\\demo", "byok:cfg-1", Date.parse("2026-12-01T09:59:00Z"), Date.parse("2026-12-01T10:00:12Z"), null, teamExtra("leader", "agent:default"));
  insertSession.run(oldSessionId, "旧会话", "D:\\work\\oldproj", "qwen3.8-max-tp", Date.parse("2024-12-15T08:00:00Z"), Date.parse("2024-12-15T08:05:00Z"), Date.parse("2024-12-15T08:05:00Z"), null);
  insertSession.run(midSessionId, "历史会话", "D:\\work\\midproj", "qwen3.8-max-tp", Date.parse("2025-02-10T08:00:00Z"), Date.parse("2025-02-10T08:05:00Z"), Date.parse("2025-02-10T08:05:00Z"), teamExtra("member", "agent:fullstack"));
  const insertMessage = db.prepare("insert into chat_session_messages values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  insertMessage.run(
    sessionId,
    "m1",
    "turn-1",
    "assistant",
    Date.parse("2026-12-01T10:00:06Z"),
    Date.parse("2026-12-01T10:00:06Z"),
    3.5,
    10000,
    "hash-1",
    JSON.stringify({ turnMetrics: { turnCount: 2, durationMs: 5000 }, parts: [{ type: "thinking", text: "步骤" }, { type: "text", text: "回答" }] }),
  );
  insertMessage.run(
    sessionId,
    "m2",
    "turn-2",
    "assistant",
    Date.parse("2026-12-01T10:00:13Z"),
    Date.parse("2026-12-01T10:00:13Z"),
    null,
    600,
    "hash-2",
    JSON.stringify({ turnMetrics: { turnCount: 1 }, parts: [{ type: "text", text: "结论：缓存命中率正常。" }] }),
  );
  insertMessage.run(
    oldSessionId,
    "m3",
    "old-turn",
    "assistant",
    Date.parse("2024-12-15T08:04:00Z"),
    Date.parse("2024-12-15T08:04:00Z"),
    2.0,
    5000,
    "hash-3",
    JSON.stringify({ turnMetrics: { turnCount: 4 }, parts: [{ type: "text", text: "超出24个月期限的旧会话" }] }),
  );
  insertMessage.run(
    midSessionId,
    "m4",
    "mid-turn",
    "assistant",
    Date.parse("2025-02-10T08:04:00Z"),
    Date.parse("2025-02-10T08:04:00Z"),
    1.0,
    1200,
    "hash-4",
    JSON.stringify({
      turnMetrics: { turnCount: 3 },
      parts: [
        { type: "text", text: "保留在24个月窗口内的历史会话" },
        { type: "tool", tool: { name: "mcp_call", input: {} } },
        { type: "tool", tool: { name: "Read", input: {} } },
        { type: "tool", tool: { name: "WebSearch", input: { query: "qoder" } } },
      ],
    }),
  );
  db.prepare("insert into chat_session_context_usage values (?, ?)").run(sessionId, JSON.stringify({ percentage: 0.42 }));
  db.prepare("insert into chat_model_preferences values (?, ?, ?)").run("auto", 1000000, null);
  db.prepare("insert into byok_model_capability_metadata values (?, ?, ?)").run("cfg-1", "deepseek-v4.1-flash-tp", "[\"high\"]");
  db.prepare("insert into byok_model_capability_metadata values (?, ?, ?)").run("cfg-2", "qwen3.8-max-tp", "[]");
  db.prepare("insert into byok_model_profiles values (?, ?, ?, ?)").run("cfg-1", "deepseek-v4.1-flash-tp", null, "[]");
  db.close();
}

function deleteSessionMessages(targetSessionId) {
  const db = new DatabaseSync(path.join(appData, "main.sqlite"));
  db.prepare("delete from chat_session_messages where session_id = ?").run(targetSessionId);
  db.close();
}

function openActiveTurn() {
  const db = new DatabaseSync(path.join(appData, "main.sqlite"));
  db.prepare("insert into chat_session_messages values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    sessionId,
    "m-active-user",
    "active-turn",
    "user",
    Date.parse("2026-12-01T11:00:00Z"),
    Date.parse("2026-12-01T11:00:00Z"),
    null,
    null,
    null,
    null,
  );
  db.close();
}

function completeActiveTurn() {
  const db = new DatabaseSync(path.join(appData, "main.sqlite"));
  db.prepare("insert into chat_session_messages values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    sessionId,
    "m-active-assistant",
    "active-turn",
    "assistant",
    Date.parse("2026-12-01T11:00:05Z"),
    Date.parse("2026-12-01T11:00:05Z"),
    0.25,
    400,
    "hash-active",
    JSON.stringify({ turnMetrics: { turnCount: 1 }, parts: [{ type: "text", text: "进行中的任务已完成" }] }),
  );
  db.close();
}

function jsonRpcSession(env) {
  const proc = spawn(process.execPath, [path.resolve("server/index.mjs")], {
    cwd: process.cwd(),
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  const lines = [];
  let stderr = "";
  proc.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    let index;
    while ((index = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) lines.push(JSON.parse(line));
    }
  });
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  const request = (message) =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(() => {
        const hit = lines.find((item) => item.id === message.id);
        if (hit) {
          clearInterval(timer);
          resolve(hit);
        } else if (Date.now() - started > 15000) {
          clearInterval(timer);
          reject(new Error(`MCP request timeout (${message.method}); stderr: ${stderr}`));
        }
      }, 20);
      proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    });
  return { proc, request };
}

async function main() {
  writeFiles();
  const env = {
    QODER_TOKEN_USAGE_HOME: qoderHome,
    QODER_TOKEN_USAGE_APPDATA: appData,
    QODER_TOKEN_USAGE_CACHE: cachePath,
    QODER_TOKEN_USAGE_NOW: "2026-12-22T12:00:00Z",
    QODER_TOKEN_USAGE_LANG: "zh",
  };
  Object.assign(process.env, env);
  const { getUsageOverview, parseTeamContext } = await import(`../server/usage.mjs?smoke=${Date.now()}`);

  const parsedTeam = parseTeamContext(
    JSON.stringify({
      discussionTeamContext: {
        discussionTeamId: "team-x",
        role: " MEMBER ",
        presentation: { name: " 编程开发 ", members: [{ id: "agent:1", name: "审查员", role: "member" }] },
      },
      lastUsedAgent: { agentId: "agent:1" },
    }),
  );
  assert(
    parsedTeam &&
      parsedTeam.teamId === "team-x" &&
      parsedTeam.teamRole === "member" &&
      parsedTeam.teamName === "编程开发" &&
      parsedTeam.teamMemberName === "审查员" &&
      parsedTeam.teamMemberRole === "member",
    "parseTeamContext should parse member metadata",
  );
  assert(
    Object.keys(parsedTeam).sort().join(",") === "teamId,teamMemberName,teamMemberRole,teamName,teamRole",
    "parseTeamContext must expose only safe display fields",
  );
  const leaderFallback = parseTeamContext({
    discussionTeamContext: {
      discussionTeamId: "team-y",
      role: "leader",
      presentation: { name: "x".repeat(400), members: [{ id: "a", name: "Lead", role: "leader" }] },
    },
  });
  assert(
    leaderFallback &&
      leaderFallback.teamRole === "leader" &&
      leaderFallback.teamMemberName === "Lead" &&
      leaderFallback.teamName.length === 128,
    "parseTeamContext should fall back to leader member and truncate long text",
  );
  assert(
    parseTeamContext("{bad json") === null &&
      parseTeamContext(null) === null &&
      parseTeamContext({ discussionTeamContext: {} }) === null &&
      parseTeamContext({ discussionTeamContext: { discussionTeamId: "   " } }) === null,
    "parseTeamContext should reject malformed or empty team context",
  );
  const unknownRole = parseTeamContext({
    discussionTeamContext: { discussionTeamId: "team-z", role: "observer", presentation: { name: "n" } },
  });
  assert(
    unknownRole && unknownRole.teamRole === null && unknownRole.teamMemberName === null && unknownRole.teamMemberRole === null,
    "unknown team role should be null",
  );

  const first = await getUsageOverview({ force: true });
  const t = first.totals;
  assert(Math.abs(t.credits - 5.75) < 1e-9, `credits should be 5.75, got ${t.credits}`);
  assert(t.tokens === 11800, `tokens should be 11800, got ${t.tokens}`);
  assert(t.turns === 3, `turns should be 3, got ${t.turns}`);
  assert(t.externalCalls === 3, `externalCalls should be 3, got ${t.externalCalls}`);
  assert(t.sessions === 2, `sessions should retain window sessions only, got ${t.sessions}`);
  assert(t.models === 2, `models should be 2, got ${t.models}`);
  assert(t.inputCached > 0 && t.inputUncached > 0 && t.output > 0, "cached/uncached/output should all be positive");
  assert(t.inputCached + t.inputUncached + t.output === t.tokens, "token split must sum to total");
  assert(first.rows.reduce((sum, row) => sum + row.t, 0) === t.tokens, "row tokens must sum to total");
  assert(first.rows.reduce((sum, row) => sum + row.c, 0).toFixed(2) === "5.75", "row credits must sum to total");
  assert(first.rows.some((row) => row.t === 1200), "24-month window historical turn must be included");
  assert(first.rows.every((row) => row.d >= "2025-01-01"), "records outside the 24-month window must be excluded");
  assert(first.rows.filter((row) => row.t === 10000 || row.t === 600).every((row) => row.ca > 0 && row.u > 0 && row.o > 0), "transcript-matched turns must split tokens");
  assert(first.models.includes("DeepSeek-V4.1-Flash"), `resolved model name missing: ${first.models.join(", ")}`);
  assert(first.models.includes("Qwen3.8-Max"), `resolved model name missing: ${first.models.join(", ")}`);
  assert(first.pricing?.meta?.arenaModels >= 100, "bundled Arena price catalog should be present");
  assert(first.pricing?.meta?.exchangeRate?.rate > 0 && first.pricing.meta.exchangeRate.publishedAt, "BOC USD/CNY exchange rate missing");
  assert(first.pricing?.meta?.peakPricing?.peakWindows?.length === 2, "peak pricing schedule missing");
  assert(first.pricing?.meta?.cnyModels >= 40, "Chinese models should use native CNY pricing");
  assert(
    first.pricing?.byModel?.["DeepSeek-V4.1-Flash"]?.currency === "CNY" &&
      first.pricing.byModel["DeepSeek-V4.1-Flash"].input === 1 &&
      first.pricing.byModel["DeepSeek-V4.1-Flash"].cachedInput === 0.02 &&
      first.pricing.byModel["DeepSeek-V4.1-Flash"].output === 4,
    "DeepSeek CNY price lookup mismatch",
  );
  assert(
    first.pricing?.byModel?.["DeepSeek-V4.1-Flash"]?.peak?.input === 2 &&
      first.pricing.byModel["DeepSeek-V4.1-Flash"].peak.cachedInput === 0.04 &&
      first.pricing.byModel["DeepSeek-V4.1-Flash"].peak.output === 8,
    "DeepSeek CNY peak price lookup mismatch",
  );
  assert(
    first.pricing?.byModel?.["Qwen3.8-Max"]?.currency === "CNY" &&
      first.pricing.byModel["Qwen3.8-Max"].input === 12 &&
      first.pricing.byModel["Qwen3.8-Max"].cachedInput === 1.5 &&
      first.pricing.byModel["Qwen3.8-Max"].output === 36,
    "Qwen3.8-Max CNY price lookup mismatch",
  );
  const qwen4AliasPricing = buildModelPricing(["Qwen4.0-Max", "qwen4.0-max", "Qwen4.0 Max", "Qwen 4.0 Max"]);
  for (const alias of ["Qwen4.0-Max", "qwen4.0-max", "Qwen4.0 Max", "Qwen 4.0 Max"]) {
    const entry = qwen4AliasPricing.byModel[alias];
    assert(
      entry?.name === "Qwen4 Max" &&
        entry.currency === "CNY" &&
        entry.input === 10 &&
        entry.cachedInput === 0.5 &&
        entry.output === 30,
      `${alias} should resolve to Qwen4 Max CNY 10/0.5/30`,
    );
  }
  assert(qwen4AliasPricing.missing.length === 0, `Qwen4 alias lookups must resolve: ${qwen4AliasPricing.missing.join(", ")}`);
  const mixedPricing = buildModelPricing(["Claude-Sonnet-4.6", "GLM5.4", "MiniMax-M4", "MiMo-V2.6-Pro"]);
  assert(mixedPricing.byModel["Claude-Sonnet-4.6"]?.currency === "USD" && mixedPricing.byModel["Claude-Sonnet-4.6"].input === 3, "foreign model should keep USD pricing");
  assert(mixedPricing.byModel["GLM5.4"]?.currency === "CNY" && mixedPricing.byModel["GLM5.4"].input === 8 && mixedPricing.byModel["GLM5.4"].output === 28, "GLM5.4 CNY price mismatch");
  assert(mixedPricing.byModel["MiniMax-M4"]?.currency === "CNY" && mixedPricing.byModel["MiniMax-M4"].input === 5 && mixedPricing.byModel["MiniMax-M4"].output === 20, "MiniMax-M4 CNY price mismatch");
  assert(mixedPricing.byModel["MiMo-V2.6-Pro"]?.currency === "CNY" && mixedPricing.byModel["MiMo-V2.6-Pro"].input === 3 && mixedPricing.byModel["MiMo-V2.6-Pro"].output === 6, "MiMo CNY price mismatch");
  assert(first.pricing?.missing?.length === 0, `all used models should resolve pricing: ${first.pricing?.missing?.join(", ")}`);
  assert(first.rows.every((row) => Number.isFinite(row.lt) && Number.isFinite(row.pca) && Number.isFinite(row.pu) && Number.isFinite(row.po)), "rows must carry last-used and peak token fields");
  const mixedPeakRow = first.rows.find((row) => row.d === "2026-12-01");
  assert(
    mixedPeakRow && mixedPeakRow.pu > 0 && mixedPeakRow.pu < mixedPeakRow.u && mixedPeakRow.po > 0 && mixedPeakRow.po < mixedPeakRow.o,
    `turn with mixed peak/off-peak request timestamps must split tokens proportionally: ${JSON.stringify(mixedPeakRow)}`,
  );
  assert(isPeakTimestamp("2026-12-01T02:00:00Z") === true, "Tuesday 10:00 Beijing should be peak");
  assert(isPeakTimestamp("2026-12-01T04:00:00Z") === false, "Tuesday 12:00 Beijing lunch break should be off-peak");
  assert(isPeakTimestamp("2026-12-01T10:00:00Z") === false, "Tuesday 18:00 Beijing boundary should be off-peak");
  assert(isPeakTimestamp("2026-12-05T02:00:00Z") === false, "Saturday should be off-peak");
  assert(isPeakTimestamp("2026-10-01T02:00:00Z") === false, "Chinese statutory holiday should be off-peak");
  assert(isPeakTimestamp("2026-09-20T02:00:00Z") === false, "adjusted Sunday workday should still be off-peak");
  assert(first.sessions.some((session) => session.title === "历史会话"), "in-window deleted historical session should be kept");
  assert(!first.sessions.some((session) => session.title === "旧会话"), "expired historical session must be excluded");
  const leaderSession = first.sessions.find((session) => session.id === sessionId);
  const memberSession = first.sessions.find((session) => session.id === midSessionId);
  assert(
    leaderSession &&
      leaderSession.teamId === "team-smoke-0001" &&
      leaderSession.teamRole === "leader" &&
      leaderSession.teamName === "编程开发" &&
      leaderSession.teamMemberName === "Qoder · lan" &&
      leaderSession.teamMemberRole === "leader",
    `leader session team metadata mismatch: ${JSON.stringify(leaderSession)}`,
  );
  assert(
    memberSession &&
      memberSession.teamId === "team-smoke-0001" &&
      memberSession.teamRole === "member" &&
      memberSession.teamName === "编程开发" &&
      memberSession.teamMemberName === "软件开发专家团 · 全栈工程师" &&
      memberSession.teamMemberRole === "member",
    `member session team metadata mismatch: ${JSON.stringify(memberSession)}`,
  );
  assert(
    !JSON.stringify(first.sessions).includes("internal leader instructions") &&
      !JSON.stringify(first.sessions).includes("internal-member-1"),
    "internal team instructions and member ids must not leak into overview payload",
  );
  assert(first.retention.months === 24 && first.retention.cutoffMonth === "2025-01", "retention window mismatch");
  assert(first.retention.storedBuckets === 2 && first.retention.persisted === true, "store buckets mismatch");
  assert(fs.existsSync(cachePath), "parse cache should be written");
  assert(fs.existsSync(storePath), "24-month usage store should be written");
  const storeAfterFirst = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert(storeAfterFirst.retentionMonths === 24 && storeAfterFirst.buckets.length === 2, "store file contents mismatch");
  assert(storeAfterFirst.buckets.every((bucket) => bucket.d >= "2025-01-01"), "store must not contain expired buckets");
  assert(storeAfterFirst.buckets.reduce((sum, bucket) => sum + bucket.externalCalls, 0) === 3, "store external call counts mismatch");

  deleteSessionMessages(midSessionId);
  const second = await getUsageOverview({ force: true });
  assert(second.totals.tokens === t.tokens && second.totals.credits === t.credits, "persisted store should retain source-deleted history");
  assert(second.totals.externalCalls === 3, "persisted store should retain external call counts");
  assert(second.retention.storedBuckets === 2 && second.totals.sessions === 2, "retained store buckets mismatch");

  const idle = await getUsageOverview();
  assert(idle.refresh.performed === false && idle.refresh.reason === "idle" && idle.refresh.active === false, "idle auto check must skip refresh");
  assert(idle.generatedAt === second.generatedAt && idle.totals.tokens === t.tokens, "idle auto check must keep the last snapshot");

  const manual = await getUsageOverview({ force: true });
  assert(manual.refresh.performed === true && manual.refresh.reason === "manual", "manual force refresh must rebuild");

  openActiveTurn();
  const active = await getUsageOverview();
  assert(
    active.refresh.performed === true && active.refresh.reason === "task-active" && active.refresh.active === true,
    "active task must trigger refresh",
  );
  assert(active.totals.tokens === t.tokens, "in-progress turn has no completed totals yet");

  completeActiveTurn();
  const completed = await getUsageOverview();
  assert(
    completed.refresh.performed === true && completed.refresh.reason === "source-changed" && completed.refresh.active === false,
    "completed task should refresh once as source-changed",
  );
  assert(
    completed.totals.tokens === 12200 && Math.abs(completed.totals.credits - 6.0) < 1e-9 && completed.totals.externalCalls === 3,
    `completed active turn totals mismatch: ${completed.totals.tokens}/${completed.totals.credits}/${completed.totals.externalCalls}`,
  );
  const idleAfterComplete = await getUsageOverview();
  assert(
    idleAfterComplete.refresh.performed === false && idleAfterComplete.refresh.reason === "idle",
    "idle after task completion must skip refresh",
  );

  const { proc, request } = jsonRpcSession(env);
  try {
    const initNoUi = await request({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {} },
    });
    assert(initNoUi.result.serverInfo.name === "qoder-token-usage", "serverInfo.name mismatch");
    const plainTools = await request({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    assert(plainTools.result.tools.length === 2, "host without MCP Apps capability should only see non-entrypoint tools");
    proc.kill();

    const ui = jsonRpcSession(env);
    try {
      const init = await ui.request({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } },
        },
      });
      assert(init.result.serverInfo.version === "0.13.1", "server version mismatch");
      const listed = await ui.request({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
      assert(listed.result.tools.length === 4, "MCP Apps host should see all 4 tools");
      assert(listed.result.tools.every((tool) => tool.name !== "open_token_usage" || tool.icons?.[0]?.src?.startsWith("data:image/png;base64,")), "entrypoint icon missing");
      const resources = await ui.request({ jsonrpc: "2.0", id: 3, method: "resources/list", params: {} });
      const uri = resources.result.resources[0].uri;
      assert(uri === "ui://qoder-token-usage/usage.html", "resource uri mismatch");
      const read = await ui.request({ jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri } });
      const content = read.result.contents[0];
      assert(content.mimeType === "text/html;profile=mcp-app", "resource mime mismatch");
      assert(content._meta["qoder/ui"].preferredDisplayMode === "fullscreen", "preferred display mode mismatch");
      assert(
        content.text.includes("模型用量统计") &&
          content.text.includes("本插件只记录最近24个月的数据") &&
          content.text.includes("Credits 消耗") &&
          content.text.includes("外部能力调用次数") &&
          content.text.includes("Token 消耗") &&
          content.text.includes("总体 Token 消耗") &&
          content.text.includes("Token 总消耗") &&
          content.text.includes("单模型 Token 消耗") &&
          content.text.includes("usage-mode-tabs") &&
          content.text.includes("usage-chart-wrap") &&
          content.text.includes("fmtCompactCredits") &&
          content.text.includes("输入缓存命中率") &&
          content.text.includes("requests-body") &&
          content.text.includes("renderRequestsSection") &&
          content.text.includes("fitSelectWidth") &&
          content.text.includes("fitValueText") &&
          content.text.includes("lastLayoutWidth") &&
          content.text.includes("period-picker") &&
          content.text.includes("buildYearDaySeries") &&
          content.text.includes("requests-mode-tabs") &&
          content.text.includes("requests-model-select") &&
          content.text.includes("会话模型用量与 API 价格") &&
          content.text.includes("session-cost-body") &&
          content.text.includes("session-cost-select") &&
          content.text.includes("renderSessionCostSection") &&
          content.text.includes("估算 API 价格（人民币）") &&
          content.text.includes("总 Token") &&
          content.text.includes("data-session-cost-toggle") &&
          content.text.includes("sessionCostExpanded") &&
          content.text.includes("period-input") &&
          !content.text.includes("period-native") &&
          content.text.includes("fmtCompactTokens") &&
          content.text.includes("日期为本地时区，数据来自本机 Qoder 会话记录，数据每5分钟刷新，无任务进行不刷新。") &&
          content.text.includes("const REFRESH_MS = 5 * 60 * 1000;") &&
          !content.text.includes("账单及用量") &&
          !content.text.includes("年度积分消耗") &&
          !content.text.includes("音频转写总时长") &&
          !content.text.includes("语言模型") &&
          !content.text.includes("语音识别模型") &&
          !content.text.includes("语音合成模型") &&
          !content.text.includes("1 分钟以内"),
        "page markup missing",
      );
      assert(
        content.text.includes("多模型协作会话") &&
          content.text.includes("Multi-model collaboration session") &&
          content.text.includes("clusterSessionCost") &&
          content.text.includes("clusterByTeam") &&
          content.text.includes("team-head-row") &&
          content.text.includes("team-member-row") &&
          content.text.includes("hbar-team") &&
          content.text.includes(".hbar-team::before") &&
          content.text.includes(".data-table tr.team-head-row > td:first-child") &&
          content.text.includes("协作合计（"),
        "team collaboration grouping markup/styles missing",
      );
      const call = await ui.request({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "open_token_usage_global", arguments: {} } });
      assert(call.result.structuredContent.totals.tokens === 12200, "tool call totals mismatch");
      assert(call.result.structuredContent.totals.credits === 6.0, "tool call credits mismatch");
      assert(call.result.structuredContent.totals.externalCalls === 3, "tool call external calls mismatch");
      assert(call.result.content[0].text.includes("12,200") && call.result.content[0].text.includes("外部能力调用 3 次"), "summary text missing counts");
      const overview = await ui.request({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "token_usage_overview", arguments: {} } });
      assert(overview.result.structuredContent.rows.length === first.rows.length, "overview tool rows mismatch");
      assert(
        overview.result.structuredContent.refresh.performed === false && overview.result.structuredContent.refresh.reason === "idle",
        "idle overview tool call should return the cached snapshot",
      );
      const forced = await ui.request({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "token_usage_overview", arguments: { force: true } } });
      assert(forced.result.structuredContent.refresh.performed === true && forced.result.structuredContent.refresh.reason === "manual", "force overview should refresh");
      const bad = await ui.request({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "open_token_usage_global", arguments: { extra: 1 } } });
      assert(bad.result.isError === true, "invalid arguments should be rejected");
      const badForce = await ui.request({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "token_usage_overview", arguments: { force: "yes" } } });
      assert(badForce.result.isError === true, "non-boolean force should be rejected");
      const [concurrentAuto, concurrentForce] = await Promise.all([
        ui.request({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "token_usage_overview", arguments: {} } }),
        ui.request({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "token_usage_overview", arguments: { force: true } } }),
      ]);
      assert(concurrentAuto.result?.structuredContent?.totals?.tokens === 12200, "concurrent auto overview failed");
      assert(
        concurrentForce.result?.structuredContent?.refresh?.performed === true &&
          concurrentForce.result?.structuredContent?.refresh?.reason === "manual",
        "concurrent force overview failed",
      );
    } finally {
      ui.proc.kill();
    }
  } finally {
    proc.kill();
  }

  process.env.QODER_TOKEN_USAGE_NOW = "2027-07-01T12:00:00Z";
  const rolled = await getUsageOverview({ force: true });
  assert(rolled.retention.cutoffMonth === "2025-08", `rolling cutoff mismatch: ${rolled.retention.cutoffMonth}`);
  assert(rolled.retention.prunedBuckets === 1, `expired store buckets should be pruned, got ${rolled.retention.prunedBuckets}`);
  assert(rolled.totals.tokens === 11000, `post-roll totals mismatch: ${rolled.totals.tokens}`);
  assert(Math.abs(rolled.totals.credits - 5.0) < 1e-9, `post-roll credits mismatch: ${rolled.totals.credits}`);
  assert(rolled.totals.sessions === 1 && rolled.rows.length === 1, "expired session should be removed from dashboard");
  assert(
    rolled.sessions.length === 1 && rolled.sessions[0].id === sessionId && rolled.sessions[0].teamId === "team-smoke-0001",
    "rollover retained session should keep team metadata",
  );
  assert(rolled.totals.externalCalls === 1, `post-roll external calls mismatch: ${rolled.totals.externalCalls}`);
  assert(rolled.rows.every((row) => row.d >= "2025-08-01"), "post-roll rows still contain expired days");
  const storeAfterRoll = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert(storeAfterRoll.buckets.length === 1 && storeAfterRoll.buckets[0].d === "2026-12-01", "store file was not pruned on rollover");

  process.stdout.write(
    `smoke ok: tokens=${t.tokens} credits=${t.credits} external=${t.externalCalls} rows=${first.rows.length} models=${first.models.join("/")} sessions=${t.sessions} rollover=${rolled.totals.tokens}/${rolled.totals.credits}/${rolled.totals.externalCalls} pruned=${rolled.retention.prunedBuckets}\n`,
  );
}

main()
  .catch((error) => {
    process.stderr.write(`${error?.stack || error}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });
