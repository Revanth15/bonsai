import { useCallback, useEffect, useState } from "react";

const SIDEBAR_STORAGE_KEY = "html-daemon:sidebar-collapsed";
const TOGGLE_SIDEBAR_MESSAGE = "html-daemon:toggle-sidebar";

function readInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function useSidebar() {
  const [collapsed, setCollapsedState] =
    useState<boolean>(readInitialCollapsed);

  const toggleSidebar = useCallback(() => {
    setCollapsedState((current) => {
      const next = !current;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "b" || key === "s") {
        event.preventDefault();
        if (!event.repeat) {
          toggleSidebar();
        }
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (
        !event.data ||
        typeof event.data !== "object" ||
        (event.data as { type?: unknown }).type !== TOGGLE_SIDEBAR_MESSAGE
      ) {
        return;
      }
      const preview = document.getElementById("preview");
      if (
        !(preview instanceof HTMLIFrameElement) ||
        event.source !== preview.contentWindow
      ) {
        return;
      }
      toggleSidebar();
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [toggleSidebar]);

  return { collapsed, toggleSidebar };
}
