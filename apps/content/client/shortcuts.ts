export function registerPreviewShortcuts(): void {
  const isEmbeddedPreview = (() => {
    try {
      return window.parent !== window;
    } catch {
      return true;
    }
  })();

  const onShortcutKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      if (isEmbeddedPreview && !event.repeat) {
        try {
          window.parent.postMessage(
            { type: "html-daemon:toggle-sidebar" },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      }
      return;
    }
    if (key === "b" && isEmbeddedPreview) {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      if (isEditable) return;
      event.preventDefault();
      if (!event.repeat) {
        try {
          window.parent.postMessage(
            { type: "html-daemon:toggle-sidebar" },
            "*",
          );
        } catch {
          // Ignore postMessage failures in restricted contexts.
        }
      }
    }
  };

  const register = () => {
    window.addEventListener("keydown", onShortcutKeyDown);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", register, { once: true });
  } else {
    register();
  }
}
