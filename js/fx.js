/* Published FX rates for display-only currency conversion. */
const EconEkoFX = (() => {
  let payload = null;
  let loading = null;
  const NAMES = { USD: "US dollars", EUR: "euros", GBP: "pounds sterling", JPY: "Japanese yen" };

  const load = async (force = false) => {
    if (loading && !force) return loading;
    loading = (async () => {
      try {
        const response = await fetch(`data/fx.json?v=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        payload = await response.json();
        return payload;
      } catch (error) {
        console.info("[EconEko] FX rates unavailable:", error.message);
        return null;
      }
    })();
    return loading;
  };

  const convertSgdBillions = (amount) => {
    const currency = window.EconEkoSettings?.get().currency || "original";
    if (currency === "original" || currency === "SGD" || !payload?.rates?.SGD) return null;
    const rate = payload.rates[currency];
    if (!Number.isFinite(rate) || !Number.isFinite(amount)) return null;
    const converted = amount * rate / payload.rates.SGD;
    const verbose = window.EconEkoSettings?.get().units === "verbose";
    return {
      value: converted.toFixed(2),
      unit: verbose ? `billion ${NAMES[currency]}` : `${currency} bn`
    };
  };

  return { load, convertSgdBillions, get: () => payload };
})();

window.EconEkoFX = EconEkoFX;
