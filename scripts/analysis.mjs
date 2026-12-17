#!/usr/bin/env node
/* ==========================================================================
   EconEko — evidence-grounded analysis (pilot: Singapore GDP and US CPI)

   Builds data/analysis.json with three deliberately separated voices:
     1. calculated facts;
     2. attributed, verified official-source text;
     3. an explicitly labelled EconEko judgement (AI when configured, rules
        otherwise). No judgement is published for curated fallback data.

   Usage: node scripts/analysis.mjs [--force]
   Environment: AI_API_KEY or OPENROUTER_API_KEY, AI_BASE_URL, AI_MODEL,
                AI_MODEL_FALLBACKS
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { fetchText, sleep } from "./lib/http.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORCE = process.argv.includes("--force");
const API_KEY = (process.env.AI_API_KEY || process.env.OPENROUTER_API_KEY || "").trim();
const BASE_URL = (process.env.AI_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
const MODELS = [process.env.AI_MODEL, ...(process.env.AI_MODEL_FALLBACKS || "").split(",")]
  .map((value) => (value || "").trim())
  .filter(Boolean);

const MONTHS = {
  jan: "January", feb: "February", mar: "March", apr: "April",
  may: "May", jun: "June", jul: "July", aug: "August",
  sep: "September", oct: "October", nov: "November", dec: "December"
};
const QUARTER_WORDS = { 1: "First", 2: "Second", 3: "Third", 4: "Fourth" };
const QUARTER_ORDINALS = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

const asNumber = (value) => {
  const number = Number(String(value ?? "").replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(number) ? number : null;
};
const fixed = (value, digits = 1) => Number(value).toFixed(digits);
const flat = (value) => String(value || "").replace(/\s+/g, " ").trim();
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const round = (value, digits = 1) => Number(value.toFixed(digits));
const hash = (value) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

function htmlToText(html) {
  return String(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|h[1-6]|li|tr|pre|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .split(/\r?\n/)
    .map((line) => line.replace(/[\t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function anchors(html) {
  const result = [];
  for (const match of String(html).matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    result.push({ href: match[1], text: flat(htmlToText(match[2])) });
  }
  return result;
}

const absoluteUrl = (href, base) => new URL(href, base).toString();

async function fetchAllowed(url, allowedDomains) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !allowedDomains.includes(parsed.hostname)) {
    throw new Error(`Source is not allowlisted: ${url}`);
  }
  return fetchText(
    url,
    {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        // A short UA is accepted by both METI and BLS; long fake-browser
        // strings and bot-identified UAs are rejected by some publishers.
        "User-Agent": "Mozilla/5.0"
      }
    },
    { retries: 1, timeout: 20000 }
  );
}

function parsePeriod(period) {
  const quarter = String(period).match(/(\d)Q\s*(20\d{2})/i);
  if (quarter) {
    return {
      year: quarter[2],
      quarter: Number(quarter[1]),
      quarterWord: QUARTER_WORDS[Number(quarter[1])],
      quarterOrdinal: QUARTER_ORDINALS[Number(quarter[1])]
    };
  }
  const month = String(period).match(/([A-Z][a-z]{2})\s+(20\d{2})/);
  if (month) return { year: month[2], month: MONTHS[month[1].toLowerCase()] };
  return { year: String(period).match(/20\d{2}/)?.[0] || "" };
}

function buildObservation(id, config, live) {
  const region = live[config.region];
  const item = region.summary?.[config.indicator];
  const history = config.useRegionChart
    ? (region.chart?.data || []).map(Number).filter(Number.isFinite)
    : [];
  const value = asNumber(item.value);
  const change = asNumber(item.change) ?? 0;
  const average = history.length ? mean(history) : value;
  const med = history.length ? median(history) : value;
  const mad = history.length ? median(history.map((entry) => Math.abs(entry - med))) : 0;
  const robustZ = mad > 0 ? (0.6745 * (value - med)) / mad : 0;
  const previous = config.region === "singapore" || config.indicator === "gdp" ? "quarter" : "month";
  const epsilon = config.indicator === "fedFunds" ? 0.005 : 0.05;
  const direction = Math.abs(change) < epsilon ? "unchanged" : change > 0 ? "up" : "down";
  const facts = [];

  if (config.indicator === "gdp" && config.region === "singapore") {
    facts.push(`Singapore’s real GDP grew ${fixed(value)}% year on year in ${item.period}.`);
  } else if (config.indicator === "gdp") {
    facts.push(`US real GDP grew at a ${fixed(value)}% annualised pace in ${item.period}.`);
  } else if (config.indicator === "cpi" || config.indicator === "pce") {
    const measure = config.indicator === "pce" ? "core PCE" : "consumer-price";
    facts.push(`US ${measure} inflation was ${fixed(value)}% year on year in ${item.period}.`);
  } else if (config.indicator === "unemployment") {
    facts.push(`The US unemployment rate was ${fixed(value)}% in ${item.period}.`);
  } else if (config.indicator === "nonfarmPayrolls") {
    facts.push(Math.abs(value) < 0.5
      ? `US nonfarm payrolls were essentially unchanged in ${item.period}.`
      : `US nonfarm payrolls ${value > 0 ? "increased" : "decreased"} by ${fixed(Math.abs(value), 0)}K jobs in ${item.period}.`);
  } else if (config.indicator === "fedFunds") {
    facts.push(`The US effective federal funds rate was ${fixed(value, 2)}% in ${item.period}.`);
  }

  if (config.indicator === "nonfarmPayrolls") {
    facts.push(Math.abs(change) < 0.5
      ? "The change in payrolls was unchanged from the previous month."
      : `The monthly job change was ${fixed(Math.abs(change), 0)}K ${change > 0 ? "larger" : "smaller"} than the previous month.`);
  } else {
    const digits = config.indicator === "fedFunds" ? 2 : 1;
    facts.push(Math.abs(change) < epsilon
      ? `That was unchanged from the previous ${previous}.`
      : `That was ${fixed(Math.abs(change), digits)} percentage points ${change > 0 ? "higher" : "lower"} than the previous ${previous}.`);
  }

  if (history.length) {
    facts.push(`Across the ${history.length} periods shown, the reading averaged ${fixed(average)}% and ranged from ${fixed(Math.min(...history))}% to ${fixed(Math.max(...history))}%.`);
  }

  return {
    id,
    region: config.region,
    indicator: config.indicator,
    topic: config.topic,
    title: config.title,
    value,
    unit: item.unit,
    period: item.period,
    change,
    direction,
    publisher: item.source,
    periodInfo: parsePeriod(item.period),
    context: {
      observations: history.length,
      average: round(average),
      median: round(med),
      minimum: history.length ? Math.min(...history) : value,
      maximum: history.length ? Math.max(...history) : value,
      robustZScore: round(robustZ, 2)
    },
    facts
  };
}

function rulesJudgement(observation, officialVerified) {
  const { average, observations } = observation.context;
  const { value, change } = observation;
  const hasHistory = observations > 0;
  let text;
  let counterpoint = "This judgement uses the latest release and a short recent series; subsequent releases, revisions, or base effects could change it.";

  if (observation.topic === "growth") {
    const country = observation.region === "singapore" ? "Singapore’s" : "US";
    if (change < -0.05 && (!hasHistory || value >= average)) {
      text = `I believe ${country} economic growth remains comparatively strong, although momentum eased in the latest quarter.`;
    } else if (change > 0.05 && (!hasHistory || value >= average)) {
      text = `I believe ${country} economic momentum strengthened in the latest quarter${hasHistory ? ", with growth running above its recent average" : ""}.`;
    } else if (hasHistory && value < average) {
      text = `I believe ${country} growth is softer than its recent norm, but the latest reading alone does not establish a downturn.`;
    } else {
      text = `I believe ${country} growth is broadly steady for now; the latest reading does not yet signal a decisive change in direction.`;
    }
  } else if (observation.topic === "inflation") {
    const measure = observation.indicator === "pce" ? "US underlying inflation" : "US inflation";
    if (Math.abs(change) < 0.05) {
      text = `I believe ${measure} remains elevated but is currently stable; the latest year-on-year reading does not signal a fresh acceleration.`;
    } else if (change > 0.05) {
      text = `I believe US price pressures are strengthening${hasHistory && value >= average ? ", with inflation running above its recent average" : ""}.`;
    } else {
      text = `I believe ${measure} remains elevated even though price pressures eased in the latest period.`;
    }
  } else if (observation.topic === "labour") {
    if (change < -0.05) {
      text = "I believe US labour-market conditions improved modestly in the latest month, although the unemployment rate is only one measure of slack.";
    } else if (change > 0.05) {
      text = "I believe US labour-market slack increased in the latest month, but one higher unemployment reading does not establish a trend.";
    } else {
      text = "I believe the US labour market is broadly stable for now; the latest unemployment rate does not indicate a clear change in direction.";
    }
  } else if (observation.topic === "jobs") {
    counterpoint = "Payroll estimates can be revised, and one month of hiring does not establish a durable labour-market trend.";
    if (value < 0) {
      text = "I believe US hiring was broadly flat rather than clearly contracting, but the latest payroll decline warrants close attention.";
    } else if (change > 0) {
      text = "I believe US job creation strengthened in the latest month, although payroll revisions could change the picture.";
    } else {
      text = "I believe US job creation continued but lost momentum in the latest month.";
    }
  } else {
    counterpoint = "The effective rate is a monthly average, while FOMC decisions are dated; later policy moves may not appear in the latest observation.";
    if (Math.abs(change) < 0.005) {
      text = "I believe short-term US funding costs were stable in the latest month, but this backward-looking average does not reveal the Fed’s next move.";
    } else if (change > 0) {
      text = "I believe US short-term funding costs increased in the latest month, consistent with a firmer interest-rate environment.";
    } else {
      text = "I believe US short-term funding costs eased in the latest month, although the policy outlook cannot be inferred from this series alone.";
    }
  }

  return {
    text,
    counterpoint,
    basis: observation.facts,
    evidence: officialVerified
      ? "Official data and a matching publisher release or policy statement"
      : "Official data; no matching publisher release text was verified",
    origin: "rules",
    generatedAt: new Date().toISOString()
  };
}

async function singaporeEvidence(config, observation) {
  const html = await fetchAllowed(config.keyIndicatorsUrl, config.allowedDomains);
  const text = flat(htmlToText(html));
  const expected = `${observation.value > 0 ? "+" : ""}${fixed(observation.value)}% Real GDP, ${observation.period} (YoY)`;
  const periodMatch = text.includes(`Real GDP, ${observation.period} (YoY)`);
  const valueMatch = text.includes(expected);
  const retrievedAt = new Date().toISOString();
  const sources = [];

  if (periodMatch && valueMatch) {
    sources.push({
      id: "SG-KEI",
      publisher: config.publisher,
      title: "Key Economic Indicators",
      url: config.keyIndicatorsUrl,
      period: observation.period,
      retrievedAt,
      periodMatch,
      valueMatch,
      excerpt: expected,
      attribution: `According to METI’s Key Economic Indicators, Singapore’s real GDP grew ${fixed(observation.value)}% year on year in ${observation.period}.`
    });
  }

  try {
    const indexHtml = await fetchAllowed(config.reportIndexUrl, config.allowedDomains);
    const { year, quarterWord } = observation.periodInfo;
    const reportTitle = `Economic Survey of Singapore ${quarterWord} Quarter ${year}`;
    const wanted = reportTitle.toLowerCase();
    const match = anchors(indexHtml).find((anchor) => anchor.text.toLowerCase().includes(wanted));

    if (match) {
      const reportUrl = absoluteUrl(match.href, config.reportIndexUrl);
      const reportHtml = await fetchAllowed(reportUrl, config.allowedDomains);
      const reportLinks = anchors(reportHtml);
      const pressRelease = reportLinks.find((anchor) => /\/PR_[^/]+\.pdf$/i.test(anchor.href));
      const fullReport = reportLinks.find((anchor) => /\/FullReport_[^/]+\.pdf$/i.test(anchor.href));

      sources.push({
        id: "SG-ESS",
        publisher: config.publisher,
        title: reportTitle,
        url: reportUrl,
        period: observation.period,
        retrievedAt,
        periodMatch: true,
        valueMatch: null,
        excerpt: null,
        attribution: null
      });

      for (const [id, link, label] of [
        ["SG-PR", pressRelease, "Official press release (PDF)"],
        ["SG-FULL", fullReport, "Full Economic Survey (PDF)"]
      ]) {
        if (link) {
          sources.push({
            id,
            publisher: config.publisher,
            title: `${reportTitle} — ${label}`,
            url: absoluteUrl(link.href, reportUrl),
            period: observation.period,
            retrievedAt,
            periodMatch: true,
            valueMatch: null,
            excerpt: null,
            attribution: null
          });
        }
      }
    }
  } catch (error) {
    console.warn(`[analysis] Singapore report discovery failed: ${error.message}`);
  }

  return sources;
}

function trimExcerpt(text, maximum = 850) {
  const clean = flat(text);
  if (clean.length <= maximum) return clean;
  const shortened = clean.slice(0, maximum);
  const sentenceEnd = Math.max(shortened.lastIndexOf(". "), shortened.lastIndexOf("? "), shortened.lastIndexOf("! "));
  return sentenceEnd > maximum * 0.55 ? shortened.slice(0, sentenceEnd + 1) : `${shortened.trim()}…`;
}

async function usCpiReleaseEvidence(config, observation) {
  const html = await fetchAllowed(config.releaseUrl, config.allowedDomains);
  const text = htmlToText(html);
  const { month, year } = observation.periodInfo;
  if (!month || !year) return [];

  const heading = `CONSUMER PRICE INDEX - ${month.toUpperCase()} ${year}`;
  const headingIndex = text.indexOf(heading);
  if (headingIndex < 0) {
    console.warn(`[analysis] Current BLS CPI release does not match ${observation.period}; no quotation used.`);
    return [];
  }

  const section = text.slice(headingIndex, text.indexOf("Table A.", headingIndex) > 0 ? text.indexOf("Table A.", headingIndex) : undefined);
  const valuePattern = new RegExp(`(?:increased|rose|decreased|fell)\\s+${fixed(observation.value)}\\s+percent`, "i");
  const valueMatch = valuePattern.test(section) && /12 months/i.test(section);
  const paragraphs = section
    .split(/\n\s*\n/)
    .map(flat)
    .filter((paragraph) => paragraph.length >= 100 && /index|CPI/i.test(paragraph));

  const driver = paragraphs.find((paragraph) => /largest contributor|energy index|gasoline/i.test(paragraph));
  const core = paragraphs.find((paragraph) =>
    paragraph !== driver && /all items less food and energy/i.test(paragraph) && paragraph.length < 1200
  );
  const excerpts = [driver, core].filter(Boolean).map((paragraph) => trimExcerpt(paragraph));
  if (!excerpts.length && paragraphs[0]) excerpts.push(trimExcerpt(paragraphs[0]));

  return [{
    id: "US-BLS-CPI",
    publisher: config.publisher,
    title: `Consumer Price Index Summary — ${month} ${year}`,
    url: config.releaseUrl,
    period: observation.period,
    retrievedAt: new Date().toISOString(),
    periodMatch: true,
    valueMatch,
    excerpt: excerpts.join("\n\n"),
    attribution: `According to the BLS Consumer Price Index release for ${month} ${year}:`
  }];
}

function xmlTag(xml, tag) {
  const match = String(xml).match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? flat(htmlToText(match[1])) : "";
}

async function usCpiFeedEvidence(config, observation) {
  const xml = await fetchAllowed(config.feedUrl, config.allowedDomains);
  const { month, year } = observation.periodInfo;
  const entries = [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]);

  for (const entry of entries) {
    const title = xmlTag(entry, "title");
    const content = xmlTag(entry, "content");
    const published = xmlTag(entry, "published");
    const link = entry.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] || config.releaseUrl;
    const publishedYear = Number(published.slice(0, 4));
    const periodYear = Number(year);

    if (
      !title.toLowerCase().includes(month.toLowerCase()) ||
      !content.toLowerCase().startsWith(`in ${month.toLowerCase()}`) ||
      ![periodYear, periodYear + 1].includes(publishedYear)
    ) {
      continue;
    }

    const valuePattern = new RegExp(`(?:increased|rose|decreased|fell|up)\\s+${fixed(observation.value)}\\s+percent`, "i");
    return [{
      id: "US-BLS-CPI-FEED",
      publisher: config.publisher,
      title,
      url: link,
      period: observation.period,
      retrievedAt: new Date().toISOString(),
      periodMatch: true,
      valueMatch: valuePattern.test(content) && /12 months|over the year/i.test(content),
      excerpt: trimExcerpt(content),
      attribution: `According to the BLS Consumer Price Index release for ${month} ${year}:`
    }];
  }

  console.warn(`[analysis] BLS CPI feed has no matching ${observation.period} entry.`);
  return [];
}

async function usCpiEvidence(config, observation) {
  try {
    const release = await usCpiReleaseEvidence(config, observation);
    if (release.length) return release;
  } catch (error) {
    console.warn(`[analysis] Full BLS release unavailable (${error.message}); trying the official feed.`);
  }
  return usCpiFeedEvidence(config, observation);
}

async function beaEvidence(config, observation) {
  const indexHtml = await fetchAllowed(config.indexUrl, config.allowedDomains);
  const { month, year, quarterOrdinal } = observation.periodInfo;
  const wanted = config.indicator === "gdp"
    ? `${quarterOrdinal} Quarter ${year}`.toLowerCase()
    : `Personal Income and Outlays, ${month} ${year}`.toLowerCase();
  const match = anchors(indexHtml).find((anchor) => {
    const title = anchor.text.toLowerCase();
    return config.indicator === "gdp"
      ? /\bgdp\b/i.test(anchor.text) && title.includes(wanted)
      : title.includes(wanted);
  });
  if (!match) {
    console.warn(`[analysis] BEA has no current release matching ${observation.period} for ${observation.id}.`);
    return [];
  }

  const url = absoluteUrl(match.href, config.indexUrl);
  const html = await fetchAllowed(url, config.allowedDomains);
  const text = htmlToText(html);
  const paragraphs = text.split(/\n\s*\n/).map(flat).filter((paragraph) => paragraph.length > 70);
  let excerpt = "";
  let valueMatch = false;

  if (config.indicator === "gdp") {
    const headline = paragraphs.find((paragraph) =>
      /real gross domestic product/i.test(paragraph) && /increased at an annual rate/i.test(paragraph)
    );
    const drivers = paragraphs.find((paragraph) =>
      /contributors to the increase in real GDP/i.test(paragraph) && paragraph.length < 1600
    );
    excerpt = [headline, drivers].filter(Boolean).join("\n\n");
    valueMatch = new RegExp(`increased at an annual rate of ${fixed(observation.value)} percent`, "i").test(text);
  } else {
    const core = paragraphs.find((paragraph) =>
      /PCE price index/i.test(paragraph) &&
      /excluding food and energy/i.test(paragraph) &&
      paragraph.includes(`${fixed(observation.value)} percent`)
    );
    const context = paragraphs.find((paragraph) =>
      /PCE price index/i.test(paragraph) && /12 months|year ago|one year/i.test(paragraph)
    );
    excerpt = [...new Set([core, context].filter(Boolean))].join("\n\n");
    valueMatch = Boolean(core);
  }

  return [{
    id: `US-BEA-${config.indicator.toUpperCase()}`,
    publisher: config.publisher,
    title: match.text,
    url,
    period: observation.period,
    retrievedAt: new Date().toISOString(),
    periodMatch: true,
    valueMatch,
    excerpt: trimExcerpt(excerpt, 1100),
    attribution: `According to BEA’s ${match.text}:`
  }];
}

async function blsEmploymentEvidence(config, observation) {
  const xml = await fetchAllowed(config.feedUrl, config.allowedDomains);
  const { month, year } = observation.periodInfo;
  const entries = [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]);

  for (const entry of entries) {
    const title = xmlTag(entry, "title");
    const content = xmlTag(entry, "content");
    const published = xmlTag(entry, "published");
    const link = entry.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] || "";
    const publishedYear = Number(published.slice(0, 4));
    const periodYear = Number(year);
    if (
      !content.toLowerCase().startsWith("total nonfarm payroll employment") &&
      !content.toLowerCase().startsWith("both total nonfarm payroll employment")
    ) {
      continue;
    }
    if (!content.toLowerCase().includes(`in ${month.toLowerCase()}`)) continue;
    if (![periodYear, periodYear + 1].includes(publishedYear)) continue;

    let valueMatch;
    if (config.indicator === "unemployment") {
      valueMatch = new RegExp(`unemployment rate[^.]*${fixed(observation.value)} percent`, "i").test(content);
    } else {
      const jobs = Math.round(Math.abs(observation.value) * 1000).toLocaleString("en-US");
      valueMatch = content.includes(jobs) && (observation.value >= 0 || content.includes(`-${jobs}`) || content.includes(`−${jobs}`));
    }

    return [{
      id: `US-BLS-${config.indicator.toUpperCase()}`,
      publisher: config.publisher,
      title,
      url: link,
      period: observation.period,
      retrievedAt: new Date().toISOString(),
      periodMatch: true,
      valueMatch,
      excerpt: trimExcerpt(content),
      attribution: `According to the BLS Employment Situation release for ${month} ${year}:`
    }];
  }

  console.warn(`[analysis] BLS Employment Situation feed has no matching ${observation.period} entry.`);
  return [];
}

async function fomcEvidence(config, observation) {
  const year = new Date().getUTCFullYear();
  const indexUrl = config.indexUrl.replace("{year}", String(year));
  const indexHtml = await fetchAllowed(indexUrl, config.allowedDomains);
  const match = anchors(indexHtml).find((anchor) =>
    anchor.text.toLowerCase().includes("federal reserve issues fomc statement")
  );
  if (!match) return [];

  const url = absoluteUrl(match.href, indexUrl);
  const html = await fetchAllowed(url, config.allowedDomains);
  const text = htmlToText(html);
  const paragraphs = text.split(/\n\s*\n/).map(flat).filter((paragraph) => paragraph.length > 50);
  const decision = paragraphs.find((paragraph) =>
    /Committee decided to/i.test(paragraph) && /target range for the federal funds rate/i.test(paragraph)
  );
  const context = paragraphs.find((paragraph) => /Inflation remains elevated/i.test(paragraph));
  const date = flat(text).match(/(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+20\d{2}/)?.[0] || "latest meeting";

  return [{
    id: "US-FOMC-STATEMENT",
    publisher: config.publisher,
    title: `Federal Reserve issues FOMC statement — ${date}`,
    url,
    period: date,
    retrievedAt: new Date().toISOString(),
    periodMatch: true,
    valueMatch: null,
    contextVerified: Boolean(decision),
    excerpt: trimExcerpt([decision, context].filter(Boolean).join("\n\n"), 1000),
    attribution: "According to the Federal Reserve’s latest FOMC statement:"
  }];
}

async function getEvidence(config, observation) {
  if (config.sourceType === "metiGdp") return singaporeEvidence(config, observation);
  if (config.sourceType === "blsCpi") return usCpiEvidence(config, observation);
  if (config.sourceType === "beaGdp" || config.sourceType === "beaPce") return beaEvidence(config, observation);
  if (config.sourceType === "blsEmployment") return blsEmploymentEvidence(config, observation);
  if (config.sourceType === "fomc") return fomcEvidence(config, observation);
  throw new Error(`Unknown analysis source type: ${config.sourceType}`);
}

function validateAiJudgement(candidate) {
  if (!candidate || typeof candidate !== "object") return false;
  const text = String(candidate.judgement || "").trim();
  const counterpoint = String(candidate.counterpoint || "").trim();
  if (!text.startsWith("I believe") || text.length < 40 || text.length > 360) return false;
  if (!counterpoint || counterpoint.length > 300) return false;
  if (/according to|invest|buy|sell|guarantee|certain to/i.test(text)) return false;
  // The judgement should explain, not introduce new numeric claims.
  const numbers = `${text} ${counterpoint}`.match(/-?\d+(?:\.\d+)?/g) || [];
  return numbers.every((value) => Number(value) >= 1900 && Number(value) <= 2100);
}

async function callModel(messages, model) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
        body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 300 })
      });
      if (response.status === 429 || response.status >= 500) throw new Error(`HTTP ${response.status}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 160)}`);
      const json = await response.json();
      const content = json?.choices?.[0]?.message?.content;
      return Array.isArray(content) ? content.map((part) => part?.text || "").join(" ") : String(content || "");
    } catch (error) {
      lastError = error;
      if (attempt < 2) await sleep(1200 * Math.pow(2, attempt));
    }
  }
  throw lastError;
}

async function aiJudgement(observation, sources, fallback, previous, inputHash) {
  if (!FORCE && previous?.inputHash === inputHash && String(previous.origin || "").startsWith("ai:")) {
    return previous;
  }
  if (!API_KEY || !MODELS.length) return fallback;

  const evidence = sources
    .filter((source) => source.excerpt)
    .map((source) => ({ id: source.id, publisher: source.publisher, title: source.title, excerpt: source.excerpt }));
  const messages = [
    {
      role: "system",
      content:
        "Write a cautious macroeconomic interpretation using only the supplied observation and evidence. " +
        "Return JSON only with keys judgement, counterpoint, and basis (an array of up to two strings). " +
        "judgement must begin exactly 'I believe', be 1-2 sentences, and contain no numbers. " +
        "counterpoint must state what could undermine the judgement and contain no numbers. " +
        "Do not use 'according to', do not invent causes, do not forecast, and do not give investment advice."
    },
    {
      role: "user",
      content: JSON.stringify({ observation: { title: observation.title, facts: observation.facts, context: observation.context }, evidence })
    }
  ];

  for (const model of MODELS) {
    try {
      const raw = await callModel(messages, model);
      const candidate = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
      if (!validateAiJudgement(candidate)) {
        console.warn(`[analysis] ${observation.id}: ${model} judgement failed validation`);
        continue;
      }
      return {
        text: candidate.judgement.trim(),
        counterpoint: candidate.counterpoint.trim(),
        // Keep the displayed factual basis deterministic; model prose is confined
        // to the explicitly labelled judgement and counterpoint.
        basis: observation.facts,
        evidence: fallback.evidence,
        origin: `ai:${model}`,
        generatedAt: new Date().toISOString(),
        inputHash
      };
    } catch (error) {
      console.warn(`[analysis] ${observation.id}: ${model} failed: ${error.message}`);
    }
  }
  return fallback;
}

async function main() {
  const live = await readJson(path.join(ROOT, "data", "live.json"), null);
  if (!live) throw new Error("data/live.json is missing; run scripts/fetch-data.mjs first");
  const registry = await readJson(path.join(ROOT, "scripts", "analysis-sources.json"), {});
  const previous = await readJson(path.join(ROOT, "data", "analysis.json"), null);
  const analysis = {};

  for (const [id, config] of Object.entries(registry)) {
    const region = live[config.region];
    if (!region || region.live === false || !region.summary?.[config.indicator]) {
      console.warn(`[analysis] ${id}: skipped because the region is not live`);
      continue;
    }

    const observation = buildObservation(id, config, live);
    let sources = [];
    try {
      sources = await getEvidence(config, observation);
    } catch (error) {
      console.warn(`[analysis] ${id}: official evidence unavailable: ${error.message}`);
    }

    // A transient publisher failure must not erase a previously verified release.
    // Reuse only when the indicator period AND value are both unchanged.
    const previousItem = previous?.analysis?.[id];
    if (
      !sources.length &&
      previousItem?.period === observation.period &&
      previousItem?.value === observation.value &&
      Array.isArray(previousItem.sources)
    ) {
      sources = previousItem.sources
        .filter((source) => source.periodMatch)
        .map((source) => ({ ...source, reused: true }));
      if (sources.length) {
        console.log(`[analysis] ${id}: reusing ${sources.length} previously verified source(s)`);
      }
    }

    const sourceCacheUsed = sources.some((source) => source.reused);
    const officialValueVerified = sources.some((source) => source.periodMatch && source.valueMatch);
    const officialContextVerified = sources.some((source) => source.periodMatch && source.contextVerified);
    const fallback = rulesJudgement(observation, officialValueVerified || officialContextVerified);
    if (sourceCacheUsed) fallback.evidence += " (retrieved earlier)";
    const judgementInput = {
      facts: observation.facts,
      context: observation.context,
      evidence: sources.map((source) => ({ id: source.id, excerpt: source.excerpt }))
    };
    const inputHash = hash(judgementInput);
    const judgement = await aiJudgement(
      observation,
      sources,
      { ...fallback, inputHash },
      previous?.analysis?.[id]?.judgement,
      inputHash
    );

    analysis[id] = {
      ...observation,
      sources,
      judgement,
      verification: {
        dataLive: true,
        officialPeriodVerified: sources.some((source) => source.periodMatch),
        officialValueVerified,
        officialContextVerified,
        sourceCacheUsed,
        judgementValidated: judgement.origin === "rules" || String(judgement.origin).startsWith("ai:")
      }
    };
    console.log(`[analysis] ${id}: ${sources.length} source(s), judgement=${judgement.origin}`);
  }

  const output = {
    generatedAt: new Date().toISOString(),
    methodology: "Calculated facts, verified official-source attributions, and clearly separated EconEko judgements.",
    analysis
  };
  await fs.writeFile(path.join(ROOT, "data", "analysis.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`[analysis] Wrote data/analysis.json (${Object.keys(analysis).length} indicators)`);
}

main().catch((error) => {
  console.error(`[analysis] Fatal: ${error.stack || error.message}`);
  process.exit(1);
});
