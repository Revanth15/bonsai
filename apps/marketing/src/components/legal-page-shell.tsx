import Link from "next/link";
import type { ReactNode } from "react";
import { APP_URLS } from "@/lib/constants";

export type LegalSlug = "privacy" | "terms" | "refunds";

interface LegalPageShellProps {
  active: LegalSlug;
  eyebrow: string;
  title: string;
  lastUpdated: string;
  summaryPoints: ReadonlyArray<string>;
  children: ReactNode;
}

const NAV_ITEMS: ReadonlyArray<{ slug: LegalSlug; label: string }> = [
  { slug: "privacy", label: "Privacy" },
  { slug: "terms", label: "Terms" },
  { slug: "refunds", label: "Refunds" },
];

export function LegalPageShell({
  active,
  eyebrow,
  title,
  lastUpdated,
  summaryPoints,
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[840px] flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-foreground no-underline transition-opacity hover:opacity-80"
          >
            <img
              src="/icon-192.png"
              alt=""
              width={26}
              height={26}
              className="rounded-lg bg-[#f6f3ec] p-0.5 ring-1 ring-border"
            />
            <span className="editorial-sans text-[16px]">Bonsai</span>
          </Link>

          <nav
            aria-label="Legal documents"
            className="flex flex-wrap items-center gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const isCurrent = item.slug === active;
              return (
                <Link
                  key={item.slug}
                  href={`/${item.slug}`}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`inline-flex h-8 items-center rounded-full px-3 text-[12.5px] font-medium no-underline transition-colors ${
                    isCurrent
                      ? "border border-accent/35 bg-accent-soft font-semibold text-accent-text"
                      : "border border-transparent text-secondary hover:bg-surface-sub hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <a
              href={APP_URLS.app}
              className="ml-1 inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-[12.5px] font-semibold text-foreground no-underline transition-colors hover:bg-surface-sub"
            >
              Open App
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[840px] px-5 pt-10 pb-20 sm:pt-14">
        <article className="rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-11">
          <p className="m-0 font-mono text-[11.5px] font-semibold tracking-[0.12em] text-accent-text uppercase">
            {eyebrow}
          </p>
          <h1 className="editorial-sans mt-2 mb-0 text-[clamp(28px,4.5vw,38px)] leading-[1.1] text-foreground">
            {title}
          </h1>
          <p className="mt-2.5 mb-0 text-[13px] text-muted">
            Last updated: {lastUpdated} · Effective for mybonsai.space &amp;
            app.mybonsai.space
          </p>

          <div
            role="note"
            aria-label="Summary"
            className="mt-6 mb-8 rounded-xl border border-accent/30 bg-accent-soft px-5 py-4"
          >
            <div className="mb-2 font-mono text-[11px] font-semibold tracking-[0.1em] text-accent-text uppercase">
              At a glance
            </div>
            <ul className="m-0 flex list-disc flex-col gap-1.5 pl-4 text-[13.5px] leading-relaxed text-foreground">
              {summaryPoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-7 text-[14.5px] leading-[1.7] text-secondary [&_a]:text-accent-text [&_a]:underline [&_a]:decoration-accent/40 [&_a]:underline-offset-3 hover:[&_a]:decoration-accent [&_code]:rounded [&_code]:bg-surface-sub [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_code]:text-foreground [&_h2]:m-0 [&_h2]:mb-2.5 [&_h2]:font-display [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_ol]:m-0 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_p]:m-0 [&_p]:mb-3 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:m-0 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            {children}
          </div>
        </article>

        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 px-1 text-[12.5px] text-muted">
          <span>
            Bonsai ·{" "}
            <Link
              href="/"
              className="text-secondary no-underline hover:text-foreground hover:underline"
            >
              mybonsai.space
            </Link>
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/privacy"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Terms of Service
            </Link>
            <Link
              href="/refunds"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Refund Policy
            </Link>
            <a
              href={APP_URLS.support}
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              support@mybonsai.space
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}
