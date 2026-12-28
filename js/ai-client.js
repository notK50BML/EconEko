/* ==========================================================================
   EconEko — client-side AI summaries
   Lets a visitor paste their own API key and generate summaries in the
   browser. Keys are kept in sessionStorage only (cleared when the tab
   closes) and are never sent to EconEko's server.
   ========================================================================== */

const EconEkoAIClient = (() => {
  const STORAGE_KEY = "econeko_ai_client";
  const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
  const DEFAULT_MODEL = "meta-llama/llama-3.1-8b-instruct:free";

  const getConfig = () => {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  };

  const setConfig = (cfg) => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch {}
  };

  const clearConfig = () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  const isNegative = (value) => String(value || "").trim().startsWith("-");
  const asNumber = (value) => {
    const n = Number(String(value ?? "").replace(/[^0-9.+-]/g, ""));
    return Number.isFinite(n) ? n : null;
  };

  const indicatorList = (region) =>
    Object.entries(region.summary || {})
      .filter(([, item]) => item)
      .map(([key, item]) => ({
        key,
        label: item.label,
        value: item.value,
        unit: item.unit,
        period: item.period,
        change: item.change,
        changeLabel: item.changeLabel,
        source: item.source
      }));

  const allowedNumbers = (live) => {
    const allowed = new Set();
    const add = (value) => {
      const n = asNumber(value);
      if (n != null) allowed.add(Number(n.toFixed(2)));
    };
    for (const region of [live.singapore, live.us]) {
      for (const item of Object.values(region.summary || {})) {
        if (!item) continue;
        add(item.value);
        add(item.change);
        const years = String(item.period || "").match(/20\d{2}/g) || [];
        years.forEach(add);
      }
    }
    for (let i = 0; i <= 12; i++) allowed.add(i);
    [20, 25, 50, 100].forEach(add);
    return allowed;
  };

  const numbersAreGrounded = (text, live) => {
    const allowed = allowedNumbers(live);
    const found = text.match(/-?\d+(?:\.\d+)?/g) || [];
    for (const raw of found) {
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      if (value >= 1900 && value <= 2100) continue;
      const tolerance = Math.abs(value) < 20 ? 0.15 : 1;
      let matched = false;
      for (const candidate of allowed) {
        if (Math.abs(candidate - value) <= tolerance) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  };

  const buildMessages = (live, regionLabel, indicators) => [
    {
      role: "system",
      content:
        "You are an economic analyst writing for a general audience. Use ONLY the figures in the supplied JSON. " +
        "Never invent, estimate, or extrapolate numbers. Keep the tone neutral and factual. Do not give investment advice. " +
        "Return plain text only: 6 to 8 sentences, 180 to 240 words, no headings, no bullet points, no markdown."
    },
    {
      role: "user",
      content:
        `Write an explanatory update on ${regionLabel} using the data below. Explain what changed, how the readings relate, ` +
        `why the indicator matters, and one meaningful caveat. Distinguish facts from interpretation and mention the period ` +
        `for every figure. Do not infer causes that are not in the data. If a figure is unchanged, say so plainly.\n\nDATA:\n${JSON.stringify(
          { asOf: live.generatedAt, region: regionLabel, indicators },
          null,
          2
        )}`
    }
  ];

  const generate = async ({ live, region, regionLabel, config }) => {
    const apiKey = (config.apiKey || "").trim();
    const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    const model = (config.model || DEFAULT_MODEL).trim();

    if (!apiKey || !baseUrl || !model) {
      throw new Error("Missing API key, base URL, or model.");
    }

    const indicators = indicatorList(live[region] || {});
    const messages = buildMessages(live, regionLabel, indicators);

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: 700
      })
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
    }

    const json = await res.json();
    const text = String(json?.choices?.[0]?.message?.content || "").trim();

    const clean = text.trim();
    if (clean.length < 300 || clean.length > 2400) {
      throw new Error("Summary length failed validation.");
    }
    if (/\bas an ai\b|\bi cannot\b|\bi'm sorry\b/i.test(clean)) {
      throw new Error("Model refused or disclaimed.");
    }
    if (!numbersAreGrounded(clean, live)) {
      throw new Error("Ungrounded numbers detected.");
    }

    return {
      text: clean,
      source: "ai",
      model,
      generatedAt: new Date().toISOString()
    };
  };

  // Lightweight reachability check. Sends the smallest possible completion so
  // the result is a real "can the model be queried" answer without exposing the
  // API key in the UI.
  const testConnection = async (config) => {
    const apiKey = (config.apiKey || "").trim();
    const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    const model = (config.model || "").trim();

    if (!apiKey || !baseUrl || !model) {
      return { ok: false, status: "unconfigured", message: "API key, base URL and model are required." };
    }

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "ping" }],
          temperature: 0,
          max_tokens: 1
        })
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          status: "error",
          message: `Provider responded HTTP ${res.status}${body ? `: ${body.slice(0, 120)}` : ""}`
        };
      }

      const json = await res.json();
      const hasChoice = Array.isArray(json?.choices) && json.choices.length > 0;
      const hasContent = typeof json?.choices?.[0]?.message?.content === "string";
      if (!hasChoice || !hasContent) {
        return { ok: false, status: "error", message: "Provider responded but returned no usable completion." };
      }

      return { ok: true, status: "reachable", message: `Provider reachable (model: ${escapeHtml(model)}).` };
    } catch (error) {
      return {
        ok: false,
        status: "error",
        message: `Could not reach provider: ${error.message}`
      };
    }
  };

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  return { getConfig, setConfig, clearConfig, generate, testConnection };
})();

window.EconEkoAIClient = EconEkoAIClient;
