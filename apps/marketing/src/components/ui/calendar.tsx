"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({
  className = "",
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={`p-3 select-none ${className}`}
      classNames={{
        months: "relative flex flex-col gap-3 sm:flex-row",
        month: "flex flex-col gap-3",
        month_caption: "relative flex h-7 items-center justify-center px-8",
        caption_label: "text-[13px] font-semibold text-foreground",
        nav: "absolute inset-x-0 top-0 z-10 flex h-7 items-center justify-between",
        button_previous:
          "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        button_next:
          "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-sub hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday:
          "w-8 text-center font-mono text-[11px] font-medium text-muted",
        week: "mt-1 flex w-full",
        day: "relative h-8 w-8 p-0 text-center text-[12.5px] focus-within:relative focus-within:z-20",
        day_button:
          "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md font-mono text-[12.5px] font-normal text-foreground transition-colors hover:bg-surface-sub focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
        selected:
          "[&>button]:bg-accent [&>button]:font-semibold [&>button]:text-white [&>button]:hover:bg-accent-hover",
        today:
          "[&>button]:bg-accent-soft [&>button]:font-semibold [&>button]:text-accent-text",
        outside: "[&>button]:text-muted/50",
        disabled:
          "[&>button]:pointer-events-none [&>button]:text-muted/35 [&>button]:line-through",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? (
            <ChevronLeft className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          ),
      }}
      {...props}
    />
  );
}

Calendar.displayName = "Calendar";

export { Calendar };
