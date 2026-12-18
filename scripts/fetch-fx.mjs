#!/usr/bin/env node
/* Fetch published exchange rates for display-only currency conversion. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson } from "./lib/http.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "https://api.frankfurter.dev/v1/latest?base=USD";
const KEEP = ["SGD", "USD", "EUR", "GBP", "JPY"];

const response = await fetchJson(SOURCE, { headers: { Accept: "application/json" } });
const rates = {
  USD: 1,
  ...Object.fromEntries(KEEP
    .filter((code) => code !== "USD" && Number.isFinite(response.rates?.[code]))
    .map((code) => [code, response.rates[code]]))
};

if (!rates.SGD || !rates.USD || !rates.EUR || !rates.GBP || !rates.JPY) {
  throw new Error("FX response is missing a required currency");
}

const output = {
  generatedAt: new Date().toISOString(),
  publishedDate: response.date,
  base: "USD",
  rates,
  source: "Frankfurter / European Central Bank reference rates",
  sourceUrl: SOURCE,
  note: "Display conversion only. These are reference rates, not transaction prices or investment advice."
};

await fs.writeFile(path.join(ROOT, "data", "fx.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`[fetch-fx] Wrote data/fx.json (${response.date})`);
