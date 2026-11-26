import { useCallback, useEffect, useState } from "react";

const SIDEBAR_STORAGE_KEY = "html-daemon:sidebar-collapsed";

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
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "b"
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  return { collapsed, toggleSidebar };
}
