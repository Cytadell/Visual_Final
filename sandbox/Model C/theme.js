(() => {
  const key = "visual-final-model-c-theme";
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  let preference;
  let toggle;

  try {
    const saved = localStorage.getItem(key);
    if (saved === "light" || saved === "dark") preference = saved;
  } catch {
    // The switch can still work when this browser blocks storage.
  }

  function applyTheme() {
    const theme = preference ?? (systemTheme.matches ? "dark" : "light");
    const root = document.documentElement;
    if (toggle) toggle.checked = theme === "dark";
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    document.dispatchEvent(new Event("mapthemechange"));
  }

  applyTheme();
  systemTheme.addEventListener("change", applyTheme);

  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.querySelector("#theme-toggle");
    applyTheme();
    toggle.addEventListener("change", () => {
      preference = toggle.checked ? "dark" : "light";
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // Keep the preference for this page even if it cannot be saved.
      }
    });
  });
})();
