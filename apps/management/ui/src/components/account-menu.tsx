import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import {
  ChevronDown,
  CurrencyDollar,
  Download,
  Info,
  Lifebuoy,
  LogOut,
  Moon,
  Settings,
  User,
} from "kubai-icons-react/line";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { useDismissable } from "@/hooks/use-dismissable";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import type { Theme } from "@/hooks/use-theme";
import {
  detectShortcutPlatform,
  formatShortcutCompact,
} from "@/lib/keyboard-shortcuts";
import type { SettingsSectionId } from "@/lib/sidebar-config";
import { cn } from "@/lib/utils";

interface AccountMenuProps {
  activeIdPrefix?: boolean;
  isVisible?: boolean;
  session: SessionResponse | null;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenPlanBilling: () => void;
  onOpenAccountSettings: (section: SettingsSectionId) => void;
  onOpenOnboarding?: () => void;
  onSignOut: () => void;
  onOpenChange?: (open: boolean) => void;
  header?: ReactNode;
}

interface MenuPosition {
  left: number;
  bottom?: number;
  top?: number;
  minWidth?: number;
  origin: "top-left" | "bottom-left";
}

const ACCOUNT_MENU_EXIT_MS = 150;

function getInitials(
  name: string | undefined,
  email: string | undefined,
): string {
  const source = (name || email || "").trim();
  if (!source) return "";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AccountMenu({
  activeIdPrefix = false,
  isVisible = activeIdPrefix,
  session,
  theme,
  onToggleTheme,
  onOpenPlanBilling,
  onOpenAccountSettings,
  onOpenOnboarding,
  onSignOut,
  onOpenChange,
  header,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const { canInstall, promptInstall } = usePwaInstall();
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const [infoOpen, setInfoOpen] = useState(false);
  const [infoMounted, setInfoMounted] = useState(false);
  const [infoVisible, setInfoVisible] = useState(false);
  const [infoPos, setInfoPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const infoTriggerRef = useRef<HTMLButtonElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);

  const setMenuOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) setInfoOpen(false);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const setInfoPopoverOpen = useCallback(
    (next: boolean) => {
      setInfoOpen(next);
      if (next) setOpen(false);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  useEffect(() => {
    if (!isVisible && (open || infoOpen)) {
      setOpen(false);
      setInfoOpen(false);
      onOpenChange?.(false);
    }
  }, [isVisible, open, infoOpen, onOpenChange]);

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
      const minWidth = Math.min(256, window.innerWidth - 16);
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - minWidth - 8),
      );
      const spaceAbove = rect.top;

      if (spaceAbove > 220) {
        setPos({
          left,
          bottom: window.innerHeight - rect.top + 8,
          minWidth,
          origin: "bottom-left",
        });
      } else {
        setPos({
          left,
          top: rect.bottom + 8,
          minWidth,
          origin: "top-left",
        });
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

  useLayoutEffect(() => {
    if (!infoOpen) {
      setInfoVisible(false);
      const timer = setTimeout(() => {
        setInfoMounted(false);
        setInfoPos(null);
      }, ACCOUNT_MENU_EXIT_MS);
      return () => clearTimeout(timer);
    }

    setInfoMounted(true);

    const updatePosition = () => {
      const trigger = infoTriggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const minWidth = Math.min(236, window.innerWidth - 16);
      const left = Math.max(
        8,
        Math.min(rect.right - minWidth, window.innerWidth - minWidth - 8),
      );
      const spaceAbove = rect.top;

      if (spaceAbove > 180) {
        setInfoPos({
          left,
          bottom: window.innerHeight - rect.top + 8,
          minWidth,
          origin: "bottom-left",
        });
      } else {
        setInfoPos({
          left,
          top: rect.bottom + 8,
          minWidth,
          origin: "top-left",
        });
      }
    };

    updatePosition();
    const rafId = requestAnimationFrame(() => setInfoVisible(true));
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [infoOpen]);

  useDismissable({
    open,
    refs: [triggerRef, menuRef],
    onClose: () => setMenuOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
    stopEscapePropagation: true,
  });

  useDismissable({
    open: infoOpen,
    refs: [infoTriggerRef, infoRef],
    onClose: () => setInfoPopoverOpen(false),
    restoreFocus: () => infoTriggerRef.current?.focus(),
    stopEscapePropagation: true,
  });

  const isDark = theme === "dark";
  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const displayName = session?.user?.name || session?.user?.email || "Account";
  const workspaceLabel = session?.activeWorkspace?.name ?? "Personal Library";
  const planTier = session?.activeWorkspace?.planTier ?? "free";
  const initials = getInitials(session?.user?.name, session?.user?.email);
  const supportHref = (() => {
    const subject = encodeURIComponent("Bonsai Support / Feedback");
    const lines = [
      "Hi Bonsai team,",
      "",
      "[Describe your question, feedback, or bug report here]",
      "",
      `---`,
      `App version: v${__APP_VERSION__}`,
      ...(session?.user?.id ? [`Account ID: ${session.user.id}`] : []),
    ];
    return `mailto:support@mybonsai.space?subject=${subject}&body=${encodeURIComponent(lines.join("\n"))}`;
  })();

  const renderAvatar = (variant: "bar" | "menu") => {
    const sizeClass =
      variant === "bar" ? "h-7 w-7 rounded-[7px]" : "h-8 w-8 rounded-lg";
    if (!session) {
      return (
        <span
          className={cn(sizeClass, "shrink-0 animate-pulse bg-surface-hover")}
        />
      );
    }
    if (session.user?.image) {
      return (
        <img
          src={session.user.image}
          alt=""
          referrerPolicy="no-referrer"
          className={cn(
            sizeClass,
            "shrink-0 border border-border object-cover",
          )}
        />
      );
    }
    return (
      <span
        className={cn(
          sizeClass,
          "flex shrink-0 items-center justify-center bg-primary text-[11px] font-semibold text-white",
        )}
      >
        {initials || <User className="h-3.5 w-3.5" aria-hidden="true" />}
      </span>
    );
  };

  return (
    <div className="account-footer-bar absolute inset-x-0 bottom-0 z-10 px-2.5 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <div
        className="account-footer-fade pointer-events-none absolute inset-x-0 -top-5 h-5"
        aria-hidden="true"
      />
      {header ? <div className="mb-1.5">{header}</div> : null}
      <div className="relative flex items-center justify-between gap-2">
        <button
          ref={triggerRef}
          id={activeIdPrefix ? "account-menu-trigger" : undefined}
          type="button"
          disabled={!session}
          aria-label="Account menu"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={activeIdPrefix ? "account-menu" : undefined}
          onClick={() => {
            if (session) setMenuOpen(!open);
          }}
          className={cn(
            "flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-1.5 py-1 text-left transition-colors hover:bg-surface-hover/80 disabled:cursor-default disabled:hover:bg-transparent",
            open && "bg-surface-hover/80",
          )}
        >
          {renderAvatar("bar")}
          {session ? (
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] leading-tight font-medium text-foreground">
                {displayName}
              </span>
              <span className="truncate text-[11px] leading-tight text-muted-foreground capitalize">
                {planTier}
              </span>
            </span>
          ) : (
            <span className="flex min-w-0 flex-col gap-1" aria-hidden="true">
              <span className="h-3 w-20 animate-pulse rounded bg-surface-hover" />
              <span className="h-2.5 w-10 animate-pulse rounded bg-surface-hover/70" />
            </span>
          )}
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-180",
              !session && "opacity-40",
            )}
            trigger="parent"
            aria-hidden="true"
          />
        </button>

        <button
          ref={infoTriggerRef}
          id={activeIdPrefix ? "account-info-trigger" : undefined}
          type="button"
          aria-label="About Bonsai"
          aria-haspopup="dialog"
          aria-expanded={infoOpen}
          aria-controls={activeIdPrefix ? "account-info-popover" : undefined}
          title="About & shortcuts"
          onClick={() => setInfoPopoverOpen(!infoOpen)}
          className={cn(
            "flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover/80 hover:text-foreground",
            infoOpen && "bg-surface-hover/80 text-foreground",
          )}
        >
          <Info
            className="h-[17px] w-[17px]"
            strokeWidth={1.75}
            trigger="parent"
            aria-hidden="true"
          />
        </button>
      </div>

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
              <button
                type="button"
                role="menuitem"
                aria-label="Settings"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAccountSettings("profile");
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left transition-colors hover:bg-surface-hover"
              >
                {renderAvatar("menu")}
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate text-[13px] leading-tight font-semibold text-foreground">
                    {displayName}
                  </span>
                  <span className="shrink-0 rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground capitalize">
                    {planTier}
                  </span>
                </span>
                <Settings
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  trigger="parent"
                  aria-hidden="true"
                />
              </button>

              <div role="separator" className="my-1 -mx-1.5 h-px bg-border" />

              <button
                id={activeIdPrefix ? "account-billing-btn" : undefined}
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenPlanBilling();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <CurrencyDollar
                  className="h-4 w-4 shrink-0 text-secondary"
                  trigger="parent"
                  aria-hidden="true"
                />
                <span className="flex-1">Plan &amp; billing</span>
              </button>

              <button
                id={activeIdPrefix ? "toggle-theme" : undefined}
                type="button"
                role="menuitemcheckbox"
                aria-checked={isDark}
                aria-label={themeLabel}
                title={themeLabel}
                onClick={onToggleTheme}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <Moon
                  className="h-4 w-4 shrink-0 text-secondary"
                  trigger="parent"
                  aria-hidden="true"
                />
                <span className="flex-1">Dark mode</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-[2px] transition-colors",
                    isDark ? "bg-primary" : "bg-border-strong",
                  )}
                >
                  <span
                    className={cn(
                      "block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform",
                      isDark ? "translate-x-3.5" : "translate-x-0",
                    )}
                  />
                </span>
              </button>

              {canInstall ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="pwa-install-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    void promptInstall();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-primary-text transition-colors hover:bg-primary-soft"
                >
                  <Download
                    className="h-4 w-4 shrink-0 text-primary-text"
                    trigger="parent"
                    aria-hidden="true"
                  />
                  <span className="flex-1">Install Bonsai app</span>
                </button>
              ) : null}

              {onOpenOnboarding ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="account-onboarding-btn"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenOnboarding();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span className="flex-1">Onboarding preview</span>
                </button>
              ) : null}

              <a
                id={activeIdPrefix ? "account-support-link" : undefined}
                href="https://bonsai.userjot.com/"
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground no-underline transition-colors hover:bg-surface-hover"
              >
                <Lifebuoy
                  className="h-4 w-4 shrink-0 text-secondary"
                  trigger="parent"
                  aria-hidden="true"
                />
                <span className="flex-1">Support &amp; feedback</span>
              </a>

              <div role="separator" className="my-1 -mx-1.5 h-px bg-border" />

              <button
                id={activeIdPrefix ? "sign-out" : undefined}
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-[7px] text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                <LogOut
                  className="h-4 w-4 shrink-0 text-destructive"
                  trigger="parent"
                  aria-hidden="true"
                />
                <span className="flex-1">Log out</span>
              </button>

              <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5 pb-1 text-[11px] leading-none text-muted-foreground">
                <span className="select-none">v{__APP_VERSION__}</span>
                <nav
                  aria-label="Legal links"
                  className="flex items-center gap-1.5"
                >
                  <a
                    href="https://mybonsai.space/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="text-muted-foreground no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Privacy
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href="https://mybonsai.space/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="text-muted-foreground no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Terms
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href="https://mybonsai.space/refunds"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMenuOpen(false)}
                    className="text-muted-foreground no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Refunds
                  </a>
                </nav>
              </div>
            </div>,
            document.body,
          )
        : null}

      {infoMounted && infoPos
        ? createPortal(
            <div
              ref={infoRef}
              id={activeIdPrefix ? "account-info-popover" : undefined}
              role="dialog"
              aria-label="About Bonsai"
              aria-hidden={!infoVisible}
              inert={!infoVisible}
              data-open={infoVisible}
              data-origin={infoPos.origin}
              style={{
                left: `${infoPos.left}px`,
                bottom:
                  infoPos.bottom !== undefined
                    ? `${infoPos.bottom}px`
                    : undefined,
                top: infoPos.top !== undefined ? `${infoPos.top}px` : undefined,
                minWidth: infoPos.minWidth
                  ? `${infoPos.minWidth}px`
                  : undefined,
              }}
              className="hd-popover actions-menu-surface fixed z-60 flex flex-col gap-2.5 rounded-xl border border-border-strong bg-surface-elevated p-3 text-foreground"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-foreground">
                  Bonsai
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  v{__APP_VERSION__}
                </span>
              </div>
              <div className="text-[11.5px] text-muted-foreground">
                Workspace:{" "}
                <span className="font-medium text-foreground">
                  {workspaceLabel}
                </span>
              </div>
              <div className="border-t border-border pt-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Shortcuts
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setInfoPopoverOpen(false);
                      onOpenAccountSettings("shortcuts");
                    }}
                    className="cursor-pointer text-[10.5px] font-medium text-primary-text transition-opacity hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="flex flex-col gap-1 text-[11.5px] text-secondary">
                  <div className="flex items-center justify-between">
                    <span>Command menu</span>
                    <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {formatShortcutCompact(
                        ["mod", "K"],
                        detectShortcutPlatform(),
                      )}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Toggle sidebar</span>
                    <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {formatShortcutCompact(
                        ["mod", "B"],
                        detectShortcutPlatform(),
                      )}
                    </kbd>
                  </div>
                </div>
              </div>
              <div className="border-t border-border pt-2">
                <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Legal &amp; Links
                </div>
                <nav
                  aria-label="About legal links"
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px]"
                >
                  <a
                    href="https://mybonsai.space/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Privacy
                  </a>
                  <a
                    href="https://mybonsai.space/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Terms
                  </a>
                  <a
                    href="https://mybonsai.space/refunds"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Refunds
                  </a>
                  <a
                    href="https://bonsai.userjot.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Feedback
                  </a>
                  <a
                    href={supportHref}
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    Support &amp; bug report
                  </a>
                  <a
                    href="https://mybonsai.space"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInfoPopoverOpen(false)}
                    className="text-secondary no-underline transition-colors hover:text-foreground hover:underline"
                  >
                    mybonsai.space
                  </a>
                </nav>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
