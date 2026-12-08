/* ==========================================================================
   EconEko — tiny HTTP helper (no dependencies, Node 20+)
   Adds a browser-like User-Agent (SingStat rejects unknown clients), a
   timeout, and retries with exponential backoff.
   ========================================================================== */

export const USER_AGENT =
  process.env.HTTP_USER_AGENT ||
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36 EconEko/1.0";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, options = {}, { retries = 3, timeout = 25000 } = {}) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: { "User-Agent": USER_AGENT, ...(options.headers || {}) }
      });

      // Retry only on throttling / transient server errors.
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(600 * Math.pow(2, attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export async function fetchText(url, options = {}, config = {}) {
  const res = await request(url, options, config);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

export async function fetchJson(url, options = {}, config = {}) {
  const res = await request(url, options, config);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export { sleep };
