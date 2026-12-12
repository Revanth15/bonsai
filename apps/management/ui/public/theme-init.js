try {
  const theme = localStorage.getItem("html-daemon:theme");
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  }
  const effectiveTheme =
    document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const themeColor = effectiveTheme === "light" ? "#f5f5f5" : "#0f0f0f";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", themeColor);
  }
} catch {
  // Ignore storage errors in restricted contexts.
}
