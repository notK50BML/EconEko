/* ==========================================================================
   EconEko — data loader
   The heavy lifting (METI scrape, SingStat, data.gov.sg, FRED) happens in the
   scheduled pipeline and lands in data/live.json. This file only loads that
   snapshot, merges it with the curated fallback, and exposes status.
   ========================================================================== */

const EconEkoData = (() => {
  const CONFIG = {
    dataUrl: (window.EconEkoConfig && window.EconEkoConfig.dataUrl) || "data/live.json",
    refreshInterval: (window.EconEkoConfig && window.EconEkoConfig.refreshInterval) || 0,
    staleAfterHours: 48
  };

  const state = {
    loaded: false,
    error: null,
    singapore: null,
    us: null,
    ai: null,
    sources: null,
    lastUpdated: null,
    generatedAt: null,
    usingSample: true,
    stale: false,
    liveSources: {},
    sourceStatus: {},
    refreshTimer: null
  };

  const sample = () => window.EconEkoSample || null;

  const mergeRegion = (liveRegion, sampleRegion) => {
    const base = sampleRegion || { summary: {}, table: [], chart: null };
    if (!liveRegion) return { ...base, live: false, fallback: true };

    const summary = {};
    const keys = new Set([
      ...Object.keys(base.summary || {}),
      ...Object.keys(liveRegion.summary || {})
    ]);

    for (const key of keys) {
      const liveItem = liveRegion.summary?.[key];
      const sampleItem = base.summary?.[key];
      summary[key] = liveItem || sampleItem;
    }

    return {
      ...base,
      ...liveRegion,
      summary,
      table: liveRegion.table && liveRegion.table.length ? liveRegion.table : base.table,
      chart: liveRegion.chart || base.chart,
      sourceUrls: liveRegion.sourceUrls || base.sourceUrls
    };
  };

  const buildFromSample = (sampleData) => {
    state.singapore = mergeRegion(null, sampleData?.singapore);
    state.us = mergeRegion(null, sampleData?.us);
    state.sources = sampleData?.sources || {};
    state.lastUpdated = sampleData?.lastUpdated || null;
    state.generatedAt = null;
    state.usingSample = true;
    state.stale = false;
    state.ai = null;
    state.liveSources = {};
    state.sourceStatus = {};
    state.error =
      "Live pipeline data is not available — showing curated fallback figures. " +
      "Run `node scripts/fetch-data.mjs` or the GitHub Actions workflow to refresh.";
  };

  const buildFromLive = (live, sampleData) => {
    state.singapore = mergeRegion(live.singapore, sampleData?.singapore);
    state.us = mergeRegion(live.us, sampleData?.us);
    state.sources = live.sources || sampleData?.sources || {};
    state.ai = live.ai || null;
    state.lastUpdated = live.generatedAt || live.lastUpdated || null;
    state.generatedAt = live.generatedAt || null;
    state.usingSample = !!live.usingSample;
    state.sourceStatus = live.sourceStatus || {};

    const ageHours = state.generatedAt
      ? (Date.now() - new Date(state.generatedAt).getTime()) / 3_600_000
      : Infinity;
    state.stale = ageHours > CONFIG.staleAfterHours;

    state.liveSources = {
      meti: state.sourceStatus.meti === "live",
      singstat: state.sourceStatus.singstat === "live",
      dataGovSg: state.sourceStatus.datagovsg === "live",
      fred: state.sourceStatus.fred === "live"
    };

    state.error = state.stale
      ? "The last pipeline run is more than 48 hours old. Figures may be out of date."
      : null;
  };

  const fetchLive = async () => {
    const separator = CONFIG.dataUrl.includes("?") ? "&" : "?";
    const url = `${CONFIG.dataUrl}${separator}v=${Date.now()}`;
    const res = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const scheduleRefresh = () => {
    if (!CONFIG.refreshInterval || state.refreshTimer) return;
    state.refreshTimer = setInterval(async () => {
      await load(true);
      if (window.EconEkoApp && typeof window.EconEkoApp.renderPage === "function") {
        window.EconEkoApp.renderPage(state);
      }
    }, CONFIG.refreshInterval);
  };

  const load = async (forceRefresh = false) => {
    if (state.loaded && !forceRefresh) return state;

    const sampleData = sample();

    try {
      const live = await fetchLive();
      if (live && live.singapore && live.us) {
        buildFromLive(live, sampleData);
      } else {
        buildFromSample(sampleData);
      }
    } catch (err) {
      console.info("[EconEko] Live snapshot unavailable:", err.message);
      if (state.loaded && !state.usingSample) {
        // Keep the last good live snapshot on a transient refresh failure.
        state.error = "Could not refresh the live snapshot; showing the last loaded data.";
        return state;
      }
      buildFromSample(sampleData);
    }

    state.loaded = true;
    scheduleRefresh();

    if (state.usingSample) {
      console.info("[EconEko] Using curated fallback data.");
    } else {
      console.info("[EconEko] Loaded live snapshot:", state.sourceStatus);
    }

    return state;
  };

  const refresh = () => load(true);
  const get = () => state;

  const getStatus = () => ({
    usingSample: state.usingSample,
    stale: state.stale,
    liveSources: state.liveSources,
    sourceStatus: state.sourceStatus,
    lastUpdated: state.lastUpdated,
    generatedAt: state.generatedAt,
    autoRefresh: CONFIG.refreshInterval > 0
  });

  return { load, refresh, get, getStatus, CONFIG };
})();

window.EconEkoData = EconEkoData;
