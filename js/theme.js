/* ==========================================================================
   EconEko — theme toggle (light/dark)
   Persists preference in localStorage and applies a `dark` class to <html>.
   ========================================================================== */

const EconEkoTheme = (() => {
  const STORAGE_KEY = "econeko_theme";
  const html = document.documentElement;

  const getStored = () => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  };

  const setStored = (value) => {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {}
  };

  const prefersDark = () =>
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const apply = (theme) => {
    if (theme === "dark" || (theme === null && prefersDark())) {
      html.classList.add("dark");
      setStored("dark");
    } else {
      html.classList.remove("dark");
      setStored("light");
    }
  };

  const toggle = () => {
    const isDark = html.classList.contains("dark");
    apply(isDark ? "light" : "dark");
    return !isDark;
  };

  const init = () => {
    const stored = getStored();
    apply(stored);

    const btn = document.getElementById("theme-toggle");
    if (btn) {
      const icon = btn.querySelector(".theme-icon");
      const updateIcon = () => {
        icon.textContent = html.classList.contains("dark") ? "☀️" : "🌙";
      };
      updateIcon();
      btn.addEventListener("click", () => {
        const nowDark = toggle();
        icon.textContent = nowDark ? "☀️" : "🌙";
      });
    }
  };

  init();

  return { toggle, isDark: () => html.classList.contains("dark") };
})();

window.EconEkoTheme = EconEkoTheme;
