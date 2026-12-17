/* ==========================================================================
   EconEko — application bootstrap
   ========================================================================== */

(() => {
  const initCharts = (state) => {
    if (!window.EconEkoCharts || typeof window.Chart === "undefined") return;
    EconEkoCharts.destroyAll();

    const draw = (id, chart, color) => {
      if (!chart) return;
      EconEkoCharts.renderLine({
        id,
        labels: chart.labels,
        data: chart.data,
        label: chart.label,
        color
      });
    };

    // Dashboard has a dedicated U.S. canvas.
    if (document.getElementById("chart-trend-us")) {
      draw("chart-trend-us", state.us?.chart, "#1d4ed8");
    }

    // Detail pages share one canvas; pick the region that page is about.
    if (document.getElementById("chart-trend")) {
      const isUsPage =
        document.getElementById("chart-label-us") &&
        !document.getElementById("chart-label-sg");
      if (isUsPage) {
        draw("chart-trend", state.us?.chart, "#1d4ed8");
      } else {
        draw("chart-trend", state.singapore?.chart, "#0e7490");
      }
    }
  };

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  const renderPage = (state) => {
    EconEkoUI.renderUpdated("global-updated", state.lastUpdated);
    EconEkoUI.setSampleNotice("sample-notice", state.usingSample);

    // Hero counters
    setText("stat-sg", Object.keys(state.singapore?.summary || {}).length);
    setText("stat-us", Object.keys(state.us?.summary || {}).length);
    setText(
      "stat-sources",
      Object.values(state.liveSources || {}).filter(Boolean).length || 4
    );

    // At a glance — detail pages show only their own region.
    const pageRegion = document.getElementById("ai-summary-sg")
      ? "singapore"
      : document.getElementById("ai-summary-us")
        ? "us"
        : "both";
    const cards =
      pageRegion === "both"
        ? [
            ...EconEkoUI.regionSummaryCards(state.singapore || {}),
            ...EconEkoUI.regionSummaryCards(state.us || {})
          ]
        : EconEkoUI.regionSummaryCards(state[pageRegion] || {});
    EconEkoUI.renderCards("cards-grid", cards);

    // Summaries
    if (document.getElementById("ai-summary")) {
      EconEkoUI.renderSummary("ai-summary", state);
    }
    if (document.getElementById("ai-summary-sg")) {
      EconEkoUI.renderSummary("ai-summary-sg", state, "singapore");
    }
    if (document.getElementById("ai-summary-us")) {
      EconEkoUI.renderSummary("ai-summary-us", state, "us");
    }

    // Email signup
    if (document.getElementById("email-signup") && window.EconEkoEmail) {
      EconEkoEmail.renderSignup("email-signup");
    }

    // Singapore
    if (document.getElementById("sg-table")) {
      EconEkoUI.renderTable("sg-table", state.singapore?.table || []);
    }
    if (document.getElementById("sg-title")) {
      setText("sg-title", state.singapore?.region || "Singapore");
    }
    if (document.getElementById("sg-source")) {
      document.getElementById("sg-source").innerHTML =
        `<strong>Sources:</strong> ${state.singapore?.source || "METI / SingStat / data.gov.sg"}`;
    }

    // United States
    if (document.getElementById("us-table")) {
      EconEkoUI.renderTable("us-table", state.us?.table || []);
    }
    if (document.getElementById("us-title")) {
      setText("us-title", state.us?.region || "United States");
    }
    if (document.getElementById("us-source")) {
      const url = state.us?.sourceUrl || state.sources?.fred || "https://fred.stlouisfed.org/";
      document.getElementById("us-source").innerHTML =
        `<strong>Source:</strong> <a href="${url}" target="_blank" rel="noopener">${state.us?.source || "FRED"}</a>`;
    }

    // Chart titles
    if (document.getElementById("chart-label-sg") && state.singapore?.chart) {
      setText("chart-label-sg", state.singapore.chart.label);
    }
    if (document.getElementById("chart-label-us") && state.us?.chart) {
      setText("chart-label-us", state.us.chart.label);
    }

    initCharts(state);
  };

  const refresh = async (button) => {
    if (button) {
      button.disabled = true;
      button.textContent = "Refreshing…";
    }

    try {
      const state = await EconEkoData.refresh();
      renderPage(state);
      EconEkoUI.showToast(
        state.usingSample ? "Still showing fallback data." : "Data refreshed.",
        state.usingSample ? "warn" : "info"
      );
    } catch (err) {
      EconEkoUI.showToast("Refresh failed. Please try again.", "error");
    }
  };

  const init = async () => {
    try {
      const state = await EconEkoData.load();
      renderPage(state);
    } catch (err) {
      console.error("[EconEko] Initialization failed:", err);
      EconEkoUI.showToast("Failed to load economic data. Please refresh.", "error");
    }

    // AI settings dialog
    const dialog = document.getElementById("ai-settings-dialog");
    const openBtn = document.getElementById("ai-settings-open");
    const cancelBtn = document.getElementById("ai-settings-cancel");
    const saveBtn = document.getElementById("ai-settings-save");

    const regionFromPage = () =>
      document.getElementById("ai-summary-sg")
        ? "singapore"
        : document.getElementById("ai-summary-us")
          ? "us"
          : "both";

    const regionLabelFromPage = () =>
      document.getElementById("ai-summary-sg")
        ? "Singapore"
        : document.getElementById("ai-summary-us")
          ? "the United States"
          : "Singapore and the United States";

    const containerId = () =>
      document.getElementById("ai-summary-sg") ? "ai-summary-sg"
        : document.getElementById("ai-summary-us") ? "ai-summary-us"
        : "ai-summary";

    if (dialog && openBtn && cancelBtn && saveBtn) {
      openBtn.addEventListener("click", () => {
        dialog.showModal();
      });

      cancelBtn.addEventListener("click", () => {
        dialog.close();
      });

      saveBtn.addEventListener("click", async () => {
        const apiKey = document.getElementById("ai-api-key").value;
        const baseUrl = document.getElementById("ai-base-url").value;
        const model = document.getElementById("ai-model").value;

        EconEkoAIClient.setConfig({ apiKey, baseUrl, model });
        dialog.close();

        const btnText = saveBtn.textContent;
        saveBtn.disabled = true;
        saveBtn.textContent = "Generating…";

        try {
          const state = EconEkoData.get();
          const region = regionFromPage();
          const result = await EconEkoAIClient.generate({
            live: state,
            region,
            regionLabel: regionLabelFromPage(),
            config: EconEkoAIClient.getConfig()
          });

          const textEl = document.getElementById("summary-text");
          const footEl = document.getElementById("summary-foot");

          // Re-render summary container with standard structure if needed
          const summaryEl = document.getElementById(containerId());
          if (!textEl || !footEl) {
            summaryEl.innerHTML = `
              <div class="summary-card">
                <div class="summary-head">
                  <span class="summary-icon">${EconEkoIcons.svg("sparkles")}</span>
                  <h3>${
                    region === "singapore"
                      ? "What the numbers mean — Singapore"
                      : region === "us"
                        ? "What the numbers mean — United States"
                        : "What the numbers mean"
                  }</h3>
                </div>
                <div class="summary-body" id="summary-text"></div>
                <div class="summary-foot" id="summary-foot"></div>
              </div>
            `;
          }

          document.getElementById("summary-text").textContent = result.text;
          document.getElementById("summary-foot").innerHTML =
            `<span class="summary-source">AI-generated with ${result.model}</span>`;

          EconEkoUI.showToast("AI summary generated.", "info");
        } catch (err) {
          EconEkoUI.showToast(`AI summary failed: ${err.message}`, "error");
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = btnText;
        }
      });
    }

    // Delegated so the button keeps working after re-renders.
    document.addEventListener("click", (event) => {
      const button = event.target.closest("#refresh-data");
      if (!button) return;
      event.preventDefault();
      refresh(button);
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.EconEkoApp = { renderPage, getState: () => EconEkoData.get() };
})();
