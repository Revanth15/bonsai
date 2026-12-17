import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DISMISS_STORAGE_PREFIX = "bonsai:corner-notice:";

function readDismissed(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`${DISMISS_STORAGE_PREFIX}${id}`) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${DISMISS_STORAGE_PREFIX}${id}`, "1");
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export interface CornerNoticeAction {
  label: string;
  onClick?: () => void;
  href?: string;
  external?: boolean;
  variant?: "default" | "primary";
  icon?: ReactNode;
  id?: string;
  /** Dismiss the notice when this action is clicked (default: false). */
  dismissOnClick?: boolean;
}

export interface CornerNoticeCardProps {
  /** Short uppercase pill badge (e.g. "Notice", "New", "Update"). */
  badge?: string;
  /** Visual tone of the pill badge. Defaults to "neutral". */
  badgeTone?: "neutral" | "accent";
  /** Main heading of the notice. */
  title: ReactNode;
  /** Supporting copy below the title. */
  description?: ReactNode;
  /** Primary action button or link. */
  action?: CornerNoticeAction;
  /** Optional secondary action button or link. */
  secondaryAction?: CornerNoticeAction;
  /** Called when the user clicks the top-right dismiss button. If omitted, no close button is shown. */
  onDismiss?: () => void;
  /** Accessible label for the close button. */
  dismissLabel?: string;
  /** Show subtle decorative geometric grid & arcs background (default: true). */
  decorativeBackground?: boolean;
  className?: string;
  "data-testid"?: string;
}

function CornerNoticeBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 340 220"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full text-foreground"
    >
      {/* Subtle architectural grid lines */}
      <g stroke="currentColor" strokeOpacity="0.06" strokeWidth="1">
        <line x1="0" y1="18" x2="340" y2="18" />
        <line x1="0" y1="118" x2="340" y2="118" />
        <line x1="0" y1="204" x2="340" y2="204" />
        <line x1="248" y1="0" x2="248" y2="220" />
      </g>
      {/* Subtle sweeping orbital arcs */}
      <g stroke="currentColor" strokeOpacity="0.075" strokeWidth="1">
        <path d="M 38 220 C 78 148, 128 62, 184 0" />
        <path d="M -16 146 C 84 96, 206 94, 344 126" />
        <path d="M 10 38 C 72 68, 124 134, 152 220" strokeOpacity="0.045" />
      </g>
      {/* Subtle intersection nodes */}
      <g fill="currentColor" fillOpacity="0.11">
        <circle cx="248" cy="118" r="4" />
        <circle cx="98" cy="118" r="2.5" fillOpacity="0.07" />
      </g>
    </svg>
  );
}

function NoticeActionControl({
  action,
  onDismiss,
}: {
  action: CornerNoticeAction;
  onDismiss?: () => void;
}) {
  const variant = action.variant ?? "default";
  const classes = cn(
    buttonVariants({ variant, size: "sm" }),
    "rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium",
    variant === "default" &&
      "border-border-strong bg-surface-elevated/90 text-foreground hover:border-border-hover hover:bg-surface-hover",
  );

  const handleClick = () => {
    action.onClick?.();
    if (action.dismissOnClick) {
      onDismiss?.();
    }
  };

  if (action.href) {
    return (
      <a
        id={action.id}
        href={action.href}
        target={action.external ? "_blank" : undefined}
        rel={action.external ? "noopener noreferrer" : undefined}
        onClick={handleClick}
        className={cn(classes, "no-underline")}
      >
        {action.icon}
        <span>{action.label}</span>
        {action.external ? (
          <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
        ) : null}
      </a>
    );
  }

  return (
    <button
      id={action.id}
      type="button"
      onClick={handleClick}
      className={classes}
    >
      {action.icon}
      <span>{action.label}</span>
    </button>
  );
}

export function CornerNoticeCard({
  badge,
  badgeTone = "neutral",
  title,
  description,
  action,
  secondaryAction,
  onDismiss,
  dismissLabel = "Dismiss notice",
  decorativeBackground = true,
  className,
  "data-testid": dataTestId,
}: CornerNoticeCardProps) {
  return (
    <aside
      role="region"
      aria-label={typeof title === "string" ? title : "Notice"}
      data-testid={dataTestId}
      className={cn(
        "corner-notice-enter relative overflow-hidden rounded-3xl border border-border bg-surface p-4 text-foreground shadow-[var(--peek-shadow)]",
        className,
      )}
    >
      {decorativeBackground ? <CornerNoticeBackdrop /> : null}

      <div className="relative z-10 flex flex-col">
        {badge || onDismiss ? (
          <div className="flex items-center justify-between gap-3">
            {badge ? (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-[0.08em] uppercase",
                  badgeTone === "accent"
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-border-strong bg-surface-elevated/80 text-secondary",
                )}
              >
                {badge}
              </span>
            ) : (
              <span />
            )}

            {onDismiss ? (
              <button
                type="button"
                onClick={onDismiss}
                aria-label={dismissLabel}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={cn(badge || onDismiss ? "mt-3" : "mt-0")}>
          <h3 className="m-0 text-[15px] leading-[1.35] font-semibold tracking-[-0.015em] text-foreground">
            {title}
          </h3>
          {description ? (
            <p className="mt-1.5 mb-0 text-[13px] leading-[1.5] text-secondary">
              {description}
            </p>
          ) : null}
        </div>

        {action || secondaryAction ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {action ? (
              <NoticeActionControl action={action} onDismiss={onDismiss} />
            ) : null}
            {secondaryAction ? (
              <NoticeActionControl
                action={secondaryAction}
                onDismiss={onDismiss}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

export interface CornerNoticeProps
  extends Omit<CornerNoticeCardProps, "onDismiss"> {
  /** Unique identifier used for optional localStorage dismissal persistence. */
  id: string;
  /** Controlled visibility (defaults to true). */
  open?: boolean;
  /** Persist dismissal in localStorage under `bonsai:corner-notice:<id>` (default: true). */
  persistDismiss?: boolean;
  /** Optional callback fired when dismissed. */
  onDismiss?: () => void;
  /** ClassName override for the fixed bottom-right wrapper. */
  containerClassName?: string;
}

export function CornerNotice({
  id,
  open = true,
  persistDismiss = true,
  onDismiss,
  containerClassName,
  ...cardProps
}: CornerNoticeProps) {
  const [dismissed, setDismissed] = useState<boolean>(() =>
    persistDismiss ? readDismissed(id) : false,
  );

  useEffect(() => {
    setDismissed(persistDismiss ? readDismissed(id) : false);
  }, [id, persistDismiss]);

  const handleDismiss = useCallback(() => {
    if (persistDismiss) {
      writeDismissed(id);
    }
    setDismissed(true);
    onDismiss?.();
  }, [id, persistDismiss, onDismiss]);

  if (!open || dismissed) {
    return null;
  }

  return (
    <div
      className={cn(
        "pointer-events-none fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 w-[calc(100vw-2rem)] max-w-[340px]",
        containerClassName,
      )}
    >
      <CornerNoticeCard
        {...cardProps}
        onDismiss={handleDismiss}
        className={cn("pointer-events-auto", cardProps.className)}
      />
    </div>
  );
}

export type CornerNoticeItem = Omit<CornerNoticeProps, "containerClassName">;

export interface CornerNoticeStackProps {
  notices: CornerNoticeItem[];
  /** Maximum number of notices shown at once (default: 1). */
  maxVisible?: number;
  containerClassName?: string;
}

export function CornerNoticeStack({
  notices,
  maxVisible = 1,
  containerClassName,
}: CornerNoticeStackProps) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const notice of notices) {
      if (notice.persistDismiss !== false && readDismissed(notice.id)) {
        initial.add(notice.id);
      }
    }
    return initial;
  });

  const handleDismiss = useCallback((notice: CornerNoticeItem) => {
    if (notice.persistDismiss !== false) {
      writeDismissed(notice.id);
    }
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(notice.id);
      return next;
    });
    notice.onDismiss?.();
  }, []);

  const visible = notices
    .filter((n) => n.open !== false && !dismissedIds.has(n.id))
    .slice(0, maxVisible);

  if (visible.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        "pointer-events-none fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex w-[calc(100vw-2rem)] max-w-[340px] flex-col gap-3",
        containerClassName,
      )}
    >
      {visible.map((notice) => {
        const {
          id,
          open: _open,
          persistDismiss: _persistDismiss,
          onDismiss: _onDismiss,
          ...cardProps
        } = notice;
        return (
          <CornerNoticeCard
            key={id}
            {...cardProps}
            onDismiss={() => handleDismiss(notice)}
            className={cn("pointer-events-auto", cardProps.className)}
          />
        );
      })}
    </div>
  );
}
