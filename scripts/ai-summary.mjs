#!/usr/bin/env node
/* ==========================================================================
   EconEko — AI summaries
   Generates a short plain-language summary for Singapore, the U.S. and the
   combined dashboard. Uses any OpenAI-compatible chat-completions endpoint
   (OpenRouter, NVIDIA NIM, DeepSeek, Groq, OpenAI, Gemini-compatible, etc.).
   If no key/model is configured — or the model returns a number that is not
   in the data — it falls back to a deterministic template.

   Usage:
     node scripts/ai-summary.mjs [--force]

   Environment:
     AI_API_KEY / OPENROUTER_API_KEY   API key (required for AI summaries)
     AI_BASE_URL                       base URL of the provider, e.g.
                                       https://openrouter.ai/api/v1
                                       https://integrate.api.nvidia.com/v1
                                       https://api.deepseek.com/v1
                                       https://api.openai.com/v1
                                       https://generativelanguage.googleapis.com/v1beta/openai/
     AI_MODEL                          model ID for that provider
     AI_MODEL_FALLBACKS                comma-separated fallback model IDs
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { sleep } from "./lib/http.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_PATH = path.join(ROOT, "data", "live.json");

const FORCE = process.argv.includes("--force");
const PROMPT_VERSION = "explanatory-v2";
const API_KEY = (process.env.OPENROUTER_API_KEY || process.env.AI_API_KEY || "").trim();
const BASE_URL = (process.env.AI_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
const MODELS = [
  process.env.AI_MODEL,
  ...(process.env.AI_MODEL_FALLBACKS || "").split(",")
]
  .map((model) => (model || "").trim())
  .filter(Boolean);

/* --------------------------------------------------------------- templates */

const isNegative = (value) => String(value || "").trim().startsWith("-");
const asNumber = (value) => {
  const n = Number(String(value ?? "").replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const withoutPlus = (value) => String(value ?? "").replace(/^\+/, "");
const magnitude = (value) => {
  const n = asNumber(value);
  return n == null ? withoutPlus(value) : Math.abs(n).toFixed(1);
};
const direction = (value) => {
  const n = asNumber(value);
  if (n == null || n === 0) return "was unchanged";
  return n > 0 ? "rose" : "fell";
};
const payrollText = (item) => {
  const value = withoutPlus(item.value);
  if (/k/i.test(value)) return `${value} jobs`;
  if (/k/i.test(item.unit || "")) return `${value}K jobs`;
  return `${value} jobs`;
};

function indicatorList(region) {
  return Object.entries(region.summary || {})
    .filter(([, item]) => item)
    .map(([key, item]) => ({
      key,
      label: item.label,
      value: item.value,
      unit: item.unit,
      period: item.period,
      change: item.change,
      changeLabel: item.changeLabel,
      source: item.source
    }));
}

function templateSingapore(region) {
  const s = region.summary || {};
  const parts = [];

  if (s.gdp) parts.push(`Real GDP growth was ${withoutPlus(s.gdp.value)}% year on year in ${s.gdp.period}.`);
  if (s.cpi) parts.push(`Consumer-price inflation was ${withoutPlus(s.cpi.value)}% year on year in ${s.cpi.period}.`);
  if (s.unemployment) parts.push(`The unemployment rate was ${s.unemployment.value}% in ${s.unemployment.period}.`);
  if (s.merchandiseExports) {
    parts.push(`Merchandise exports ${direction(s.merchandiseExports.value)} ${magnitude(s.merchandiseExports.value)}% year on year in ${s.merchandiseExports.period}.`);
  }
  if (s.servicesExports) {
    parts.push(`Services exports ${direction(s.servicesExports.value)} ${magnitude(s.servicesExports.value)}% year on year in ${s.servicesExports.period}.`);
  }
  if (s.retailSales) {
    parts.push(`Retail sales ${direction(s.retailSales.value)} ${magnitude(s.retailSales.value)}% year on year in ${s.retailSales.period}.`);
  }
  if (s.industrialProduction) {
    parts.push(`Industrial production ${direction(s.industrialProduction.value)} ${magnitude(s.industrialProduction.value)}% year on year in ${s.industrialProduction.period}.`);
  }
  if (s.totalTrade) {
    parts.push(`Total merchandise trade was S$${s.totalTrade.value} billion in ${s.totalTrade.period}.`);
  }

  return parts.join(" ");
}

function templateUnitedStates(region) {
  const s = region.summary || {};
  const parts = [];

  if (s.gdp) {
    const value = magnitude(s.gdp.value);
    const gdpWord = isNegative(s.gdp.value) ? "contracted at a" : asNumber(s.gdp.value) === 0 ? "was flat in" : "grew at a";
    parts.push(
      gdpWord === "was flat in"
        ? `U.S. real GDP was flat in ${s.gdp.period}.`
        : `U.S. real GDP ${gdpWord} ${value}% annualised pace in ${s.gdp.period}.`
    );
  }
  if (s.cpi) parts.push(`U.S. consumer-price inflation was ${withoutPlus(s.cpi.value)}% year on year in ${s.cpi.period}.`);
  if (s.pce) parts.push(`Core PCE inflation was ${withoutPlus(s.pce.value)}% year on year in ${s.pce.period}.`);
  if (s.unemployment) parts.push(`The unemployment rate was ${s.unemployment.value}% in ${s.unemployment.period}.`);
  if (s.nonfarmPayrolls) {
    parts.push(`Nonfarm payrolls changed by ${payrollText(s.nonfarmPayrolls)} in ${s.nonfarmPayrolls.period}.`);
  }
  if (s.fedFunds) parts.push(`The federal funds rate was ${s.fedFunds.value}% in ${s.fedFunds.period}.`);

  return parts.join(" ");
}

function templateBoth(live) {
  const sg = live.singapore?.summary || {};
  const us = live.us?.summary || {};

  const sgBits = [];
  if (sg.gdp) sgBits.push(`real GDP growth was ${withoutPlus(sg.gdp.value)}% year on year in ${sg.gdp.period}`);
  if (sg.cpi) sgBits.push(`consumer-price inflation was ${withoutPlus(sg.cpi.value)}% in ${sg.cpi.period}`);
  if (sg.merchandiseExports) {
    sgBits.push(`merchandise exports ${direction(sg.merchandiseExports.value)} ${magnitude(sg.merchandiseExports.value)}%`);
  }
  if (sg.unemployment) sgBits.push(`unemployment was ${sg.unemployment.value}%`);

  const usBits = [];
  if (us.gdp) usBits.push(`real GDP ${isNegative(us.gdp.value) ? "contracted at a" : "grew at a"} ${magnitude(us.gdp.value)}% annualised pace in ${us.gdp.period}`);
  if (us.cpi) usBits.push(`consumer-price inflation was ${withoutPlus(us.cpi.value)}% in ${us.cpi.period}`);
  if (us.unemployment) usBits.push(`unemployment was ${us.unemployment.value}%`);
  if (us.fedFunds) usBits.push(`the federal funds rate was ${us.fedFunds.value}%`);

  return [
    sgBits.length ? `In Singapore, ${sgBits.join(", ")}.` : "",
    usBits.length ? `In the United States, ${usBits.join(", ")}.` : ""
  ]
    .filter(Boolean)
    .join(" ");
}

function templateSummary(live, key) {
  if (key === "singapore") return templateSingapore(live.singapore);
  if (key === "us") return templateUnitedStates(live.us);
  return templateBoth(live);
}

/* ------------------------------------------------------------------ prompt */

function promptData(live, key) {
  // No timestamps here: the cache hash must stay stable while the figures do,
  // so the pipeline does not spend free-model quota on unchanged data.
  if (key === "singapore") {
    return {
      region: "Singapore",
      indicators: indicatorList(live.singapore)
    };
  }
  if (key === "us") {
    return {
      region: "United States",
      indicators: indicatorList(live.us)
    };
  }
  return {
    singapore: { indicators: indicatorList(live.singapore) },
    unitedStates: { indicators: indicatorList(live.us) }
  };
}

function buildMessages(live, key) {
  const regionLabel =
    key === "singapore" ? "Singapore" : key === "us" ? "the United States" : "Singapore and the United States";

  return [
    {
      role: "system",
      content:
        "You are an economic analyst writing for a general audience. Use ONLY the figures in the supplied JSON. " +
        "Never invent, estimate, or extrapolate numbers. Keep the tone neutral and factual. Do not give investment advice. " +
        "Return plain text only: 6 to 8 sentences, 180 to 240 words, no headings, no bullet points, no markdown."
    },
    {
      role: "user",
      content:
        `Write an explanatory update on ${regionLabel} using the data below. Start with the most important developments, ` +
        `then explain how the readings moved and how the indicators relate to one another. Distinguish measured facts from ` +
        `interpretation, and finish with one meaningful caveat about what the current figures do not prove. Mention the period ` +
        `for each figure you cite. Do not infer causes that are not present in the data. If a figure is unchanged, say so plainly.\n\nDATA:\n${JSON.stringify(promptData(live, key), null, 2)}`
    }
  ];
}

/* --------------------------------------------------------------- validation */

function allowedNumbers(live, key) {
  const allowed = new Set();

  const add = (value) => {
    const n = asNumber(value);
    if (n != null) allowed.add(Number(n.toFixed(2)));
  };

  const collect = (region) => {
    for (const item of Object.values(region.summary || {})) {
      if (!item) continue;
      add(item.value);
      add(item.change);
      const years = String(item.period || "").match(/20\d{2}/g) || [];
      years.forEach(add);
    }
  };

  if (key === "singapore" || key === "both") collect(live.singapore);
  if (key === "us" || key === "both") collect(live.us);

  // Small integers and common structural numbers the model may use.
  for (let i = 0; i <= 12; i++) allowed.add(i);
  [20, 25, 50, 100].forEach(add);

  return allowed;
}

function numbersAreGrounded(text, live, key) {
  const allowed = allowedNumbers(live, key);
  const found = text.match(/-?\d+(?:\.\d+)?/g) || [];

  for (const raw of found) {
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;

    // Years are always acceptable.
    if (value >= 1900 && value <= 2100) continue;

    const tolerance = Math.abs(value) < 20 ? 0.15 : 1;
    let matched = false;

    for (const candidate of allowed) {
      if (Math.abs(candidate - value) <= tolerance) {
        matched = true;
        break;
      }
    }

    if (!matched) return false;
  }

  return true;
}

function validate(text, live, key) {
  const clean = String(text || "").trim();
  if (clean.length < 300 || clean.length > 2400) return false;
  if (/\bas an ai\b|\bi cannot\b|\bi'm sorry\b/i.test(clean)) return false;
  return numbersAreGrounded(clean, live, key);
}

/* ------------------------------------------------------------------- model */

async function callModel(messages, model) {
  let lastError;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.4,
          max_tokens: 700
        })
      });

      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
      }

      const json = await res.json();
      const content = json?.choices?.[0]?.message?.content;
      if (Array.isArray(content)) {
        return content.map((part) => part?.text || "").join(" ").trim();
      }
      return String(content || "").trim();
    } catch (err) {
      lastError = err;
      if (attempt < 2) await sleep(1500 * Math.pow(2, attempt));
    }
  }

  throw lastError;
}

async function generateFor(live, key) {
  const data = promptData(live, key);
  const inputHash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ promptVersion: PROMPT_VERSION, data }))
    .digest("hex");

  const existing = live.ai?.[key];

  if (!FORCE && existing?.text && existing.inputHash === inputHash && /^(?:openrouter:|ai:)/.test(String(existing.source || ""))) {
    console.log(`[ai-summary] ${key}: cached (${existing.model || "model"})`);
    return existing;
  }

  if (API_KEY && MODELS.length) {
    const messages = buildMessages(live, key);

    for (const model of MODELS) {
      try {
        console.log(`[ai-summary] ${key}: requesting ${model}…`);
        const text = await callModel(messages, model);

        if (validate(text, live, key)) {
          console.log(`[ai-summary] ${key}: accepted (${model}, ${text.length} chars)`);
          return {
            text,
            source: `ai:${model}`,
            model,
            generatedAt: new Date().toISOString(),
            inputHash
          };
        }

        console.warn(`[ai-summary] ${key}: rejected ${model} output (length or ungrounded numbers)`);
      } catch (err) {
        console.warn(`[ai-summary] ${key}: ${model} failed: ${err.message}`);
      }
    }
  }

  console.log(`[ai-summary] ${key}: using template`);
  return {
    text: templateSummary(live, key),
    source: "template",
    model: null,
    generatedAt: new Date().toISOString(),
    inputHash
  };
}

/* -------------------------------------------------------------------- main */

async function main() {
  let live;
  try {
    live = JSON.parse(await fs.readFile(LIVE_PATH, "utf8"));
  } catch {
    console.error("[ai-summary] data/live.json not found. Run `node scripts/fetch-data.mjs` first.");
    process.exit(1);
  }

  if (!live.ai) live.ai = {};

  for (const key of ["singapore", "us", "both"]) {
    live.ai[key] = await generateFor(live, key);
  }

  live.ai.generatedAt = new Date().toISOString();

  await fs.writeFile(LIVE_PATH, `${JSON.stringify(live, null, 2)}\n`, "utf8");
  console.log("[ai-summary] Wrote summaries to data/live.json");

  if (!API_KEY || !MODELS.length) {
    console.log(
      "[ai-summary] No AI model configured — template summaries written. " +
        "Set OPENROUTER_API_KEY and AI_MODEL to enable AI summaries."
    );
  }
}

main().catch((err) => {
  console.error("[ai-summary] Fatal:", err);
  process.exit(1);
});
