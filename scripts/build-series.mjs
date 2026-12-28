#!/usr/bin/env node
/* Build chart-ready monthly and quarterly indicator series. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText } from "./lib/http.mjs";
import { fetchTable, rowBySeries, seriesPoints, yoySeries } from "./lib/singstat.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRED_UA = "EconEko/1.0 (+https://github.com/notK50BML/EconEko)";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const round = (value, digits = 2) => Number(value.toFixed(digits));
const addMonths = (dateString, delta) => {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, day || 1)).toISOString().slice(0, 10);
};

async function fred(seriesId) {
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - 6);
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}&cosd=${start.toISOString().slice(0, 10)}`;
  const text = await fetchText(url, { headers: { "User-Agent": FRED_UA, Accept: "text/csv,*/*" } }, { retries: 1, timeout: 20000 });
  const observations = [];
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(",");
    // FRED uses an empty field or "." for an unavailable observation.
    // Do not let Number("") turn a shutdown-era gap into a real zero.
    if (!date || raw == null || !raw.trim() || raw.trim() === ".") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) observations.push({ date, value });
  }
  return observations;
}

const qoqAnnualized = (latest, previous) => (Math.pow(latest / previous, 4) - 1) * 100;
const yoy = (latest, previous) => (latest / previous - 1) * 100;
const byDate = (observations) => new Map(observations.map((observation) => [observation.date, observation.value]));
const dateLabel = (date) => {
  const parsed = new Date(`${date}T00:00:00Z`);
  return `${MONTHS[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
};

function fredYoy(observations, limit = 24) {
  const map = byDate(observations);
  return observations.flatMap((observation) => {
    const prior = map.get(addMonths(observation.date, -12));
    return prior == null || prior === 0 ? [] : [{ date: observation.date, value: yoy(observation.value, prior) }];
  }).slice(-limit).map((point) => ({ ...point, value: round(point.value, 1) }));
}

function usSeries(id, observations, limit = 24) {
  if (id === "gdp") {
    const map = byDate(observations);
    return observations.flatMap((observation) => {
      const prior = map.get(addMonths(observation.date, -3));
      return prior == null || prior === 0 ? [] : [{ date: observation.date, value: round(qoqAnnualized(observation.value, prior), 1) }];
    }).slice(-12);
  }
  if (id === "cpi" || id === "pce") return fredYoy(observations, limit);
  if (id === "nonfarmPayrolls") {
    return observations.slice(1).flatMap((observation, index) => [{
      date: observation.date,
      value: Math.round(observation.value - observations[index].value)
    }]).slice(-limit);
  }
  return observations.slice(-limit).map((point) => ({ ...point, value: round(point.value, id === "fedFunds" ? 2 : 1) }));
}

const US_CONFIG = {
  gdp: { series: "GDPC1", label: "US real GDP growth", unit: "% q/q annualised", frequency: "quarterly", valueKind: "percent" },
  cpi: { series: "CPIAUCSL", label: "US CPI inflation", unit: "% y/y", frequency: "monthly", valueKind: "percent" },
  pce: { series: "PCEPILFE", label: "US core PCE inflation", unit: "% y/y", frequency: "monthly", valueKind: "percent" },
  unemployment: { series: "UNRATE", label: "US unemployment rate", unit: "%", frequency: "monthly", valueKind: "percent" },
  nonfarmPayrolls: { series: "PAYEMS", label: "US nonfarm payroll change", unit: "K jobs", frequency: "monthly", valueKind: "jobs" },
  fedFunds: { series: "FEDFUNDS", label: "US effective federal funds rate", unit: "%", frequency: "monthly", valueKind: "percent" }
};

const SG_CONFIG = {
  gdp: { table: "M015631", row: "2", label: "Singapore real GDP growth", unit: "% y/y", frequency: "quarterly", valueKind: "percent", transform: "level", limit: 12 },
  cpi: { table: "M213751", row: "1", label: "Singapore CPI inflation", unit: "% y/y", frequency: "monthly", valueKind: "percent", transform: "yoy", limit: 24 },
  unemployment: { table: "M182342", row: "1", label: "Singapore unemployment rate", unit: "%", frequency: "quarterly", valueKind: "percent", transform: "level", limit: 12 },
  merchandiseExports: { table: "M451031", row: "1", label: "Singapore merchandise exports", unit: "% y/y", frequency: "monthly", valueKind: "percent", transform: "yoy", limit: 24 },
  retailSales: { table: "M602201", row: "1", label: "Singapore retail sales", unit: "% y/y", frequency: "monthly", valueKind: "percent", transform: "yoy", limit: 24 },
  industrialProduction: { table: "M355411", row: "1", label: "Singapore industrial production", unit: "% y/y", frequency: "monthly", valueKind: "percent", transform: "level", limit: 24 },
  totalTrade: { table: "M451001", row: "1", label: "Singapore total merchandise trade", unit: "S$B", frequency: "monthly", valueKind: "currency", transform: "trade", limit: 24 }
};

async function buildUs(id, config) {
  const observations = await fred(config.series);
  return {
    ...config,
    points: usSeries(id, observations).map((point) => ({ label: dateLabel(point.date), date: point.date, value: point.value })),
    sourceUrl: `https://fred.stlouisfed.org/series/${config.series}`
  };
}

async function buildSingapore(config) {
  const table = await fetchTable(config.table);
  const row = rowBySeries(table, config.row);
  const points = config.transform === "yoy" ? yoySeries(seriesPoints(row)) : seriesPoints(row);
  return {
    ...config,
    points: points.slice(-config.limit).map((point) => ({
      label: point.period,
      date: point.iso || point.period,
      value: round(config.transform === "yoy" ? point.yoy : config.transform === "trade" ? point.value / 1e6 : point.value, config.transform === "trade" ? 1 : 1)
    })),
    sourceUrl: `https://tablebuilder.singstat.gov.sg/table/TS/${config.table}`
  };
}

const output = { generatedAt: new Date().toISOString(), singapore: {}, us: {} };
await Promise.all([
  ...Object.entries(US_CONFIG).map(async ([id, config]) => {
    try { output.us[id] = await buildUs(id, config); }
    catch (error) { console.warn(`[series] US ${id}: ${error.message}`); }
  }),
  ...Object.entries(SG_CONFIG).map(async ([id, config]) => {
    try { output.singapore[id] = await buildSingapore(config); }
    catch (error) { console.warn(`[series] Singapore ${id}: ${error.message}`); }
  })
]);

await fs.writeFile(path.join(ROOT, "data", "series.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`[series] Wrote data/series.json (${Object.keys(output.us).length} US, ${Object.keys(output.singapore).length} Singapore)`);
