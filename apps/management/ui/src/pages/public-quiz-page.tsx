import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, KeyRound, Lock, Moon, Sun } from "kubai-icons-react/line";
import { Toaster, toast } from "sonner";
import type {
  DocumentMetadata,
  QuestionConfidence,
  QuizAttemptDetail,
  QuizMode,
} from "../../../../../packages/contracts/src/index";
import { CloneToSpaceDialog } from "@/components/clone-to-space-dialog";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { NotFoundState } from "@/components/not-found-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QuizPlayer } from "@/components/quiz/quiz-player";
import { useTextSize } from "@/hooks/use-text-size";
import { useTheme } from "@/hooks/use-theme";
import {
  ApiClientError,
  cloneSharedDocument,
  documentKeys,
  getPublicQuizDocument,
  startQuizAttempt,
  submitQuizAttempt,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface PendingGuestAttemptPayload {
  sourceDocumentId: string;
  mode: QuizMode;
  answers: Record<string, unknown>;
  confidence?: Record<string, QuestionConfidence>;
  durationSec?: number;
  missedCount: number;
  passcode?: string;
  savedAt: number;
}

const PENDING_GUEST_ATTEMPT_PREFIX = "bonsai-pending-guest-attempt:";

function writePendingGuestAttempt(
  documentId: string,
  payload: PendingGuestAttemptPayload,
) {
  try {
    window.localStorage.setItem(
      `${PENDING_GUEST_ATTEMPT_PREFIX}${documentId}`,
      JSON.stringify(payload),
    );
  } catch {
    // ignore storage quota errors
  }
}

function readPendingGuestAttempt(
  documentId: string,
): PendingGuestAttemptPayload | null {
  try {
    const raw = window.localStorage.getItem(
      `${PENDING_GUEST_ATTEMPT_PREFIX}${documentId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingGuestAttemptPayload;
    if (
      parsed &&
      parsed.sourceDocumentId === documentId &&
      typeof parsed.answers === "object" &&
      parsed.answers !== null
    ) {
      return parsed;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

function clearPendingGuestAttempt(documentId: string) {
  try {
    window.localStorage.removeItem(
      `${PENDING_GUEST_ATTEMPT_PREFIX}${documentId}`,
    );
    window.sessionStorage.removeItem(`hd-public-attempt:${documentId}`);
  } catch {
    // ignore storage errors
  }
}

interface PublicQuizPageProps {
  documentId: string;
  authenticated: boolean;
}

export function PublicQuizPage({
  documentId,
  authenticated,
}: PublicQuizPageProps) {
  const { theme, toggleTheme } = useTheme();
  useTextSize({ authenticated, enableShortcuts: true });
  const [passcodeDraft, setPasscodeDraft] = useState("");
  const [submittedPasscode, setSubmittedPasscode] = useState<
    string | undefined
  >(undefined);
  const [cloneOpen, setCloneOpen] = useState(false);
  const importStartedRef = useRef(false);

  const publicQuizQuery = useQuery({
    queryKey: [...documentKeys.publicQuiz(documentId), submittedPasscode ?? ""],
    queryFn: ({ signal }) =>
      getPublicQuizDocument(documentId, signal, submittedPasscode),
  });

  const data = publicQuizQuery.data;
  const err = publicQuizQuery.error;
  const needsPasscode =
    err instanceof ApiClientError &&
    (err.code === "PASSCODE_REQUIRED" || err.code === "INVALID_PASSCODE");
  const isWrongPasscode =
    err instanceof ApiClientError && err.code === "INVALID_PASSCODE";
  const gatedTitle =
    err instanceof ApiClientError &&
    typeof err.details?.documentTitle === "string"
      ? err.details.documentTitle
      : "Protected Quiz";

  useEffect(() => {
    document.title = data?.document.title
      ? `${data.document.title} · Bonsai`
      : "Shared Quiz · Bonsai";
  }, [data?.document.title]);

  useEffect(() => {
    if (!authenticated || !data) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("importAttempt") === "1" && !importStartedRef.current) {
      importStartedRef.current = true;
      params.delete("importAttempt");
      const nextQs = params.toString();
      const cleanUrl = nextQs
        ? `${window.location.pathname}?${nextQs}`
        : window.location.pathname;
      window.history.replaceState(null, "", cleanUrl);

      const pending = readPendingGuestAttempt(documentId);
      if (!pending) {
        setCloneOpen(true);
        return;
      }

      const toastId = toast.loading(
        "Saving your quiz & missed questions to your Mistake Bank…",
      );
      void (async () => {
        try {
          const cloned = await cloneSharedDocument({
            sourceDocumentId: documentId,
            passcode: pending.passcode ?? submittedPasscode,
          });
          const started = await startQuizAttempt({
            documentId: cloned.document.id,
            mode: pending.mode,
          });
          await submitQuizAttempt({
            attemptId: started.id,
            version: started.version,
            answers: pending.answers,
            confidence: pending.confidence,
            durationSec: pending.durationSec,
          });
          clearPendingGuestAttempt(documentId);
          toast.success(
            pending.missedCount > 0
              ? `Saved! Your ${pending.missedCount} missed ${pending.missedCount === 1 ? "question is" : "questions are"} now in your Mistake Bank.`
              : "Saved! Your quiz and attempt are now in your library.",
            { id: toastId },
          );
          window.location.assign(
            pending.missedCount > 0
              ? "/study"
              : `/documents/${encodeURIComponent(cloned.document.id)}`,
          );
        } catch (importErr) {
          toast.error(
            importErr instanceof Error
              ? importErr.message
              : "Could not import your guest attempt. You can still clone the quiz.",
            { id: toastId },
          );
          setCloneOpen(true);
        }
      })();
      return;
    }

    if (params.get("clone") === "1") {
      setCloneOpen(true);
      params.delete("clone");
      const nextQs = params.toString();
      const cleanUrl = nextQs
        ? `${window.location.pathname}?${nextQs}`
        : window.location.pathname;
      window.history.replaceState(null, "", cleanUrl);
    }
  }, [authenticated, data, documentId, submittedPasscode]);

  const handleSaveGuestAttempt = useCallback(
    (attempt: QuizAttemptDetail) => {
      const missedCount = attempt.items.filter(
        (i) => i.isCorrect === false,
      ).length;
      writePendingGuestAttempt(documentId, {
        sourceDocumentId: documentId,
        mode: attempt.mode,
        answers: attempt.answers,
        confidence: attempt.confidence,
        durationSec: attempt.durationSec ?? undefined,
        missedCount,
        passcode: submittedPasscode,
        savedAt: Date.now(),
      });
      const target = `/q/${encodeURIComponent(documentId)}?importAttempt=1`;
      window.location.assign(`/signup?next=${encodeURIComponent(target)}`);
    },
    [documentId, submittedPasscode],
  );

  const handleCloneClick = () => {
    if (!authenticated) {
      const target = `/q/${encodeURIComponent(documentId)}?clone=1`;
      window.location.assign(`/login?next=${encodeURIComponent(target)}`);
      return;
    }
    setCloneOpen(true);
  };

  const handleCloned = (cloned: DocumentMetadata) => {
    window.location.assign(`/documents/${encodeURIComponent(cloned.id)}`);
  };

  const handleUnlockSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = passcodeDraft.trim();
    if (!trimmed) return;
    setSubmittedPasscode(trimmed);
  };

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
            aria-label="Bonsai home"
            className="flex shrink-0 items-center gap-2 text-[14.5px] font-semibold tracking-[-0.3px] text-foreground no-underline"
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/95 p-0.5 ring-1 ring-black/10">
              <BonsaiMark className="h-5 w-5" />
            </span>
            <span className="font-wordmark hidden text-[15.5px] sm:inline">Bonsai</span>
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
              <Moon className="h-4 w-4" trigger="parent" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" trigger="parent" aria-hidden="true" />
            )}
          </Button>
          {data ? (
            <Button
              type="button"
              variant="primary"
              data-testid="clone-to-space-button"
              onClick={handleCloneClick}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clone to my Space</span>
            </Button>
          ) : null}
          {authenticated ? (
            <a
              href={`/documents/${encodeURIComponent(documentId)}`}
              className={cn(
                buttonVariants({ variant: "default" }),
                "hidden no-underline sm:inline-flex",
              )}
            >
              Open in Library
            </a>
          ) : (
            <a
              href={`/login?next=${encodeURIComponent(window.location.pathname)}`}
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
        ) : needsPasscode ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-6">
            <form
              id="public-quiz-passcode-form"
              onSubmit={handleUnlockSubmit}
              className="w-full max-w-[380px] rounded-xl border border-border bg-surface p-6"
            >
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary-text">
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                <span>Passcode protected</span>
              </div>
              <h1 className="m-0 text-[18px] font-semibold text-foreground">
                {gatedTitle}
              </h1>
              <p className="mt-1.5 mb-4 text-[12.5px] leading-[1.5] text-secondary">
                Enter the passcode shared with you to unlock and take this quiz.
              </p>
              {isWrongPasscode ? (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-destructive-border bg-destructive-bg px-3 py-2 text-[12px] text-destructive"
                >
                  Incorrect passcode. Please try again.
                </div>
              ) : null}
              <label className="mb-3 block text-[12px] font-medium text-secondary">
                Passcode
                <Input
                  id="public-quiz-passcode-input"
                  type="password"
                  value={passcodeDraft}
                  onChange={(e) => setPasscodeDraft(e.target.value)}
                  placeholder="Enter passcode"
                  autoFocus
                  required
                  className="mt-1.5"
                />
              </label>
              <Button
                id="public-quiz-unlock-submit"
                type="submit"
                variant="primary"
                disabled={!passcodeDraft.trim() || publicQuizQuery.isFetching}
                className="w-full justify-center"
              >
                Unlock quiz
              </Button>
            </form>
          </div>
        ) : publicQuizQuery.error || !data ? (
          <NotFoundState
            code={
              err instanceof ApiClientError && err.status === 410
                ? "410"
                : "404"
            }
            heading={
              err instanceof ApiClientError && err.status === 410
                ? "This quiz link has expired"
                : "This isn’t the quiz you’re looking for"
            }
            description={
              err instanceof ApiClientError && err.status === 410
                ? "The owner set an expiration date on this shared quiz link. Ask them for a new link, or open it in your Library if you own it."
                : "This quiz either doesn’t exist, was deleted, or is private to another workspace. If you’re the owner or have access, sign in to open it in your Library."
            }
            primaryAction={{
              label: authenticated ? "Open in Library" : "Sign in to open",
              href: `/documents/${encodeURIComponent(documentId)}`,
              icon: <Lock className="h-3.5 w-3.5" aria-hidden="true" />,
            }}
            secondaryAction={{
              label: "Go to Home",
              href: "/",
            }}
          />
        ) : (
          <QuizPlayer
            document={data.document}
            publicQuiz={data}
            publicPasscode={submittedPasscode}
            authenticated={authenticated}
            onSaveGuestAttempt={handleSaveGuestAttempt}
          />
        )}
      </main>

      {data && authenticated ? (
        <CloneToSpaceDialog
          open={cloneOpen}
          sourceDocumentId={data.document.id}
          sourceTitle={data.document.title}
          sourceKind="quiz"
          passcode={submittedPasscode}
          onOpenChange={setCloneOpen}
          onCloned={handleCloned}
        />
      ) : null}
    </div>
  );
}
