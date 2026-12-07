import { useRef, useState } from "react";
import { Calendar as CalendarIcon, X } from "lucide-react";
import {
  Calendar,
  formatDisplayDate,
  formatIsoDate,
  parseIsoDate,
} from "@/components/ui/calendar";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  testId?: string;
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  testId,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useDismissable({
    open,
    refs: [wrapRef],
    onClose: () => setOpen(false),
  });

  const selectedDate = parseIsoDate(value);
  const displayText = formatDisplayDate(value);

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <button
          type="button"
          data-testid={testId}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            "flex h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-background px-[11px] text-left text-[13px] transition-colors hover:border-border-focus focus:border-border-focus focus:outline-none",
            displayText ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <CalendarIcon
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate">{displayText || placeholder}</span>
          </span>
          {displayText ? <span className="w-4 shrink-0" /> : null}
        </button>

        {displayText ? (
          <button
            type="button"
            aria-label="Clear date"
            onClick={(event) => {
              event.stopPropagation();
              onChange("");
            }}
            className="absolute right-2 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose date"
          className="actions-menu-surface absolute top-[calc(100%+6px)] left-0 z-50 rounded-lg border border-border-strong bg-surface-elevated shadow-lg"
        >
          <Calendar
            selected={selectedDate}
            onSelect={(date) => {
              onChange(date ? formatIsoDate(date) : "");
              setOpen(false);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
