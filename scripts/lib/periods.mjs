/* ==========================================================================
   EconEko — period parsing and number formatting helpers
   ========================================================================== */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_INDEX = Object.fromEntries(MONTHS.map((m, i) => [m.toLowerCase(), i + 1]));

/**
 * Parse a SingStat column key such as "2026 3Q", "2026 Oct" or "2026".
 * Returns { period, order, iso, year, quarter, month }.
 */
export function periodInfo(key) {
  const raw = String(key || "").trim();

  let m = raw.match(/^(\d{4})\s*(\d)\s*Q$/i);
  if (m) {
    const year = Number(m[1]);
    const quarter = Number(m[2]);
    return {
      period: `${quarter}Q ${year}`,
      order: year * 4 + quarter,
      iso: `${year}-${String(quarter * 3).padStart(2, "0")}-01`,
      year,
      quarter,
      month: quarter * 3
    };
  }

  m = raw.match(/^(\d{4})\s+([A-Za-z]{3})$/);
  if (m) {
    const year = Number(m[1]);
    const month = MONTH_INDEX[m[2].toLowerCase()];
    if (month) {
      return {
        period: `${MONTHS[month - 1]} ${year}`,
        order: year * 12 + month,
        iso: `${year}-${String(month).padStart(2, "0")}-01`,
        year,
        quarter: Math.ceil(month / 3),
        month
      };
    }
  }

  m = raw.match(/^(\d{4})$/);
  if (m) {
    const year = Number(m[1]);
    return { period: String(year), order: year * 12, iso: `${year}-01-01`, year, quarter: null, month: null };
  }

  return { period: raw, order: 0, iso: null, year: null, quarter: null, month: null };
}

/** Parse a data.gov.sg column key such as "20263Q". */
export function compactPeriodInfo(key) {
  const m = String(key || "").match(/^(\d{4})(\d)Q$/i);
  if (!m) return periodInfo(key);
  const year = Number(m[1]);
  const quarter = Number(m[2]);
  return {
    period: `${quarter}Q ${year}`,
    order: year * 4 + quarter,
    iso: `${year}-${String(quarter * 3).padStart(2, "0")}-01`,
    year,
    quarter,
    month: quarter * 3
  };
}

/** "3Q 2026" -> "Q3 26" (chart labels). */
export function shortPeriod(period) {
  const q = String(period).match(/^(\d)Q\s+(\d{4})$/);
  if (q) return `Q${q[1]} ${q[2].slice(2)}`;
  const m = String(period).match(/^([A-Z][a-z]{2})\s+(\d{4})$/);
  if (m) return `${m[1]} ${m[2].slice(2)}`;
  return period;
}

/** Format a percentage value, with an explicit plus sign when positive. */
export function pct(value, { signed = true, decimals = 1 } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  const n = Number(value);
  return `${n > 0 && signed ? "+" : ""}${n.toFixed(decimals)}`;
}

/** Trend direction from a numeric change. */
export function trend(change) {
  if (change == null || !Number.isFinite(Number(change))) return "neutral";
  if (Number(change) > 0) return "up";
  if (Number(change) < 0) return "down";
  return "neutral";
}

/** Format a change value with sign and one decimal. */
export function changeText(change, suffix = " pp") {
  if (change == null || !Number.isFinite(Number(change))) return null;
  const n = Number(change);
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}${suffix}`;
}

/** Format thousands of dollars as S$ billions. */
export function sgdBillions(thousands) {
  if (!Number.isFinite(Number(thousands))) return null;
  return Number(thousands) / 1_000_000;
}
