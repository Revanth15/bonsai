import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Hash, Search, X } from "lucide-react";
import { useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export interface HashtagFilterOption {
  tag: string;
  count?: number;
}

export interface HashtagFilterDropdownProps {
  options: ReadonlyArray<HashtagFilterOption>;
  selectedTags: ReadonlyArray<string>;
  onToggleTag: (tag: string) => void;
  onSelectAllTags: (tags: string[]) => void;
  onClearTags: () => void;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  "data-testid"?: string;
}

export function HashtagFilterDropdown({
  options,
  selectedTags,
  onToggleTag,
  onSelectAllTags,
  onClearTags,
  placeholder = "Search tags…",
  className,
  triggerClassName,
  "data-testid": dataTestId = "hashtag-filter-dropdown",
}: HashtagFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const popoverStyle = useAnchoredPopover({
    open,
    triggerRef,
    popoverRef,
    align: "end",
  });

  useDismissable({
    open,
    refs: [triggerRef, popoverRef],
    onClose: () => setOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
  });

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const selectedSet = useMemo(
    () => new Set(selectedTags.map((t) => t.toLowerCase())),
    [selectedTags],
  );

  const normalizedQuery = query.trim().toLowerCase().replace(/^#+/, "");

  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options;
    return options.filter((opt) =>
      opt.tag.toLowerCase().includes(normalizedQuery),
    );
  }, [options, normalizedQuery]);

  const selectedCount = selectedTags.length;
  const allFilteredSelected =
    filteredOptions.length > 0 &&
    filteredOptions.every((opt) => selectedSet.has(opt.tag.toLowerCase()));

  const handleSelectAll = () => {
    if (filteredOptions.length === 0) return;
    const merged = [...selectedTags];
    const seen = new Set(selectedTags.map((t) => t.toLowerCase()));
    for (const opt of filteredOptions) {
      const lower = opt.tag.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        merged.push(opt.tag);
      }
    }
    onSelectAllTags(merged);
  };

  return (
    <div className={cn("relative", className)} data-testid={dataTestId}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex h-9 cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 text-[12.5px] font-medium transition-colors select-none",
          selectedCount > 0
            ? "border-primary-border bg-primary-soft/60 text-primary-text hover:bg-primary-soft"
            : "border-border bg-surface text-foreground hover:border-border-hover hover:bg-surface-hover",
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
          <span className="truncate">Tags</span>
          {selectedCount > 0 ? (
            <span className="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10.5px] font-semibold text-white tabular-nums">
              {selectedCount}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Filter by hashtags"
          style={popoverStyle}
          className="z-50 w-[260px] rounded-2xl border border-border-strong bg-surface-elevated p-2 text-foreground shadow-[var(--menu-shadow)]"
        >
          {/* Search input */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              aria-label="Search hashtags"
              className="h-8 w-full rounded-lg border border-border bg-background pr-7 pl-8 text-[12px] text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear tag search"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Options list */}
          <div
            role="listbox"
            aria-multiselectable="true"
            className="mt-1.5 max-h-[220px] space-y-0.5 overflow-y-auto pr-0.5"
          >
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-5 text-center text-[12px] text-muted-foreground">
                {options.length === 0
                  ? "No tags yet"
                  : `No tags matching "${query.trim()}"`}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedSet.has(opt.tag.toLowerCase());
                return (
                  <button
                    key={opt.tag}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => onToggleTag(opt.tag)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors",
                      isSelected
                        ? "bg-primary-soft/55 text-foreground"
                        : "text-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                          isSelected
                            ? "border-primary bg-primary text-white"
                            : "border-border-strong bg-background",
                        )}
                      >
                        {isSelected ? (
                          <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                        ) : null}
                      </span>
                      <span className="truncate font-medium">#{opt.tag}</span>
                    </span>
                    {opt.count !== undefined ? (
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {opt.count}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          {/* Always-visible footer: Select all on left, Clear selection on right when any selected */}
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-border px-1 pt-1.5 text-[11.5px]">
            <button
              type="button"
              disabled={filteredOptions.length === 0 || allFilteredSelected}
              onClick={handleSelectAll}
              className={cn(
                "font-medium transition-colors",
                filteredOptions.length === 0 || allFilteredSelected
                  ? "cursor-default text-muted-foreground/50"
                  : "cursor-pointer text-secondary hover:text-foreground",
              )}
            >
              Select all
            </button>
            {selectedCount > 0 ? (
              <button
                type="button"
                onClick={onClearTags}
                className="cursor-pointer font-medium text-primary-text hover:underline"
              >
                Clear selection
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
