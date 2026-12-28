/* ==========================================================================
   EconEko — display settings
   Theme, typography, accent, contrast, unit style and display currency.
   Preferences stay in this browser; no account or server is involved.
   ========================================================================== */

const EconEkoSettings = (() => {
  const STORAGE_KEY = "econeko_display_settings";
  const DEFAULTS = {
    theme: "system",
    font: "sans",
    accent: "teal",
    contrast: "standard",
    units: "compact",
    currency: "original"
  };
  let settings = { ...DEFAULTS };
  let aiStatus = { status: "unconfigured", message: "" };
  const html = document.documentElement;

  const read = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved) return { ...DEFAULTS, ...saved };
      const legacyTheme = localStorage.getItem("econeko_theme");
      return { ...DEFAULTS, theme: legacyTheme === "dark" ? "dark" : "system" };
    } catch {
      return { ...DEFAULTS };
    }
  };

  const save = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
  };

  const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;

  const apply = (notify = true) => {
    const dark = settings.theme === "dark" || (settings.theme === "system" && systemDark());
    html.classList.toggle("dark", dark);
    html.dataset.font = settings.font;
    html.dataset.accent = settings.accent;
    html.dataset.contrast = settings.contrast;
    html.dataset.units = settings.units;
    html.dataset.currency = settings.currency;
    if (notify) window.dispatchEvent(new CustomEvent("econeko:display", { detail: { ...settings } }));
  };

  const set = (key, value) => {
    if (!(key in DEFAULTS)) return;
    settings = { ...settings, [key]: value };
    save();
    apply();
  };

  const reset = () => {
    settings = { ...DEFAULTS };
    save();
    apply();
    syncForm();
  };

  const syncForm = () => {
    for (const key of Object.keys(DEFAULTS)) {
      const input = document.getElementById(`setting-${key}`);
      if (input) input.value = settings[key];
    }
  };

  const syncAiForm = () => {
    if (!window.EconEkoAIClient) return;
    const config = EconEkoAIClient.getConfig();
    const values = {
      "setting-ai-key": config.apiKey || "",
      "setting-ai-base": config.baseUrl || "https://openrouter.ai/api/v1",
      "setting-ai-model": config.model || ""
    };
    for (const [id, value] of Object.entries(values)) {
      const input = document.getElementById(id);
      if (input) input.value = value;
    }
    renderAiStatus();
  };

  const renderAiStatus = () => {
    const badge = document.getElementById("settings-ai-status");
    if (!badge || !window.EconEkoAIClient) return;
    const config = EconEkoAIClient.getConfig();
    const configured = Boolean(config.apiKey && config.baseUrl && config.model);
    if (!configured) {
      aiStatus = { status: "unconfigured", message: "Enter API key, base URL and model ID to test." };
    }
    const label = {
      unconfigured: "Not configured",
      configured: "Configured — not tested",
      reachable: "Provider reachable",
      error: "Provider error"
    }[aiStatus.status];
    badge.innerHTML = `<span class="status-badge status-${aiStatus.status}">${escapeHtml(label)}</span>${aiStatus.message ? ` <span class="status-note">${escapeHtml(aiStatus.message)}</span>` : ""}`;
  };

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  const buildDialog = () => {
    const dialog = document.createElement("dialog");
    dialog.id = "settings-dialog";
    dialog.className = "settings-dialog";
    dialog.setAttribute("aria-labelledby", "settings-title");
    dialog.innerHTML = `
      <form method="dialog" class="settings-card">
        <div class="settings-head">
          <div><span class="section-kicker">Preferences</span><h2 id="settings-title">Display settings</h2></div>
          <button class="settings-close" value="cancel" aria-label="Close settings">${EconEkoIcons.svg("close")}</button>
        </div>
        <p class="settings-description">Changes apply immediately and are saved in this browser.</p>
        <div class="settings-grid">
          <label><span>Theme</span><select id="setting-theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <label><span>Font</span><select id="setting-font"><option value="sans">Sans serif</option><option value="serif">Serif</option><option value="mono">Monospace</option></select></label>
          <label><span>Accent</span><select id="setting-accent"><option value="teal">Teal</option><option value="navy">Navy</option><option value="gold">Gold</option></select></label>
          <label><span>Contrast</span><select id="setting-contrast"><option value="standard">Standard</option><option value="high">High contrast</option></select></label>
          <label><span>Unit style</span><select id="setting-units"><option value="compact">Compact (% y/y, pp)</option><option value="verbose">Verbose (year on year, percentage points)</option></select></label>
          <label><span>Currency</span><select id="setting-currency"><option value="original">Original currency</option><option value="SGD">Singapore dollar (SGD)</option><option value="USD">US dollar (USD)</option><option value="EUR">Euro (EUR)</option><option value="GBP">Pound sterling (GBP)</option><option value="JPY">Japanese yen (JPY)</option></select></label>
        </div>
        ${window.EconEkoAIClient ? `
          <section class="settings-ai">
            <h3>AI explanations</h3>
            <p>Optional. Used for detailed summaries when you click an indicator. Your key is stored in this tab only and sent directly to your provider.</p>
            <div class="settings-ai-fields">
              <label><span>API key</span><input id="setting-ai-key" type="password" placeholder="sk-or-…, nvapi-…, sk-…" autocomplete="off"></label>
              <label><span>API base URL</span><input id="setting-ai-base" type="url" placeholder="https://openrouter.ai/api/v1"></label>
              <label><span>Model ID</span><input id="setting-ai-model" type="text" placeholder="meta-llama/llama-3.1-8b-instruct:free"></label>
            </div>
            <div class="settings-ai-status" id="settings-ai-status">
              <span class="status-badge status-unconfigured">Not configured</span>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="settings-ai-test">Test connection</button>
          </section>` : ""}
        <div class="settings-actions">
          <button type="button" class="btn btn-outline" id="settings-reset">Reset defaults</button>
          <button type="button" class="btn btn-primary" id="settings-done">Done</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);

    for (const key of Object.keys(DEFAULTS)) {
      dialog.querySelector(`#setting-${key}`).addEventListener("change", (event) => set(key, event.target.value));
    }
    dialog.querySelector("#settings-reset").addEventListener("click", reset);
    dialog.querySelector("#settings-done").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });

    if (window.EconEkoAIClient) {
      const testButton = document.getElementById("settings-ai-test");
      for (const [id, key] of [["setting-ai-key", "apiKey"], ["setting-ai-base", "baseUrl"], ["setting-ai-model", "model"]]) {
        dialog.querySelector(`#${id}`).addEventListener("input", (event) => {
          const config = EconEkoAIClient.getConfig();
          EconEkoAIClient.setConfig({ ...config, [key]: event.target.value });
          aiStatus = { status: "configured", message: "" };
          renderAiStatus();
        });
      }
      testButton.addEventListener("click", async () => {
        const config = EconEkoAIClient.getConfig();
        aiStatus = { status: "configured", message: "Testing…" };
        renderAiStatus();
        const result = await EconEkoAIClient.testConnection(config);
        aiStatus = { status: result.status, message: result.message };
        renderAiStatus();
      });
    }
    syncForm();
    syncAiForm();
  };

  const init = () => {
    settings = read();
    apply(false);
    buildDialog();
    document.getElementById("settings-open")?.addEventListener("click", () => {
      syncForm();
      syncAiForm();
      document.getElementById("settings-dialog").showModal();
    });
    window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (settings.theme === "system") apply(false);
    });
  };

  init();
  return { get: () => ({ ...settings }), set, reset };
})();

window.EconEkoSettings = EconEkoSettings;
