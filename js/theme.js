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
      const use = btn.querySelector(".theme-icon use");
      const updateIcon = () => {
        use.setAttribute("href", `assets/icons.svg#${html.classList.contains("dark") ? "sun" : "moon"}`);
      };
      updateIcon();
      btn.addEventListener("click", () => {
        toggle();
        updateIcon();
      });
    }
  };

  init();

  return { toggle, isDark: () => html.classList.contains("dark") };
})();

window.EconEkoTheme = EconEkoTheme;
