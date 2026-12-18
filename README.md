# EconEko

**Live site:** https://notk50bml.github.io/EconEko/  
**FedSpeak intelligence:** https://notk50bml.github.io/EconEko/fedspeak.html

An easy-to-read dashboard for the latest Singapore and U.S. economic data.

EconEko pulls figures from **METI** (Economic Survey of Singapore), **SingStat**
(Table Builder), **data.gov.sg** and **FRED** (Federal Reserve Bank of St. Louis),
normalises them into one snapshot, and renders them as colour-coded cards, tables
and charts. Plain-language summaries can use any OpenAI-compatible model (with a
deterministic template fallback), evidence-grounded analysis links back to
official releases, and subscribers can receive automated email updates through
MailerLite.

The site itself is plain HTML, CSS and JavaScript — no build step. A scheduled
GitHub Actions workflow keeps `data/live.json` fresh every six hours.

---

## How it works

```
GitHub Actions (every 6 hours)
  ├── scripts/fetch-data.mjs      → data/live.json, data/history.json, data/release.json
  ├── scripts/ai-summary.mjs      → adds ai.singapore / ai.us / ai.both to data/live.json
  ├── scripts/analysis.mjs        → data/analysis.json (verified sources + labelled judgements)
  ├── scripts/fedspeak.mjs        → data/fedspeak.json + official member portraits
  └── scripts/send-email.mjs      → sends campaigns when a frequency is due
                │
                ▼
        static site (GitHub Pages / Netlify)
          index.html · singapore.html · us.html · sources.html · about.html
          config.js · js/*.js · data/live.json
```

Server API keys never reach the browser. The browser reads `data/live.json`
and `data/analysis.json`. A visitor can optionally enter their own AI key in
**AI settings**; that key is used directly with their chosen provider and kept
in `sessionStorage` only. If the snapshot is missing or a source fails, the
curated fallback in `data/sample-data.js` is displayed and labelled as such.

### Refresh cadence

- Data pipeline: every 6 hours (`0 */6 * * *`).
- Newsletter job: daily at 00:00 UTC (08:00 Singapore), plus immediately after
  each successful data update (release alerts only).
- Open tabs re-check `data/live.json` every 6 hours.

### Evidence-grounded analysis

`scripts/analysis.mjs` covers **Singapore real GDP**, plus **US GDP, CPI, core
PCE, unemployment, payrolls and the federal funds rate**. Sources include METI,
BEA, BLS release feeds and the latest FOMC statement. It writes
`data/analysis.json`, rendered by `js/analysis.js` in three distinct voices:

1. **The data** — deterministic comparisons using the latest value and recent
   chart history.
2. **According to official sources** — attributed text from a matching METI or
   BLS release. Publisher domain, reporting period, and the headline value are
   verified before an attribution is shown. METI's report index also supplies
   the matching Economic Survey and PDF links.
3. **What I believe** — a cautious EconEko judgement beginning with “I believe,”
   plus a counterpoint and evidence label. With `AI_API_KEY`/`AI_MODEL` this can
   be model-generated; otherwise a deterministic rules-based interpretation is
   used. Model output must be valid JSON, start with the required phrase, and
   contain no new numeric claims. Failures fall back to rules.

Analysis is skipped for curated fallback regions. The source registry lives in
`scripts/analysis-sources.json`; adding another indicator means adding its
registry entry and source-specific verifier. On pages with multiple analyses,
an accessible tab switcher selects the indicator and **Download JSON** exports
the active observation, evidence, sources and judgement. FOMC statements are
treated as policy context and are never presented as verification of FRED's
monthly effective-rate average.

### FedSpeak intelligence

`scripts/fedspeak.mjs` downloads official Federal Reserve Board speeches and
FOMC statements and writes `data/fedspeak.json`. Documents are cached by URL and
text hash, so subsequent runs only fetch new or changed material. The
`fedspeak.html` explorer provides:

- A recency-weighted committee composite and change from the preceding set.
- Current FOMC member cards with official portraits, recent stance,
  committee-relative score and sparkline history.
- Search and filters for speaker, document type and stance.
- Exact supporting excerpts behind every score and a full JSON export.

Scores run from **−3 strongly dovish to +3 strongly hawkish** under a fixed,
reproducible phrase rubric (`rules-v1`). Non-policy documents are excluded,
negated phrases are not counted, and members without matching evidence are
labelled **No recent rated communication** rather than neutral. The default
archive covers **2022–present** (set `FEDSPEAK_START_YEAR` to extend it). A
weekly historical chart supports 1Y/3Y/All ranges and member-specific views;
the current-score anatomy shows every document behind the composite. This is a
textual indicator, not a forecast or an assessment of permanent views.

### Display settings and indicator charts

The header's **Display settings** control includes light/dark/system themes,
sans-serif/serif/monospace fonts, accent palettes, standard/high contrast,
compact or verbose units, and optional AI provider credentials. AI keys remain
in `sessionStorage` and go directly to the selected OpenAI-compatible provider.
The former standalone AI dialog has been removed.

Currency conversion uses published ECB reference rates from
`data/fx.json`, generated by `scripts/fetch-fx.mjs`; only monetary values are
converted. `data/series.json`, built by `scripts/build-series.mjs`, provides
actual monthly and quarterly histories. Clicking an indicator card or analysis
tab updates the chart and opens a detailed dialog with an optional AI
explanation. Charts use bars for shorter series and lines for longer ones,
with Auto/Bar/Line and Monthly/Quarterly controls where meaningful.

---

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Dashboard: key indicators, summaries, both charts |
| `singapore.html` | Singapore detail page |
| `us.html` | United States detail page |
| `fedspeak.html` | FOMC scorecard and official speech library |
| `sources.html` | Sources, methods and configuration |
| `about.html` | About the project |
| `config.js` | **Public** config (no secrets) |
| `js/data-fetchers.js` | Loads and merges `data/live.json` with the fallback |
| `js/ui.js` | Cards, tables, notices, summaries |
| `js/app.js` | Page bootstrap, refresh, charts |
| `js/charts.js` | Chart.js line chart wrapper |
| `js/ai-summary.js` | Uses pre-generated summaries, template fallback |
| `js/ai-client.js` | Optional visitor-supplied AI provider, session-only key |
| `js/analysis.js` | Renders verified analysis and separates fact/source/opinion |
| `js/fedspeak.js` | FedSpeak scorecard, history chart, filters and exports |
| `js/settings.js` | Theme, font, accent, contrast, units, currency and AI settings |
| `js/series.js` | Monthly/quarterly series loading and aggregation |
| `js/fx.js` | Published FX-rate loading and display conversion |
| `js/indicator.js` | Accessible indicator detail dialog and chart selection |
| `js/icons.js` | Shared local SVG flags and interface icons |
| `js/email.js` | MailerLite signup form (hidden iframe submit) |
| `data/sample-data.js` | Curated fallback figures |
| `data/live.json` | Generated snapshot (committed by CI) |
| `data/analysis.json` | Generated evidence and judgement cards (committed by CI) |
| `data/fedspeak.json` | FedSpeak documents, scores and member scorecards (committed by CI) |
| `data/series.json` | Monthly and quarterly chart histories (committed by CI) |
| `data/fx.json` | Published FX reference rates (committed by CI) |
| `scripts/fetch-data.mjs` | Data pipeline entry point |
| `scripts/ai-summary.mjs` | Summary generation entry point |
| `scripts/analysis.mjs` | Evidence retrieval, verification and judgement generation |
| `scripts/analysis-sources.json` | Allowlisted official sources for analysis pilots |
| `scripts/fedspeak.mjs` | Official speech ingestion, scoring and portrait downloads |
| `scripts/fedspeak-members.json` | Current FOMC member registry and profile aliases |
| `scripts/build-series.mjs` | Monthly and quarterly chart-series builder |
| `scripts/fetch-fx.mjs` | Published exchange-rate fetcher |
| `scripts/send-email.mjs` | Newsletter sender |
| `scripts/lib/*.mjs` | Source clients and helpers |
| `.github/workflows/*.yml` | Scheduled pipeline and newsletter |

---

## Local development

Serve the folder over HTTP (opening `index.html` from disk blocks `fetch`):

```powershell
python -m http.server 8765
# then open http://localhost:8765/
```

Run the pipeline locally:

```powershell
# Optional: use the official FRED API (otherwise the public CSV export is used)
$env:FRED_API_KEY = "your-free-fred-key"
node scripts/fetch-data.mjs

# Optional: AI summaries and judgements (any OpenAI-compatible endpoint)
$env:AI_API_KEY = "your-provider-key"
$env:AI_BASE_URL = "https://openrouter.ai/api/v1"
$env:AI_MODEL = "your-model-id"
node scripts/ai-summary.mjs

# Official-source analysis (works without AI; uses rules-based judgements)
node scripts/analysis.mjs

# FedSpeak scorecards and speech library (no API key required)
node scripts/fedspeak.mjs

# Optional: set an earlier archive start (default is 2022)
$env:FEDSPEAK_START_YEAR = "2018"
node scripts/fedspeak.mjs

# Chart histories and FX rates
node scripts/build-series.mjs
node scripts/fetch-fx.mjs

# Preview an email without sending
node scripts/send-email.mjs --frequency=weekly --dry-run --force
```

Preview files are written to `out/`.

Node 22 or newer is required (the scripts use the built-in `fetch`).

---

## Configuration

### Public (`config.js`)

Safe to commit. Edit these values:

```js
window.EconEkoConfig = {
  dataUrl: "data/live.json",
  refreshInterval: 6 * 60 * 60 * 1000,
  emailForms: {
    daily: "https://assets.mailerlite.com/jsonp/<account>/forms/<form>/subscribe",
    weekly: "…",
    monthly: "…",
    release: "…"
  },
  emailFormAction: "",   // fallback form for any frequency
  siteUrl: "https://your-site.example"
};
```

### Secrets (GitHub → Settings → Secrets and variables → Actions)

| Type | Name | Notes |
| --- | --- | --- |
| Secret | `FRED_API_KEY` | Optional. Free: https://fred.stlouisfed.org/docs/api/api_key.html. Without it the pipeline uses FRED's public CSV export. |
| Secret | `AI_API_KEY` | Optional provider key (NVIDIA NIM, DeepSeek, OpenAI, etc.) |
| Secret | `OPENROUTER_API_KEY` | Alternative to `AI_API_KEY`. Free models: https://openrouter.ai/models?max_price=0 |
| Secret | `MAILERLITE_API_KEY` | MailerLite → Integrations → API |
| Variable | `AI_BASE_URL` | OpenAI-compatible base URL; defaults to OpenRouter |
| Variable | `AI_MODEL` | Model ID supported by that provider |
| Variable | `AI_MODEL_FALLBACKS` | Comma-separated alternatives |
| Variable | `SITE_URL` | Public site URL used in emails |
| Variable | `EMAIL_FROM` | Verified sender address |
| Variable | `EMAIL_FROM_NAME` | Defaults to `EconEko` |
| Variable | `MAILERLITE_GROUP_DAILY` | Group ID |
| Variable | `MAILERLITE_GROUP_WEEKLY` | Group ID |
| Variable | `MAILERLITE_GROUP_MONTHLY` | Group ID |
| Variable | `MAILERLITE_GROUP_RELEASE` | Group ID |

`.env.example` documents the same names for local use.

---

## Email setup (MailerLite)

MailerLite’s free tier covers **1,000 subscribers / 12,000 emails per month**,
which is ample for the expected 100–150 subscribers, and it handles double
opt-in, unsubscribe links and delivery compliance.

1. Create an account and verify your sender domain/address.
2. Create four **groups**: `daily`, `weekly`, `monthly`, `release`.
3. Create four **embedded forms**, one per group. Copy each form’s action URL
   (`https://assets.mailerlite.com/jsonp/<account>/forms/<form>/subscribe`) into
   the matching `emailForms` entry in `config.js`.
4. Add custom fields `frequency` and `regions` (text) so preferences are stored
   on the subscriber.
5. Add the group IDs and API key to GitHub as shown above.

The signup form posts to the form endpoint through a hidden iframe, so there is
no CORS problem and the visitor stays on the page. Without a configured form the
site runs in demo mode and stores signups in `localStorage` only.

Sending logic in `scripts/send-email.mjs`:

- `daily` — once per day.
- `weekly` — Mondays.
- `monthly` — the 1st.
- `release` — whenever `data/release.json` records a changed signature.
- Skips sending if the snapshot is older than 36 hours, marked as sample, or if
  either region is still on curated fallback data (for example, a source fetch
  failed). Pass `--force` to override for a preview.

If `MAILERLITE_API_KEY` is not configured, the newsletter workflow exits
cleanly instead of failing.

---

## Data notes

- **METI**: headline year-on-year rates parsed from the Key Economic Indicators
  page (requires a browser User-Agent).
- **SingStat**: Table Builder API, no key required (also requires a browser
  User-Agent). Tables used: `M015631` (GDP), `M213751` (CPI), `M182342`
  (unemployment), `M602201` (retail sales), `M355411` (industrial production),
  `M451031`/`M451001` (trade).
- **data.gov.sg**: GDP year-on-year dataset, used as a cross-check/fallback.
- **FRED**: `GDPC1` (real GDP, q/q annualised), `CPIAUCSL` (CPI y/y),
  `PCEPILFE` (core PCE y/y), `UNRATE`, `PAYEMS` (monthly change), `FEDFUNDS`.
  Uses the official API when `FRED_API_KEY` is set, otherwise the public CSV
  export. Year-on-year changes are matched by calendar date, so a missing month
  (for example, a delayed CPI release) is skipped rather than mis-paired.

All figures are shown with their period and source. Values may be revised by the
originating agencies. EconEko is not affiliated with METI, SingStat, the St.
Louis Fed or data.gov.sg, and nothing here is financial advice.

---

## Deployment

### GitHub Pages

1. Push the repository to GitHub.
2. Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/`.
3. Add the secrets/variables above.
4. Run **Actions → Update economic data → Run workflow** once to create
   `data/live.json`.

`.nojekyll` is included so files are served as-is.

### Netlify (alternative)

- Build command: none.
- Publish directory: repository root.
- The scheduled GitHub Actions workflows still handle data and email.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Banner says “curated fallback figures” | Run `node scripts/fetch-data.mjs` or the **Update economic data** workflow |
| U.S. cards show sample values | FRED API/CSV unavailable; set `FRED_API_KEY` for the official API |
| Summaries say “Generated from the latest figures” | No `OPENROUTER_API_KEY`/`AI_MODEL`, or the model output failed validation |
| Signup says “Demo mode” | `emailForms` in `config.js` is empty |
| Newsletter job sends nothing | Check `data/email-state.json`, the 36-hour staleness guard, and that both regions are live |
