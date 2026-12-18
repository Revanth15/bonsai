import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  Moon,
  Sun,
} from "kubai-icons-react/line";
import { Toaster, toast } from "sonner";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { CloneToSpaceDialog } from "@/components/clone-to-space-dialog";
import {
  DeckPlayer,
  type PublicDeckSessionSummary,
} from "@/components/deck/deck-player";
import { NotFoundState } from "@/components/not-found-state";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  ApiClientError,
  cloneSharedDocument,
  documentKeys,
  getPublicSharedDocument,
  reviewFlashcard,
} from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";
import { PublicQuizPage } from "@/pages/public-quiz-page";

interface PendingGuestDeckSession {
  sourceDocumentId: string;
  missedCardIds: string[];
  passcode?: string;
  savedAt: number;
}

const PENDING_GUEST_DECK_PREFIX = "bonsai-pending-guest-deck:";

function writePendingGuestDeckSession(
  documentId: string,
  payload: PendingGuestDeckSession,
) {
  try {
    window.localStorage.setItem(
      `${PENDING_GUEST_DECK_PREFIX}${documentId}`,
      JSON.stringify(payload),
    );
  } catch {
    // ignore storage errors
  }
}

function readPendingGuestDeckSession(
  documentId: string,
): PendingGuestDeckSession | null {
  try {
    const raw = window.localStorage.getItem(
      `${PENDING_GUEST_DECK_PREFIX}${documentId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingGuestDeckSession;
    if (
      parsed &&
      parsed.sourceDocumentId === documentId &&
      Array.isArray(parsed.missedCardIds)
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function clearPendingGuestDeckSession(documentId: string) {
  try {
    window.localStorage.removeItem(`${PENDING_GUEST_DECK_PREFIX}${documentId}`);
  } catch {
    // ignore
  }
}

interface SharedDocumentPageProps {
  documentId: string;
  authenticated: boolean;
}

function buildLoginNextUrl(targetPath: string): string {
  return `/login?next=${encodeURIComponent(targetPath)}`;
}

export function SharedDocumentPage({
  documentId,
  authenticated,
}: SharedDocumentPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [passcodeDraft, setPasscodeDraft] = useState("");
  const [submittedPasscode, setSubmittedPasscode] = useState<
    string | undefined
  >(undefined);
  const [cloneOpen, setCloneOpen] = useState(false);
  const deckImportStartedRef = useRef(false);

  const sharedQuery = useQuery({
    queryKey: [
      ...documentKeys.publicDocument(documentId),
      submittedPasscode ?? "",
    ],
    queryFn: ({ signal }) =>
      getPublicSharedDocument(documentId, signal, submittedPasscode),
  });

  const data = sharedQuery.data;
  const err = sharedQuery.error;
  const needsPasscode =
    err instanceof ApiClientError &&
    (err.code === "PASSCODE_REQUIRED" || err.code === "INVALID_PASSCODE");
  const isWrongPasscode =
    err instanceof ApiClientError && err.code === "INVALID_PASSCODE";
  const gatedTitle =
    err instanceof ApiClientError &&
    typeof err.details?.documentTitle === "string"
      ? err.details.documentTitle
      : "Protected Document";

  useEffect(() => {
    document.title = data?.document.title
      ? `${data.document.title} · Bonsai`
      : "Shared Document · Bonsai";
  }, [data?.document.title]);

  // Auto-import guest deck session or auto-open clone modal if returning from sign-in
  useEffect(() => {
    if (!authenticated || !data || data.document.kind === "quiz") return;
    const params = new URLSearchParams(window.location.search);

    if (
      params.get("importDeckSession") === "1" &&
      data.document.kind === "deck" &&
      !deckImportStartedRef.current
    ) {
      deckImportStartedRef.current = true;
      params.delete("importDeckSession");
      const nextQs = params.toString();
      const cleanUrl = nextQs
        ? `${window.location.pathname}?${nextQs}`
        : window.location.pathname;
      window.history.replaceState(null, "", cleanUrl);

      const pending = readPendingGuestDeckSession(documentId);
      const toastId = toast.loading(
        "Saving flashcard deck & tracking your mistakes in Bonsai…",
      );
      void (async () => {
        try {
          const cloned = await cloneSharedDocument({
            sourceDocumentId: documentId,
            passcode: pending?.passcode ?? submittedPasscode,
          });
          const missedIds = pending?.missedCardIds ?? [];
          for (const cardId of missedIds.slice(0, 50)) {
            await reviewFlashcard(cloned.document.id, {
              cardId,
              rating: "again",
              missReasons: ["forgot"],
            }).catch(() => undefined);
          }
          clearPendingGuestDeckSession(documentId);
          toast.success(
            missedIds.length > 0
              ? `Saved! ${missedIds.length} missed ${missedIds.length === 1 ? "card is" : "cards are"} now tracked in Bonsai.`
              : "Saved! Your flashcard deck is ready in Bonsai.",
            { id: toastId },
          );
          window.location.assign(
            `/documents/${encodeURIComponent(cloned.document.id)}`,
          );
        } catch (importErr) {
          toast.error(
            importErr instanceof Error
              ? importErr.message
              : "Could not save deck automatically. You can clone it below.",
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

  // If this shared document is a quiz, delegate directly to the full PublicQuizPage.
  if (data?.document.kind === "quiz") {
    return (
      <PublicQuizPage
        documentId={documentId}
        authenticated={authenticated}
      />
    );
  }

  const handleUnlockSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = passcodeDraft.trim();
    if (!trimmed) return;
    setSubmittedPasscode(trimmed);
  };

  const handleCloneClick = () => {
    if (!authenticated) {
      window.location.assign(
        buildLoginNextUrl(`/s/${encodeURIComponent(documentId)}?clone=1`),
      );
      return;
    }
    setCloneOpen(true);
  };

  const handleCloned = async (cloned: DocumentMetadata) => {
    if (cloned.kind === "deck") {
      const pending = readPendingGuestDeckSession(documentId);
      if (pending && pending.missedCardIds.length > 0) {
        for (const cardId of pending.missedCardIds.slice(0, 50)) {
          await reviewFlashcard(cloned.id, {
            cardId,
            rating: "again",
            missReasons: ["forgot"],
          }).catch(() => undefined);
        }
        clearPendingGuestDeckSession(documentId);
      }
    }
    window.location.assign(`/documents/${encodeURIComponent(cloned.id)}`);
  };

  const handleSaveAndTrackDeck = useCallback(
    (summary: PublicDeckSessionSummary) => {
      if (authenticated) {
        if (summary.missedCardIds.length > 0) {
          writePendingGuestDeckSession(documentId, {
            sourceDocumentId: documentId,
            missedCardIds: summary.missedCardIds,
            passcode: submittedPasscode,
            savedAt: Date.now(),
          });
        }
        setCloneOpen(true);
        return;
      }
      writePendingGuestDeckSession(documentId, {
        sourceDocumentId: documentId,
        missedCardIds: summary.missedCardIds,
        passcode: submittedPasscode,
        savedAt: Date.now(),
      });
      const target = `/s/${encodeURIComponent(documentId)}?importDeckSession=1`;
      window.location.assign(`/signup?next=${encodeURIComponent(target)}`);
    },
    [authenticated, documentId, submittedPasscode],
  );

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";

  const fileInlineUrl =
    data?.fileContentUrl && submittedPasscode
      ? `${data.fileContentUrl}?inline=1&passcode=${encodeURIComponent(submittedPasscode)}`
      : data?.fileContentUrl
        ? `${data.fileContentUrl}?inline=1`
        : null;
  const fileDownloadUrl =
    data?.fileContentUrl && submittedPasscode
      ? `${data.fileContentUrl}?passcode=${encodeURIComponent(submittedPasscode)}`
      : data?.fileContentUrl ?? null;

  const isPdfFile =
    data?.document.kind === "file" &&
    (data.document.mimeType === "application/pdf" ||
      data.document.filename.toLowerCase().endsWith(".pdf"));
  const isImageFile =
    data?.document.kind === "file" &&
    Boolean(data.document.mimeType?.startsWith("image/")) &&
    !data.document.mimeType?.includes("svg");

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
              {data.document.cloneCount > 0 ? (
                <span className="hidden shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground md:inline-flex">
                  {data.document.cloneCount}{" "}
                  {data.document.cloneCount === 1 ? "clone" : "clones"}
                </span>
              ) : null}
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
              href="/"
              className={cn(
                buttonVariants({ variant: "default" }),
                "hidden no-underline sm:inline-flex",
              )}
            >
              My Library
            </a>
          ) : (
            <a
              href={buildLoginNextUrl(window.location.pathname)}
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

      <main className="flex min-h-0 flex-1 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:pb-2.5">
        {sharedQuery.isPending ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-8 text-[13px] text-muted-foreground">
            Loading shared document…
          </div>
        ) : needsPasscode ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-6">
            <form
              id="shared-doc-passcode-form"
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
                Enter the passcode shared with you to view or clone this
                document.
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
                  id="shared-doc-passcode-input"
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
                id="shared-doc-unlock-submit"
                type="submit"
                variant="primary"
                disabled={!passcodeDraft.trim() || sharedQuery.isFetching}
                className="w-full justify-center"
              >
                Unlock document
              </Button>
            </form>
          </div>
        ) : sharedQuery.error || !data ? (
          <NotFoundState
            code={
              err instanceof ApiClientError && err.status === 410
                ? "410"
                : "404"
            }
            heading={
              err instanceof ApiClientError && err.status === 410
                ? "This shared link has expired"
                : "This shared document isn’t available"
            }
            description={
              err instanceof ApiClientError && err.status === 410
                ? "The owner set an expiration date on this shared link. Ask them for a new link, or open it in your Library if you own it."
                : "This document either doesn’t exist, was deleted, or is private to another workspace."
            }
            primaryAction={{
              label: authenticated ? "Go to My Library" : "Sign in",
              href: authenticated ? "/" : "/login",
              icon: <Lock className="h-3.5 w-3.5" aria-hidden="true" />,
            }}
            secondaryAction={{
              label: "Go to Home",
              href: "/",
            }}
          />
        ) : data.document.kind === "html" && data.contentUrl ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3.5 py-2 text-[11.5px] text-secondary">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium text-foreground">
                  {data.document.filename}
                </span>
                {data.document.subject ? (
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px]">
                    {data.document.subject}
                  </span>
                ) : null}
              </div>
              <a
                href={data.contentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-secondary no-underline hover:text-foreground"
              >
                <span>Open standalone</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <iframe
              title={data.document.title}
              src={data.contentUrl}
              sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"
              className="h-full w-full flex-1 border-0 bg-white"
            />
          </div>
        ) : data.document.kind === "deck" && data.deck ? (
          <DeckPlayer
            document={
              {
                ...data.document,
                workspaceId: "",
                folderId: null,
                visibility: "unlisted",
                hasPasscode: Boolean(submittedPasscode),
                expiresAt: null,
                downloadUrl: "",
                contentSha256: "",
              } as DocumentMetadata
            }
            publicDeck={data.deck}
            authenticated={authenticated}
            onSaveAndTrack={handleSaveAndTrackDeck}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
                <FileText
                  className="h-4 w-4 shrink-0 text-primary-text"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-foreground">
                  {data.document.filename}
                </span>
                <span className="shrink-0 text-[11.5px] text-muted-foreground">
                  {formatBytes(data.document.sizeBytes)}
                </span>
              </div>
              {fileDownloadUrl ? (
                <a
                  href={fileDownloadUrl}
                  download={data.document.filename}
                  className={cn(
                    buttonVariants({ variant: "default" }),
                    "h-7 px-2.5 text-[11.5px] no-underline",
                  )}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </a>
              ) : null}
            </div>

            {isPdfFile && fileInlineUrl ? (
              <iframe
                title={data.document.title}
                src={fileInlineUrl}
                className="h-full w-full flex-1 border-0 bg-surface"
              />
            ) : isImageFile && fileInlineUrl ? (
              <div className="flex flex-1 items-center justify-center overflow-auto bg-surface p-6">
                <img
                  src={fileInlineUrl}
                  alt={data.document.title}
                  className="max-h-full max-w-full rounded-lg border border-border object-contain"
                />
              </div>
            ) : data.textPreview ? (
              <div className="library-scroll flex-1 overflow-y-auto p-5 sm:p-7">
                <pre className="mx-auto max-w-[780px] whitespace-pre-wrap break-words font-mono text-[12.5px] leading-[1.6] text-foreground">
                  {data.textPreview}
                </pre>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText
                  className="h-10 w-10 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="text-[14px] font-medium text-foreground">
                  {data.document.title}
                </div>
                <p className="m-0 max-w-[360px] text-[12.5px] text-secondary">
                  Clone this file into your Space to study it alongside your
                  notes, quizzes, and AI assistant.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleCloneClick}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clone to my Space</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </main>

      {data && authenticated ? (
        <CloneToSpaceDialog
          open={cloneOpen}
          sourceDocumentId={data.document.id}
          sourceTitle={data.document.title}
          sourceKind={data.document.kind}
          passcode={submittedPasscode}
          onOpenChange={setCloneOpen}
          onCloned={handleCloned}
        />
      ) : null}
    </div>
  );
}
