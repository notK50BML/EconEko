#!/usr/bin/env node
/* ==========================================================================
   EconEko — data pipeline
   Fetches METI, SingStat, data.gov.sg and FRED, normalises everything into
   data/live.json, appends a snapshot to data/history.json, and records a
   release signature in data/release.json.

   Usage:
     node scripts/fetch-data.mjs

   Environment:
     FRED_API_KEY   optional; without it the pipeline uses FRED's public CSV
                    export. If that also fails, U.S. data falls back to the
                    curated values in data/sample-data.js.
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { fetchMetiIndicators } from "./lib/meti.mjs";
import {
  fetchTable,
  rowBySeries,
  seriesPoints,
  latestYoy,
  latestChange
} from "./lib/singstat.mjs";
import { fetchDataGovGdp } from "./lib/datagov.mjs";
import { fetchUsFromFred } from "./lib/fred.mjs";
import { pct, trend, sgdBillions, shortPeriod } from "./lib/periods.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");

const TABLES = {
  gdp: "M015631", // GDP, y/y growth rate, quarterly
  cpi: "M213751", // CPI, 2024 base year, monthly
  unemployment: "M182342", // Unemployment rate, quarterly, seasonally adjusted
  retail: "M602201", // Retail sales index, chained volume, monthly
  industrial: "M355411", // Industrial production, y/y growth, monthly
  exports: "M451031", // Merchandise exports by commodity division, monthly
  trade: "M451001" // Merchandise trade by commodity section, monthly
};

/* ------------------------------------------------------------------ utils */

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function loadSample() {
  const code = await fs.readFile(path.join(DATA_DIR, "sample-data.js"), "utf8");
  return new Function("window", `${code}; return SAMPLE_DATA;`)({});
}

async function safe(name, fn) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[fetch-data] ${name} failed: ${err.message}`);
    return null;
  }
}

function makeIndicator({
  value,
  unit,
  label,
  changeValue = null,
  changeText = null,
  changeLabel = null,
  source,
  period,
  live = true
}) {
  const change =
    changeText !== null
      ? changeText
      : changeValue == null || !Number.isFinite(Number(changeValue))
        ? null
        : `${Number(changeValue) > 0 ? "+" : ""}${Number(changeValue).toFixed(1)}`;

  return {
    value: String(value),
    unit,
    label,
    change,
    changeLabel: change == null ? null : changeLabel,
    trend: trend(changeValue),
    source,
    period,
    live
  };
}

function fromSample(item, sourceNote) {
  if (!item) return null;
  return {
    ...item,
    live: false,
    fallback: true,
    source: sourceNote || item.source
  };
}

function tableValue(indicator) {
  if (!indicator) return "—";
  const unit = indicator.unit || "";
  if (unit.includes("%")) return `${indicator.value}%`;
  if (unit === "S$B") return `S$${indicator.value}B`;
  if (unit === "K jobs") return `${indicator.value}K`;
  return `${indicator.value} ${unit}`.trim();
}

function snapshot(region) {
  const out = {};
  for (const [key, item] of Object.entries(region.summary || {})) {
    if (item) out[key] = `${item.value} ${item.unit} (${item.period})`;
  }
  return out;
}

/* --------------------------------------------------------------- builders */

function buildSingapore({ meti, tables, datagov, sample }) {
  const gdpRow = tables.gdp ? rowBySeries(tables.gdp, "2") : null; // chained (real) dollars
  const gdpPoints = gdpRow ? seriesPoints(gdpRow) : [];
  const gdpLatest = gdpPoints[gdpPoints.length - 1] || null;
  const gdpPrevious = gdpPoints[gdpPoints.length - 2] || null;

  const cpiRow = tables.cpi ? rowBySeries(tables.cpi, "1") : null;
  const cpiYoy = cpiRow ? latestYoy(cpiRow) : null;

  const unemploymentRow = tables.unemployment ? rowBySeries(tables.unemployment, "1") : null;
  const unemployment = unemploymentRow ? latestChange(unemploymentRow) : null;

  const retailRow = tables.retail ? rowBySeries(tables.retail, "1") : null;
  const retailYoy = retailRow ? latestYoy(retailRow) : null;

  const industrialRow = tables.industrial ? rowBySeries(tables.industrial, "1") : null;
  const industrial = industrialRow ? latestChange(industrialRow) : null;

  const exportsRow = tables.exports ? rowBySeries(tables.exports, "1") : null;
  const exportsYoy = exportsRow ? latestYoy(exportsRow) : null;

  const tradeRow = tables.trade ? rowBySeries(tables.trade, "1") : null;
  const tradeYoy = tradeRow ? latestYoy(tradeRow) : null;
  const tradeLatest = tradeRow ? seriesPoints(tradeRow).slice(-1)[0] : null;

  const metiIndicators = meti?.indicators || {};
  const sampleSummary = sample.singapore.summary;

  // GDP: METI headline, change computed from SingStat's real GDP series.
  let gdp;
  if (metiIndicators.gdp) {
    const change =
      gdpLatest && gdpPrevious ? gdpLatest.value - gdpPrevious.value : null;
    gdp = makeIndicator({
      value: metiIndicators.gdp.display,
      unit: metiIndicators.gdp.unit,
      label: "Real GDP",
      changeValue: change,
      changeLabel: "pp vs prev. qtr",
      source: "METI • Key Economic Indicators / SingStat",
      period: metiIndicators.gdp.period
    });
  } else if (gdpLatest) {
    const change = gdpPrevious ? gdpLatest.value - gdpPrevious.value : null;
    gdp = makeIndicator({
      value: pct(gdpLatest.value),
      unit: "% y/y",
      label: "Real GDP",
      changeValue: change,
      changeLabel: "pp vs prev. qtr",
      source: "SingStat • GDP (chained dollars)",
      period: gdpLatest.period
    });
  } else if (datagov) {
    gdp = makeIndicator({
      value: pct(datagov.value),
      unit: "% y/y",
      label: "Real GDP",
      changeValue: datagov.change,
      changeLabel: "pp vs prev. qtr",
      source: "data.gov.sg • GDP y/y",
      period: datagov.period
    });
  } else {
    gdp = fromSample(sampleSummary.gdp);
  }

  // CPI: METI headline, change computed from the SingStat index.
  let cpi;
  if (metiIndicators.cpi) {
    cpi = makeIndicator({
      value: metiIndicators.cpi.display,
      unit: metiIndicators.cpi.unit,
      label: "CPI inflation",
      changeValue: cpiYoy?.change ?? null,
      changeLabel: "pp vs prev. mth",
      source: "METI • Key Economic Indicators / SingStat",
      period: metiIndicators.cpi.period
    });
  } else if (cpiYoy) {
    cpi = makeIndicator({
      value: pct(cpiYoy.value, { signed: false }),
      unit: "% y/y",
      label: "CPI inflation",
      changeValue: cpiYoy.change,
      changeLabel: "pp vs prev. mth",
      source: "SingStat • CPI",
      period: cpiYoy.period
    });
  } else {
    cpi = fromSample(sampleSummary.cpi);
  }

  // Merchandise exports: METI headline, change computed from SingStat.
  let merchandiseExports;
  if (metiIndicators.merchandiseExports) {
    merchandiseExports = makeIndicator({
      value: metiIndicators.merchandiseExports.display,
      unit: metiIndicators.merchandiseExports.unit,
      label: "Merchandise exports",
      changeValue: exportsYoy?.change ?? null,
      changeLabel: "pp vs prev. mth",
      source: "METI • Key Economic Indicators / SingStat",
      period: metiIndicators.merchandiseExports.period
    });
  } else if (exportsYoy) {
    merchandiseExports = makeIndicator({
      value: pct(exportsYoy.value),
      unit: "% y/y",
      label: "Merchandise exports",
      changeValue: exportsYoy.change,
      changeLabel: "pp vs prev. mth",
      source: "SingStat • Merchandise exports",
      period: exportsYoy.period
    });
  } else {
    merchandiseExports = fromSample(sampleSummary.merchandiseExports);
  }

  // Services exports: METI only (no free series API).
  const servicesExports = metiIndicators.servicesExports
    ? makeIndicator({
        value: metiIndicators.servicesExports.display,
        unit: metiIndicators.servicesExports.unit,
        label: "Services exports",
        source: "METI • Key Economic Indicators",
        period: metiIndicators.servicesExports.period
      })
    : fromSample(sampleSummary.servicesExports);

  const unemploymentIndicator = unemployment
    ? makeIndicator({
        value: pct(unemployment.value, { signed: false }),
        unit: "%",
        label: "Unemployment",
        changeValue: unemployment.change,
        changeLabel: "pp vs prev. qtr",
        source: "SingStat • Unemployment rate (SA)",
        period: unemployment.period
      })
    : fromSample(sampleSummary.unemployment);

  const retailSales = retailYoy
    ? makeIndicator({
        value: pct(retailYoy.value),
        unit: "% y/y",
        label: "Retail sales",
        changeValue: retailYoy.change,
        changeLabel: "pp vs prev. mth",
        source: "SingStat • Retail Sales Index",
        period: retailYoy.period
      })
    : fromSample(sampleSummary.retailSales);

  const industrialProduction = industrial
    ? makeIndicator({
        value: pct(industrial.value),
        unit: "% y/y",
        label: "Industrial production",
        changeValue: industrial.change,
        changeLabel: "pp vs prev. mth",
        source: "SingStat • Industrial Production",
        period: industrial.period
      })
    : fromSample(sampleSummary.industrialProduction);

  const totalTrade = tradeLatest
    ? makeIndicator({
        value: sgdBillions(tradeLatest.value).toFixed(1),
        unit: "S$B",
        label: "Total trade (monthly)",
        changeValue: tradeYoy?.value ?? null,
        changeLabel: "% y/y",
        source: "SingStat • Merchandise trade",
        period: tradeLatest.period
      })
    : fromSample(sampleSummary.totalTrade);

  const summary = {
    gdp,
    cpi,
    unemployment: unemploymentIndicator,
    merchandiseExports,
    servicesExports,
    retailSales,
    industrialProduction,
    totalTrade
  };

  const tableOrder = [
    ["gdp", "Real GDP (y/y)"],
    ["cpi", "Consumer Price Index (y/y)"],
    ["unemployment", "Unemployment rate (SA)"],
    ["merchandiseExports", "Merchandise exports (y/y)"],
    ["servicesExports", "Services exports (y/y)"],
    ["retailSales", "Retail sales (y/y)"],
    ["industrialProduction", "Industrial production (y/y)"],
    ["totalTrade", "Total merchandise trade (monthly)"]
  ];

  const table = tableOrder
    .map(([key, label]) => {
      const item = summary[key];
      if (!item) return null;
      return {
        indicator: label,
        value: tableValue(item),
        period: item.period,
        change: item.change,
        trend: item.trend,
        source: item.source
      };
    })
    .filter(Boolean);

  const chartPoints = gdpPoints.slice(-8);
  const chart =
    chartPoints.length >= 2
      ? {
          label: "Singapore Real GDP Growth (y/y, %)",
          labels: chartPoints.map((point) => shortPeriod(point.period)),
          data: chartPoints.map((point) => Number(point.value.toFixed(1)))
        }
      : sample.singapore.chart;

  return {
    region: "Singapore",
    regionLabel: "SG",
    source: "METI • Economic Survey of Singapore / SingStat / data.gov.sg",
    sourceUrls: sample.singapore.sourceUrls,
    lastUpdated: new Date().toISOString().slice(0, 10),
    summary,
    table,
    chart,
    live: true
  };
}

function buildUnitedStates({ fred, sample }) {
  if (!fred) {
    return {
      ...sample.us,
      live: false,
      fallback: true,
      source: "FRED (public CSV export — add FRED_API_KEY for the official API)"
    };
  }

  const summary = fred.summary;
  const tableOrder = [
    ["gdp", "Real GDP (q/q annualized)"],
    ["cpi", "CPI (all items, y/y)"],
    ["pce", "Core PCE (y/y)"],
    ["unemployment", "Unemployment rate"],
    ["nonfarmPayrolls", "Nonfarm payrolls"],
    ["fedFunds", "Federal funds rate"]
  ];

  const table = tableOrder
    .map(([key, label]) => {
      const item = summary[key];
      if (!item) return null;
      return {
        indicator: label,
        value: tableValue(item),
        period: item.period,
        change: item.change,
        trend: item.trend,
        source: item.source
      };
    })
    .filter(Boolean);

  return {
    region: "United States",
    regionLabel: "US",
    source: "FRED (Federal Reserve Bank of St. Louis)",
    sourceUrl: "https://fred.stlouisfed.org/",
    lastUpdated: fred.lastUpdated,
    summary,
    table,
    chart: fred.chart,
    live: true
  };
}

/* ------------------------------------------------------------------- main */

async function main() {
  const sample = await loadSample();
  const fredKey = (process.env.FRED_API_KEY || "").trim();
  const previousLive = await readJson(path.join(DATA_DIR, "live.json"), null);

  console.log("[fetch-data] Fetching sources…");

  const [meti, datagov, fred, ...tableResults] = await Promise.all([
    safe("METI", fetchMetiIndicators),
    safe("data.gov.sg", fetchDataGovGdp),
    safe("FRED", () => fetchUsFromFred(fredKey)),
    ...Object.entries(TABLES).map(([key, id]) =>
      safe(`SingStat ${key} (${id})`, () => fetchTable(id))
    )
  ]);

  const tableKeys = Object.keys(TABLES);
  const tables = Object.fromEntries(
    tableKeys.map((key, index) => [key, tableResults[index] || null])
  );

  const singapore = buildSingapore({ meti, tables, datagov, sample });
  const us = buildUnitedStates({ fred, sample });

  const liveTableCount = Object.values(tables).filter(Boolean).length;

  // If every source for a region failed, keep the previous good snapshot
  // instead of regressing the live site to curated sample figures.
  let singaporeResult = singapore;
  if (!meti && !datagov && liveTableCount === 0 && previousLive?.singapore?.live) {
    singaporeResult = { ...previousLive.singapore, cached: true };
    console.log("[fetch-data] Singapore sources unavailable — reusing last good snapshot.");
  }

  let usResult = us;
  if (!fred && previousLive?.us?.live) {
    usResult = { ...previousLive.us, cached: true };
    console.log("[fetch-data] FRED unavailable — reusing last good U.S. snapshot.");
  }

  const singaporeCached = singaporeResult !== singapore;
  const sourceStatus = {
    meti: meti ? "live" : singaporeCached ? "cached" : "error",
    singstat: liveTableCount ? "live" : singaporeCached ? "cached" : "error",
    datagovsg: datagov ? "live" : singaporeCached ? "cached" : "error",
    fred: fred ? "live" : usResult !== us ? "cached" : "error"
  };

  const generatedAt = new Date().toISOString();
  const usingSample = !meti && !datagov && !fred && liveTableCount === 0;

  const live = {
    generatedAt,
    lastUpdated: generatedAt.slice(0, 10),
    live: !usingSample,
    usingSample,
    sourceStatus,
    sources: sample.sources,
    singapore: singaporeResult,
    us: usResult,
    ai: {}
  };

  // Release signature: changes when a tracked value or period changes.
  const signaturePayload = {
    singapore: Object.fromEntries(
      Object.entries(singaporeResult.summary).map(([key, item]) => [
        key,
        item ? `${item.value}|${item.unit}|${item.period}` : null
      ])
    ),
    us: Object.fromEntries(
      Object.entries(usResult.summary).map(([key, item]) => [
        key,
        item ? `${item.value}|${item.unit}|${item.period}` : null
      ])
    )
  };
  const signature = crypto
    .createHash("sha256")
    .update(JSON.stringify(signaturePayload))
    .digest("hex");

  const releasePath = path.join(DATA_DIR, "release.json");
  const previousRelease = await readJson(releasePath, null);
  let release;

  if (!previousRelease || !previousRelease.signature) {
    release = {
      signature,
      previousSignature: null,
      firstSeenAt: generatedAt,
      changedAt: null
    };
  } else if (previousRelease.signature !== signature) {
    release = {
      signature,
      previousSignature: previousRelease.signature,
      firstSeenAt: previousRelease.firstSeenAt || generatedAt,
      changedAt: generatedAt
    };
  } else {
    release = previousRelease;
  }

  // History snapshot
  const historyPath = path.join(DATA_DIR, "history.json");
  const history = await readJson(historyPath, []);
  history.push({
    generatedAt,
    singapore: snapshot(singaporeResult),
    us: snapshot(usResult)
  });

  await writeJson(path.join(DATA_DIR, "live.json"), live);
  await writeJson(releasePath, release);
  await writeJson(historyPath, history.slice(-400));

  console.log("[fetch-data] Wrote data/live.json");
  console.log(`[fetch-data] Source status: ${JSON.stringify(sourceStatus)}`);
  console.log(
    `[fetch-data] Singapore: GDP ${singapore.summary.gdp?.value}${singapore.summary.gdp?.unit || ""} (${singapore.summary.gdp?.period || "n/a"}), ` +
      `CPI ${singapore.summary.cpi?.value}% (${singapore.summary.cpi?.period || "n/a"})`
  );
  console.log(
    `[fetch-data] United States: GDP ${us.summary.gdp?.value}% (${us.summary.gdp?.period || "n/a"}), ` +
      `CPI ${us.summary.cpi?.value}% (${us.summary.cpi?.period || "n/a"})`
  );
  console.log(`[fetch-data] Release signature ${signature.slice(0, 12)}… changedAt=${release.changedAt || "never"}`);
}

main().catch((err) => {
  console.error("[fetch-data] Fatal:", err);
  process.exit(1);
});
