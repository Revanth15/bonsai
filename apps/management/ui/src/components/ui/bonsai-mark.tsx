import type { ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function BonsaiMark({
  className,
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src="/icon-192.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn("object-contain", className)}
      {...props}
    />
  );
}
