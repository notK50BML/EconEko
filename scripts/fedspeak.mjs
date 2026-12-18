#!/usr/bin/env node
/* ==========================================================================
   EconEko — FedSpeak evidence and hawk/dove scoring

   Sources: official Federal Reserve Board speeches and FOMC statements.
   Scale: -3 (strongly dovish) to +3 (strongly hawkish), reproducible rules v1.
   Non-policy documents are excluded. Missing evidence is never treated as a
   neutral stance. Documents expose matched phrases and source excerpts.
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { fetchText } from "./lib/http.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "fedspeak.json");
const MEMBERS_FILE = path.join(ROOT, "scripts", "fedspeak-members.json");
const IMAGE_DIR = path.join(ROOT, "assets", "fedspeak");
const RUBRIC_VERSION = "rules-v1";
const SPEECH_LIMIT = 150;
const STATEMENT_LIMIT = 8;
const DOCUMENT_LIMIT = 2500;
const START_YEAR = Math.max(2011, Number(process.env.FEDSPEAK_START_YEAR || 2022));

const PHRASES = [
  ["inflation remains elevated", 1.0], ["inflation is too high", 1.1],
  ["upside risks to inflation", 0.9], ["upside risk to inflation", 0.9],
  ["inflation is above", 0.5], ["above our 2 percent goal", 0.5],
  ["above our 2% goal", 0.5], ["price stability", 0.35],
  ["further tightening", 1.2], ["policy tightening", 0.7],
  ["raise the target range", 1.2], ["raise rates", 1.2],
  ["rate increases", 0.8], ["higher for longer", 1.2],
  ["restrictive policy", 0.55], ["restrictive stance", 0.55],
  ["strong pace", 0.35], ["robust", 0.25], ["resilient", 0.25],
  ["not yet confident", 0.55], ["need to raise", 1.1],
  ["inflation is easing", -0.6], ["inflation has eased", -0.5],
  ["inflation is declining", -0.6], ["disinflation", -0.45],
  ["price stability is within sight", -0.6], ["below our 2 percent goal", -0.45],
  ["downside risks to employment", -0.9], ["downside risk to employment", -0.9],
  ["labor market is weakening", -0.8], ["labour market is weakening", -0.8],
  ["labor market has cooled", -0.45], ["employment is weakening", -0.8],
  ["cut the target range", -1.2], ["cut rates", -1.2], ["rate cuts", -0.85],
  ["ease policy", -1.0], ["policy easing", -0.8], ["accommodative policy", -0.65],
  ["support employment", -0.35], ["remain patient", -0.25]
].map(([phrase, weight]) => ({ phrase, weight }));

const MACRO = /inflation|price|employment|unemployment|labor|labour|jobs| payroll|federal funds|interest rate|monetary policy|economic activity|economic growth|gdp|recession|wage|consumer spending|financial conditions/i;

function htmlToText(html) {
  return String(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|h[1-6]|li|tr|pre|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .split(/\r?\n/).map((line) => line.replace(/[\t ]+/g, " ").trim())
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
const flat = (value) => String(value || "").replace(/\s+/g, " ").trim();
const absoluteUrl = (href, base) => new URL(href, base).toString();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value, digits = 2) => Number(value.toFixed(digits));
const isoDate = (value) => {
  const [month, day, year] = value.split("/").map(Number);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

function anchors(html) {
  return [...String(html).matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({ href: match[1], text: flat(htmlToText(match[2])) }));
}

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
}

async function mapLimit(items, limit, worker) {
  const output = [];
  for (let index = 0; index < items.length; index += limit) {
    output.push(...await Promise.all(items.slice(index, index + limit).map(worker)));
  }
  return output;
}

function scoreLabel(score) {
  if (score >= 2) return "Strongly hawkish";
  if (score >= 0.75) return "Moderately hawkish";
  if (score >= 0.25) return "Mildly hawkish";
  if (score > -0.25) return "Balanced";
  if (score > -0.75) return "Mildly dovish";
  if (score > -2) return "Moderately dovish";
  return "Strongly dovish";
}

function negated(sentence, index) {
  const before = sentence.slice(Math.max(0, index - 38), index);
  return /\b(?:not|never|no|hardly|isn't|aren't|don't|doesn't|won't|cannot)\s+(?:\w+\s+){0,3}$/i.test(before);
}

function scoreDocument(document) {
  const sentences = document.text.split(/(?<=[.!?])\s+/).map(flat).filter((s) => s.length > 25 && s.length < 900);
  const macroSentences = sentences.filter((sentence) => MACRO.test(sentence));
  const matches = [];

  for (const { phrase, weight } of PHRASES) {
    for (const sentence of macroSentences) {
      const index = sentence.toLowerCase().indexOf(phrase);
      if (index >= 0 && !negated(sentence.toLowerCase(), index)) {
        matches.push({ phrase, weight, excerpt: sentence });
        break;
      }
    }
  }

  const raw = matches.reduce((sum, match) => sum + match.weight, 0);
  const normalizer = Math.sqrt(Math.max(1, macroSentences.length / 5));
  const score = round(clamp((raw / normalizer) * 0.85, -3, 3));
  const hawk = matches.filter((match) => match.weight > 0).length;
  const dove = matches.length - hawk;
  const evidence = matches
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, 5)
    .map((match) => ({ ...match, excerpt: match.excerpt.slice(0, 600) }));

  return {
    relevant: document.type === "FOMC statement" || macroSentences.length >= 2,
    score,
    label: scoreLabel(score),
    macroSentences: macroSentences.length,
    rationale: matches.length
      ? `${hawk} hawkish and ${dove} dovish policy signal${matches.length === 1 ? "" : "s"} across ${macroSentences.length} macro-relevant sentences.`
      : "No directional policy phrase was detected; the document is balanced or non-committal under the rubric.",
    evidence,
    rubricVersion: RUBRIC_VERSION
  };
}

function parseSpeechIndex(html, baseUrl) {
  const documents = [];
  const seen = new Set();
  for (const match of String(html).matchAll(/<time>(\d{1,2}\/\d{1,2}\/\d{4})<\/time>([\s\S]*?)(?=<time>|$)/gi)) {
    const chunk = match[2];
    const link = chunk.match(/href=["']([^"']*\/newsevents\/speech\/[^"']+\.htm)["']/i);
    if (!link) continue;
    const url = absoluteUrl(link[1], baseUrl);
    if (seen.has(url)) continue;
    seen.add(url);
    const title = flat(htmlToText(chunk.match(/<em[^>]*>([\s\S]*?)<\/em>/i)?.[1] || ""));
    const speaker = flat(htmlToText(chunk.match(/<p[^>]*class=["'][^"']*news__speaker[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || ""));
    const speakerTag = chunk.match(/<p[^>]*class=["'][^"']*news__speaker[^"']*["'][^>]*>[\s\S]*?<\/p>/i)?.[0] || "";
    const afterSpeaker = chunk.slice(chunk.indexOf(speakerTag) + speakerTag.length);
    const venue = flat(htmlToText(afterSpeaker.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] || ""));
    documents.push({
      id: `speech-${url.match(/\/speech\/([^/]+)\.htm/)?.[1] || crypto.createHash("sha1").update(url).digest("hex").slice(0, 12)}`,
      type: "Speech",
      title,
      speaker,
      role: speaker.replace(new RegExp(`${speaker.split(" ").slice(-2).join(" ")}$`), "").trim(),
      venue,
      date: isoDate(match[1]),
      url
    });
    if (documents.length >= SPEECH_LIMIT) break;
  }
  return documents;
}

function parseStatements(html, baseUrl) {
  const seen = new Set();
  const documents = [];
  for (const anchor of anchors(html)) {
    const href = anchor.href;
    if (!/monetary\d{8}a\.htm/i.test(href) || !/federal reserve issues fomc statement/i.test(anchor.text)) continue;
    const url = absoluteUrl(href, baseUrl);
    if (seen.has(url)) continue;
    seen.add(url);
    const rawDate = href.match(/monetary(\d{8})a\.htm/i)?.[1];
    documents.push({
      id: `fomc-${rawDate}`,
      type: "FOMC statement",
      title: "Federal Reserve issues FOMC statement",
      speaker: "Federal Open Market Committee",
      role: "Committee",
      venue: "Scheduled FOMC meeting",
      date: `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`,
      url
    });
    if (documents.length >= STATEMENT_LIMIT) break;
  }
  return documents;
}

async function enrichDocument(document, previous) {
  const cached = previous.get(document.url);
  if (cached?.textHash && cached.rubricVersion === RUBRIC_VERSION) {
    return { ...cached, reused: true };
  }

  const html = await fetchText(document.url, {
    headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0" }
  }, { retries: 1, timeout: 20000 });
  const fullText = htmlToText(html);
  const titleIndex = fullText.toLowerCase().indexOf(document.title.toLowerCase());
  const start = Math.max(0, titleIndex);
  const end = fullText.indexOf("Last Update:", start);
  const text = fullText.slice(start, end > start ? end : undefined).trim();
  const scored = scoreDocument({ ...document, text });
  return {
    ...document,
    ...scored,
    textHash: crypto.createHash("sha256").update(text).digest("hex"),
    fetchedAt: new Date().toISOString()
  };
}

function findMember(speaker, members) {
  const normalized = speaker.toLowerCase();
  return members.find((member) => member.aliases.some((alias) => normalized.includes(alias.toLowerCase())));
}

function weightedAverage(documents, now = Date.now()) {
  if (!documents.length) return null;
  let total = 0;
  let weights = 0;
  for (const document of documents) {
    const age = Math.max(0, (now - new Date(`${document.date}T12:00:00Z`).getTime()) / 86400000);
    const weight = Math.exp(-age / 60);
    total += document.score * weight;
    weights += weight;
  }
  return weights ? round(total / weights) : null;
}

function buildScorecard(documents, members) {
  const rated = documents.filter((document) => document.relevant && Number.isFinite(document.score));
  const committeeDocuments = rated.slice(0, 12);
  const committeeScore = weightedAverage(committeeDocuments);
  const previousScore = weightedAverage(rated.slice(12, 24));
  const scorecardMembers = members.filter((member) => member.scorecard !== false);

  return {
    committee: {
      score: committeeScore,
      label: committeeScore == null ? "Insufficient evidence" : scoreLabel(committeeScore),
      change: committeeScore != null && previousScore != null ? round(committeeScore - previousScore) : null,
      documentsConsidered: committeeDocuments.length
    },
    members: scorecardMembers.map((member) => {
      const own = rated.filter((document) => document.memberId === member.id);
      const latest = own[0] || null;
      const averageScore = weightedAverage(own.slice(0, 5));
      const previous = weightedAverage(own.slice(5, 10));
      return {
        ...member,
        documentCount: own.length,
        latest,
        averageScore,
        label: averageScore == null ? "No recent rated communication" : scoreLabel(averageScore),
        relativeScore: averageScore != null && committeeScore != null ? round(averageScore - committeeScore) : null,
        change: averageScore != null && previous != null ? round(averageScore - previous) : null,
        history: own.slice(0, 8).reverse().map((document) => ({ date: document.date, score: document.score }))
      };
    })
  };
}

function buildTimeline(documents) {
  const rated = documents
    .filter((document) => document.relevant && Number.isFinite(document.score))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!rated.length) return [];

  const first = new Date(`${rated[0].date}T12:00:00Z`);
  const last = new Date(`${rated[rated.length - 1].date}T12:00:00Z`);
  // Normalize to Fridays, the same weekly rhythm used by the current composite.
  first.setUTCDate(first.getUTCDate() + ((5 - first.getUTCDay() + 7) % 7));
  const timeline = [];

  for (let time = first.getTime(); time <= last.getTime(); time += 7 * 86400000) {
    const prior = rated.filter((document) => {
      const timestamp = new Date(`${document.date}T12:00:00Z`).getTime();
      return timestamp <= time && time - timestamp <= 120 * 86400000;
    });
    if (!prior.length) continue;
    timeline.push({
      date: new Date(time).toISOString().slice(0, 10),
      score: weightedAverage(prior, time),
      documents: prior.length
    });
  }
  return timeline;
}

async function ensurePortrait(member) {
  const fallback = "assets/fed-mark.svg";
  if (!member.boardProfile) return fallback;
  const extension = ".png";
  const destination = path.join(IMAGE_DIR, `${member.id}${extension}`);
  try {
    await fs.access(destination);
    return `assets/fedspeak/${member.id}${extension}`;
  } catch {}
  try {
    const html = await fetchText(member.profileUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    const src = html.match(/<img[^>]+src=["']([^"']*(?:130x168|aboutthefed\/images)[^"']*)["']/i)?.[1];
    if (!src) return fallback;
    const url = absoluteUrl(src, member.profileUrl);
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!response.ok) return fallback;
    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.mkdir(IMAGE_DIR, { recursive: true });
    await fs.writeFile(destination, buffer);
    return `assets/fedspeak/${member.id}${extension}`;
  } catch {
    return fallback;
  }
}

async function main() {
  const currentYear = new Date().getUTCFullYear();
  const years = Array.from({ length: currentYear - START_YEAR + 1 }, (_, index) => START_YEAR + index);
  const [members, previous] = await Promise.all([
    readJson(MEMBERS_FILE, []),
    readJson(OUT, { documents: [] })
  ]);

  const indexes = await mapLimit(years, 3, async (year) => {
    const speechIndexUrl = `https://www.federalreserve.gov/newsevents/${year}-speeches.htm`;
    const statementIndexUrl = `https://www.federalreserve.gov/newsevents/pressreleases/${year}-press-fomc.htm`;
    try {
      const [speechHtml, statementHtml] = await Promise.all([
        fetchText(speechIndexUrl, { headers: { "User-Agent": "Mozilla/5.0" } }),
        fetchText(statementIndexUrl, { headers: { "User-Agent": "Mozilla/5.0" } })
      ]);
      return [
        ...parseSpeechIndex(speechHtml, speechIndexUrl),
        ...parseStatements(statementHtml, statementIndexUrl)
      ];
    } catch (error) {
      console.warn(`[fedspeak] ${year} indexes failed: ${error.message}`);
      return [];
    }
  });
  const indexDocuments = indexes.flat();
  const previousByUrl = new Map((previous.documents || []).map((document) => [document.url, document]));
  let documents = await mapLimit(indexDocuments, 4, async (document) => {
    try {
      return await enrichDocument(document, previousByUrl);
    } catch (error) {
      console.warn(`[fedspeak] ${document.url}: ${error.message}`);
      return previousByUrl.get(document.url) || null;
    }
  });

  documents = documents.filter(Boolean)
    .map((document) => {
      const member = findMember(document.speaker, members);
      return { ...document, memberId: document.type === "FOMC statement" ? "fomc" : member?.id || null };
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, DOCUMENT_LIMIT);

  const scorecard = buildScorecard(documents, members);
  const membersWithImages = await Promise.all(scorecard.members.map(async (member) => ({
    ...member,
    imageUrl: await ensurePortrait(member)
  })));

  const output = {
    generatedAt: new Date().toISOString(),
    sourceCoverage: `Federal Reserve Board speeches and FOMC statements, ${START_YEAR}–${currentYear}. Regional-bank communications are included only when present in these indexes.`,
    rubric: {
      version: RUBRIC_VERSION,
      scale: "-3 strongly dovish to +3 strongly hawkish",
      method: "Directional policy phrases are counted once per document, weighted, normalized by macro-relevant sentence count, and clamped to the scale. Negated phrases are excluded. Non-policy documents are not scored.",
      limitation: "This is a reproducible textual indicator, not a forecast or an assessment of a policymaker's permanent views."
    },
    committee: { ...scorecard.committee, timeline: buildTimeline(documents) },
    members: membersWithImages,
    documents
  };

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`[fedspeak] Wrote ${documents.length} documents; ${documents.filter((document) => document.relevant).length} rated; committee=${scorecard.committee.score}`);
}

main().catch((error) => {
  console.error(`[fedspeak] Fatal: ${error.stack || error.message}`);
  process.exit(1);
});
