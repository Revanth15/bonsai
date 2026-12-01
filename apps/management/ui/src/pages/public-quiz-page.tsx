import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Moon, Sun } from "lucide-react";
import { Toaster } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { QuizPlayer } from "@/components/quiz/quiz-player";
import { useTheme } from "@/hooks/use-theme";
import { documentKeys, getPublicQuizDocument } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PublicQuizPageProps {
  documentId: string;
  authenticated: boolean;
}

export function PublicQuizPage({
  documentId,
  authenticated,
}: PublicQuizPageProps) {
  const { theme, toggleTheme } = useTheme();
  const publicQuizQuery = useQuery({
    queryKey: documentKeys.publicQuiz(documentId),
    queryFn: ({ signal }) => getPublicQuizDocument(documentId, signal),
  });

  const data = publicQuizQuery.data;

  useEffect(() => {
    document.title = data?.document.title
      ? `${data.document.title} · HTML Daemon`
      : "Shared Quiz · HTML Daemon";
  }, [data?.document.title]);

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-frame">
      <Toaster
        position="top-center"
        theme={theme}
        offset={14}
        toastOptions={{
          classNames: {
            toast: "hd-sonner-toast",
            success: "hd-sonner-success",
            error: "hd-sonner-error",
          },
        }}
      />

      <header className="flex h-[50px] shrink-0 items-center justify-between gap-2 bg-frame px-3 sm:px-4 print:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <a
            href="/"
            aria-label="HTML Daemon home"
            className="flex shrink-0 items-center gap-2 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline"
          >
            <span className="shrink-0 rounded-md bg-primary px-1.5 py-1 font-mono text-[12px] leading-none font-semibold text-white">
              &lt;/&gt;
            </span>
            <span className="hidden sm:inline">HTML Daemon</span>
          </a>
          {data?.document.title ? (
            <>
              <span
                aria-hidden="true"
                className="shrink-0 text-[15px] text-border-hover select-none"
              >
                /
              </span>
              <span className="truncate text-[13.5px] font-medium text-foreground">
                {data.document.title}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          {authenticated ? (
            <a
              href={`/documents/${encodeURIComponent(documentId)}`}
              className={cn(
                buttonVariants({ variant: "default" }),
                "no-underline",
              )}
            >
              Open in Library
            </a>
          ) : (
            <a
              href="/login"
              className={cn(
                buttonVariants({ variant: "default" }),
                "no-underline",
              )}
            >
              Sign in
            </a>
          )}
        </div>
      </header>

      <main className="flex min-h-0 flex-1 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:pb-2.5 print:block print:h-auto print:overflow-visible print:p-0">
        {publicQuizQuery.isPending ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-8 text-[13px] text-muted-foreground">
            Loading quiz…
          </div>
        ) : publicQuizQuery.error || !data ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background p-8 text-center">
            <h1 className="m-0 text-[17px] font-semibold text-foreground">
              Quiz not available
            </h1>
            <p className="m-0 max-w-md text-[13px] text-secondary">
              {publicQuizQuery.error instanceof Error
                ? publicQuizQuery.error.message
                : "This quiz link is private, expired, or does not exist."}
            </p>
            <a
              href="/"
              className={cn(
                buttonVariants({ variant: "default" }),
                "mt-1 no-underline",
              )}
            >
              Go to HTML Daemon
            </a>
          </div>
        ) : (
          <QuizPlayer document={data.document} publicQuiz={data} />
        )}
      </main>
    </div>
  );
}
