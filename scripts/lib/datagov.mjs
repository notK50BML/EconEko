/* ==========================================================================
   EconEko — data.gov.sg client
   Public datastore API, no key required (lower rate limits).
   Dataset: "Gross Domestic Product, Year On Year Growth Rate, Quarterly"
   ========================================================================== */

import { fetchJson } from "./http.mjs";
import { compactPeriodInfo } from "./periods.mjs";

const DATASET_ID = "d_a5ff719648a0e6d4b4c623ee383ab686";
const DATESTORE_URL = "https://data.gov.sg/api/action/datastore_search";

export const DATAGOV_GDP_URL = `https://data.gov.sg/dataset/${DATASET_ID}`;

export async function fetchDataGovGdp() {
  const url = `${DATESTORE_URL}?resource_id=${DATASET_ID}&limit=200`;
  const json = await fetchJson(url);
  const records = json?.result?.records || [];

  if (!records.length) throw new Error("data.gov.sg: no records returned");

  const record =
    records.find((row) => /chained/i.test(row.DataSeries || "")) ||
    records.find((row) => /gdp/i.test(row.DataSeries || ""));

  if (!record) throw new Error("data.gov.sg: GDP series not found");

  const points = Object.keys(record)
    .filter((key) => /^\d{4}\dQ$/.test(key))
    .map((key) => {
      const value = Number(record[key]);
      if (!Number.isFinite(value)) return null;
      return { key, value, ...compactPeriodInfo(key) };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);

  if (!points.length) throw new Error("data.gov.sg: no quarterly values");

  const latest = points[points.length - 1];
  const previous = points[points.length - 2] || null;

  return {
    series: record.DataSeries,
    value: latest.value,
    period: latest.period,
    previousValue: previous ? previous.value : null,
    change: previous ? latest.value - previous.value : null,
    points: points.slice(-8),
    sourceUrl: DATAGOV_GDP_URL,
    fetchedAt: new Date().toISOString()
  };
}
