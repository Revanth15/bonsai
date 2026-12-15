"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface FilterSelectOption {
  value: string;
  label: string;
}

interface AnkiFilterSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<FilterSelectOption>;
  ariaLabel: string;
  className?: string;
}

export function AnkiFilterSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className = "",
}: AnkiFilterSelectProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (wrapRef.current && target && !wrapRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selected = options.find((opt) => opt.value === value) ?? options[0];
  const isFiltered = value !== "all";

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={selected?.label}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-9 w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3 text-left text-[13px] font-medium transition-colors focus:border-accent focus:outline-none ${
          isFiltered
            ? "border-accent-border bg-accent-soft/50 text-accent-text hover:bg-accent-soft/75"
            : "border-border-strong bg-surface text-foreground hover:bg-surface-sub"
        }`}
      >
        <span className="min-w-0 truncate">{selected?.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            isFiltered ? "text-accent-text" : "text-muted"
          } ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute top-[calc(100%+6px)] left-0 z-40 max-h-60 min-w-full max-w-[280px] overflow-y-auto rounded-xl border border-border-strong bg-surface p-1 shadow-[0_12px_32px_rgba(16,32,24,0.14)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                title={opt.label}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                  isSelected
                    ? "bg-accent-soft font-medium text-accent-text"
                    : "text-foreground hover:bg-surface-sub"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                {isSelected ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
