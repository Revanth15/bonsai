import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  icon?: ReactNode;
}

interface SelectProps<T extends string = string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SelectOption<T>>;
  placeholder?: string;
  size?: "default" | "sm";
  align?: "start" | "end";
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
  size = "default",
  align = "start",
  className,
  menuClassName,
  disabled = false,
  ariaLabel,
  testId,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const popoverStyle = useAnchoredPopover({
    open,
    triggerRef,
    popoverRef,
    align,
    gap: 6,
  });

  useDismissable({
    open,
    refs: [triggerRef, popoverRef],
    onClose: () => setOpen(false),
    restoreFocus: () => triggerRef.current?.focus(),
  });

  const selected = options.find((o) => o.value === value);
  const triggerWidth = triggerRef.current?.offsetWidth;

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-background text-left transition-colors hover:border-border-focus focus:border-border-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm"
            ? "h-7 px-2 text-[11.5px]"
            : "h-[38px] px-[11px] text-[13px]",
          selected ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selected?.icon ? (
            <span className="shrink-0">{selected.icon}</span>
          ) : null}
          <span className="truncate">{selected?.label ?? placeholder}</span>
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
          role="listbox"
          style={{
            ...popoverStyle,
            minWidth: triggerWidth ? `${Math.max(triggerWidth, 160)}px` : undefined,
          }}
          className={cn(
            "actions-menu-surface z-50 max-h-60 overflow-y-auto rounded-lg border border-border-strong bg-surface-elevated p-1 shadow-lg",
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
                <span className="flex min-w-0 flex-1 items-start gap-2">
                  {opt.icon ? (
                    <span className="mt-0.5 shrink-0">{opt.icon}</span>
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{opt.label}</span>
                    {opt.description ? (
                      <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                        {opt.description}
                      </span>
                    ) : null}
                  </span>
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
