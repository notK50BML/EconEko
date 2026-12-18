/* ==========================================================================
   EconEko — evidence-grounded analysis cards
   Progressive enhancement: data/analysis.json is generated server-side. No
   source retrieval, API keys, or interpretive claims are produced here.
   ========================================================================== */

const EconEkoAnalysis = (() => {
  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);

  const safeUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.toString() : "";
    } catch {
      return "";
    }
  };

  const sourceLink = (source) => {
    const url = safeUrl(source.url);
    if (!url) return escapeHtml(source.title);
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(source.title)}</a>`;
  };

  const renderAttribution = (source) => {
    if ((!source.valueMatch && !source.contextVerified) || !source.attribution || !source.excerpt) return "";
    const quote = source.attribution.trim().endsWith(":")
      ? `<blockquote>${escapeHtml(source.excerpt).replace(/\n{2}/g, "</blockquote><blockquote>")}</blockquote>`
      : "";
    return `
      <div class="analysis-attribution">
        <p>${escapeHtml(source.attribution)}</p>
        ${quote}
        <div class="analysis-source-line">${sourceLink(source)} · ${escapeHtml(source.publisher)}</div>
      </div>`;
  };

  const render = (item) => {
    const flag = EconEkoIcons.flag(item.region);
    const attributions = (item.sources || []).map(renderAttribution).filter(Boolean).join("");
    const ai = String(item.judgement?.origin || "").startsWith("ai:");
    const origin = ai ? "AI-assisted interpretation" : "Rules-based interpretation";
    const verified = item.verification?.officialValueVerified;
    const contextVerified = item.verification?.officialContextVerified;
    const cached = item.verification?.sourceCacheUsed;
    const documents = (item.sources || [])
      .map((source) => `<li>${sourceLink(source)}</li>`)
      .join("");

    return `
      <article class="analysis-card" aria-label="Analysis of ${escapeHtml(item.title)}">
        <header class="analysis-header">
          <div>
            <span class="analysis-eyebrow">Evidence-grounded analysis</span>
            <h3><span class="section-icon">${flag}</span>${escapeHtml(item.title)}</h3>
          </div>
          <span class="analysis-period">${escapeHtml(item.period)}</span>
        </header>

        <section class="analysis-block analysis-data">
          <h4>The data</h4>
          <ul>${item.facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>
        </section>

        ${attributions ? `
          <section class="analysis-block analysis-sources">
            <h4>According to official sources</h4>
            ${attributions}
          </section>` : ""}

        <section class="analysis-block analysis-judgement">
          <div class="analysis-judgement-head">
            <h4>What I believe</h4>
            <span class="analysis-origin">${origin}</span>
          </div>
          <p class="analysis-opinion">${escapeHtml(item.judgement.text)}</p>
          <p class="analysis-counterpoint"><strong>What could change this assessment:</strong> ${escapeHtml(item.judgement.counterpoint)}</p>
          <p class="analysis-evidence"><strong>Evidence:</strong> ${escapeHtml(item.judgement.evidence)}.</p>
        </section>

        ${documents ? `
          <details class="analysis-documents">
            <summary>Official documents and further reading</summary>
            <ul>${documents}</ul>
          </details>` : ""}

        <footer class="analysis-footer">
          ${cached
            ? "The matching publisher release was verified earlier and is reused while the publisher is temporarily unavailable."
            : verified
              ? "The headline figure and reporting period were verified against the publisher’s release."
              : contextVerified
                ? "The policy statement was verified separately; the effective monthly rate comes from FRED."
                : "Only the live headline figure was verified; no unverified publisher explanation is shown."}
          EconEko’s interpretation is not investment advice.
        </footer>
      </article>`;
  };

  const downloadItem = (payload, item) => {
    const exportPayload = {
      generatedAt: payload.generatedAt,
      methodology: payload.methodology,
      analysis: { [item.id]: item }
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `econeko-${item.id}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderExplorer = (mount, region, payload) => {
    const preferred = [
      "singaporeGdp", "usCpi", "usGdp", "usPce",
      "usUnemployment", "usPayrolls", "usFedFunds"
    ];
    const items = Object.values(payload.analysis || {})
      .filter((item) => item.region === region && item.judgement?.text && Array.isArray(item.facts))
      .sort((a, b) => preferred.indexOf(a.id) - preferred.indexOf(b.id));
    if (!items.length) return;

    let activeId;
    try {
      activeId = sessionStorage.getItem(`econeko_analysis_${region}`);
    } catch {}
    if (!items.some((item) => item.id === activeId)) activeId = items[0].id;

    mount.innerHTML = `
      <div class="analysis-explorer">
        <div class="analysis-explorer-toolbar">
          ${items.length > 1 ? `
            <div class="analysis-tabs" role="tablist" aria-label="Choose an indicator">
              ${items.map((item) => `
                <button type="button" role="tab" class="analysis-tab" data-analysis-id="${escapeHtml(item.id)}"
                  aria-selected="${item.id === activeId}">${escapeHtml(item.title.replace(/^US |^Singapore /, ""))}</button>`).join("")}
            </div>` : ""}
          <button type="button" class="analysis-export" aria-label="Download this analysis as JSON">Download JSON</button>
        </div>
        <div class="analysis-panel" role="tabpanel"></div>
      </div>`;

    const panel = mount.querySelector(".analysis-panel");
    const select = (id) => {
      const item = items.find((candidate) => candidate.id === id) || items[0];
      activeId = item.id;
      panel.innerHTML = render(item);
      mount.querySelectorAll(".analysis-tab").forEach((button) => {
        button.setAttribute("aria-selected", String(button.dataset.analysisId === activeId));
      });
      try {
        sessionStorage.setItem(`econeko_analysis_${region}`, activeId);
      } catch {}
      window.dispatchEvent(new CustomEvent("econeko:indicator", {
        detail: { region, indicator: item.indicator }
      }));
    };

    mount.querySelectorAll(".analysis-tab").forEach((button) => {
      button.addEventListener("click", () => select(button.dataset.analysisId));
    });
    mount.querySelector(".analysis-export").addEventListener("click", () => {
      const item = items.find((candidate) => candidate.id === activeId) || items[0];
      downloadItem(payload, item);
    });
    select(activeId);
  };

  const load = async () => {
    const mounts = [
      ["analysis-sg", "singapore"],
      ["analysis-us", "us"]
    ].filter(([id]) => document.getElementById(id));
    if (!mounts.length) return;

    try {
      const response = await fetch(`data/analysis.json?v=${Date.now()}`, {
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!response.ok) return;
      const payload = await response.json();

      for (const [mountId, region] of mounts) {
        renderExplorer(document.getElementById(mountId), region, payload);
      }
    } catch (error) {
      console.info("[EconEko] Analysis unavailable:", error.message);
    }
  };

  return { load };
})();

window.EconEkoAnalysis = EconEkoAnalysis;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", EconEkoAnalysis.load);
} else {
  EconEkoAnalysis.load();
}
