import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  BadgeCheck,
  ChevronsUpDown,
  Command,
  LogIn,
  Moon,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { useDismissable } from "@/hooks/use-dismissable";
import type { Theme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

interface AccountMenuProps {
  activeIdPrefix?: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenCommandMenu: () => void;
  onNotify: (message: string) => void;
  onOpenChange?: (open: boolean) => void;
}

interface MenuPosition {
  left: number;
  bottom?: number;
  top?: number;
  minWidth?: number;
  origin: "top-left" | "bottom-left";
}

const ACCOUNT_MENU_EXIT_MS = 150;

export function AccountMenu({
  activeIdPrefix = false,
  theme,
  onToggleTheme,
  onOpenCommandMenu,
  onNotify,
  onOpenChange,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const setMenuOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  useEffect(() => {
    if (!activeIdPrefix && open) {
      setMenuOpen(false);
    }
  }, [activeIdPrefix, open, setMenuOpen]);

  useLayoutEffect(() => {
    if (!open) {
      setVisible(false);
      const timer = setTimeout(() => {
        setMounted(false);
        setPos(null);
      }, ACCOUNT_MENU_EXIT_MS);
      return () => clearTimeout(timer);
    }

    setMounted(true);

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const isDesktop = window.innerWidth >= 768;

      if (isDesktop) {
        setPos({
          left: Math.min(rect.right + 10, window.innerWidth - 252),
          bottom: Math.max(8, window.innerHeight - rect.bottom),
          minWidth: 240,
          origin: "bottom-left",
        });
      } else {
        const spaceAbove = rect.top;
        if (spaceAbove > 250) {
          setPos({
            left: Math.max(8, rect.left),
            bottom: window.innerHeight - rect.top + 8,
            minWidth: Math.min(260, window.innerWidth - 16),
            origin: "bottom-left",
          });
        } else {
          setPos({
            left: Math.max(8, rect.left),
            top: rect.bottom + 8,
            minWidth: Math.min(260, window.innerWidth - 16),
            origin: "top-left",
          });
        }
      }
    };

    updatePosition();
    const rafId = requestAnimationFrame(() => setVisible(true));
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useDismissable({
    open,
    refs: [triggerRef, menuRef],
    onClose: () => setMenuOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
    stopEscapePropagation: true,
  });

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const themeText = theme === "light" ? "Dark mode" : "Light mode";

  return (
    <div className="shrink-0 border-t border-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <button
        ref={triggerRef}
        id={activeIdPrefix ? "account-menu-trigger" : undefined}
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={activeIdPrefix ? "account-menu" : undefined}
        onClick={() => setMenuOpen(!open)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left transition-colors hover:bg-surface-hover",
          open ? "border-border bg-surface-hover" : "border-transparent",
        )}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary-text">
          <User className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] leading-tight font-medium text-foreground">
            Guest
          </span>
          <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">
            Local workspace
          </span>
        </span>
        <ChevronsUpDown
          className="h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </button>

      {mounted && pos
        ? createPortal(
            <div
              ref={menuRef}
              id={activeIdPrefix ? "account-menu" : undefined}
              role="menu"
              aria-label="Account options"
              aria-hidden={!visible}
              inert={!visible}
              data-open={visible}
              data-origin={pos.origin}
              style={{
                left: `${pos.left}px`,
                bottom:
                  pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
                top: pos.top !== undefined ? `${pos.top}px` : undefined,
                minWidth: pos.minWidth ? `${pos.minWidth}px` : undefined,
              }}
              className="hd-popover actions-menu-surface fixed z-60 flex flex-col rounded-xl border border-border-strong bg-surface-elevated p-1.5 text-foreground"
            >
              <div className="flex items-center gap-2.5 px-2 py-1.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary-text">
                  <User className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] leading-tight font-semibold text-foreground">
                    Guest
                  </div>
                  <div className="mt-0.5 truncate text-[11.5px] leading-tight text-muted-foreground">
                    Local workspace
                  </div>
                </div>
              </div>

              <div role="separator" className="my-1 -mx-1.5 h-px bg-border" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onNotify(
                    "Cloud accounts and cross-device sync are coming soon.",
                  );
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <Sparkles
                  className="h-4 w-4 shrink-0 text-primary-text"
                  aria-hidden="true"
                />
                <span className="flex-1">Cloud Sync</span>
                <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground">
                  Soon
                </span>
              </button>

              <div role="separator" className="my-1 -mx-1.5 h-px bg-border" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onNotify("Account settings are coming soon.");
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <BadgeCheck
                  className="h-4 w-4 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span className="flex-1">Account</span>
                <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground">
                  Soon
                </span>
              </button>

              <button
                id={activeIdPrefix ? "toggle-theme" : undefined}
                type="button"
                role="menuitem"
                aria-label={themeLabel}
                title={themeLabel}
                onClick={onToggleTheme}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                {theme === "light" ? (
                  <Moon
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                ) : (
                  <Sun
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                )}
                <span className="flex-1">{themeText}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCommandMenu();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <Command
                  className="h-4 w-4 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span className="flex-1">Command menu</span>
                <kbd className="font-mono text-[10.5px] text-muted-foreground">
                  ⌘K
                </kbd>
              </button>

              <div role="separator" className="my-1 -mx-1.5 h-px bg-border" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onNotify("Account sign-in is coming soon.");
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <LogIn
                  className="h-4 w-4 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span className="flex-1">Sign in</span>
                <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground">
                  Soon
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
