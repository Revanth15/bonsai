import { useCallback, useEffect, useState } from "react";

const SIDEBAR_STORAGE_KEY = "html-daemon:sidebar-collapsed";
const TOGGLE_SIDEBAR_MESSAGE = "html-daemon:toggle-sidebar";
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function readIsMobile(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function readDesktopCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readInitialCollapsed(): boolean {
  if (readIsMobile()) return true;
  return readDesktopCollapsed();
}

export function useSidebar() {
  const [isMobile, setIsMobile] = useState<boolean>(readIsMobile);
  const [collapsed, setCollapsedState] =
    useState<boolean>(readInitialCollapsed);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia(MOBILE_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
      setCollapsedState(event.matches ? true : readDesktopCollapsed());
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const setCollapsed = useCallback((next: boolean) => {
    setCollapsedState(next);
    if (!readIsMobile()) {
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors in restricted contexts.
      }
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setCollapsedState((current) => {
      const next = !current;
      if (!readIsMobile()) {
        try {
          localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
        } catch {
          // Ignore storage errors in restricted contexts.
        }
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

  return { collapsed, setCollapsed, toggleSidebar, isMobile };
}
