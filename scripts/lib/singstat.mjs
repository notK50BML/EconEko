/* ==========================================================================
   EconEko — SingStat Table Builder client
   Public API, no key required. Requires a browser-like User-Agent.
   Docs: https://tablebuilder.singstat.gov.sg/view-api/for-developers
   ========================================================================== */

import { fetchJson } from "./http.mjs";
import { periodInfo } from "./periods.mjs";

const BASE = "https://tablebuilder.singstat.gov.sg/api/table";

export async function fetchTable(tableId) {
  const url = `${BASE}/tabledata/${encodeURIComponent(tableId)}`;
  const json = await fetchJson(url, { headers: { Accept: "application/json" } });

  if (!json || json.StatusCode !== 200 || !json.Data || !Array.isArray(json.Data.row)) {
    throw new Error(`SingStat ${tableId}: ${json?.Message || "unexpected response"}`);
  }

  return json.Data;
}

/** Find a row by its series number (e.g. "1", "2", "1.1"). */
export function rowBySeries(data, seriesNo) {
  return (data.row || []).find((row) => String(row.seriesNo) === String(seriesNo));
}

/** Find a row whose label matches a regular expression. */
export function rowByLabel(data, regex) {
  return (data.row || []).find((row) => regex.test(row.rowText || ""));
}

/**
 * Convert a row's columns into a sorted array of points:
 * [{ key, value, period, order, iso, year, quarter, month }]
 */
export function seriesPoints(row) {
  return (row?.columns || [])
    .map((column) => {
      const raw = String(column.value ?? "").trim();
      // SingStat uses blanks and placeholders such as "na" for missing data.
      // Number("") would otherwise create a false zero observation.
      if (!raw || /^(?:na|n\.a\.|nil|-|\.\.)$/i.test(raw)) return null;
      const value = Number(raw.replace(/,/g, ""));
      if (!Number.isFinite(value)) return null;
      return { key: column.key, value, ...periodInfo(column.key) };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
}

export function latestPoint(row, offset = 0) {
  const points = seriesPoints(row);
  return points.length ? points[points.length - 1 - offset] || null : null;
}

/**
 * Compute year-on-year percentage change for every point that has a
 * matching point 12 months (or 4 quarters) earlier.
 */
export function yoySeries(points) {
  const result = [];

  for (const point of points) {
    const prior = points.find(
      (candidate) =>
        candidate.year === point.year - 1 &&
        candidate.quarter === point.quarter &&
        candidate.month === point.month
    );

    if (prior && prior.value !== 0) {
      result.push({
        ...point,
        yoy: (point.value / prior.value - 1) * 100,
        priorValue: prior.value
      });
    }
  }

  return result;
}

/** Latest y/y change and the change in that y/y rate versus the previous period. */
export function latestYoy(row) {
  const series = yoySeries(seriesPoints(row));
  if (!series.length) return null;

  const latest = series[series.length - 1];
  const previous = series.length > 1 ? series[series.length - 2] : null;

  return {
    value: latest.yoy,
    period: latest.period,
    previousValue: previous ? previous.yoy : null,
    change: previous ? latest.yoy - previous.yoy : null
  };
}

/** Latest value plus the change versus the previous period. */
export function latestChange(row) {
  const points = seriesPoints(row);
  if (!points.length) return null;

  const latest = points[points.length - 1];
  const previous = points.length > 1 ? points[points.length - 2] : null;

  return {
    value: latest.value,
    period: latest.period,
    previousValue: previous ? previous.value : null,
    change: previous ? latest.value - previous.value : null
  };
}
