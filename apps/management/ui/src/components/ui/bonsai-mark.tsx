import type { SVGProps } from "react";

export function BonsaiMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 17V9.5" />
      <path d="M12 13.5c1.8 0 3.2-.8 4-2" />
      <path d="M12 11.5c-1.6 0-2.8-.7-3.5-1.8" />
      <path d="M6.5 10.5a3.2 3.2 0 0 1 .4-6.3A4.5 4.5 0 0 1 15.8 5a3.5 3.5 0 0 1 .7 6.9" />
      <path d="M7 17h10l-1.2 3.2a1 1 0 0 1-.9.8H9.1a1 1 0 0 1-.9-.8L7 17Z" />
    </svg>
  );
}
