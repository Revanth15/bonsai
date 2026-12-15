import Link from "next/link";
import type { ReactNode } from "react";
import { APP_URLS } from "@/lib/constants";
import { ThemeToggle } from "@/components/motion-primitives";

interface ToolsShellProps {
  children: ReactNode;
  toolName?: string;
}

export function ToolsShell({ children, toolName }: ToolsShellProps) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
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
            <span className="text-border-strong">/</span>
            <Link
              href="/tools"
              className="text-[13.5px] font-medium text-secondary no-underline transition-colors hover:text-foreground"
            >
              Tools
            </Link>
            {toolName ? (
              <>
                <span className="text-border-strong">/</span>
                <span className="text-[13.5px] font-medium text-foreground">
                  {toolName}
                </span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/blog"
              className="hidden h-9 items-center rounded-lg px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
            >
              Blog
            </Link>
            <ThemeToggle />
            <a
              href={APP_URLS.app}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-surface px-3.5 text-[12.5px] font-medium text-foreground no-underline transition-colors hover:bg-surface-sub"
            >
              Open App
            </a>
            <a
              href={APP_URLS.signup}
              className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-[12.5px] font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
            >
              Start free
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 pt-8 pb-20 sm:px-6 lg:px-8">
        {children}

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-[12.5px] text-muted">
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
              href="/tools/exam-planner"
              className="text-secondary no-underline hover:text-foreground hover:underline"
            >
              Exam Planner
            </Link>
            <Link
              href="/tools/grade-calculator"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Grade Calculator
            </Link>
            <Link
              href="/tools/sprite-animator"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Sprite Animator
            </Link>
            <Link
              href="/tools/anki-viewer"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Anki Viewer
            </Link>
            <Link
              href="/blog"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              Blog
            </Link>
            <Link
              href="/vs-anki"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              vs Anki
            </Link>
            <Link
              href="/vs-quizlet"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              vs Quizlet
            </Link>
            <Link
              href="/mcp-study-guide"
              className="text-muted no-underline hover:text-foreground hover:underline"
            >
              MCP Guide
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
