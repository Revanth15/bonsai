import { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface SelectProps<T extends string = string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SelectOption<T>>;
  placeholder?: string;
  className?: string;
  menuClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  testId?: string;
}

export function Select<T extends string = string>({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  className,
  menuClassName,
  disabled = false,
  ariaLabel,
  testId,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
  });

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <button
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "flex h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-background px-[11px] text-left text-[13px] transition-colors hover:border-border-focus focus:border-border-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          selected ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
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
          role="listbox"
          className={cn(
            "actions-menu-surface absolute top-[calc(100%+6px)] right-0 left-0 z-50 max-h-56 overflow-y-auto rounded-lg border border-border-strong bg-surface-elevated p-1 shadow-lg",
            menuClassName,
          )}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onValueChange(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[5px] border-0 px-2.5 py-[7px] text-left text-[12.5px] transition-colors",
                  isSelected
                    ? "bg-primary-soft font-medium text-primary-text"
                    : "bg-transparent text-foreground hover:bg-surface-hover",
                )}
              >
                <span className="min-w-0 flex-1 truncate">
                  <span>{opt.label}</span>
                  {opt.description ? (
                    <span className="ml-1.5 text-[11px] text-muted-foreground">
                      {opt.description}
                    </span>
                  ) : null}
                </span>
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
