/* ==========================================================================
   EconEko — application bootstrap
   ========================================================================== */

(() => {
  const chartPrefs = {
    "chart-trend": { indicator: "gdp", type: "auto", frequency: "monthly" },
    "chart-trend-us": { indicator: "cpi", type: "auto", frequency: "monthly" }
  };

  const initCharts = (state) => {
    if (!window.EconEkoCharts || typeof window.Chart === "undefined") return;
    EconEkoCharts.destroyAll();

    const draw = (id, region, color) => {
      const canvas = document.getElementById(id);
      if (!canvas) return;
      const pref = chartPrefs[id];
      const series = window.EconEkoSeries?.get(region, pref.indicator, pref.frequency);
      const labelElement = document.getElementById(region === "us" ? "chart-label-us" : "chart-label-sg");
      const frequencySelect = document.querySelector(`[data-chart-frequency="${id}"]`);

      if (series) {
        if (frequencySelect) {
          frequencySelect.querySelector('[value="monthly"]').disabled = series.frequency === "quarterly";
          if (series.frequency === "quarterly") frequencySelect.value = "quarterly";
          pref.frequency = frequencySelect.value;
        }
        if (labelElement) {
          labelElement.textContent = `${series.label} · ${series.actualFrequency === "monthly" ? "Monthly" : "Quarterly"}`;
        }
        EconEkoCharts.renderAuto({
          id,
          labels: series.labels,
          data: series.data,
          label: series.label,
          color,
          type: pref.type
        });
        return;
      }

      // Backwards-compatible fallback while series.json is unavailable.
      const chart = state[region]?.chart;
      if (!chart) return;
      if (labelElement) labelElement.textContent = chart.label;
      EconEkoCharts.renderAuto({
        id,
        labels: chart.labels,
        data: chart.data,
        label: chart.label,
        color,
        type: pref.type
      });
    };

    if (document.getElementById("chart-trend-us")) draw("chart-trend-us", "us", "#1d4ed8");
    if (document.getElementById("chart-trend")) {
      const isUsPage = document.getElementById("chart-label-us") && !document.getElementById("chart-label-sg");
      draw("chart-trend", isUsPage ? "us" : "singapore", isUsPage ? "#1d4ed8" : "#0e7490");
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
      const refreshes = [EconEkoData.refresh()];
      if (window.EconEkoAnalysis) refreshes.push(EconEkoAnalysis.load());
      if (window.EconEkoSeries) refreshes.push(EconEkoSeries.load(true));
      if (window.EconEkoFX) refreshes.push(EconEkoFX.load(true));
      const [state] = await Promise.all(refreshes);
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
    // Register before awaiting data: analysis.js can restore its selected tab
    // while these requests are in flight.
    window.addEventListener("econeko:indicator", (event) => {
      const { region, indicator } = event.detail || {};
      for (const [canvasId, pref] of Object.entries(chartPrefs)) {
        if (!document.getElementById(canvasId)) continue;
        const isUsCanvas = canvasId === "chart-trend-us" ||
          (document.getElementById("chart-label-us") && !document.getElementById("chart-label-sg"));
        if ((region === "us") === isUsCanvas) {
          pref.indicator = indicator;
          pref.frequency = document.querySelector(`[data-chart-frequency="${canvasId}"]`)?.value || pref.frequency;
        }
      }
      if (EconEkoData.get().loaded) initCharts(EconEkoData.get());
    });

    try {
      const [state] = await Promise.all([
        EconEkoData.load(),
        window.EconEkoFX ? EconEkoFX.load() : Promise.resolve(null),
        window.EconEkoSeries ? EconEkoSeries.load() : Promise.resolve(null)
      ]);
      renderPage(state);
    } catch (err) {
      console.error("[EconEko] Initialization failed:", err);
      EconEkoUI.showToast("Failed to load economic data. Please refresh.", "error");
    }

    document.addEventListener("change", (event) => {
      const typeControl = event.target.closest("[data-chart-type]");
      const frequencyControl = event.target.closest("[data-chart-frequency]");
      if (!typeControl && !frequencyControl) return;
      const id = typeControl?.dataset.chartType || frequencyControl.dataset.chartFrequency;
      if (typeControl) chartPrefs[id].type = typeControl.value;
      if (frequencyControl) chartPrefs[id].frequency = frequencyControl.value;
      if (EconEkoData.get().loaded) initCharts(EconEkoData.get());
    });

    window.addEventListener("econeko:display", () => {
      if (EconEkoData.get().loaded) renderPage(EconEkoData.get());
    });

    document.addEventListener("click", (event) => {
      const dismiss = event.target.closest("#dismiss-data-notice");
      if (dismiss) {
        event.preventDefault();
        EconEkoUI.dismissSampleNotice("sample-notice", dismiss.dataset.snapshot);
      }
    });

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
