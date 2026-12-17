/* Shared local SVG artwork. No emoji or third-party icon font required. */
const EconEkoIcons = (() => {
  const svg = (name, className = "icon-svg") =>
    `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="assets/icons.svg#${name}"></use></svg>`;

  const flag = (region, className = "flag-svg") => {
    const file = region === "singapore" ? "singapore" : "united-states";
    const label = region === "singapore" ? "Singapore" : "United States";
    return `<img class="${className}" src="assets/flags/${file}.svg" alt="${label} flag" loading="lazy">`;
  };

  return { svg, flag };
})();

window.EconEkoIcons = EconEkoIcons;
