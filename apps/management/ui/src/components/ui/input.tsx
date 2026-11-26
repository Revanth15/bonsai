import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "block w-full min-w-0 rounded-md border border-border-strong bg-background px-[11px] py-[9px] text-[13px] text-foreground placeholder:text-muted-foreground focus:border-border-focus focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
