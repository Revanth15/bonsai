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
  const savedTextSize = Number(localStorage.getItem("html-daemon:text-size"));
  if (
    Number.isInteger(savedTextSize) &&
    savedTextSize >= 80 &&
    savedTextSize <= 150
  ) {
    document.documentElement.style.setProperty(
      "--text-scale",
      String(savedTextSize / 100),
    );
    document.documentElement.dataset.textSize = String(savedTextSize);
  }
} catch {
  // Ignore storage errors in restricted contexts.
}
