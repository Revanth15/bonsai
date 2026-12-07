import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "block w-full min-w-0 rounded-md border border-border-strong bg-background px-[11px] py-[9px] text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
