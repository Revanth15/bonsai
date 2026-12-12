import { cn } from "@/lib/utils";

export type DifficultyLevel = "easy" | "medium" | "hard";

const DIFFICULTY_META: Record<
  DifficultyLevel,
  {
    label: string;
    activePath: string;
    trackPath: string | null;
    activeFill: string;
    needleAngle: number;
  }
> = {
  easy: {
    label: "Easy",
    activePath:
      "M 5.90 30.50 Q 3.50 30.50 3.60 28.10 A 28.50 28.50 0 0 1 10.55 11.74 Q 12.20 10.00 13.87 11.73 L 18.18 16.19 Q 19.84 17.91 18.24 19.69 A 17.50 17.50 0 0 0 14.66 28.11 Q 14.50 30.50 12.10 30.50 Z",
    trackPath:
      "M 23.07 5.97 Q 22.25 3.72 24.54 2.99 A 28.50 28.50 0 0 1 60.40 28.10 Q 60.50 30.50 58.10 30.50 L 51.90 30.50 Q 49.50 30.50 49.34 28.11 A 17.50 17.50 0 0 0 28.32 13.39 Q 26.01 14.06 25.19 11.80 Z",
    activeFill: "#74C98A",
    needleAngle: -27.4,
  },
  medium: {
    label: "Medium",
    activePath:
      "M 5.90 30.50 Q 3.50 30.50 3.60 28.10 A 28.50 28.50 0 0 1 39.46 2.99 Q 41.75 3.72 40.93 5.97 L 38.81 11.80 Q 37.99 14.06 35.68 13.39 A 17.50 17.50 0 0 0 14.66 28.11 Q 14.50 30.50 12.10 30.50 Z",
    trackPath:
      "M 50.13 11.73 Q 51.80 10.00 53.45 11.74 A 28.50 28.50 0 0 1 60.40 28.10 Q 60.50 30.50 58.10 30.50 L 51.90 30.50 Q 49.50 30.50 49.34 28.11 A 17.50 17.50 0 0 0 45.76 19.69 Q 44.16 17.91 45.82 16.19 Z",
    activeFill: "#F7C600",
    needleAngle: 27.4,
  },
  hard: {
    label: "Hard",
    activePath:
      "M 5.90 30.50 Q 3.50 30.50 3.60 28.10 A 28.50 28.50 0 0 1 60.40 28.10 Q 60.50 30.50 58.10 30.50 L 51.90 30.50 Q 49.50 30.50 49.34 28.11 A 17.50 17.50 0 0 0 14.66 28.11 Q 14.50 30.50 12.10 30.50 Z",
    trackPath: null,
    activeFill: "#EF4E3F",
    needleAngle: 90,
  },
};

const NEEDLE_PATH =
  "M -5.62 -2.62 C -4.6 -9.0 -2.3 -19.5 -0.85 -30.5 Q 0 -31.7 0.85 -30.5 C 2.3 -19.5 4.6 -9.0 5.62 -2.62 A 6.2 6.2 0 1 1 -5.62 -2.62 Z M 2.9 0 A 2.9 2.9 0 1 0 -2.9 0 A 2.9 2.9 0 1 0 2.9 0 Z";

function normalizeDifficulty(value: string): DifficultyLevel | null {
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "easy" ||
    normalized === "medium" ||
    normalized === "hard"
  ) {
    return normalized;
  }
  return null;
}

export function DifficultyGauge({
  difficulty,
  size = "md",
  className,
}: {
  difficulty: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const level = normalizeDifficulty(difficulty);
  if (!level) return null;

  const meta = DIFFICULTY_META[level];
  const label = `Difficulty: ${meta.label}`;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-difficulty={level}
      className={cn("inline-flex shrink-0 items-center", className)}
    >
      <svg
        viewBox="0 0 64 42"
        fill="none"
        aria-hidden="true"
        className={cn(
          "block overflow-visible",
          size === "sm" ? "h-[13px] w-[20px]" : "h-[16px] w-[24px]",
        )}
      >
        <path d={meta.activePath} fill={meta.activeFill} />
        {meta.trackPath ? (
          <path d={meta.trackPath} className="fill-border-strong" />
        ) : null}
        <g transform={`translate(32 34.5) rotate(${meta.needleAngle})`}>
          <path d={NEEDLE_PATH} fill="#94979B" fillRule="evenodd" />
        </g>
      </svg>
    </span>
  );
}
