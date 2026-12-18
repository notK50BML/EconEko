/* Monthly/quarterly indicator series and meaningful frequency aggregation. */
const EconEkoSeries = (() => {
  let payload = null;
  let loading = null;

  const load = async (force = false) => {
    if (loading && !force) return loading;
    loading = (async () => {
      try {
        const response = await fetch(`data/series.json?v=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        payload = await response.json();
        return payload;
      } catch (error) {
        console.info("[EconEko] Indicator series unavailable:", error.message);
        return null;
      }
    })();
    return loading;
  };

  const quarterOf = (point) => {
    if (/Q\s*20\d{2}/i.test(point.label)) return point.label.replace(/\s+/g, " ");
    const parsed = new Date(point.date);
    if (Number.isNaN(parsed.getTime())) {
      const month = point.label.match(/([A-Z][a-z]{2})\s+(20\d{2})/);
      if (month) {
        const monthNumber = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"].indexOf(month[1]) + 1;
        return `${Math.floor((monthNumber - 1) / 3) + 1}Q ${month[2]}`;
      }
      return point.label;
    }
    return `${Math.floor(parsed.getUTCMonth() / 3) + 1}Q ${parsed.getUTCFullYear()}`;
  };

  const aggregate = (series, frequency) => {
    const points = series.points || [];
    if (frequency === "monthly" || series.frequency === "quarterly") {
      return { labels: points.map((point) => point.label), data: points.map((point) => point.value), actualFrequency: series.frequency };
    }

    const groups = new Map();
    for (const point of points) {
      const quarter = quarterOf(point);
      if (!groups.has(quarter)) groups.set(quarter, []);
      groups.get(quarter).push(point);
    }
    const aggregated = [...groups.entries()].map(([label, members]) => ({
      label,
      value: series.valueKind === "jobs"
        ? members.reduce((sum, point) => sum + point.value, 0)
        : members[members.length - 1].value
    }));
    return {
      labels: aggregated.map((point) => point.label),
      data: aggregated.map((point) => point.value),
      actualFrequency: "quarterly"
    };
  };

  const get = (region, indicator, frequency = "monthly") => {
    const series = payload?.[region]?.[indicator];
    if (!series) return null;
    return { ...series, ...aggregate(series, frequency) };
  };

  return { load, get };
})();

window.EconEkoSeries = EconEkoSeries;
