/* ==========================================================================
   EconEko — email HTML/text builder
   Table-based layout for broad email-client support.
   ========================================================================== */

const SG_ORDER = [
  "gdp",
  "cpi",
  "unemployment",
  "merchandiseExports",
  "servicesExports",
  "retailSales",
  "industrialProduction",
  "totalTrade"
];

const US_ORDER = ["gdp", "cpi", "pce", "unemployment", "nonfarmPayrolls", "fedFunds"];

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const trendColor = (trend) =>
  trend === "up" ? "#15803d" : trend === "down" ? "#b91c1c" : "#64748b";

// Email clients have inconsistent SVG support, so use accessible text labels.
const trendArrow = (trend) =>
  trend === "up" ? "Up" : trend === "down" ? "Down" : "Flat";

const formatValue = (item) => {
  const value = String(item.value ?? "");
  const unit = String(item.unit || "");
  if (unit === "S$B") return { value: `S$${value}B`, unit: "" };
  if (unit === "K jobs") return { value: `${value}K`, unit: "jobs" };
  return { value, unit };
};

function rows(region, order) {
  return order
    .map((key) => region.summary?.[key])
    .filter(Boolean)
    .map((item) => {
      const display = formatValue(item);
      const change =
        item.change != null
          ? `<span style="color:${trendColor(item.trend)};font-size:12px;white-space:nowrap;">` +
            `${trendArrow(item.trend)} ${escapeHtml(item.change)}</span>`
          : "";
      return `
        <tr>
          <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;vertical-align:top;">
            <div style="font-size:14px;color:#334155;font-weight:600;">${escapeHtml(item.label)}</div>
            <div style="font-size:12px;color:#94a3b8;margin-top:2px;">${escapeHtml(item.period)} · ${escapeHtml(item.source)}</div>
          </td>
          <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;vertical-align:top;white-space:nowrap;">
            <div style="font-size:20px;font-weight:800;color:#0f172a;">${escapeHtml(display.value)}<span style="font-size:11px;font-weight:500;color:#64748b;"> ${escapeHtml(display.unit)}</span></div>
            <div style="margin-top:2px;">${change}</div>
          </td>
        </tr>`;
    })
    .join("");
}

function summaryText(live) {
  return live.ai?.both?.text || live.ai?.singapore?.text || "";
}

export function buildEmailHtml(live, { frequency = "weekly", siteUrl = "" } = {}) {
  const date = new Date(live.generatedAt || Date.now()).toLocaleDateString("en-SG", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Singapore"
  });

  const siteLink = siteUrl
    ? `<a href="${escapeHtml(siteUrl)}" style="color:#0e7490;text-decoration:none;">View the dashboard</a>`
    : "";

  const summary = summaryText(live);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>EconEko — ${escapeHtml(frequency)} update</title>
</head>
<body style="margin:0;padding:0;background:#f7fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">The latest Singapore and U.S. economic figures, explained.</div>
  <div style="max-width:600px;margin:0 auto;padding:24px 16px;">

    <div style="text-align:center;margin-bottom:20px;">
      <div style="display:inline-block;width:38px;height:38px;background:linear-gradient(135deg,#0e7490,#0ea5e9);border-radius:9px;line-height:38px;color:#ffffff;font-weight:900;font-size:19px;">E</div>
      <div style="font-size:18px;font-weight:800;color:#0f172a;margin-top:8px;">EconEko</div>
      <div style="font-size:12px;color:#94a3b8;margin-top:2px;">${escapeHtml(frequency)} economic update</div>
    </div>

    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;margin-bottom:16px;">
      <h1 style="font-size:21px;line-height:1.3;font-weight:800;color:#0f172a;margin:0 0 4px;">The economy, in plain English</h1>
      <p style="font-size:13px;color:#64748b;margin:0 0 18px;">${escapeHtml(date)}</p>

      ${summary ? `<p style="font-size:15px;line-height:1.7;color:#334155;margin:0 0 22px;">${escapeHtml(summary)}</p>` : ""}

      <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;font-weight:800;color:#0e7490;margin:22px 0 4px;">Singapore</h2>
      <table role="presentation" style="width:100%;border-collapse:collapse;">${rows(live.singapore, SG_ORDER)}</table>

      <h2 style="font-size:13px;letter-spacing:0.06em;text-transform:uppercase;font-weight:800;color:#1d4ed8;margin:28px 0 4px;">United States</h2>
      <table role="presentation" style="width:100%;border-collapse:collapse;">${rows(live.us, US_ORDER)}</table>

      <div style="margin-top:22px;font-size:13px;">${siteLink}</div>
    </div>

    <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 20px;margin-bottom:16px;">
      <p style="font-size:12px;line-height:1.7;color:#64748b;margin:0;">
        <strong style="color:#334155;">Sources:</strong> METI Key Economic Indicators, SingStat Table Builder,
        data.gov.sg and FRED (Federal Reserve Bank of St. Louis). Figures reflect the latest published release
        and may be revised by the source agencies. Not financial advice.
      </p>
    </div>

    <div style="text-align:center;font-size:12px;color:#94a3b8;line-height:1.7;">
      <p style="margin:0 0 6px;">You are receiving this because you subscribed to EconEko updates.</p>
      <p style="margin:0;">
        <a href="{$unsubscribe}" style="color:#94a3b8;text-decoration:underline;">Unsubscribe</a>
        ${siteUrl ? ` · <a href="${escapeHtml(siteUrl)}" style="color:#94a3b8;text-decoration:underline;">Visit EconEko</a>` : ""}
      </p>
    </div>

  </div>
</body>
</html>`;
}

export function buildEmailText(live, { frequency = "weekly" } = {}) {
  const lines = [`EconEko — ${frequency} economic update`, ""];

  const summary = summaryText(live);
  if (summary) lines.push(summary, "");

  const block = (title, region, order) => {
    lines.push(title.toUpperCase());
    for (const key of order) {
      const item = region.summary?.[key];
      if (!item) continue;
      const display = formatValue(item);
      const value = `${display.value}${display.unit ? ` ${display.unit}` : ""}`;
      const change = item.change != null ? ` (${item.change} ${item.changeLabel || ""})` : "";
      lines.push(`- ${item.label}: ${value} — ${item.period}${change}`);
    }
    lines.push("");
  };

  block("Singapore", live.singapore, SG_ORDER);
  block("United States", live.us, US_ORDER);

  lines.push(
    "Sources: METI Key Economic Indicators, SingStat, data.gov.sg and FRED.",
    "Figures may be revised by the source agencies. Not financial advice.",
    "",
    "Unsubscribe: {$unsubscribe}"
  );

  return lines.join("\n");
}
