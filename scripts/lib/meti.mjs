/* ==========================================================================
   EconEko — METI Key Economic Indicators scraper
   The METI page is server-rendered (Isomer/Next.js), so the headline numbers
   are present in the HTML. We parse the h3/p pairs used by the "Key Economic
   Indicators" component.
   ========================================================================== */

import { fetchText } from "./http.mjs";

export const METI_KEI_URL =
  "https://www.meti.gov.sg/resources/economic-survey-of-singapore/key-economic-indicators/";

const ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " "
};

function decode(text) {
  return String(text)
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (match) => ENTITIES[match] || match)
    .replace(/\s+/g, " ")
    .trim();
}

function parsePeriod(label) {
  const quarter = label.match(/(\d)Q\s*(\d{4})/i);
  if (quarter) return `${quarter[1]}Q ${quarter[2]}`;

  const month = label.match(/([A-Z][a-z]{2})[a-z]*\s+(\d{4})/);
  if (month) return `${month[1]} ${month[2]}`;

  const year = label.match(/\b(20\d{2})\b/);
  return year ? year[1] : "";
}

function parseValue(raw) {
  const match = String(raw).match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value)
    ? { value, display: `${value > 0 ? "+" : ""}${value.toFixed(1)}` }
    : null;
}

const INDICATORS = [
  { key: "gdp", label: "Real GDP", regex: /real\s+gdp/i, unit: "% y/y" },
  { key: "merchandiseExports", label: "Merchandise exports", regex: /merchandise\s+exports/i, unit: "% y/y" },
  { key: "servicesExports", label: "Services exports", regex: /services\s+exports/i, unit: "% y/y" },
  { key: "cpi", label: "CPI inflation", regex: /consumer\s+price\s+index|\bcpi\b/i, unit: "% y/y" }
];

export async function fetchMetiIndicators() {
  const html = await fetchText(METI_KEI_URL, {
    headers: { Accept: "text/html,application/xhtml+xml" }
  });

  const pairs = [];
  const regex = /<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match;

  while ((match = regex.exec(html)) !== null) {
    const value = decode(match[1]);
    const label = decode(match[2]);
    if (value && label) pairs.push({ value, label });
  }

  const result = {};

  for (const indicator of INDICATORS) {
    const pair = pairs.find((entry) => indicator.regex.test(entry.label));
    if (!pair) continue;

    const parsed = parseValue(pair.value);
    if (!parsed) continue;

    result[indicator.key] = {
      value: parsed.value,
      display: parsed.display,
      unit: indicator.unit,
      label: indicator.label,
      period: parsePeriod(pair.label),
      source: "METI • Key Economic Indicators",
      rawLabel: pair.label,
      live: true
    };
  }

  const xlsx = html.match(/https:\/\/[^"']+\.xlsx/i);

  return {
    indicators: result,
    sourceUrl: METI_KEI_URL,
    xlsxUrl: xlsx ? xlsx[0] : null,
    fetchedAt: new Date().toISOString()
  };
}
