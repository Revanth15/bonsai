"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
  const isFiltered = value !== "all";

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={ariaLabel}
        className={`w-full text-[13px] ${
          isFiltered
            ? "border-accent-border bg-accent-soft/50 text-accent-text hover:bg-accent-soft/75"
            : ""
        } ${className}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-w-[280px]">
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
