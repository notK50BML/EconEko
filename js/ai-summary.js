/* ==========================================================================
   EconEko — summaries
   Uses the summaries prepared by scripts/ai-summary.mjs and embedded in
   data/live.json. Falls back to deterministic, data-only sentences when no
   prepared summary exists. No API keys are ever shipped to the browser.
   ========================================================================== */

const EconEkoAI = (() => {
  const asNumber = (value) => {
    const n = Number(String(value ?? "").replace(/[^0-9.+-]/g, ""));
    return Number.isFinite(n) ? n : null;
  };

  const withoutPlus = (value) => String(value ?? "").replace(/^\+/, "");

  const magnitude = (value) => {
    const n = asNumber(value);
    return n == null ? withoutPlus(value) : Math.abs(n).toFixed(1);
  };

  const direction = (value) => {
    const n = asNumber(value);
    if (n == null || n === 0) return "was unchanged";
    return n > 0 ? "rose" : "fell";
  };

  const payrollText = (item) => {
    const value = withoutPlus(item.value);
    if (/k/i.test(value)) return `${value} jobs`;
    if (/k/i.test(item.unit || "")) return `${value}K jobs`;
    return `${value} jobs`;
  };

  const templateSingapore = (region) => {
    const s = region.summary || {};
    const parts = [];

    if (s.gdp) parts.push(`Real GDP growth was ${withoutPlus(s.gdp.value)}% year on year in ${s.gdp.period}.`);
    if (s.cpi) parts.push(`Consumer-price inflation was ${withoutPlus(s.cpi.value)}% year on year in ${s.cpi.period}.`);
    if (s.unemployment) parts.push(`The unemployment rate was ${s.unemployment.value}% in ${s.unemployment.period}.`);
    if (s.merchandiseExports) {
      parts.push(
        `Merchandise exports ${direction(s.merchandiseExports.value)} ${magnitude(s.merchandiseExports.value)}% year on year in ${s.merchandiseExports.period}.`
      );
    }
    if (s.servicesExports) {
      parts.push(
        `Services exports ${direction(s.servicesExports.value)} ${magnitude(s.servicesExports.value)}% year on year in ${s.servicesExports.period}.`
      );
    }
    if (s.retailSales) {
      parts.push(
        `Retail sales ${direction(s.retailSales.value)} ${magnitude(s.retailSales.value)}% year on year in ${s.retailSales.period}.`
      );
    }
    if (s.industrialProduction) {
      parts.push(
        `Industrial production ${direction(s.industrialProduction.value)} ${magnitude(s.industrialProduction.value)}% year on year in ${s.industrialProduction.period}.`
      );
    }
    if (s.totalTrade) {
      parts.push(`Total merchandise trade was S$${s.totalTrade.value} billion in ${s.totalTrade.period}.`);
    }

    return parts.join(" ");
  };

  const templateUnitedStates = (region) => {
    const s = region.summary || {};
    const parts = [];

    if (s.gdp) {
      const value = magnitude(s.gdp.value);
      const n = asNumber(s.gdp.value);
      if (n == null || n === 0) {
        parts.push(`U.S. real GDP was flat in ${s.gdp.period}.`);
      } else {
        parts.push(
          `U.S. real GDP ${n < 0 ? "contracted at a" : "grew at a"} ${value}% annualised pace in ${s.gdp.period}.`
        );
      }
    }
    if (s.cpi) parts.push(`U.S. consumer-price inflation was ${withoutPlus(s.cpi.value)}% year on year in ${s.cpi.period}.`);
    if (s.pce) parts.push(`Core PCE inflation was ${withoutPlus(s.pce.value)}% year on year in ${s.pce.period}.`);
    if (s.unemployment) parts.push(`The unemployment rate was ${s.unemployment.value}% in ${s.unemployment.period}.`);
    if (s.nonfarmPayrolls) {
      parts.push(`Nonfarm payrolls changed by ${payrollText(s.nonfarmPayrolls)} in ${s.nonfarmPayrolls.period}.`);
    }
    if (s.fedFunds) parts.push(`The federal funds rate was ${s.fedFunds.value}% in ${s.fedFunds.period}.`);

    return parts.join(" ");
  };

  const templateBoth = (state) => {
    const sg = state.singapore?.summary || {};
    const us = state.us?.summary || {};

    const sgBits = [];
    if (sg.gdp) sgBits.push(`real GDP growth was ${withoutPlus(sg.gdp.value)}% year on year in ${sg.gdp.period}`);
    if (sg.cpi) sgBits.push(`consumer-price inflation was ${withoutPlus(sg.cpi.value)}% in ${sg.cpi.period}`);
    if (sg.merchandiseExports) {
      sgBits.push(`merchandise exports ${direction(sg.merchandiseExports.value)} ${magnitude(sg.merchandiseExports.value)}%`);
    }
    if (sg.unemployment) sgBits.push(`unemployment was ${sg.unemployment.value}%`);

    const usBits = [];
    if (us.gdp) {
      usBits.push(
        `real GDP ${asNumber(us.gdp.value) < 0 ? "contracted at a" : "grew at a"} ${magnitude(us.gdp.value)}% annualised pace in ${us.gdp.period}`
      );
    }
    if (us.cpi) usBits.push(`consumer-price inflation was ${withoutPlus(us.cpi.value)}% in ${us.cpi.period}`);
    if (us.unemployment) usBits.push(`unemployment was ${us.unemployment.value}%`);
    if (us.fedFunds) usBits.push(`the federal funds rate was ${us.fedFunds.value}%`);

    return [
      sgBits.length ? `In Singapore, ${sgBits.join(", ")}.` : "",
      usBits.length ? `In the United States, ${usBits.join(", ")}.` : ""
    ]
      .filter(Boolean)
      .join(" ");
  };

  const templateSummary = (state, region) => {
    if (region === "singapore") return templateSingapore(state.singapore || {});
    if (region === "us") return templateUnitedStates(state.us || {});
    return templateBoth(state);
  };

  const prepared = (state, region) => {
    const key = region === "singapore" ? "singapore" : region === "us" ? "us" : "both";
    const item = state.ai && state.ai[key];
    if (!item || !item.text) return null;

    return {
      text: item.text,
      source: /^(?:openrouter:|ai:)/.test(String(item.source || "")) ? "ai" : "template",
      model: item.model || null,
      generatedAt: item.generatedAt || null
    };
  };

  const generate = async (state, region = "both") => {
    const ready = prepared(state, region);
    if (ready) return ready;

    return {
      text: templateSummary(state, region),
      source: "template",
      model: null,
      generatedAt: state.generatedAt || null
    };
  };

  return { generate };
})();

window.EconEkoAI = EconEkoAI;
