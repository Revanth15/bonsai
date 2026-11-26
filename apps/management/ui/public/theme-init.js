try {
  const theme = localStorage.getItem("html-daemon:theme");
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // Ignore storage errors in restricted contexts.
}
