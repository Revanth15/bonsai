import Link from "next/link";
import type { ReactNode } from "react";
import { APP_URLS } from "@/lib/constants";

export type GuideSlug =
  | "vs-anki"
  | "vs-quizlet"
  | "mcp-study-guide"
  | "quizlet-alternative-no-subscription"
  | "byo-ai-study-app"
  | "private-study-workspace";

interface GuidePageShellProps {
  active: GuideSlug;
  eyebrow: string;
  title: string;
  subtitle: string;
  tldrPoints: ReadonlyArray<string>;
  ctaHeading: string;
  ctaBody: string;
  children: ReactNode;
}

const NAV_ITEMS: ReadonlyArray<{ slug: GuideSlug; label: string }> = [
  { slug: "vs-anki", label: "vs Anki" },
  { slug: "vs-quizlet", label: "vs Quizlet" },
  { slug: "mcp-study-guide", label: "MCP Guide" },
];

export function GuidePageShell({
  active,
  eyebrow,
  title,
  subtitle,
  tldrPoints,
  ctaHeading,
  ctaBody,
  children,
}: GuidePageShellProps) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[860px] flex-wrap items-center justify-between gap-3 px-5 py-3">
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
            aria-label="Study guides and comparisons"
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
              href={APP_URLS.signup}
              className="ml-1 inline-flex h-8 items-center rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
            >
              Start free
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[860px] px-5 pt-10 pb-20 sm:pt-14">
        <article className="rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-11">
          <p className="m-0 font-mono text-[11.5px] font-semibold tracking-[0.12em] text-accent-text uppercase">
            {eyebrow}
          </p>
          <h1 className="editorial-sans mt-2 mb-0 text-[clamp(28px,4.6vw,40px)] leading-[1.08] text-foreground">
            {title}
          </h1>
          <p className="mt-3 mb-0 text-[15.5px] leading-relaxed text-secondary">
            {subtitle}
          </p>

          <div
            role="note"
            aria-label="TL;DR"
            className="mt-6 mb-8 rounded-xl border border-accent/30 bg-accent-soft px-5 py-4"
          >
            <div className="mb-2 font-mono text-[11px] font-semibold tracking-[0.1em] text-accent-text uppercase">
              TL;DR
            </div>
            <ul className="m-0 flex list-disc flex-col gap-1.5 pl-4 text-[13.5px] leading-relaxed text-foreground">
              {tldrPoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-8 text-[15px] leading-[1.72] text-secondary [&_a]:text-accent-text [&_a]:underline [&_a]:decoration-accent/40 [&_a]:underline-offset-3 hover:[&_a]:decoration-accent [&_code]:rounded [&_code]:bg-surface-sub [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em] [&_code]:text-foreground [&_h2]:m-0 [&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-[20px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h3]:m-0 [&_h3]:mb-2 [&_h3]:text-[15.5px] [&_h3]:font-semibold [&_h3]:text-foreground [&_ol]:m-0 [&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_p]:m-0 [&_p]:mb-3.5 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:m-0 [&_ul]:mb-3.5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            {children}
          </div>

          <div className="mt-10 rounded-xl border border-accent/30 bg-surface-sub p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div>
              <h2 className="editorial-sans m-0 text-[20px] text-foreground">
                {ctaHeading}
              </h2>
              <p className="mt-1.5 mb-0 text-[14px] leading-relaxed text-secondary">
                {ctaBody}
              </p>
            </div>
            <a
              href={APP_URLS.signup}
              className="mt-4 inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-accent px-5 text-[14px] font-semibold text-white no-underline transition-colors hover:bg-accent-hover sm:mt-0"
            >
              Start studying free
            </a>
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
              href="/vs-anki"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Bonsai vs Anki
            </Link>
            <Link
              href="/vs-quizlet"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Bonsai vs Quizlet
            </Link>
            <Link
              href="/mcp-study-guide"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              MCP Study Guide
            </Link>
            <Link
              href="/quizlet-alternative-no-subscription"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              No-Subscription Quizlet Alternative
            </Link>
            <Link
              href="/byo-ai-study-app"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              BYO-AI Study App
            </Link>
            <Link
              href="/private-study-workspace"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Private Study Workspace
            </Link>
            <Link
              href="/privacy"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Terms
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
