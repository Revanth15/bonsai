import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookmarkCheck,
  Check,
  ChevronRight,
  Copy,
  FileCode,
  FileText,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Lock, Moon, Sun } from "kubai-icons-react/line";
import { Toaster, toast } from "sonner";
import type {
  DocumentMetadata,
  SharedExamPackMaterial,
} from "../../../../../packages/contracts/src/index";
import { DeckPlayer } from "@/components/deck/deck-player";
import { NotFoundState } from "@/components/not-found-state";
import { QuizPlayer } from "@/components/quiz/quiz-player";
import { RichMarkdown } from "@/components/quiz/rich-content";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import {
  cloneSharedExamPack,
  documentKeys,
  getPublicExamPackDocument,
  getPublicSharedExamPack,
  gradePublicExamPackQuiz,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface SharedExamPackPageProps {
  examId: string;
  authenticated: boolean;
}

function formatCountdown(daysUntilExam: number | null): {
  label: string;
  urgent: boolean;
} | null {
  if (daysUntilExam === null) return null;
  if (daysUntilExam < 0) {
    const ago = Math.abs(daysUntilExam);
    return { label: ago === 1 ? "1 day ago" : `${ago} days ago`, urgent: false };
  }
  if (daysUntilExam === 0) return { label: "Exam today", urgent: true };
  if (daysUntilExam === 1) return { label: "Tomorrow", urgent: true };
  return { label: `In ${daysUntilExam} days`, urgent: daysUntilExam <= 7 };
}

export function SharedExamPackPage({
  examId,
  authenticated,
}: SharedExamPackPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [checkedTopicIds, setCheckedTopicIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [activeMaterial, setActiveMaterial] =
    useState<SharedExamPackMaterial | null>(null);
  const autoCloneStartedRef = useRef(false);

  const packQuery = useQuery({
    queryKey: documentKeys.publicExamPack(examId),
    queryFn: ({ signal }) => getPublicSharedExamPack(examId, signal),
  });

  const activeDocQuery = useQuery({
    queryKey: [
      ...documentKeys.publicExamPack(examId),
      "doc",
      activeMaterial?.id ?? "",
    ],
    queryFn: ({ signal }) =>
      getPublicExamPackDocument(examId, activeMaterial!.id, signal),
    enabled: Boolean(activeMaterial),
  });

  const cloneMutation = useMutation({
    mutationFn: () => cloneSharedExamPack({ sourceExamId: examId }),
    onSuccess: (cloned) => {
      toast.success(
        `Cloned "${cloned.exam.title}" + ${cloned.clonedDocuments.length} study ${cloned.clonedDocuments.length === 1 ? "item" : "items"} into your Space!`,
      );
      window.location.assign(
        `/spaces/${encodeURIComponent(cloned.folder.id)}`,
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not clone Exam Pack.",
      );
    },
  });

  const data = packQuery.data;

  useEffect(() => {
    document.title = data?.exam.title
      ? `${data.exam.title} · Bonsai Exam Pack`
      : "Shared Exam Pack · Bonsai";
  }, [data?.exam.title]);

  // Auto-clone when returning from /signup?next=/e/:id?clone=1
  useEffect(() => {
    if (!authenticated || !data || autoCloneStartedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("clone") === "1") {
      autoCloneStartedRef.current = true;
      params.delete("clone");
      const nextQs = params.toString();
      const cleanUrl = nextQs
        ? `${window.location.pathname}?${nextQs}`
        : window.location.pathname;
      window.history.replaceState(null, "", cleanUrl);
      cloneMutation.mutate();
    }
  }, [authenticated, data, cloneMutation]);

  const handleSaveExamPack = useCallback(() => {
    if (!authenticated) {
      const target = `/e/${encodeURIComponent(examId)}?clone=1`;
      window.location.assign(`/signup?next=${encodeURIComponent(target)}`);
      return;
    }
    cloneMutation.mutate();
  }, [authenticated, examId, cloneMutation]);

  const toggleTopicCheck = (topicId: string) => {
    setCheckedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  };

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const countdown = data ? formatCountdown(data.exam.daysUntilExam) : null;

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
            <span className="font-wordmark hidden text-[15.5px] sm:inline">
              Bonsai
            </span>
          </a>
          {data?.exam.title ? (
            <>
              <span
                aria-hidden="true"
                className="shrink-0 text-[15px] text-border-hover select-none"
              >
                /
              </span>
              <span className="truncate text-[13.5px] font-medium text-foreground">
                {data.exam.title}
              </span>
              {data.exam.cloneCount > 0 ? (
                <span className="hidden shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground md:inline-flex">
                  {data.exam.cloneCount}{" "}
                  {data.exam.cloneCount === 1 ? "clone" : "clones"}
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
              data-testid="clone-exam-pack-header-btn"
              disabled={cloneMutation.isPending}
              onClick={handleSaveExamPack}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {cloneMutation.isPending ? "Cloning…" : "Clone Exam Pack"}
              </span>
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

      <main className="flex min-h-0 flex-1 flex-col px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:pb-2.5">
        {packQuery.isPending ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-8 text-[13px] text-muted-foreground">
            Loading Exam Pack…
          </div>
        ) : packQuery.error || !data ? (
          <NotFoundState
            code="404"
            heading="This Exam Pack isn’t available"
            description="This exam pack either doesn’t exist, was deleted, or is private to another workspace."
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
        ) : activeMaterial ? (
          /* Inline Study Player for a Bundled Material inside the Exam Pack */
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface/75 px-4 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="exam-pack-back-btn"
                  onClick={() => setActiveMaterial(null)}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to {data.exam.title}</span>
                </Button>
                <span className="hidden text-muted-foreground sm:inline">/</span>
                <span className="hidden truncate text-[13px] font-medium text-foreground sm:inline">
                  {activeMaterial.title}
                </span>
              </div>
              <span className="hidden text-[11.5px] text-muted-foreground sm:inline">
                {activeMaterial.kind === "quiz"
                  ? "Practice Quiz"
                  : activeMaterial.kind === "deck"
                    ? "Flashcard Deck"
                    : "Study File"}
              </span>
            </div>

            {activeDocQuery.isPending ? (
              <div className="flex flex-1 items-center justify-center gap-2 p-8 text-[13px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading {activeMaterial.title}…</span>
              </div>
            ) : activeDocQuery.isError || !activeDocQuery.data ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <p className="m-0 text-[13px] text-destructive">
                  Could not load this bundled item.
                </p>
                <Button type="button" onClick={() => setActiveMaterial(null)}>
                  Back to Exam Pack
                </Button>
              </div>
            ) : activeDocQuery.data.kind === "deck" && activeDocQuery.data.deck ? (
              <DeckPlayer
                document={
                  {
                    ...activeDocQuery.data.document,
                    workspaceId: "",
                    folderId: null,
                    visibility: "unlisted",
                    hasPasscode: false,
                    expiresAt: null,
                    downloadUrl: "",
                    contentSha256: "",
                  } as DocumentMetadata
                }
                publicDeck={activeDocQuery.data.deck}
                authenticated={authenticated}
                onSaveAndTrack={() => handleSaveExamPack()}
              />
            ) : activeDocQuery.data.kind === "quiz" ? (
              <QuizPlayer
                document={activeDocQuery.data.document}
                publicQuiz={activeDocQuery.data}
                onGradePublicQuiz={({ answers, mode, durationSec }) =>
                  gradePublicExamPackQuiz({
                    examId,
                    documentId: activeMaterial.id,
                    answers,
                    mode,
                    durationSec,
                  })
                }
                authenticated={authenticated}
                onSaveGuestAttempt={() => handleSaveExamPack()}
              />
            ) : activeDocQuery.data.textPreview ? (
              <div className="library-scroll flex-1 overflow-y-auto p-6 sm:p-8">
                <div className="mx-auto max-w-[780px] text-[14px] leading-[1.7] text-foreground">
                  {activeMaterial.filename.toLowerCase().endsWith(".md") ? (
                    <RichMarkdown text={activeDocQuery.data.textPreview} />
                  ) : (
                    <pre className="m-0 whitespace-pre-wrap break-words font-mono text-[12.5px] leading-[1.6]">
                      {activeDocQuery.data.textPreview}
                    </pre>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText className="h-9 w-9 text-muted-foreground" />
                <p className="m-0 text-[13px] text-secondary">
                  Clone this Exam Pack into your Bonsai Space to open and
                  annotate {activeMaterial.filename}.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleSaveExamPack}
                >
                  Save Exam Pack to my Space
                </Button>
              </div>
            )}
          </div>
        ) : (
          /* Exam Pack Overview */
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
            <div className="library-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-9">
              <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7 pb-6">
                {/* Editorial Header */}
                <header className="space-y-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-secondary">
                    <span className="inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">
                      Exam Pack
                    </span>
                    <span>{data.exam.spaceName}</span>
                    {countdown ? (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span
                          className={cn(
                            "tabular-nums",
                            countdown.urgent && "font-medium text-destructive",
                          )}
                        >
                          {countdown.label}
                        </span>
                      </>
                    ) : null}
                    {data.exam.totalMarks !== null ? (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums">
                          {data.exam.totalMarks} marks
                        </span>
                      </>
                    ) : null}
                    {data.exam.weightPercent !== null ? (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums">
                          {data.exam.weightPercent}% of grade
                        </span>
                      </>
                    ) : null}
                  </div>

                  <h1 className="m-0 text-[24px] font-semibold tracking-[-0.025em] text-foreground sm:text-[28px]">
                    {data.exam.title}
                  </h1>

                  {data.exam.rubricNotes ? (
                    <p className="m-0 rounded-xl border border-border bg-surface/65 px-4 py-3 whitespace-pre-wrap text-[13px] leading-relaxed text-secondary">
                      {data.exam.rubricNotes}
                    </p>
                  ) : null}
                </header>

                {/* Study Materials */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="m-0 text-[12px] font-semibold text-secondary">
                      Study materials
                    </h2>
                    <span className="text-[11.5px] text-muted-foreground tabular-nums">
                      {data.materials.length}{" "}
                      {data.materials.length === 1 ? "item" : "items"}
                    </span>
                  </div>

                  {data.materials.length > 0 ? (
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                      {data.materials.map((item) => {
                        const isQuiz = item.kind === "quiz";
                        const isDeck = item.kind === "deck";
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-testid={`exam-pack-material-${item.id}`}
                            onClick={() => setActiveMaterial(item)}
                            className="group flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left transition-colors hover:bg-surface-hover/70"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <span
                                className={cn(
                                  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                                  isQuiz
                                    ? "border-primary-border/70 bg-primary-soft text-primary-text"
                                    : isDeck
                                      ? "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                      : "border-border bg-background text-secondary",
                                )}
                              >
                                {isQuiz ? (
                                  <Sparkles className="h-4 w-4" />
                                ) : isDeck ? (
                                  <Layers className="h-4 w-4" />
                                ) : item.kind === "html" ? (
                                  <FileCode className="h-4 w-4" />
                                ) : (
                                  <FileText className="h-4 w-4" />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13.5px] font-medium text-foreground">
                                  {item.title}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                  <span>
                                    {isQuiz
                                      ? "Practice Quiz"
                                      : isDeck
                                        ? "Flashcard Deck"
                                        : item.kind === "html"
                                          ? "Study Guide"
                                          : "Study File"}
                                  </span>
                                  {item.questionCount ? (
                                    <>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        {item.questionCount}{" "}
                                        {isDeck
                                          ? item.questionCount === 1
                                            ? "card"
                                            : "cards"
                                          : item.questionCount === 1
                                            ? "question"
                                            : "questions"}
                                      </span>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-secondary transition-colors group-hover:text-primary-text">
                              <span>
                                {isQuiz || isDeck ? "Practice" : "View"}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-border bg-surface/50 px-4 py-5 text-center text-[12.5px] text-muted-foreground">
                      No study files attached yet — clone this Exam Pack to add
                      quizzes and flashcards.
                    </div>
                  )}
                </section>

                {/* Syllabus Checklist */}
                {data.exam.topics.length > 0 ? (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <h2 className="m-0 text-[12px] font-semibold text-secondary">
                        Syllabus checklist
                      </h2>
                      <span className="text-[11.5px] text-muted-foreground tabular-nums">
                        {checkedTopicIds.size}/{data.exam.topics.length} reviewed
                      </span>
                    </div>

                    <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface p-0">
                      {data.exam.topics.map((topic) => {
                        const checked = checkedTopicIds.has(topic.id);
                        return (
                          <li
                            key={topic.id}
                            className="flex items-start gap-3 px-4 py-3"
                          >
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              onClick={() => toggleTopicCheck(topic.id)}
                              className={cn(
                                "mt-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors",
                                checked
                                  ? "border-primary bg-primary text-white"
                                  : "border-border-strong bg-background hover:border-primary",
                              )}
                            >
                              {checked ? <Check className="h-3 w-3" /> : null}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div
                                className={cn(
                                  "text-[13px] font-medium text-foreground",
                                  checked && "line-through opacity-60",
                                )}
                              >
                                {topic.title}
                              </div>
                              {topic.description ? (
                                <p className="m-0 mt-0.5 text-[12px] text-muted-foreground">
                                  {topic.description}
                                </p>
                              ) : null}
                            </div>
                            {topic.marksWeight !== null ? (
                              <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">
                                {topic.marksWeight} marks
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
              </div>
            </div>

            {/* Pinned Conversion CTA Bar */}
            <div
              data-testid="shared-exam-sticky-cta"
              className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-border bg-surface/95 px-4 py-2.5 backdrop-blur-md sm:px-6"
            >
              <p className="m-0 min-w-0 flex-1 truncate text-[12.5px] text-secondary">
                <span className="font-medium text-foreground">
                  Clone this Exam Pack
                </span>{" "}
                <span className="hidden sm:inline">
                  — copies the syllabus, rubric, and all{" "}
                  {data.materials.length} study{" "}
                  {data.materials.length === 1 ? "item" : "items"} to your Space.
                </span>
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="shared-exam-save-cta-btn"
                disabled={cloneMutation.isPending}
                onClick={handleSaveExamPack}
                className="shrink-0"
              >
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {cloneMutation.isPending
                    ? "Cloning pack…"
                    : "Save & track mistakes in Bonsai"}
                </span>
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
