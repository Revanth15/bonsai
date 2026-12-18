import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SettingsCardSectionProps {
  id?: string;
  title: ReactNode;
  titleAs?: "h2" | "label";
  htmlFor?: string;
  titleClassName?: string;
  action?: ReactNode;
  caption?: ReactNode;
  className?: string;
  cardClassName?: string;
  noPadding?: boolean;
  allowOverflow?: boolean;
  children: ReactNode;
}

/**
 * Shared layout primitive for Settings cards:
 * outside header row (`px-1`), `rounded-3xl` card (`p-4`), and optional outside caption.
 */
export function SettingsCardSection({
  id,
  title,
  titleAs = "h2",
  htmlFor,
  titleClassName,
  action,
  caption,
  className,
  cardClassName,
  noPadding = false,
  allowOverflow = false,
  children,
}: SettingsCardSectionProps) {
  const headingClass = cn(
    "m-0 flex items-center gap-2 text-[14.5px] font-semibold text-foreground",
    titleClassName,
  );

  return (
    <div id={id} className={cn("flex flex-col gap-2.5", className)}>
      <div className="flex items-center justify-between gap-3 px-1">
        {titleAs === "label" ? (
          <label htmlFor={htmlFor} className={headingClass}>
            {title}
          </label>
        ) : (
          <h2 className={headingClass}>{title}</h2>
        )}
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>

      <div
        className={cn(
          "rounded-3xl border border-border bg-surface-sub",
          !allowOverflow && "overflow-hidden",
          !noPadding && "p-4",
          cardClassName,
        )}
      >
        {children}
      </div>

      {caption ? (
        <p className="m-0 px-1 text-[12px] leading-[1.55] text-muted-foreground">
          {caption}
        </p>
      ) : null}
    </div>
  );
}

interface SettingsCardListProps {
  as?: "div" | "dl" | "ul";
  className?: string;
  children: ReactNode;
}

/**
 * Full-bleed divided list inside a `SettingsCardSection` (`noPadding`).
 * Separates repeated objects/rows with a horizontal divider instead of nested cards.
 */
export function SettingsCardList({
  as = "div",
  className,
  children,
}: SettingsCardListProps) {
  const Component = as;
  return (
    <Component className={cn("m-0 divide-y divide-border p-0", className)}>
      {children}
    </Component>
  );
}
