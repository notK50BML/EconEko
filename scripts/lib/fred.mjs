/* ==========================================================================
   EconEko — FRED client (U.S. data)
   Requires a free API key: https://fred.stlouisfed.org/docs/api/api_key.html
   Docs: https://fred.stlouisfed.org/docs/api/fred/series_observations.html
   ========================================================================== */

import { fetchJson, fetchText } from "./http.mjs";
import { pct, trend } from "./periods.mjs";

const BASE = "https://api.stlouisfed.org/fred/series/observations";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// FRED tarpits some browser-like User-Agent strings from cloud IPs. Use a
// short, honest UA for FRED requests instead of the shared browser UA.
const FRED_USER_AGENT =
  process.env.FRED_USER_AGENT || "EconEko/1.0 (+https://github.com/notK50BML/EconEko)";

function formatPeriod(date, frequency) {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;

  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();

  if (frequency === "q") return `${Math.floor(month / 3) + 1}Q ${year}`;
  if (frequency === "m") return `${MONTHS[month]} ${year}`;
  return `${MONTHS[month]} ${d.getUTCDate()}, ${year}`;
}

async function fetchSeries(seriesId, apiKey, limit) {
  // No key? FRED's public CSV export is keyless and works server-side.
  if (!apiKey) return fetchSeriesCsv(seriesId, limit);

  const url =
    `${BASE}?series_id=${encodeURIComponent(seriesId)}` +
    `&api_key=${encodeURIComponent(apiKey)}` +
    `&file_type=json&sort_order=desc&limit=${limit}`;

  const json = await fetchJson(url, { headers: { "User-Agent": FRED_USER_AGENT } });
  const observations = (json?.observations || [])
    .filter((obs) => obs.value !== ".")
    .map((obs) => ({ date: obs.date, value: Number(obs.value) }))
    .filter((obs) => Number.isFinite(obs.value))
    .reverse();

  if (!observations.length) throw new Error(`FRED ${seriesId}: no observations`);
  return observations;
}

async function fetchSeriesCsv(seriesId, limit) {
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - 5);
  const url =
    `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}` +
    `&cosd=${start.toISOString().slice(0, 10)}`;

  const text = await fetchText(
    url,
    { headers: { "User-Agent": FRED_USER_AGENT, Accept: "text/csv,*/*" } },
    { retries: 1, timeout: 15000 }
  );

  const observations = [];
  for (const line of text.trim().split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(",");
    if (!date || raw == null || raw === "." || raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    observations.push({ date: date.trim(), value });
  }

  if (!observations.length) throw new Error(`FRED CSV ${seriesId}: no observations`);
  return observations.slice(-limit);
}

const qoqAnnualized = (latest, previous) =>
  (Math.pow(latest / previous, 4) - 1) * 100;

const yoy = (latest, yearAgo) => (latest / yearAgo - 1) * 100;

/** Shift an ISO date (YYYY-MM-DD) by a number of months. */
const addMonths = (dateString, delta) => {
  const [year, month, day] = String(dateString).split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + delta, day || 1));
  return shifted.toISOString().slice(0, 10);
};

/** Year-on-year changes, matched by calendar date (not array position). */
const yoyFromObservations = (observations) => {
  const byDate = new Map(observations.map((obs) => [obs.date, obs.value]));
  const result = [];

  for (const obs of observations) {
    const prior = byDate.get(addMonths(obs.date, -12));
    if (prior != null && prior !== 0) {
      result.push({ date: obs.date, value: yoy(obs.value, prior) });
    }
  }

  return result;
};

const round = (value, decimals = 1) =>
  Number.isFinite(value) ? Number(value.toFixed(decimals)) : null;

function indicator({ value, unit, label, change, changeLabel, source, period }) {
  return {
    value,
    unit,
    label,
    change,
    changeLabel,
    trend: trend(change == null ? null : Number(String(change).replace(/[^0-9.+-]/g, ""))),
    source,
    period,
    live: true
  };
}

export async function fetchUsFromFred(apiKey) {
  const [gdp, cpi, unrate, fedFunds, payrolls, pce] = await Promise.all([
    fetchSeries("GDPC1", apiKey, 10),
    fetchSeries("CPIAUCSL", apiKey, 26),
    fetchSeries("UNRATE", apiKey, 3),
    fetchSeries("FEDFUNDS", apiKey, 3),
    fetchSeries("PAYEMS", apiKey, 4),
    fetchSeries("PCEPILFE", apiKey, 26)
  ]);

  // ---- Real GDP: quarter-on-quarter annualised rate
  const gdpByDate = new Map(gdp.map((obs) => [obs.date, obs.value]));
  const gdpRates = [];
  for (const obs of gdp) {
    const prior = gdpByDate.get(addMonths(obs.date, -3));
    if (prior != null && prior !== 0) {
      gdpRates.push({ date: obs.date, rate: qoqAnnualized(obs.value, prior) });
    }
  }
  const gdpLatest = gdpRates[gdpRates.length - 1];
  const gdpPrevious = gdpRates[gdpRates.length - 2];
  const gdpChange = gdpLatest && gdpPrevious ? gdpLatest.rate - gdpPrevious.rate : null;

  // ---- CPI: year-on-year
  const cpiYoy = yoyFromObservations(cpi);
  const cpiLatest = cpiYoy[cpiYoy.length - 1];
  const cpiPrevious = cpiYoy[cpiYoy.length - 2];
  const cpiChange = cpiLatest && cpiPrevious ? cpiLatest.value - cpiPrevious.value : null;

  if (!gdpLatest || !cpiLatest) {
    throw new Error("FRED: not enough GDP/CPI observations");
  }

  // ---- Core PCE: year-on-year
  const pceYoy = yoyFromObservations(pce);
  const pceLatest = pceYoy[pceYoy.length - 1];
  const pcePrevious = pceYoy[pceYoy.length - 2];
  const pceChange = pceLatest && pcePrevious ? pceLatest.value - pcePrevious.value : null;

  if (!pceLatest) {
    throw new Error("FRED: not enough PCE observations");
  }

  // ---- Unemployment and fed funds: level change
  const unrateLatest = unrate[unrate.length - 1];
  const unratePrevious = unrate[unrate.length - 2];
  const unrateChange =
    unrateLatest && unratePrevious ? unrateLatest.value - unratePrevious.value : null;

  const fedLatest = fedFunds[fedFunds.length - 1];
  const fedPrevious = fedFunds[fedFunds.length - 2];
  const fedChange = fedLatest && fedPrevious ? fedLatest.value - fedPrevious.value : null;

  // ---- Payrolls: monthly change in thousands
  const payLatest = payrolls[payrolls.length - 1];
  const payPrev = payrolls[payrolls.length - 2];
  const payPrevPrev = payrolls[payrolls.length - 3];
  const payChange = payLatest && payPrev ? payLatest.value - payPrev.value : null;
  const payPrevChange = payPrev && payPrevPrev ? payPrev.value - payPrevPrev.value : null;
  const payDelta =
    payChange != null && payPrevChange != null ? payChange - payPrevChange : null;

  const summary = {
    gdp: indicator({
      value: pct(gdpLatest.rate, { signed: false }),
      unit: "% q/q annualized",
      label: "Real GDP",
      change: pct(gdpChange, { signed: true }),
      changeLabel: "pp vs prev. qtr",
      source: "FRED / BEA",
      period: formatPeriod(gdpLatest.date, "q")
    }),
    cpi: indicator({
      value: pct(cpiLatest.value, { signed: false }),
      unit: "% y/y",
      label: "CPI inflation",
      change: pct(cpiChange, { signed: true }),
      changeLabel: "pp vs prev. mth",
      source: "FRED / BLS",
      period: formatPeriod(cpiLatest.date, "m")
    }),
    unemployment: indicator({
      value: pct(unrateLatest.value, { signed: false }),
      unit: "%",
      label: "Unemployment",
      change: pct(unrateChange, { signed: true }),
      changeLabel: "pp vs prev. mth",
      source: "FRED / BLS",
      period: formatPeriod(unrateLatest.date, "m")
    }),
    fedFunds: indicator({
      value: pct(fedLatest.value, { signed: false, decimals: 2 }),
      unit: "%",
      label: "Fed funds rate",
      change: pct(fedChange, { signed: true, decimals: 2 }),
      changeLabel: "pp vs prev. mth",
      source: "FRED / Federal Reserve",
      period: formatPeriod(fedLatest.date, "m")
    }),
    ...(payChange != null
      ? {
          nonfarmPayrolls: indicator({
            value: `${payChange > 0 ? "+" : ""}${Math.round(payChange)}`,
            unit: "K jobs",
            label: "Nonfarm payrolls",
            change:
              payDelta == null
                ? null
                : `${payDelta > 0 ? "+" : ""}${Math.round(payDelta)}K`,
            changeLabel: "vs prev. mth",
            source: "FRED / BLS",
            period: formatPeriod(payLatest.date, "m")
          })
        }
      : {}),
    pce: indicator({
      value: pct(pceLatest.value, { signed: false }),
      unit: "% y/y",
      label: "Core PCE",
      change: pct(pceChange, { signed: true }),
      changeLabel: "pp vs prev. mth",
      source: "FRED / BEA",
      period: formatPeriod(pceLatest.date, "m")
    })
  };

  // ---- Chart: CPI y/y, last 7 months
  const chartPoints = cpiYoy.slice(-7);

  const latestDates = [
    gdpLatest.date,
    cpiLatest.date,
    pceLatest?.date,
    unrateLatest?.date,
    fedLatest?.date,
    payLatest?.date
  ]
    .filter(Boolean)
    .sort();

  return {
    summary,
    chart: {
      label: "US CPI Inflation (y/y, %)",
      labels: chartPoints.map((point) => {
        const d = new Date(`${point.date}T00:00:00Z`);
        return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
      }),
      data: chartPoints.map((point) => round(point.value, 1))
    },
    lastUpdated: latestDates[latestDates.length - 1],
    live: true
  };
}
