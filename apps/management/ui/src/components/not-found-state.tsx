import type { ReactNode } from "react";
import { Clock, Lock } from "kubai-icons-react/line";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface NotFoundStateProps {
  code?: "404" | "410";
  badge?: string;
  heading?: string;
  description?: string;
  footnote?: string;
  primaryAction?:
    | { label: string; href: string; icon?: ReactNode }
    | { label: string; onClick: () => void; icon?: ReactNode };
  secondaryAction?:
    { label: string; href: string } | { label: string; onClick: () => void };
}

export function NotFoundState({
  code = "404",
  badge,
  heading,
  description,
  footnote,
  primaryAction,
  secondaryAction,
}: NotFoundStateProps) {
  const isExpired = code === "410";
  const leftDigit = code[0] ?? "4";
  const rightDigit = code[2] ?? "4";

  const resolvedBadge =
    badge ?? (isExpired ? "410 · Link expired" : "404 · Not found or private");
  const resolvedHeading =
    heading ??
    (isExpired
      ? "This share link has expired"
      : "This isn’t the page you’re looking for");
  const resolvedDescription =
    description ??
    (isExpired
      ? "The owner set an expiration date on this link. Ask them for a fresh link, or open it from your Library if you own it."
      : "This item either doesn’t exist, was deleted, or is private to another workspace. If you have access, sign in or switch to the right workspace.");
  const resolvedFootnote =
    footnote ??
    "Private documents and quizzes stay hidden unless you have access. Owners can enable an Unlisted link in Share settings to share publicly.";

  return (
    <div className="auth-canvas flex flex-1 flex-col items-center justify-center overflow-y-auto rounded-xl border border-border px-5 py-10 text-center">
      <div className="w-full max-w-[540px]">
        <svg
          className="mx-auto mb-2 block h-auto w-full max-w-[460px] text-foreground"
          viewBox="0 0 560 220"
          role="img"
          aria-label={`${code} illustration`}
        >
          <defs>
            <radialGradient id="nfPortalGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2ea06a" stopOpacity="0.32" />
              <stop offset="55%" stopColor="#2ea06a" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#2ea06a" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="nfDigitGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.95" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.34" />
            </linearGradient>
            <linearGradient
              id="nfHorizonFade"
              gradientUnits="userSpaceOnUse"
              x1="24"
              y1="184"
              x2="536"
              y2="184"
            >
              <stop offset="0%" stopColor="#2ea06a" stopOpacity="0" />
              <stop offset="25%" stopColor="#2ea06a" stopOpacity="0.28" />
              <stop offset="50%" stopColor="#4cc38a" stopOpacity="0.55" />
              <stop offset="75%" stopColor="#2ea06a" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#2ea06a" stopOpacity="0" />
            </linearGradient>
          </defs>

          <circle
            cx="280"
            cy="196"
            r="142"
            fill="none"
            className="stroke-border"
            strokeWidth="1"
          />
          <circle
            cx="280"
            cy="196"
            r="198"
            fill="none"
            className="stroke-border"
            strokeWidth="1"
            strokeDasharray="3 6"
          />
          <circle
            cx="280"
            cy="196"
            r="254"
            fill="none"
            className="stroke-border"
            strokeOpacity="0.55"
            strokeWidth="1"
          />

          <g className="fill-primary-text">
            <circle cx="72" cy="52" r="1.5" opacity="0.5" />
            <circle cx="118" cy="34" r="1.1" opacity="0.35" />
            <circle cx="192" cy="44" r="1.6" opacity="0.45" />
            <circle cx="372" cy="38" r="1.4" opacity="0.45" />
            <circle cx="446" cy="56" r="1.7" opacity="0.55" />
            <circle cx="494" cy="96" r="1.2" opacity="0.35" />
            <circle cx="84" cy="134" r="1.2" opacity="0.35" />
            <circle cx="470" cy="146" r="1.4" opacity="0.4" />
          </g>

          <circle cx="280" cy="112" r="96" fill="url(#nfPortalGlow)" />

          <path
            d="M36 184 Q158 158 280 176 T524 184"
            fill="none"
            className="stroke-border"
            strokeWidth="1.2"
          />
          <line
            x1="24"
            y1="184"
            x2="536"
            y2="184"
            stroke="url(#nfHorizonFade)"
            strokeWidth="1.5"
          />

          <text
            x="150"
            y="148"
            textAnchor="middle"
            fill="url(#nfDigitGrad)"
            className="text-[104px] font-bold tracking-[-0.05em]"
          >
            {leftDigit}
          </text>
          <text
            x="410"
            y="148"
            textAnchor="middle"
            fill="url(#nfDigitGrad)"
            className="text-[104px] font-bold tracking-[-0.05em]"
          >
            {rightDigit}
          </text>

          <circle
            cx="280"
            cy="112"
            r="52"
            fill="none"
            className="stroke-border-strong"
            strokeWidth="1.2"
          />
          <circle
            cx="280"
            cy="112"
            r="42"
            className="fill-surface stroke-primary-border"
            strokeWidth="1.5"
          />
          <ellipse
            cx="280"
            cy="176"
            rx="34"
            ry="5"
            fill="#2ea06a"
            opacity="0.2"
          />

          {isExpired ? (
            <>
              <circle
                cx="280"
                cy="112"
                r="18"
                fill="none"
                className="stroke-primary-text"
                strokeWidth="2.4"
              />
              <path
                d="M280 102v11l7 4"
                fill="none"
                className="stroke-primary-text"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            <>
              <rect
                x="266"
                y="110"
                width="28"
                height="22"
                rx="6"
                fill="none"
                className="stroke-primary-text"
                strokeWidth="2.4"
              />
              <path
                d="M272 110v-6a8 8 0 0 1 16 0v6"
                fill="none"
                className="stroke-primary-text"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="280" cy="121" r="2.4" className="fill-primary-text" />
            </>
          )}

          <g>
            <rect
              x="334"
              y="54"
              width="38"
              height="20"
              rx="10"
              className="fill-surface stroke-primary-border"
              strokeWidth="1"
            />
            <text
              x="353"
              y="67.5"
              textAnchor="middle"
              className="fill-primary-text font-mono text-[10px] font-bold"
            >
              &lt;/&gt;
            </text>
          </g>
        </svg>

        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-3 py-1 font-mono text-[11px] font-semibold text-primary-text">
          {isExpired ? (
            <Clock className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Lock className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{resolvedBadge}</span>
        </div>

        <h1 className="m-0 text-[22px] leading-tight font-semibold tracking-[-0.03em] text-foreground sm:text-[26px]">
          {resolvedHeading}
        </h1>
        <p className="mx-auto mt-2.5 mb-6 max-w-[440px] text-[13.5px] leading-[1.6] text-secondary">
          {resolvedDescription}
        </p>

        <div className="mb-6 flex flex-wrap items-center justify-center gap-2.5">
          {primaryAction ? (
            "href" in primaryAction ? (
              <a
                href={primaryAction.href}
                className={cn(
                  buttonVariants({ variant: "primary" }),
                  "h-9.5 px-4 no-underline",
                )}
              >
                {primaryAction.icon}
                <span>{primaryAction.label}</span>
              </a>
            ) : (
              <Button
                type="button"
                variant="primary"
                className="h-9.5 px-4"
                onClick={primaryAction.onClick}
              >
                {primaryAction.icon}
                <span>{primaryAction.label}</span>
              </Button>
            )
          ) : null}

          {secondaryAction ? (
            "href" in secondaryAction ? (
              <a
                href={secondaryAction.href}
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "h-9.5 px-4 no-underline",
                )}
              >
                {secondaryAction.label}
              </a>
            ) : (
              <Button
                type="button"
                variant="default"
                className="h-9.5 px-4"
                onClick={secondaryAction.onClick}
              >
                {secondaryAction.label}
              </Button>
            )
          ) : null}
        </div>

        <p className="mx-auto m-0 max-w-[440px] border-t border-border pt-4 text-[11.5px] leading-[1.6] text-muted-foreground">
          {resolvedFootnote}
        </p>
      </div>
    </div>
  );
}
