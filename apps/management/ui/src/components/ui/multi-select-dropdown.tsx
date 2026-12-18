import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export interface MultiSelectOption {
  value: string;
  label: string;
  badge?: string;
  icon?: ReactNode;
}

interface MultiSelectDropdownProps {
  options: ReadonlyArray<MultiSelectOption>;
  selectedValues: ReadonlySet<string>;
  onToggle: (value: string) => void;
  onSelectAll?: () => void;
  onClear?: () => void;
  placeholder?: string;
  emptyMessage?: string;
  searchPlaceholder?: string;
  selectedLabel?: (count: number, firstLabel?: string) => string;
  loading?: boolean;
  loadingMessage?: string;
  disabled?: boolean;
  ariaLabel?: string;
  testId?: string;
  className?: string;
}

export function MultiSelectDropdown({
  options,
  selectedValues,
  onToggle,
  onSelectAll,
  onClear,
  placeholder = "Select items…",
  emptyMessage = "No items available.",
  searchPlaceholder = "Search…",
  selectedLabel,
  loading = false,
  loadingMessage = "Loading…",
  disabled = false,
  ariaLabel,
  testId,
  className,
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const popoverStyle = useAnchoredPopover({
    open,
    triggerRef,
    popoverRef,
    align: "start",
    gap: 6,
  });

  useDismissable({
    open,
    refs: [triggerRef, popoverRef],
    onClose: () => setOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
  });

  const showSearch = options.length > 5;

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    if (!showSearch) return;
    const id = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, showSearch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.badge?.toLowerCase().includes(q),
    );
  }, [options, query]);

  const selectedList = useMemo(
    () => options.filter((opt) => selectedValues.has(opt.value)),
    [options, selectedValues],
  );
  const count = selectedList.length;

  const triggerText = loading
    ? loadingMessage
    : count === 0
      ? placeholder
      : selectedLabel
        ? selectedLabel(count, selectedList[0]?.label)
        : count === 1
          ? selectedList[0]!.label
          : `${count} selected`;

  const triggerWidth = triggerRef.current?.offsetWidth;

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || loading}
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && !loading && setOpen((prev) => !prev)}
        className={cn(
          "flex h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-background px-[11px] text-left text-[13px] transition-colors hover:border-border-focus focus:border-border-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          count > 0 ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate">{triggerText}</span>
          {count > 1 && !selectedLabel ? (
            <span className="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-primary-soft px-1.5 text-[10.5px] font-semibold text-primary-text tabular-nums">
              {count}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={ariaLabel ?? "Select options"}
          style={{
            ...popoverStyle,
            width: triggerWidth ? `${Math.max(triggerWidth, 240)}px` : undefined,
          }}
          className="actions-menu-surface z-50 rounded-lg border border-border-strong bg-surface-elevated p-1.5 shadow-lg"
        >
          {showSearch ? (
            <div className="relative mb-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-[5px] border border-border bg-background pr-7 pl-8 text-[12px] text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded border-0 bg-transparent p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            role="listbox"
            aria-multiselectable="true"
            className="library-scroll max-h-52 space-y-0.5 overflow-y-auto"
          >
            {filtered.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[12px] text-muted-foreground">
                {options.length === 0 ? emptyMessage : "No matches"}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = selectedValues.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => onToggle(opt.value)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 rounded-[5px] border-0 px-2 py-1.5 text-left text-[12.5px] transition-colors",
                      isSelected
                        ? "bg-primary-soft/75 font-medium text-foreground"
                        : "bg-transparent text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                        isSelected
                          ? "border-primary bg-primary text-white"
                          : "border-border-strong bg-background text-transparent",
                      )}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                    {opt.icon ? (
                      <span className="shrink-0">{opt.icon}</span>
                    ) : null}
                    <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                    {opt.badge ? (
                      <span className="shrink-0 text-[10.5px] font-normal text-muted-foreground uppercase">
                        {opt.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          {options.length > 0 && (onSelectAll || onClear) ? (
            <div className="mt-1.5 flex items-center justify-between border-t border-border pt-1.5 px-1 text-[11px]">
              {onSelectAll ? (
                <button
                  type="button"
                  onClick={onSelectAll}
                  className="cursor-pointer border-0 bg-transparent p-0 font-medium text-secondary hover:text-foreground"
                >
                  Select all
                </button>
              ) : (
                <span />
              )}
              {onClear && count > 0 ? (
                <button
                  type="button"
                  onClick={onClear}
                  className="cursor-pointer border-0 bg-transparent p-0 font-medium text-muted-foreground hover:text-destructive"
                >
                  Clear ({count})
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
