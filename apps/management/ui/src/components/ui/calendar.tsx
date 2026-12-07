import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function parseIsoDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(value: string | null | undefined): string {
  const date = parseIsoDate(value);
  if (!date) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

interface CalendarProps {
  selected?: Date | null;
  onSelect: (date: Date | null) => void;
  className?: string;
}

export function Calendar({ selected, onSelect, className }: CalendarProps) {
  const today = useMemo(() => new Date(), []);
  const initial = selected ?? today;
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const days = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const gridStart = new Date(viewYear, viewMonth, 1 - startWeekday);
    const cells: Array<{ date: Date; inCurrentMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i,
      );
      cells.push({
        date: cellDate,
        inCurrentMonth:
          cellDate.getFullYear() === viewYear &&
          cellDate.getMonth() === viewMonth,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className={cn("w-[264px] select-none p-3", className)}>
      {/* Month navigation header */}
      <div className="mb-2.5 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={goPrevMonth}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <div className="text-[12.5px] font-semibold text-foreground">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          aria-label="Next month"
          onClick={goNextMonth}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border bg-transparent text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Weekday labels */}
      <div className="mb-1 grid grid-cols-7 text-center">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-1 text-[10.5px] font-medium text-muted-foreground"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-0.5">
        {days.map(({ date, inCurrentMonth }) => {
          const isSelected = Boolean(selected && isSameDay(date, selected));
          const isToday = isSameDay(date, today);
          return (
            <button
              key={formatIsoDate(date)}
              type="button"
              onClick={() => onSelect(date)}
              aria-pressed={isSelected}
              className={cn(
                "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border-0 text-[12px] tabular-nums transition-colors",
                isSelected
                  ? "bg-primary font-semibold text-white hover:bg-primary/90"
                  : isToday
                    ? "bg-primary-soft font-semibold text-primary-text hover:bg-primary-soft/80"
                    : inCurrentMonth
                      ? "bg-transparent text-foreground hover:bg-surface-hover"
                      : "bg-transparent text-muted-foreground/50 hover:bg-surface-hover hover:text-secondary",
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>

      {/* Footer actions */}
      <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2">
        <button
          type="button"
          onClick={() => {
            setViewYear(today.getFullYear());
            setViewMonth(today.getMonth());
            onSelect(today);
          }}
          className="cursor-pointer rounded border-0 bg-transparent px-1.5 py-0.5 text-[11.5px] font-medium text-primary-text hover:bg-primary-soft"
        >
          Today
        </button>
        {selected ? (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="cursor-pointer rounded border-0 bg-transparent px-1.5 py-0.5 text-[11.5px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          >
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}
