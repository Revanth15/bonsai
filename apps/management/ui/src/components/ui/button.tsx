import type { ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait select-none",
  {
    variants: {
      variant: {
        default:
          "border border-border-strong bg-surface-elevated text-foreground hover:bg-surface-hover hover:border-border-hover",
        primary:
          "border border-primary bg-primary text-white font-medium hover:bg-primary-hover hover:border-primary-hover",
        ghost:
          "border border-transparent bg-transparent text-secondary hover:text-foreground hover:bg-surface-hover",
        destructive:
          "border border-destructive-solid bg-destructive-solid text-white hover:bg-destructive-solid-hover hover:border-destructive-solid-hover",
      },
      size: {
        default: "rounded-xl px-3 py-[7px]",
        sm: "rounded-[10px] px-2.5 py-1.5 text-[11.5px]",
        icon: "h-[30px] w-[30px] rounded-[10px] p-0",
        "icon-sm": "h-6 w-6 rounded-lg p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
