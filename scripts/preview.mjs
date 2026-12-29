// Build a standalone preview HTML for the dashboard.
//   node scripts/preview.mjs [--data demo|local] [--out <file>] [--theme light|dark]

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getUsageOverview } from "../server/usage.mjs";
import { buildModelPricing } from "../server/pricing.mjs";

function allocate(total, weights) {
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / sumW);
  const out = raw.map((v) => Math.floor(v));
  let remain = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  let k = 0;
  while (remain > 0) {
    out[order[k % order.length].i] += 1;
    k += 1;
    remain -= 1;
  }
  return out;
}

export function buildDemoData() {
  const models = ["Qwen3.8-Max", "DeepSeek-V4.1-Flash", "Claude-Sonnet-4.6"];
  const projects = ["qoder", "asterisk-meta"];
  const sessions = [
    { id: "demo-session-1", title: "重构支付模块", project: "qoder", projectPath: "D:\\work\\qoder", model: models[0] },
    { id: "demo-session-2", title: "排查 DNS 故障", project: "asterisk-meta", projectPath: "D:\\work\\asterisk-meta", model: models[1] },
    { id: "demo-session-3", title: "整理发布说明", project: "qoder", projectPath: "D:\\work\\qoder", model: models[2] },
  ];
  const days = [
    "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-07",
    "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-14",
    "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-20", "2026-12-21",
  ];
  const targets = { cached: 32428160, uncached: 2668681, output: 475432, cents: 427 };
  const weights = [];
  for (let d = 0; d < days.length; d += 1) {
    for (let m = 0; m < models.length; m += 1) {
      const dayWave = 0.55 + 0.45 * Math.sin((d / (days.length - 1)) * Math.PI) + 0.18 * Math.cos(d * 1.7 + m);
      const modelWeight = [0.5, 0.32, 0.18][m];
      weights.push(Math.max(0.05, dayWave * modelWeight * (1 + 0.22 * Math.sin(d * 2.3 + m * 1.9))));
    }
  }
  const cached = allocate(targets.cached, weights);
  const uncached = allocate(targets.uncached, weights);
  const output = allocate(targets.output, weights);
  const cents = allocate(targets.cents, weights);
  const rows = [];
  let idx = 0;
  for (let d = 0; d < days.length; d += 1) {
    for (let m = 0; m < models.length; m += 1) {
      const s = m;
      const p = sessions[s].project === "qoder" ? 0 : 1;
      const n = 1 + ((d + m) % 3);
      const r = n * 3 + ((d * 2 + m) % 4);
      rows.push({
        d: days[d],
        s,
        m,
        p,
        n,
        r,
        c: cents[idx] / 100,
        t: cached[idx] + uncached[idx] + output[idx],
        ca: cached[idx],
        u: uncached[idx],
        o: output[idx],
        e: 1,
        lt: Date.parse(`${days[d]}T10:00:00Z`),
      });
      idx += 1;
    }
  }
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  const totals = {
    credits: sum("c"),
    tokens: sum("t"),
    inputCached: sum("ca"),
    inputUncached: sum("u"),
    output: sum("o"),
    requests: sum("r"),
    turns: sum("n"),
    externalCalls: 128,
    realtime: { tokens: sum("t"), inputCached: sum("ca"), inputUncached: sum("u"), output: sum("o") },
    batch: { tokens: 0, inputCached: 0, inputUncached: 0, output: 0 },
    sessions: sessions.length,
    models: models.length,
    projects: projects.length,
    transcriptFiles: 3,
    databaseTurns: rows.length,
    databaseAvailable: true,
  };
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    today: { year: "2026", month: "2026-12", date: "2026-12-29" },
    activity: { active: false, activeSessions: 0, source: "demo", latestActivityAt: null, refreshIntervalSeconds: 300 },
    refresh: { performed: true, reason: "initial", checkedAt: new Date().toISOString(), active: false, intervalSeconds: 300 },
    retention: {
      months: 24,
      cutoffMonth: "2025-01",
      currentMonth: "2026-12",
      fromMonth: "2026-12",
      toMonth: "2026-12",
      prunedBuckets: 0,
      storedBuckets: rows.length,
      storeFile: null,
      persisted: false,
    },
    totals,
    models,
    sessions,
    projects,
    pricing: buildModelPricing(models),
    rows,
    months: ["2026-12"],
    years: ["2026"],
    build: { durationMs: 1, cacheFile: null, storeFile: null, freshBuckets: rows.length, prunedBuckets: 0, storePersisted: false },
  };
}

export function renderPreviewHtml(data, options = {}) {
  const theme = options.theme === "dark" ? "dark" : "light";
  const lang = options.lang === "en" ? "en" : "zh";
  const htmlRaw = fs.readFileSync(new URL("../app/usage.html", import.meta.url), "utf8");
  const script = fs.readFileSync(new URL("../app/usage.js", import.meta.url), "utf8").replaceAll("</script", "<\\/script");
  const previewJson = JSON.stringify({ data, lang, hostContext: { theme, displayMode: "fullscreen" } }).replace(/</g, "\\u003c");
  return htmlRaw.replace(
    "<script>/* APP_SCRIPT */</script>",
    () => `<script>window.__USAGE_PREVIEW__=${previewJson};</script>\n<script>${script}</script>`,
  );
}

async function main() {
  const args = process.argv.slice(2);
  let mode = "demo";
  let out = "";
  let theme = "light";
  let lang = "zh";
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--data") mode = args[++i] === "local" ? "local" : "demo";
    else if (args[i] === "--out") out = args[++i];
    else if (args[i] === "--theme") theme = args[++i] === "dark" ? "dark" : "light";
    else if (args[i] === "--lang") lang = args[++i] === "en" ? "en" : "zh";
  }
  const data = mode === "local" ? await getUsageOverview({ force: true }) : buildDemoData();
  const html = renderPreviewHtml(data, { theme, lang });
  const outPath = path.resolve(out || path.join(os.tmpdir(), `qoder-token-usage-preview-${mode}${lang === "en" ? "-en" : ""}.html`));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, "utf8");
  process.stdout.write(`${outPath}\n`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("preview.mjs")) {
  main().catch((error) => {
    process.stderr.write(`${String(error?.message ?? error)}\n`);
    process.exit(1);
  });
}
