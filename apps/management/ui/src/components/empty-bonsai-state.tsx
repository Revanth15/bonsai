import type { ReactNode } from "react";
import {
  NewActionMenu,
  type NewActionMenuProps,
} from "@/components/new-action-menu";
import { cn } from "@/lib/utils";

/**
 * Editorial empty-state illustration: a bare bonsai tree with 0 leaves
 * and no pot covering its exposed base/roots (only a faint dashed outline
 * where the pot would go) to playfully depict emptiness.
 */
export function EmptyBonsaiIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 180"
      fill="none"
      aria-hidden="true"
      data-testid="empty-bonsai-illustration"
      className={cn("mb-4 h-[144px] w-[192px] select-none", className)}
    >
      {/* Playful geometric backdrop accents */}
      <path
        d="M44 26C46.5 21.5 52.8 21.4 55.4 25.8L81.2 69.5C83.8 73.9 80.7 79.5 75.6 79.5H29.4C24.3 79.5 21.1 74 23.7 69.6L44 26Z"
        transform="rotate(-14 52 54)"
        fill="var(--bonsai-empty-accent-green)"
      />
      <rect
        x="164"
        y="18"
        width="24"
        height="24"
        rx="6"
        fill="var(--bonsai-empty-accent-amber)"
      />
      <rect
        x="166"
        y="108"
        width="30"
        height="30"
        rx="7"
        transform="rotate(42 181 123)"
        fill="var(--bonsai-empty-accent-coral)"
      />

      {/* Soft ground shadow beneath the unpotted tree */}
      <ellipse
        cx="120"
        cy="162"
        rx="48"
        ry="6.5"
        fill="var(--bonsai-empty-shadow)"
      />

      {/* Back half of the bare trunk + exposed splayed root legs (0 pot covering its base) */}
      <path
        d="M111 118
           C104 114 97 104 99 91
           C100.5 81 110 74 111.5 64
           C113 55 109 47 113 38
           C114.5 34.5 119 35.5 118.5 39.5
           C117.5 47 122 54 121 65
           C120 77 111.5 83 113 94
           C114.5 104 123 111 128 117
           C134 123 141 131 146 144
           C147.2 147.2 143.5 149.8 140.8 147.5
           C136 143.5 131 136 125.5 131
           C122.5 128.4 118.5 128.4 115.5 131
           C110 136 105 143.5 100.2 147.5
           C97.5 149.8 93.8 147.2 95 144
           C99.5 132 105.5 123.5 111 118Z"
        fill="var(--bonsai-empty-bark)"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle bark shading along the inner curve of the trunk */}
      <path
        d="M115.5 43C116 51 118.5 57 117.5 66C116.5 76 109 82 110.5 93C111.8 102 118.5 109.5 124 116"
        stroke="var(--bonsai-empty-bark-shadow)"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Tiny delicate exposed root tendrils dangling beneath the uncovered base */}
      <path
        d="M106 138C104.5 144 106 149 108.5 152"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M134 138C135.5 144 134 149 131.5 152"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M117 129.5C116.5 135 117.5 139.5 119 143"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M123.5 129.5C124.2 134.5 123.5 139 122 142"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.35"
        strokeLinecap="round"
      />

      {/* Bare bonsai branches — 0 leaves */}
      {/* Lower-left bare branch */}
      <path
        d="M101 89C91 87 82 84 72 78"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M84 84C79 79 76 74 75 68"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M78 81C72 82.5 67 82 62 79.5"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.45"
        strokeLinecap="round"
      />

      {/* Mid-right bare branch */}
      <path
        d="M119.5 72C131 70 144 66 156 59"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M140 66.5C145 61 148 56 150 49.5"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M148 63C154 64.5 160 64 166 61.5"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.45"
        strokeLinecap="round"
      />

      {/* Upper-left bare branch */}
      <path
        d="M111.5 55C102 52 93 47 85 40"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M97 48.5C95 43 94.5 38.5 96 33.5"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.45"
        strokeLinecap="round"
      />

      {/* Bare crown twigs (0 leaves) */}
      <path
        d="M116 37C119 31 124 27 130 25"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M114.5 38C111 32 108 28 103 25.5"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M122 30.5C124 26 124.5 22.5 123.5 19"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.35"
        strokeLinecap="round"
      />

      {/* Bark texture ticks */}
      <path
        d="M105.5 96C106.5 99 107.5 101 109 103"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M115 62C115 65 114.5 67 113.5 69"
        stroke="var(--bonsai-empty-ink)"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Cheeky subtle blush & breeze ticks showing it's caught without its pot */}
      <ellipse
        cx="111.5"
        cy="121.5"
        rx="4"
        ry="2.2"
        fill="var(--bonsai-empty-blush)"
      />
      <ellipse
        cx="128.5"
        cy="121.5"
        rx="4"
        ry="2.2"
        fill="var(--bonsai-empty-blush)"
      />

      {/* Faint dashed outline of the missing bonsai pot — completely empty & uncovered */}
      <path
        d="M78 119H162L155.5 151.5C154.7 155.3 151.4 158 147.5 158H92.5C88.6 158 85.3 155.3 84.5 151.5L78 119Z"
        stroke="var(--bonsai-empty-pot-dash)"
        strokeWidth="1.6"
        strokeDasharray="4.5 4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M74 119H166"
        stroke="var(--bonsai-empty-pot-dash)"
        strokeWidth="1.6"
        strokeDasharray="4.5 4.5"
        strokeLinecap="round"
      />

      {/* Little comic breeze / shiver curls beside the missing pot */}
      <path
        d="M62 128C59 131 59 135 62 138"
        stroke="var(--bonsai-empty-pot-dash)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M178 128C181 131 181 135 178 138"
        stroke="var(--bonsai-empty-pot-dash)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface EmptyBonsaiStateProps {
  title: string;
  /** Optional custom subtitle; defaults to `or use the "New" button.` */
  subtitle?: ReactNode;
  /** Props forwarded to the inline `"New"` button when using default subtitle. */
  newMenuProps?: Omit<NewActionMenuProps, "variant" | "align">;
  /** Optional extra footer actions (e.g. Review Due when flashcards are due). */
  footer?: ReactNode;
  testId?: string;
  className?: string;
}

export function EmptyBonsaiState({
  title,
  subtitle,
  newMenuProps,
  footer,
  testId,
  className,
}: EmptyBonsaiStateProps) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex flex-col items-center justify-center px-6 py-12 text-center",
        className,
      )}
    >
      <EmptyBonsaiIllustration />
      <h2 className="m-0 text-[19px] font-medium tracking-[-0.02em] text-foreground">
        {title}
      </h2>
      <p className="mt-1.5 mb-0 text-[13.5px] leading-[1.6] text-secondary">
        {subtitle ??
          (newMenuProps ? (
            <>
              or use the{" "}
              <NewActionMenu
                variant="inline"
                align="center"
                {...newMenuProps}
              />{" "}
              button.
            </>
          ) : (
            <>or use the &ldquo;New&rdquo; button.</>
          ))}
      </p>
      {footer ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{footer}</div> : null}
    </div>
  );
}
