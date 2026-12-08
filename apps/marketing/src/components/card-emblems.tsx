"use client";

/**
 * Custom Japanese editorial ink & botanical SVG emblems for the 4 core feature cards.
 * Styled to harmonize with the watercolor bonsai artwork (moss green, sumi ink, vermilion seal).
 * Easily swappable for Gemini-generated raster illustrations once image quota resets.
 */

export function QuizEmblem() {
  return (
    <svg
      width="52"
      height="52"
      viewBox="0 0 52 52"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="48"
        height="48"
        rx="14"
        fill="var(--surface-sub)"
        stroke="var(--line)"
      />
      {/* Washi exam scroll */}
      <rect
        x="12"
        y="13"
        width="22"
        height="26"
        rx="3.5"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Ruled equation lines */}
      <path
        d="M17 20h10M17 25.5h12M17 31h7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* Vermilion hanko check seal */}
      <rect
        x="27"
        y="27"
        width="13"
        height="13"
        rx="3"
        fill="var(--hanko)"
        fillOpacity="0.14"
        stroke="var(--hanko)"
        strokeWidth="1.4"
      />
      <path
        d="M30.5 33.8l2.1 2.1 4.2-4.6"
        stroke="var(--hanko)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Pine sprig accent */}
      <path
        d="M36 14.5c2.2-.3 4.2-1.8 4.8-3.8-2.1.2-4.2 1.5-4.8 3.8Z"
        fill="var(--accent)"
        fillOpacity="0.35"
        stroke="var(--accent)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlashcardsEmblem() {
  return (
    <svg
      width="52"
      height="52"
      viewBox="0 0 52 52"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="48"
        height="48"
        rx="14"
        fill="var(--surface-sub)"
        stroke="var(--line)"
      />
      {/* Back fanned card */}
      <rect
        x="16"
        y="12"
        width="21"
        height="25"
        rx="3.5"
        transform="rotate(8 26.5 24.5)"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="1.3"
      />
      {/* Front washi card */}
      <rect
        x="12.5"
        y="15"
        width="22"
        height="24"
        rx="3.5"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Sprouting bonsai leaf */}
      <path
        d="M23.5 31v-7M23.5 24c0-2.6 2-4.5 5-4.8-.4 2.8-2.3 4.8-5 4.8ZM23.5 26.2c0-2.2-1.7-3.8-4.2-4 .3 2.4 1.9 4 4.2 4Z"
        fill="var(--accent)"
        fillOpacity="0.25"
        stroke="var(--accent)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StudyDriveEmblem() {
  return (
    <svg
      width="52"
      height="52"
      viewBox="0 0 52 52"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="48"
        height="48"
        rx="14"
        fill="var(--surface-sub)"
        stroke="var(--line)"
      />
      {/* Shoji-style split window frame */}
      <rect
        x="11"
        y="13.5"
        width="30"
        height="25"
        rx="4"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M25 14v24"
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.65"
      />
      {/* Highlighted PDF bar on left pane */}
      <rect
        x="14.5"
        y="19"
        width="7.5"
        height="3.2"
        rx="1.2"
        fill="var(--accent)"
        fillOpacity="0.32"
      />
      <path
        d="M14.5 25.5h7M14.5 29.5h5.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Notes & rubric ticks on right pane */}
      <circle cx="29.5" cy="20.5" r="1.4" fill="var(--accent)" />
      <path
        d="M32.5 20.5h5M29 25.5h8.5M29 29.5h6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

export function ShareCloneEmblem() {
  return (
    <svg
      width="52"
      height="52"
      viewBox="0 0 52 52"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="48"
        height="48"
        rx="14"
        fill="var(--surface-sub)"
        stroke="var(--line)"
      />
      {/* Interlocking mizuhiki / link knot */}
      <path
        d="M22.5 29.5l7-7"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect
        x="12.5"
        y="22.5"
        width="14.5"
        height="11"
        rx="5.5"
        transform="rotate(-38 19.75 28)"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="25"
        y="18.5"
        width="14.5"
        height="11"
        rx="5.5"
        transform="rotate(-38 32.25 24)"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="1.5"
      />
      {/* Tiny vermilion wax dot */}
      <circle cx="36.5" cy="35.5" r="2.6" fill="var(--hanko)" opacity="0.85" />
    </svg>
  );
}
