/* ==========================================================================
   EconEko — Sample / fallback data
   Used only when data/live.json is unavailable. Figures are the latest
   published values we have on hand, labelled by source and period.
   The scheduled pipeline replaces them with live data in data/live.json.
   ========================================================================== */

const SAMPLE_DATA = {
  lastUpdated: "2026-11-24",
  generatedAt: new Date().toISOString(),
  sources: {
    meti: "https://www.meti.gov.sg/resources/economic-survey-of-singapore/",
    metiKei: "https://www.meti.gov.sg/resources/economic-survey-of-singapore/key-economic-indicators/",
    singstat: "https://www.singstat.gov.sg/infographics/singapore-economy",
    fred: "https://fred.stlouisfed.org/",
    datagovsg: "https://data.gov.sg/"
  },
  singapore: {
    region: "Singapore",
    regionLabel: "SG",
    source: "METI • Economic Survey of Singapore / SingStat / data.gov.sg",
    sourceUrls: {
      meti: "https://www.meti.gov.sg/resources/economic-survey-of-singapore/",
      metiKei: "https://www.meti.gov.sg/resources/economic-survey-of-singapore/key-economic-indicators/",
      singstat: "https://www.singstat.gov.sg/infographics/singapore-economy",
      datagovsg: "https://data.gov.sg/"
    },
    lastUpdated: "2026-11-24",
    summary: {
      gdp: { value: "+6.1", unit: "% y/y", label: "Real GDP", change: null, changeLabel: null, trend: "up", source: "METI • Economic Survey of Singapore", period: "3Q 2026" },
      cpi: { value: "+1.9", unit: "% y/y", label: "CPI inflation", change: null, changeLabel: null, trend: "up", source: "METI / SingStat • Consumer Price Index", period: "Oct 2026" },
      unemployment: { value: "2.0", unit: "%", label: "Unemployment", change: null, changeLabel: null, trend: "neutral", source: "MOM / SingStat", period: "Oct 2026" },
      retailSales: { value: "+3.1", unit: "% y/y", label: "Retail sales", change: null, changeLabel: null, trend: "up", source: "SingStat • Retail Sales", period: "Sep 2026" },
      industrialProduction: { value: "+5.6", unit: "% y/y", label: "Industrial production", change: null, changeLabel: null, trend: "up", source: "SingStat / EDB", period: "Sep 2026" },
      totalTrade: { value: "S$1,042B", unit: "annual", label: "Total trade", change: null, changeLabel: null, trend: "up", source: "Enterprise Singapore / data.gov.sg", period: "2025" },
      merchandiseExports: { value: "+55.8", unit: "% y/y", label: "Merchandise exports", change: null, changeLabel: null, trend: "up", source: "METI • Key Economic Indicators", period: "Oct 2026" },
      servicesExports: { value: "+14.9", unit: "% y/y", label: "Services exports", change: null, changeLabel: null, trend: "up", source: "METI • Key Economic Indicators", period: "3Q 2026" }
    },
    table: [
      { indicator: "Real GDP (y/y)", value: "+6.1%", period: "3Q 2026", change: null, trend: "up", source: "METI • Key Economic Indicators" },
      { indicator: "Total merchandise exports (y/y)", value: "+55.8%", period: "Oct 2026", change: null, trend: "up", source: "METI • Key Economic Indicators" },
      { indicator: "Services exports (y/y)", value: "+14.9%", period: "3Q 2026", change: null, trend: "up", source: "METI • Key Economic Indicators" },
      { indicator: "Consumer Price Index (y/y)", value: "+1.9%", period: "Oct 2026", change: null, trend: "up", source: "METI • Key Economic Indicators" },
      { indicator: "Industrial production (y/y)", value: "+5.6%", period: "Sep 2026", change: null, trend: "up", source: "SingStat • Industrial Production" },
      { indicator: "Retail sales (y/y)", value: "+3.1%", period: "Sep 2026", change: null, trend: "up", source: "SingStat • Retail Sales" },
      { indicator: "Unemployment rate (sa)", value: "2.0%", period: "Oct 2026", change: null, trend: "neutral", source: "MOM / SingStat" },
      { indicator: "Total trade (annual)", value: "S$1,042B", period: "2025", change: null, trend: "up", source: "Enterprise Singapore / data.gov.sg" }
    ],
    chart: {
      label: "Singapore Real GDP Growth (y/y, %)",
      labels: ["Q4 24", "Q1 25", "Q2 25", "Q3 25", "Q4 25", "Q1 26", "Q2 26", "Q3 26"],
      data: [3.2, 3.7, 4.1, 4.2, 4.5, 4.3, 4.1, 6.1]
    }
  },
  us: {
    region: "United States",
    regionLabel: "US",
    source: "FRED (Federal Reserve Bank of St. Louis)",
    sourceUrl: "https://fred.stlouisfed.org/",
    lastUpdated: "2026-12-07",
    summary: {
      gdp: { value: "2.5", unit: "% annualized", label: "Real GDP", change: "+0.4", changeLabel: "vs prev. qtr", trend: "up", source: "FRED / U.S. Bureau of Economic Analysis", period: "Q3 2026" },
      cpi: { value: "2.8", unit: "% y/y", label: "CPI inflation", change: "-0.1", changeLabel: "vs prev. mth", trend: "down", source: "FRED / U.S. Bureau of Labor Statistics", period: "Oct 2026" },
      unemployment: { value: "4.1", unit: "%", label: "Unemployment", change: "+0.1", changeLabel: "vs prev. mth", trend: "up", source: "FRED / U.S. Bureau of Labor Statistics", period: "Nov 2026" },
      fedFunds: { value: "4.50", unit: "%", label: "Fed funds rate", change: "-0.25", changeLabel: "latest cut", trend: "down", source: "FRED / Board of Governors", period: "Dec 2026" },
      nonfarmPayrolls: { value: "+184K", unit: "jobs", label: "Nonfarm payrolls", change: "+24K", changeLabel: "vs prev. mth", trend: "up", source: "FRED / U.S. Bureau of Labor Statistics", period: "Nov 2026" },
      pce: { value: "2.5", unit: "% y/y", label: "Core PCE", change: "0.0", changeLabel: "vs prev. mth", trend: "neutral", source: "FRED / U.S. Bureau of Economic Analysis", period: "Oct 2026" }
    },
    table: [
      { indicator: "Real GDP (q/q annualized)", value: "2.5%", period: "Q3 2026", change: "+0.4 pp", trend: "up", source: "FRED • U.S. Bureau of Economic Analysis" },
      { indicator: "CPI (all items, y/y)", value: "2.8%", period: "Oct 2026", change: "-0.1 pp", trend: "down", source: "FRED / U.S. Bureau of Labor Statistics" },
      { indicator: "Core PCE (y/y)", value: "2.5%", period: "Oct 2026", change: "0.0 pp", trend: "neutral", source: "FRED / U.S. Bureau of Economic Analysis" },
      { indicator: "Unemployment rate", value: "4.1%", period: "Nov 2026", change: "+0.1 pp", trend: "up", source: "FRED / U.S. Bureau of Labor Statistics" },
      { indicator: "Nonfarm payrolls", value: "+184K", period: "Nov 2026", change: "+24K", trend: "up", source: "FRED / U.S. Bureau of Labor Statistics" },
      { indicator: "Federal funds rate (target)", value: "4.50%", period: "Dec 2026", change: "-0.25 pp", trend: "down", source: "FRED • Board of Governors" },
      { indicator: "10-Year Treasury yield", value: "4.12%", period: "Dec 2026", change: "-0.06 pp", trend: "down", source: "FRED • U.S. Department of the Treasury" }
    ],
    chart: {
      label: "US CPI Inflation (y/y, %)",
      labels: ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"],
      data: [3.0, 2.9, 2.8, 2.7, 2.8, 2.7, 2.8]
    }
  }
};

window.EconEkoSample = SAMPLE_DATA;
