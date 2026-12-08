/* ==========================================================================
   EconEko — UI rendering helpers
   Display style follows econvitals.org: big headline number, label underneath,
   period beneath, and a top "Key Indicators" strip.
   ========================================================================== */

const EconEkoUI = (() => {
  const trendIcon = (t) => {
    switch (t) {
      case "up": return '<span class="icon">&#9650;</span>';
      case "down": return '<span class="icon">&#9660;</span>';
      default: return '<span class="icon">&#9658;</span>';
    }
  };

  const changeClass = (t) => (t === "up" ? "up" : t === "down" ? "down" : "neutral");

  const fmtNum = (v) => (v == null ? "—" : String(v));

  // One "at a glance" card — econvitals style: big value, label beneath
  const colorClass = (label) => {
    const l = String(label || "").toLowerCase();
    if (/gdp|growth|output/.test(l)) return "gdp";
    if (/cpi|inflation|price|pce/.test(l)) return "inflation";
    if (/unemploy|labour|labor|jobs|payroll|employment/.test(l)) return "labour";
    if (/trade|export|import/.test(l)) return "trade";
    if (/fed|funds|rate|treasury|yield/.test(l)) return "rates";
    return "general";
  };

  const card = (item) => `
    <article class="card ${colorClass(item.label)}">
      <div class="card-body">
        <span class="card-value">${fmtNum(item.value)}</span>
        <span class="card-unit">${item.unit}</span>
      </div>
      <div class="card-kicker">${item.label}</div>
      <div class="card-period">${item.regionLabel || ""} • ${item.period}</div>
      ${item.change != null
        ? `<div class="card-change ${changeClass(item.trend)}">${trendIcon(item.trend)} ${fmtNum(item.change)} ${item.changeLabel}</div>`
        : ``}
      <div class="card-source">${item.source}</div>
    </article>
  `;

  const renderCards = (containerId, items) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = items.map(card).join("");
  };

  const CARD_ORDER = [
    "gdp",
    "cpi",
    "unemployment",
    "merchandiseExports",
    "servicesExports",
    "retailSales",
    "industrialProduction",
    "totalTrade",
    "fedFunds",
    "nonfarmPayrolls",
    "pce"
  ];

  const regionSummaryCards = (region) => {
    const s = region.summary || {};
    return CARD_ORDER.filter((key) => s[key])
      .slice(0, 6)
      .map((key) => ({ ...s[key], regionLabel: region.regionLabel }));
  };

  const trendRow = (t, change) => {
    const cls = changeClass(t);
    const icon = trendIcon(t);
    const fallback = { up: "Up", down: "Down", neutral: "Flat" }[t] || "—";
    const label =
      change != null && String(change).trim() !== "" ? String(change) : fallback;
    return `<td class="td-change ${cls}">${icon} ${label}</td>`;
  };

  const renderTable = (containerId, rows) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    const thead = `
      <thead>
        <tr>
          <th>Indicator</th>
          <th>Value</th>
          <th>Period</th>
          <th>Change</th>
          <th>Source</th>
        </tr>
      </thead>
    `;
    const tbody = rows.map((r) => `
      <tr>
        <td>${r.indicator}</td>
        <td class="td-value">${r.value}</td>
        <td>${r.period}</td>
        ${trendRow(r.trend, r.change)}
        <td class="td-source">${r.source}</td>
      </tr>
    `).join("");
    el.innerHTML = thead + `<tbody>${tbody}</tbody>`;
  };

  const renderUpdated = (containerId, isoString) => {
    const el = document.getElementById(containerId);
    if (!el || !isoString) return;
    const d = new Date(isoString);
    const readable = d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) +
      " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    el.innerHTML = `<span class="updated-badge">Data as of ${readable}</span>`;
  };

  const showToast = (message, type = "info", duration = 4000) => {
    let el = document.getElementById("econ-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "econ-toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.className = `toast alert-${type}`;
    el.textContent = message;
    el.style.display = "block";
    setTimeout(() => { el.style.display = "none"; }, duration);
  };

  const SOURCE_LABELS = {
    meti: "METI",
    singstat: "SingStat",
    dataGovSg: "data.gov.sg",
    fred: "FRED"
  };

  const setSampleNotice = (containerId, usingSample) => {
    const el = document.getElementById(containerId);
    if (!el) return;

    const status = window.EconEkoData ? window.EconEkoData.getStatus() : {};
    const refreshButton =
      '<button class="btn btn-outline btn-sm" id="refresh-data" type="button">Refresh data</button>';

    if (usingSample) {
      el.innerHTML = `
        <div class="alert alert-warn">
          <strong>Showing curated fallback figures.</strong>
          The scheduled pipeline has not produced a live snapshot yet.
          ${refreshButton}
        </div>
      `;
      return;
    }

    const state = window.EconEkoData ? window.EconEkoData.get() : {};
    const pageRegion = document.getElementById("ai-summary-sg")
      ? "singapore"
      : document.getElementById("ai-summary-us")
        ? "us"
        : "both";

    const sourceKeys =
      pageRegion === "us"
        ? ["fred"]
        : pageRegion === "singapore"
          ? ["meti", "singstat", "dataGovSg"]
          : null;

    const sources = Object.entries(status.liveSources || {})
      .filter(([key, live]) => live && (!sourceKeys || sourceKeys.includes(key)))
      .map(([key]) => SOURCE_LABELS[key] || key)
      .join(", ");

    const sourceSentence = sources ? `Figures pulled from ${sources}.` : "";

    const updated = status.generatedAt
      ? new Date(status.generatedAt).toLocaleString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      : "recently";

    const staleNote = status.stale
      ? ' <strong style="color:var(--negative);">This snapshot is more than 48 hours old.</strong>'
      : "";

    const fallback = [];
    if (pageRegion !== "us" && state.singapore && state.singapore.live === false) {
      fallback.push("Singapore");
    }
    if (pageRegion !== "singapore" && state.us && state.us.live === false) {
      fallback.push("the United States");
    }
    const fallbackNote = fallback.length
      ? ` <span style="color:var(--muted);">${fallback.join(" and ")} ${fallback.length > 1 ? "are" : "is"} showing curated fallback figures until the next successful source fetch.</span>`
      : "";

    const pageFallback =
      (pageRegion === "us" && state.us && state.us.live === false) ||
      (pageRegion === "singapore" && state.singapore && state.singapore.live === false);

    if (pageFallback) {
      el.innerHTML = `
        <div class="alert alert-warn">
          <strong>Showing curated fallback figures.</strong>
          The scheduled pipeline has not fetched this region's live data yet.
          Last pipeline run ${updated}.
          ${refreshButton}
        </div>
      `;
      return;
    }

    el.innerHTML = `
      <div class="alert alert-info">
        <strong>Live data active.</strong>
        ${sourceSentence}
        Last pipeline run ${updated}.${fallbackNote}${staleNote}
        ${refreshButton}
      </div>
    `;
  };

  // ---- summary ----
  const renderSummary = async (containerId, state, region = "both") => {
    const el = document.getElementById(containerId);
    if (!el) return;

    const title =
      region === "singapore"
        ? "What the numbers mean — Singapore"
        : region === "us"
          ? "What the numbers mean — United States"
          : "What the numbers mean";

    el.innerHTML = `
      <div class="summary-card">
        <div class="summary-head">
          <span class="summary-icon">✨</span>
          <h3>${title}</h3>
        </div>
        <div class="summary-body" id="summary-text">Loading summary…</div>
        <div class="summary-foot" id="summary-foot"></div>
      </div>
    `;

    const textEl = document.getElementById("summary-text");
    const footEl = document.getElementById("summary-foot");

    try {
      const result = await EconEkoAI.generate(state, region);
      textEl.textContent = result.text;

      const when = result.generatedAt
        ? new Date(result.generatedAt).toLocaleDateString(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric"
          })
        : null;

      if (result.source === "ai") {
        const model = result.model ? ` with ${result.model}` : "";
        footEl.innerHTML = `<span class="summary-source">AI-generated${model}${when ? ` · ${when}` : ""}</span>`;
      } else {
        footEl.innerHTML = `<span class="summary-source">Generated from the latest figures${when ? ` · ${when}` : ""}</span>`;
      }
    } catch (err) {
      textEl.textContent = "Summary unavailable right now.";
      footEl.innerHTML = `<span class="summary-source" style="color:var(--negative);">Could not load summary.</span>`;
    }
  };

  return {
    renderCards,
    regionSummaryCards,
    renderTable,
    renderUpdated,
    showToast,
    setSampleNotice,
    renderSummary
  };
})();

window.EconEkoUI = EconEkoUI;
