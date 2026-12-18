/* Detailed indicator dialog with optional provider-generated explanation. */
const EconEkoIndicator = (() => {
  let analysisPayload = null;
  let dialog;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  const buildDialog = () => {
    dialog = document.createElement("dialog");
    dialog.id = "indicator-dialog";
    dialog.className = "indicator-dialog";
    dialog.setAttribute("aria-labelledby", "indicator-title");
    dialog.innerHTML = `
      <div class="indicator-dialog-inner">
        <div class="settings-head">
          <div><span class="section-kicker">Indicator detail</span><h2 id="indicator-title"></h2></div>
          <button class="settings-close" id="indicator-close" aria-label="Close indicator detail">${EconEkoIcons.svg("close")}</button>
        </div>
        <div id="indicator-facts" class="indicator-facts"></div>
        <section class="indicator-explanation">
          <h3>Detailed explanation</h3>
          <div id="indicator-ai-text"></div>
          <div id="indicator-ai-source" class="indicator-ai-source"></div>
        </section>
      </div>`;
    document.body.appendChild(dialog);
    dialog.querySelector("#indicator-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  };

  const show = async (card) => {
    const key = card.dataset.indicatorKey;
    const region = card.dataset.regionId;
    const item = EconEkoData.get()[region]?.summary?.[key];
    if (!item) return;

    window.dispatchEvent(new CustomEvent("econeko:indicator", {
      detail: { region, indicator: key }
    }));

    document.getElementById("indicator-title").textContent = item.label;
    const change = item.change == null ? "Not available" : `${item.change} ${item.changeLabel || ""}`;
    document.getElementById("indicator-facts").innerHTML = `
      <dl class="indicator-fact-grid">
        <div><dt>Latest reading</dt><dd>${escapeHtml(item.value)} ${escapeHtml(item.unit)}</dd></div>
        <div><dt>Period</dt><dd>${escapeHtml(item.period)}</dd></div>
        <div><dt>Change</dt><dd>${escapeHtml(change)}</dd></div>
        <div><dt>Source</dt><dd>${escapeHtml(item.source)}</dd></div>
      </dl>`;

    const text = document.getElementById("indicator-ai-text");
    const source = document.getElementById("indicator-ai-source");
    source.textContent = "";
    const analysis = Object.values(analysisPayload?.analysis || {})
      .find((candidate) => candidate.region === region && candidate.indicator === key);

    if (analysis) {
      text.innerHTML = `<ul class="indicator-analysis-facts">${analysis.facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>`;
    } else {
      text.innerHTML = "<p>The latest value, period, change and publisher are shown above. Open Display settings to add an AI provider for a fuller explanation.</p>";
    }

    const config = EconEkoAIClient.getConfig();
    if (!config.apiKey || !config.baseUrl || !config.model) {
      source.textContent = "AI detail is not configured. Add a provider under Display settings → AI explanations.";
      dialog.showModal();
      return;
    }

    dialog.showModal();
    text.innerHTML = '<p class="indicator-loading">Generating a detailed, data-grounded explanation…</p>';
    try {
      const state = EconEkoData.get();
      const scoped = {
        ...state,
        [region]: { ...state[region], summary: { [key]: item } }
      };
      const result = await EconEkoAIClient.generate({
        live: scoped,
        region,
        regionLabel: item.label,
        config
      });
      if (!dialog.open) return;
      text.textContent = result.text;
      source.textContent = `AI-generated with ${result.model}. Numbers are checked against the displayed data.`;
    } catch (error) {
      if (!dialog.open) return;
      source.textContent = `AI explanation failed: ${error.message}`;
    }
  };

  const init = async () => {
    buildDialog();
    document.addEventListener("click", (event) => {
      const card = event.target.closest(".indicator-card");
      if (card) show(card);
    });
    document.addEventListener("keydown", (event) => {
      const card = event.target.closest(".indicator-card");
      if (card && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        show(card);
      }
    });

    try {
      const response = await fetch(`data/analysis.json?v=${Date.now()}`, { cache: "no-store" });
      if (response.ok) analysisPayload = await response.json();
    } catch {}
  };

  return { init };
})();

window.EconEkoIndicator = EconEkoIndicator;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", EconEkoIndicator.init);
} else {
  EconEkoIndicator.init();
}
