#!/usr/bin/env node
/* ==========================================================================
   EconEko — newsletter sender
   Sends the current data/live.json as an email campaign. Supports MailerLite
   (recommended: free tier covers 1,000 subscribers / 12,000 emails a month)
   or a generic webhook. Without credentials it writes preview files to out/.

   Usage:
     node scripts/send-email.mjs                    # auto: daily/weekly/monthly/release
     node scripts/send-email.mjs --frequency=daily
     node scripts/send-email.mjs --frequency=all --dry-run
     node scripts/send-email.mjs --force            # ignore staleness guard

   Environment:
     EMAIL_PROVIDER        mailerlite | webhook (default: auto-detect)
     MAILERLITE_API_KEY
     MAILERLITE_GROUP_DAILY / _WEEKLY / _MONTHLY / _RELEASE
     EMAIL_FROM            verified sender address
     EMAIL_FROM_NAME       sender name (default: EconEko)
     EMAIL_WEBHOOK_URL     generic JSON webhook
     SITE_URL              link back to the dashboard
     EMAIL_DRY_RUN=1       write previews instead of sending
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildEmailHtml, buildEmailText } from "./lib/email-html.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_PATH = path.join(ROOT, "data", "live.json");
const RELEASE_PATH = path.join(ROOT, "data", "release.json");
const STATE_PATH = path.join(ROOT, "data", "email-state.json");
const OUT_DIR = path.join(ROOT, "out");

const FREQUENCIES = ["daily", "weekly", "monthly", "release"];
const LABELS = {
  daily: "daily update",
  weekly: "weekly update",
  monthly: "monthly update",
  release: "new release"
};

const arg = (name, fallback) => {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
};

const REQUESTED = arg("frequency", "auto");
const DRY_RUN =
  process.argv.includes("--dry-run") || process.env.EMAIL_DRY_RUN === "1";
const FORCE = process.argv.includes("--force");

/* ------------------------------------------------------------------ helpers */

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

function singaporeDateParts() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short"
  }).formatToParts(new Date());

  const get = (type) => parts.find((part) => part.type === type)?.value || "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    month: `${get("year")}-${get("month")}`,
    weekday: get("weekday"),
    day: get("day")
  };
}

function isoWeek(dateString) {
  const date = new Date(`${dateString}T00:00:00Z`);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function humanDate() {
  return new Date().toLocaleDateString("en-SG", {
    timeZone: "Asia/Singapore",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

/* ---------------------------------------------------------------- providers */

async function mailerliteRequest(endpoint, method, body) {
  const key = process.env.MAILERLITE_API_KEY;
  const res = await fetch(`https://connect.mailerlite.com/api${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}

  if (!res.ok) {
    throw new Error(
      `MailerLite ${method} ${endpoint}: HTTP ${res.status} ${text.slice(0, 300)}`
    );
  }

  return json;
}

async function sendWithMailerLite({ frequency, subject, html }) {
  const from = process.env.EMAIL_FROM;
  const fromName = process.env.EMAIL_FROM_NAME || "EconEko";
  const groupId =
    process.env[`MAILERLITE_GROUP_${frequency.toUpperCase()}`] ||
    process.env.MAILERLITE_GROUP_ID;

  if (!from) throw new Error("EMAIL_FROM is not set");
  if (!groupId) {
    throw new Error(
      `MAILERLITE_GROUP_${frequency.toUpperCase()} (or MAILERLITE_GROUP_ID) is not set`
    );
  }

  const campaign = await mailerliteRequest("/campaigns", "POST", {
    name: `EconEko ${frequency} ${new Date().toISOString().slice(0, 10)}`,
    type: "regular",
    emails: [
      {
        subject,
        from,
        from_name: fromName,
        content: html
      }
    ],
    groups: [groupId]
  });

  const id = campaign?.data?.id;
  if (!id) throw new Error("MailerLite did not return a campaign id");

  await mailerliteRequest(`/campaigns/${id}/schedule`, "POST", {
    delivery: "instant"
  });

  return { provider: "mailerlite", campaignId: id };
}

async function sendWithWebhook({ frequency, subject, html, text }) {
  const url = process.env.EMAIL_WEBHOOK_URL;
  if (!url) throw new Error("EMAIL_WEBHOOK_URL is not set");

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "econeko", frequency, subject, html, text })
  });

  if (!res.ok) throw new Error(`Webhook HTTP ${res.status}`);
  return { provider: "webhook" };
}

async function dryRun({ frequency, subject, html, text }) {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const base = path.join(OUT_DIR, `email-${frequency}-${new Date().toISOString().slice(0, 10)}`);
  await fs.writeFile(`${base}.html`, html, "utf8");
  await fs.writeFile(`${base}.txt`, `${subject}\n\n${text}`, "utf8");
  return { provider: "dry-run", files: [`${base}.html`, `${base}.txt`] };
}

/* -------------------------------------------------------------------- main */

async function main() {
  const live = await readJson(LIVE_PATH, null);
  if (!live) {
    console.error("[send-email] data/live.json not found. Run fetch-data first.");
    process.exit(1);
  }

  const release = await readJson(RELEASE_PATH, null);
  const state = await readJson(STATE_PATH, { lastSent: {}, lastReleaseSignature: null });
  if (!state.lastSent) state.lastSent = {};

  const today = singaporeDateParts();
  const week = isoWeek(today.date);

  // Never email obviously stale or sample-only data.
  const ageHours = (Date.now() - new Date(live.generatedAt).getTime()) / 3_600_000;
  if (!FORCE && (live.usingSample || ageHours > 36)) {
    console.log(
      `[send-email] Skipping: data is ${ageHours.toFixed(1)}h old` +
        `${live.usingSample ? " and marked as sample" : ""}. Use --force to override.`
    );
    return;
  }

  // Don't send a region's curated fallback figures to subscribers.
  const fallbackRegions = [];
  if (live.singapore && live.singapore.live === false) fallbackRegions.push("Singapore");
  if (live.us && live.us.live === false) fallbackRegions.push("United States");
  if (!FORCE && fallbackRegions.length) {
    console.log(
      `[send-email] Skipping: ${fallbackRegions.join(" and ")} still using fallback data. ` +
        "Configure the missing source or use --force to override."
    );
    return;
  }

  const due = [];

  if (FREQUENCIES.includes(REQUESTED)) {
    if (REQUESTED === "release") {
      // Release alerts only go out when the pipeline saw a genuine change.
      const changed =
        release?.changedAt &&
        release.signature &&
        state.lastReleaseSignature !== release.signature;
      if (FORCE || changed) due.push("release");
    } else {
      due.push(REQUESTED);
    }
  } else {
    if (state.lastSent.daily?.key !== today.date) due.push("daily");
    if (today.weekday === "Mon" && state.lastSent.weekly?.key !== week) due.push("weekly");
    if (today.day === "01" && state.lastSent.monthly?.key !== today.month) due.push("monthly");
    if (
      release?.changedAt &&
      release.signature &&
      state.lastReleaseSignature !== release.signature
    ) {
      due.push("release");
    }
  }

  if (!due.length) {
    console.log("[send-email] Nothing due today.");
    return;
  }

  console.log(`[send-email] Due: ${due.join(", ")}`);

  const siteUrl = process.env.SITE_URL || "";
  const provider = (
    process.env.EMAIL_PROVIDER ||
    (process.env.MAILERLITE_API_KEY ? "mailerlite" : process.env.EMAIL_WEBHOOK_URL ? "webhook" : "dry-run")
  ).toLowerCase();

  const shouldDryRun = DRY_RUN || provider === "dry-run";

  for (const frequency of due) {
    const subject = `EconEko ${LABELS[frequency]} — ${humanDate()}`;
    const html = buildEmailHtml(live, { frequency, siteUrl });
    const text = buildEmailText(live, { frequency });

    try {
      let result;

      if (shouldDryRun) {
        result = await dryRun({ frequency, subject, html, text });
      } else if (provider === "mailerlite") {
        result = await sendWithMailerLite({ frequency, subject, html });
      } else if (provider === "webhook") {
        result = await sendWithWebhook({ frequency, subject, html, text });
      } else {
        throw new Error(`Unknown EMAIL_PROVIDER "${provider}"`);
      }

      const key =
        frequency === "daily"
          ? today.date
          : frequency === "weekly"
            ? week
            : frequency === "monthly"
              ? today.month
              : release?.signature || today.date;

      state.lastSent[frequency] = { key, at: new Date().toISOString(), ...result };

      if (frequency === "release" && release?.signature) {
        state.lastReleaseSignature = release.signature;
      }

      console.log(`[send-email] ${frequency}: ${result.provider} OK`);
    } catch (err) {
      console.error(`[send-email] ${frequency} failed: ${err.message}`);
      process.exitCode = 1;
    }
  }

  if (!shouldDryRun) {
    await writeJson(STATE_PATH, state);
    console.log("[send-email] Updated data/email-state.json");
  } else {
    console.log("[send-email] Dry run — previews written to out/, state not updated.");
  }
}

main().catch((err) => {
  console.error("[send-email] Fatal:", err);
  process.exit(1);
});
