// Regenerates server/model-prices.json from the current Arena model inventory
// and official provider pricing catalogs. Run manually when prices change:
//   node scripts/update-model-prices.mjs
// The packaged plugin itself never accesses the network; it reads the bundled
// snapshot only.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputFile = path.join(root, "server", "model-prices.json");

const ARENA_LIST_URL = "https://17nas.com/api/public/llm-leaderboard.php";
const MODELS_DEV_URL = "https://models.dev/api.json";
const BOC_RATES_URL = "https://www.boc.cn/sourcedb/whpj/";

// DeepSeek API time-of-use pricing: peak weekdays 09:00-12:00 and 14:00-18:00
// Beijing time, excluding Chinese statutory holidays; all other times (including
// weekends and holidays) use off-peak rates, which are the catalog base prices.
const PEAK_PRICING_MODELS = new Set([
  "DeepSeek V4.1 Flash",
  "DeepSeek V4.1 Flash 1214",
  "DeepSeek V4 Pro",
  "DeepSeek V4 Flash",
]);
const PEAK_MULTIPLIER = 2;

function dateRange(start, end) {
  const out = [];
  for (let time = Date.parse(`${start}T00:00:00Z`); time <= Date.parse(`${end}T00:00:00Z`); time += 86400000) {
    out.push(new Date(time).toISOString().slice(0, 10));
  }
  return out;
}

const PEAK_PRICING = {
  timezone: "Asia/Shanghai",
  utcOffsetMinutes: 480,
  peakWeekdays: [1, 2, 3, 4, 5],
  peakWindows: [
    ["09:00", "12:00"],
    ["14:00", "18:00"],
  ],
  // Chinese statutory holidays for 2025-2026 (official State Council schedules).
  // Adjusted weekend workdays remain off-peak because only returned weekdays count.
  holidays: [
    ...dateRange("2025-01-01", "2025-01-01"),
    ...dateRange("2025-01-28", "2025-02-04"),
    ...dateRange("2025-04-04", "2025-04-06"),
    ...dateRange("2025-05-01", "2025-05-05"),
    ...dateRange("2025-05-31", "2025-06-02"),
    ...dateRange("2025-10-01", "2025-10-08"),
    ...dateRange("2026-01-01", "2026-01-03"),
    ...dateRange("2026-02-15", "2026-02-23"),
    ...dateRange("2026-04-04", "2026-04-06"),
    ...dateRange("2026-05-01", "2026-05-05"),
    ...dateRange("2026-06-19", "2026-06-21"),
    ...dateRange("2026-09-25", "2026-09-27"),
    ...dateRange("2026-10-01", "2026-10-07"),
  ],
  holidayYears: [2025, 2026],
  note: "Peak hours: Monday-Friday 09:00-12:00 and 14:00-18:00 Asia/Shanghai, excluding Chinese statutory holidays; weekends and holidays are off-peak. Off-peak rates are the listed base prices; peak rates are 2x.",
};

const ORG_PROVIDERS = {
  Anthropic: ["anthropic"],
  OpenAI: ["openai"],
  Google: ["google"],
  DeepSeek: ["deepseek"],
  MiniMax: ["minimax"],
  Xiaomi: ["xiaomi"],
  "Z.AI": ["zai"],
  "Moonshot AI": ["moonshotai"],
  xAI: ["xai"],
  Meta: ["meta"],
  Mistral: ["mistral"],
  Alibaba: ["alibaba"],
  Tencent: ["tencent-tokenhub"],
  StepFun: ["stepfun-ai"],
  "Thinking Machines": ["thinkingmachines"],
  ByteDance: ["volcengine"],
};

// Confirmed mappings where an Arena display name differs from the vendor catalog name.
// A string selects a models.dev provider:id entry; an object supplies an explicit record.
const OVERRIDES = {
  "DeepSeek V4.1 Flash": "deepseek:deepseek-flash",
  "DeepSeek V4.1 Flash 1214": "deepseek:deepseek-flash",
  "Gemini 3 Pro": "opencode:gemini-3-pro",
  "Gemini 3 Flash": "google:gemini-3-flash-preview",
  "GPT-5.2 Chat": "openai:gpt-5.2",
  "Mistral Large": "mistral:mistral-large-latest",
  "Muse Wonder Full": "meta:muse-wonder-1.0",
  // Arena 的无版本号条目；models.dev 仅收录带版本号条目，1.1/1.2/1.3 官方标价一致。
  "Muse Spark": "meta:muse-spark-1.3",
  "Kimi K3.2 Flash": "opencode-go:kimi-k3.2-flash",
  "MiMo V2.5 Pro": "opencode-go:mimo-v2.5-pro",
  "MiMo V2.5": "opencode-go:mimo-v2.5",
  "Qwen3 Max": "edenai:qwen3-max",
  "Inkling 2 Mini": "thinkingmachines:thinkingmachines/Inkling-2-Mini",
  "Inkling Small": "thinkingmachines:thinkingmachines/Inkling-Small",
  "Step 5 Preview": "stepfun-ai:step-5-preview",
  "SubQ Savant 1.5": "subq:subq-savant-1.5",
  "Hy3": "tencent-tokenhub:hy3",
  "Solar Pro 4": { input: 0.15, cachedInput: 0.03, output: 0.6 },
  "Ling 3.2 Flash": { input: 0.3, cachedInput: 0.06, output: 0.9 },
  "Cydonia 24B V4.1 (无审查 / 创作破限)": { input: 0.3, cachedInput: 0.15, output: 0.5 },
  "Dolphin Mistral 24B (Venice Uncensored / 破限版)": { input: 0.1, cachedInput: null, output: 0.45 },
  "Muse Glimmer 1.5": { input: 0.3, cachedInput: 0.04, output: 1.2 },
  "Amazon Ergo": { input: 1, cachedInput: 0.03, output: 3 },
  "Qwen3.8 Flash Next": { input: 0.15, cachedInput: 0.016, output: 0.47 },
  "Qwen3.8 27B": { input: 0.06, cachedInput: null, output: 1.96 },
  "Inkling": { input: 1.2, cachedInput: null, output: 5 },
  "Hy4": { input: 0.417, cachedInput: null, output: 1.2505 },
  "Qwen2.5 72B": { input: 0.36, cachedInput: null, output: 0.4 },
  "Qwen2.5 Coder 32B": { input: 0.66, cachedInput: null, output: 1 },
  "Qwen3.6 Max": { input: null, cachedInput: null, output: null },
};

const ALIASES = {
  "DeepSeek V4.1 Flash 1214": ["DeepSeek-Flash", "DeepSeek-V4.1-Flash", "DeepSeek-V4.1-Flash-1214"],
  "Claude Sonnet 4.6": ["Claude-Sonnet-4.6"],
  "Qwen3.8 Max": ["Qwen3.8-Max"],
  "GLM-5.4": ["GLM5.4"],
  // 本机转录中出现的 Qwen4.0 写法；normalize 后均为 qwen40max。
  "Qwen4 Max": ["Qwen4.0-Max", "qwen4.0-max", "Qwen4.0 Max", "Qwen 4.0 Max", "Qwen-4.0-Max"],
};

// Chinese providers' official mainland-China list prices in CNY per 1M tokens.
// These are billed directly in CNY without BOC conversion; free / limited-free
// promotions are not used (standard list prices only).
const CNY_PRICES = {
  "DeepSeek V4.1 Flash": { input: 1, cachedInput: 0.02, output: 4, peak: { input: 2, cachedInput: 0.04, output: 8 } },
  "DeepSeek V4.1 Flash 1214": { input: 1, cachedInput: 0.02, output: 4, peak: { input: 2, cachedInput: 0.04, output: 8 } },
  "DeepSeek V4 Pro": { input: 4.5, cachedInput: 0.15, output: 13.5, peak: { input: 9, cachedInput: 0.3, output: 27 } },
  "DeepSeek V4 Flash": { input: 1, cachedInput: 0.02, output: 4, peak: { input: 2, cachedInput: 0.04, output: 8 } },
  "DeepSeek V3.2": { input: 2, cachedInput: 0.2, output: 3 },
  "GLM-5.4": { input: 8, cachedInput: 2, output: 28 },
  "GLM-5.3": { input: 8, cachedInput: 2, output: 28 },
  "GLM-5.3 Flash": { input: 0.8, cachedInput: 0.23, output: 2.8 },
  "GLM-5.3 FlashX": { input: 2, cachedInput: 0.57, output: 7 },
  "GLM-5.2": { input: 8, cachedInput: 2, output: 28 },
  "GLM-5.1": { input: 8, cachedInput: 2, output: 28 },
  "GLM-5": { input: 6, cachedInput: 1.5, output: 22 },
  "GLM-4.6": { input: 4, cachedInput: 0.8, output: 16 },
  "MiniMax-M4": { input: 5, cachedInput: 0.3, output: 20 },
  "MiniMax M3.1 Flash": { input: 1, cachedInput: 0.1, output: 4 },
  "MiniMax M3": { input: 2.1, cachedInput: 0.42, output: 8.4 },
  "MiMo V2.6 Pro": { input: 3, cachedInput: 0.025, output: 6 },
  "MiMo V2.6 Flash": { input: 1, cachedInput: 0.02, output: 2 },
  "MiMo V2.5 Pro": { input: 3, cachedInput: 0.025, output: 6 },
  "MiMo V2.5": { input: 1, cachedInput: 0.02, output: 2 },
  "Qwen4 Max": { input: 10, cachedInput: 0.5, output: 30 },
  "Qwen3.8 Max": { input: 12, cachedInput: 1.5, output: 36 },
  "Qwen4 35B A3B": { input: 0.4, cachedInput: 0.02, output: 2.4 },
  "Qwen3.8 Flash Next": { input: 0.8, cachedInput: 0.1, output: 2.7 },
  "Qwen3.8 27B": { input: 3, cachedInput: 0.6, output: 12 },
  "Qwen3.7 Max": { input: 12, cachedInput: 2.4, output: 36 },
  "Qwen3.7 Plus": { input: 2, cachedInput: 0.4, output: 8 },
  "Qwen3.5 397B": { input: 1.2, cachedInput: null, output: 7.2 },
  "Qwen3 Max": { input: 2.5, cachedInput: 0.25, output: 10 },
  "Qwen3 Coder 480B": { input: 6, cachedInput: null, output: 24 },
  "Qwen2.5 72B": { input: 4, cachedInput: null, output: 12 },
  "Qwen2.5 Coder 32B": { input: 2, cachedInput: null, output: 6 },
  "Kimi K3.2 Flash": { input: 2, cachedInput: 0.04, output: 8 },
  "Kimi K3.1 Pro": { input: 13, cachedInput: 1.3, output: 68 },
  "Kimi K3": { input: 20, cachedInput: 2, output: 100 },
  "Kimi K2.6": { input: 6.5, cachedInput: 1.1, output: 27 },
  "Kimi K2.5": { input: 4, cachedInput: null, output: 21 },
  "Kimi K2.7 Code": { input: 6.5, cachedInput: 1.3, output: 27 },
  "Hy4": { input: 6, cachedInput: 0.3, output: 18 },
  "Hy3": { input: 1, cachedInput: 0.25, output: 4 },
  "Seed 2.1 Turbo": { input: 3, cachedInput: 0.6, output: 15 },
  "Step 5 Preview": { input: 7, cachedInput: 0.7, output: 20 },
  "Ling 3.2 Flash": { input: 2, cachedInput: 0.4, output: 6 },
  "Ling 3.3 Flash": { input: 2.2, cachedInput: 0.22, output: 8.8 },
};

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

function orgKey(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text === "z.ai" || text === "zhipu ai" || text === "zhipuai") return "Z.AI";
  if (text === "moonshot ai" || text === "moonshotai") return "Moonshot AI";
  if (text === "meta") return "Meta";
  if (text === "openai") return "OpenAI";
  if (text === "anthropic") return "Anthropic";
  if (text === "google") return "Google";
  if (text === "deepseek") return "DeepSeek";
  if (text === "minimax") return "MiniMax";
  if (text === "xiaomi") return "Xiaomi";
  if (text === "xai") return "xAI";
  if (text === "mistral") return "Mistral";
  if (text === "alibaba") return "Alibaba";
  if (text === "tencent") return "Tencent";
  if (text === "stepfun") return "StepFun";
  if (text === "thinking machines") return "Thinking Machines";
  if (text === "bytedance") return "ByteDance";
  return String(value || "").trim();
}

function roundPrice(value) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  const n = Number(value);
  return Math.round(n * 1e6) / 1e6;
}

function priceRecord(cost) {
  if (!cost) return null;
  const input = roundPrice(cost.input);
  const output = roundPrice(cost.output);
  const cachedInput = roundPrice(cost.cache_read);
  if (input == null || output == null) return null;
  // Exclude free / limited-free promotions; only billable list prices are kept.
  if (!(input > 0) || !(output > 0)) return null;
  return { input, cachedInput, output };
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "qoder-token-usage-price-updater/1.0" },
  });
  if (!response.ok) throw new Error(`${url} responded ${response.status}`);
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "qoder-token-usage-price-updater/1.0" },
  });
  if (!response.ok) throw new Error(`${url} responded ${response.status}`);
  return response.text();
}

function parseBocUsdRate(html) {
  const rowMatch = html.match(/<tr[^>]*data-currency=['"]美元['"][^>]*>([\s\S]*?)<\/tr>/i);
  if (!rowMatch) throw new Error("USD row not found in BOC FX page");
  const cells = [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((match) =>
    match[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
  );
  const toRate = (cell) => {
    const value = Number(cell);
    return Number.isFinite(value) && value > 0 ? Math.round((value / 100) * 1e6) / 1e6 : null;
  };
  const rates = {
    spotBuy: toRate(cells[1]),
    cashBuy: toRate(cells[2]),
    spotSell: toRate(cells[3]),
    cashSell: toRate(cells[4]),
    bocMid: toRate(cells[5]),
  };
  if (!rates.spotSell) throw new Error(`Unable to parse BOC USD spot selling rate: ${JSON.stringify(cells)}`);
  return {
    pair: "USD/CNY",
    currency: "CNY",
    rate: rates.spotSell,
    column: "现汇卖出价",
    quote: Number(cells[3]),
    quoteUnit: "CNY per 100 USD",
    publishedAt: cells[6] ? cells[6].replaceAll("/", "-") : null,
    source: "Bank of China (BOC) 外汇牌价",
    sourceUrl: BOC_RATES_URL,
    rates,
  };
}

async function main() {
  const [arena, catalog, bocResult] = await Promise.all([
    fetchJson(ARENA_LIST_URL),
    fetchJson(MODELS_DEV_URL),
    fetchText(BOC_RATES_URL)
      .then((html) => ({ value: parseBocUsdRate(html) }))
      .catch((error) => ({ error })),
  ]);
  let exchangeRate = bocResult.value || null;
  if (!exchangeRate) {
    let previous = null;
    try {
      previous = JSON.parse(fs.readFileSync(outputFile, "utf8"))?.exchangeRate || null;
    } catch {
      previous = null;
    }
    if (!previous?.rate) throw bocResult.error || new Error("BOC exchange rate unavailable");
    exchangeRate = previous;
    process.stderr.write(`BOC FX fetch failed, kept previous rate: ${String(bocResult.error?.message ?? bocResult.error)}\n`);
  }
  const arenaModels = Array.isArray(arena.models) ? arena.models : [];

  const catalogIndex = new Map();
  for (const [provider, providerData] of Object.entries(catalog)) {
    for (const [modelId, model] of Object.entries(providerData.models || {})) {
      const key = normalize(model.name);
      if (!key) continue;
      if (!catalogIndex.has(provider)) catalogIndex.set(provider, new Map());
      const providerIndex = catalogIndex.get(provider);
      if (!providerIndex.has(key)) providerIndex.set(key, []);
      providerIndex.get(key).push({
        provider,
        modelId,
        name: model.name,
        cost: model.cost,
        context: model.limit?.context ?? null,
      });
    }
  }

  const catalogEntry = (provider, modelId) => {
    const model = catalog[provider]?.models?.[modelId];
    if (!model) return null;
    return {
      provider,
      modelId,
      name: model.name,
      cost: model.cost,
      context: model.limit?.context ?? null,
    };
  };

  let officialCount = 0;
  let cnyCount = 0;
  let fallbackCount = 0;
  let unavailableCount = 0;
  const models = [];

  for (const item of arenaModels) {
    const name = String(item.display_name || "").trim();
    if (!name) continue;
    let price = null;
    let source = "unavailable";
    let currency = "USD";
    let peak = null;
    let ref = null;
    let context = Number.isFinite(Number(item.context_length)) ? Number(item.context_length) : null;

    const cny = CNY_PRICES[name];
    if (cny) {
      price = {
        input: roundPrice(cny.input),
        cachedInput: roundPrice(cny.cachedInput),
        output: roundPrice(cny.output),
      };
      if (price.input == null && price.output == null) {
        price = null;
        source = "unavailable";
      } else {
        source = "official-cn";
        currency = "CNY";
      }
      if (price && cny.peak) {
        peak = {
          input: roundPrice(cny.peak.input),
          cachedInput: roundPrice(cny.peak.cachedInput),
          output: roundPrice(cny.peak.output),
        };
      }
    } else {
      const override = OVERRIDES[name];
      if (override && typeof override === "object") {
        price = {
          input: roundPrice(override.input),
          cachedInput: roundPrice(override.cachedInput),
          output: roundPrice(override.output),
        };
        if (price.input == null && price.output == null) {
          price = null;
        } else {
          source = "vendor-list";
        }
      } else if (typeof override === "string" && override.includes(":")) {
        const [provider, ...rest] = override.split(":");
        const entry = catalogEntry(provider, rest.join(":"));
        if (entry) {
          price = priceRecord(entry.cost);
          ref = `${entry.provider}/${entry.modelId}`;
          if (entry.context && !context) context = entry.context;
          source = ORG_PROVIDERS[orgKey(item.org)]?.includes(entry.provider) ? "official" : "catalog";
        }
      }

      if (!price && override === undefined) {
        const providers = ORG_PROVIDERS[orgKey(item.org)] || [];
        const key = normalize(name);
        for (const provider of providers) {
          const hit = catalogIndex.get(provider)?.get(key)?.[0];
          if (!hit) continue;
          const record = priceRecord(hit.cost);
          if (!record) continue;
          price = record;
          ref = `${hit.provider}/${hit.modelId}`;
          context = context || hit.context || null;
          source = "official";
          break;
        }
      }

      if (!price && override === undefined) {
        const input = roundPrice(item.price_in);
        const output = roundPrice(item.price_out);
        // Skip free / limited-free promotions; only billable list prices are kept.
        if (input != null && output != null && input > 0 && output > 0) {
          price = { input, cachedInput: null, output };
          source = "vendor-list";
        }
      }

      if (price && PEAK_PRICING_MODELS.has(name)) {
        peak = {
          input: roundPrice(price.input * PEAK_MULTIPLIER),
          cachedInput: price.cachedInput == null ? null : roundPrice(price.cachedInput * PEAK_MULTIPLIER),
          output: roundPrice(price.output * PEAK_MULTIPLIER),
        };
      }
    }

    if (price) {
      if (source === "official-cn") cnyCount += 1;
      else if (source === "official") officialCount += 1;
      else fallbackCount += 1;
    } else {
      unavailableCount += 1;
    }

    const entry = {
      name,
      org: item.org || "",
      currency,
      input: price?.input ?? null,
      cachedInput: price?.cachedInput ?? null,
      output: price?.output ?? null,
      source,
    };
    if (price && peak) {
      entry.peakPricing = true;
      entry.peak = {
        input: peak.input,
        cachedInput: peak.cachedInput == null ? null : peak.cachedInput,
        output: peak.output,
      };
    }
    if (ref) entry.ref = ref;
    if (context) entry.context = context;
    if (ALIASES[name]) entry.aliases = ALIASES[name];
    models.push(entry);
  }

  const snapshot = {
    schemaVersion: 1,
    source: "Arena model inventory + official provider API pricing (CNY for China models, BOC-converted USD for foreign models)",
    arenaList: ARENA_LIST_URL,
    priceCatalog: MODELS_DEV_URL,
    arenaDate: arena.generated_at || null,
    updatedAt: new Date().toISOString().slice(0, 10),
    currency: "USD",
    displayCurrency: "CNY",
    unit: "per 1M tokens",
    exchangeRate,
    peakPricing: PEAK_PRICING,
    arenaModels: arenaModels.length,
    pricedModels: models.filter((model) => model.input != null || model.output != null).length,
    cnyModels: models.filter((model) => model.currency === "CNY" && model.input != null && model.output != null).length,
    models,
  };
  fs.writeFileSync(outputFile, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  process.stdout.write(
    `wrote ${path.relative(root, outputFile)}: ${models.length} Arena models, ` +
      `${snapshot.pricedModels} priced (cny=${cnyCount}, official=${officialCount}, fallback=${fallbackCount}, unavailable=${unavailableCount}), ` +
      `BOC USD/CNY ${exchangeRate.rate} (${exchangeRate.publishedAt || "time unknown"})\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`${String(error?.stack ?? error)}\n`);
  process.exit(1);
});
