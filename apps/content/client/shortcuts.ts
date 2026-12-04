export function registerPreviewShortcuts(): void {
  const isEmbeddedPreview = (() => {
    try {
      return window.parent !== window;
    } catch {
      return true;
    }
  })();

  const postToParent = (type: string) => {
    try {
      window.parent.postMessage({ type }, "*");
    } catch {
      // Ignore postMessage failures in restricted contexts.
    }
  };

  const onShortcutKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey
    ) {
      return;
    }
    if (event.shiftKey) {
      if (!isEmbeddedPreview) return;
      const zoomMessage =
        event.key === "+" ||
        event.key === "=" ||
        event.code === "Equal" ||
        event.code === "NumpadAdd"
          ? "html-daemon:zoom-in"
          : event.key === "-" ||
              event.key === "_" ||
              event.code === "Minus" ||
              event.code === "NumpadSubtract"
            ? "html-daemon:zoom-out"
            : event.key === "0" ||
                event.key === ")" ||
                event.code === "Digit0" ||
                event.code === "Numpad0"
              ? "html-daemon:zoom-reset"
              : null;
      if (zoomMessage) {
        event.preventDefault();
        postToParent(zoomMessage);
      }
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "s") {
      event.preventDefault();
      if (isEmbeddedPreview && !event.repeat) {
        postToParent("html-daemon:toggle-sidebar");
      }
      return;
    }
    if (key === "k" && isEmbeddedPreview) {
      event.preventDefault();
      if (!event.repeat) {
        postToParent("html-daemon:toggle-command-menu");
      }
      return;
    }
    if (key === "m" && isEmbeddedPreview) {
      event.preventDefault();
      if (!event.repeat) {
        postToParent("html-daemon:open-page");
      }
      return;
    }
    if (key === "r" && isEmbeddedPreview) {
      event.preventDefault();
      if (!event.repeat) {
        postToParent("html-daemon:reload-preview");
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
        postToParent("html-daemon:toggle-sidebar");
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
