import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BookOpen, ShieldCheck, TriangleAlert } from "kubai-icons-react";
import { Camera, Image as ImageIcon, Trash2 } from "lucide-react";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  BookOpen as BookOpenLine,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  LayoutGrid,
  Lightbulb,
  Lock,
  Play,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck as ShieldCheckLine,
  Sparkles,
  Sync,
  Timer,
  X,
} from "kubai-icons-react/line";
import { toast } from "sonner";
import type {
  AttemptWorkAttachment,
  DocumentMetadata,
  PublicQuizDocumentV1,
  PublicQuizItem,
  PublicTier1Question,
  QuestionConfidence,
  QuizAttemptDetail,
  QuizAttemptItemRecord,
  QuizDocumentResponse,
  QuizDocumentV1,
  QuizMode,
  Tier1Question,
  WorkspaceEntitlementsSummary,
  WorkspaceFeatureUsageSummary,
} from "../../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  CodeBlock,
  RichMarkdown,
  SafeSvg,
  hasMathSyntax,
  preloadKatex,
} from "@/components/quiz/rich-content";
import {
  ApiClientError,
  consumeDocumentPdfExport,
  deleteAttemptWorkAttachment,
  documentKeys,
  getAttemptDetail,
  getQuizDocument,
  gradePublicQuiz,
  listAttempts,
  saveAttemptProgress,
  selfGradeAttemptItem,
  startQuizAttempt,
  submitQuizAttempt,
  uploadAttemptWorkAttachment,
} from "@/lib/api";
import { cn, formatDateTime } from "@/lib/utils";

type AnyQuestion = Tier1Question | PublicTier1Question;
type AnyQuiz = QuizDocumentV1 | PublicQuizDocumentV1;

function hasSolution(q: AnyQuestion): q is Tier1Question {
  return "solution" in q && q.solution !== undefined;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

function isAnswered(
  q: AnyQuestion,
  answer: unknown,
  attachments?: AttemptWorkAttachment[],
): boolean {
  if (q.type === "free_response" && attachments && attachments.length > 0) {
    return true;
  }
  if (answer === undefined || answer === null) return false;
  switch (q.type) {
    case "mcq_single":
    case "true_false":
      return typeof answer === "string" && answer.length > 0;
    case "mcq_multi":
      return Array.isArray(answer) && answer.length > 0;
    case "fill_blank": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) {
        return false;
      }
      const map = answer as Record<string, unknown>;
      return q.blanks.every(
        (b) =>
          typeof map[b.id] === "string" &&
          (map[b.id] as string).trim().length > 0,
      );
    }
    case "short_answer":
    case "free_response":
      return typeof answer === "string" && answer.trim().length > 0;
    case "numeric":
      return (
        (typeof answer === "number" && Number.isFinite(answer)) ||
        (typeof answer === "string" && answer.trim().length > 0)
      );
    case "matching": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) {
        return false;
      }
      const map = answer as Record<string, unknown>;
      return q.left.every(
        (l) =>
          typeof map[l.id] === "string" && (map[l.id] as string).length > 0,
      );
    }
    case "ordering":
      return Array.isArray(answer) && answer.length === q.items.length;
  }
}

function flattenAnyQuiz(quiz: AnyQuiz): Array<{
  question: AnyQuestion;
  displayNumber: string;
}> {
  const out: Array<{ question: AnyQuestion; displayNumber: string }> = [];
  let top = 0;
  for (const item of quiz.items) {
    top += 1;
    if (item.type === "stimulus_group") {
      item.questions.forEach((q, idx) => {
        out.push({
          question: q,
          displayNumber: `${top}(${String.fromCharCode(97 + (idx % 26))})`,
        });
      });
    } else {
      out.push({ question: item, displayNumber: String(top) });
    }
  }
  return out;
}

function formatSolutionReadable(q: Tier1Question): string {
  switch (q.type) {
    case "mcq_single": {
      const opt = q.options.find((o) => o.id === q.solution.optionId);
      return opt ? opt.text : q.solution.optionId;
    }
    case "mcq_multi":
      return q.solution.optionIds
        .map((id) => q.options.find((o) => o.id === id)?.text ?? id)
        .join(", ");
    case "true_false":
      return q.solution.answer === "not_given"
        ? "Not Given"
        : q.solution.answer === "true"
          ? "True"
          : "False";
    case "fill_blank":
      return q.blanks
        .map((b) => {
          const ans = q.solution.answers[b.id];
          const text = Array.isArray(ans) ? ans.join(" / ") : ans;
          return `${b.id}: ${text}`;
        })
        .join(" · ");
    case "short_answer":
      if (q.solution.acceptedAnswers?.length) {
        return q.solution.acceptedAnswers.join(" / ");
      }
      if (q.solution.modelAnswer) return q.solution.modelAnswer;
      return q.solution.regex
        ? `Matches /${q.solution.regex}/`
        : "Manual grading";
    case "numeric": {
      const tol = q.solution.tolerance
        ? ` (±${q.solution.tolerance}${q.solution.toleranceType === "percent" ? "%" : ""})`
        : "";
      return `${q.solution.value}${q.unit ? ` ${q.unit}` : ""}${tol}`;
    }
    case "matching":
      return q.left
        .map((l) => {
          const rightId = q.solution.pairs[l.id];
          const rightText =
            q.right.find((r) => r.id === rightId)?.text ?? rightId;
          return `${l.text} → ${rightText}`;
        })
        .join(" · ");
    case "ordering":
      return q.solution.correctOrder
        .map((id, idx) => {
          const item = q.items.find((x) => x.id === id);
          return `${idx + 1}. ${item?.text ?? id}`;
        })
        .join(" → ");
    case "free_response":
      return q.solution.modelAnswer;
  }
}

const CONFIDENCE_OPTIONS: ReadonlyArray<{
  value: QuestionConfidence;
  label: string;
  activeClass: string;
}> = [
  {
    value: "sure",
    label: "Sure",
    activeClass: "border-primary-border bg-primary-soft text-primary-text",
  },
  {
    value: "unsure",
    label: "Unsure",
    activeClass: "border-amber-500/40 bg-amber-500/12 text-amber-500",
  },
  {
    value: "guessed",
    label: "Guessed",
    activeClass: "border-destructive-border bg-destructive-bg text-destructive",
  },
];

interface QuestionCardProps {
  question: AnyQuestion;
  displayNumber: string;
  mode: QuizMode;
  submitted: boolean;
  answer: unknown;
  confidence?: QuestionConfidence | null;
  attachments?: AttemptWorkAttachment[];
  canUploadWorkPhoto?: boolean;
  isUploadingWorkPhoto?: boolean;
  flagged: boolean;
  itemResult?: QuizAttemptItemRecord;
  showHintsInPractice: boolean;
  allowSelfGradeInPractice: boolean;
  isSelfGrading: boolean;
  onToggleFlag: (questionId: string) => void;
  onChangeConfidence: (
    questionId: string,
    next: QuestionConfidence | null,
  ) => void;
  onUploadWorkPhoto?: (questionId: string, file: File) => void;
  onDeleteWorkPhoto?: (attachmentId: string) => void;
  onPreviewWorkPhoto?: (attachment: AttemptWorkAttachment) => void;
  onChangeAnswer: (questionId: string, value: unknown) => void;
  onSelfGrade: (
    questionId: string,
    pointsAwarded: number,
    feedback?: string,
  ) => void;
}

function QuestionCard({
  question: q,
  displayNumber,
  mode,
  submitted,
  answer,
  confidence = null,
  attachments = [],
  canUploadWorkPhoto = false,
  isUploadingWorkPhoto = false,
  flagged,
  itemResult,
  showHintsInPractice,
  allowSelfGradeInPractice,
  isSelfGrading,
  onToggleFlag,
  onChangeConfidence,
  onUploadWorkPhoto,
  onDeleteWorkPhoto,
  onPreviewWorkPhoto,
  onChangeAnswer,
  onSelfGrade,
}: QuestionCardProps) {
  const [hintOpen, setHintOpen] = useState(false);
  const [photoDragOver, setPhotoDragOver] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [selfPoints, setSelfPoints] = useState<string>(
    itemResult ? String(itemResult.pointsAwarded) : String(q.points),
  );
  const [selfNote, setSelfNote] = useState<string>(itemResult?.feedback ?? "");

  useEffect(() => {
    if (itemResult) {
      setSelfPoints(String(itemResult.pointsAwarded));
      setSelfNote(itemResult.feedback ?? "");
    }
  }, [itemResult?.pointsAwarded, itemResult?.feedback]);

  const orderingValue = useMemo<string[]>(() => {
    if (q.type !== "ordering") return [];
    if (Array.isArray(answer) && answer.length === q.items.length) {
      return answer.filter((v): v is string => typeof v === "string");
    }
    return q.items.map((item) => item.id);
  }, [q, answer]);

  const moveOrderItem = (fromIdx: number, delta: number) => {
    if (submitted || q.type !== "ordering") return;
    const toIdx = fromIdx + delta;
    if (toIdx < 0 || toIdx >= orderingValue.length) return;
    const next = [...orderingValue];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeAnswer(q.id, next);
  };

  const isFocusedExam = mode === "exam" && !submitted;

  const canSelfGrade =
    submitted &&
    allowSelfGradeInPractice &&
    itemResult &&
    itemResult.gradedBy !== "auto";

  const statusBadge =
    submitted && itemResult ? (
      itemResult.gradedBy === "pending" ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-secondary">
          <Clock className="h-3 w-3" aria-hidden="true" />
          Pending grading · 0 / {itemResult.maxPoints} pts
        </span>
      ) : itemResult.isCorrect ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">
          <CircleCheck className="h-3 w-3" aria-hidden="true" />
          Correct · {itemResult.pointsAwarded} / {itemResult.maxPoints} pts
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full border border-destructive-border bg-destructive-bg px-2 py-0.5 text-[11px] font-medium text-destructive">
          <CircleX className="h-3 w-3" aria-hidden="true" />
          {itemResult.pointsAwarded > 0 ? "Partial" : "Incorrect"} ·{" "}
          {itemResult.pointsAwarded} / {itemResult.maxPoints} pts
        </span>
      )
    ) : (
      <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        {q.points} {q.points === 1 ? "pt" : "pts"}
      </span>
    );

  return (
    <article
      id={`quiz-q-${q.id}`}
      data-question-id={q.id}
      data-testid={`question-${q.id}`}
      className="quiz-question-card scroll-mt-16 rounded-xl border border-border bg-surface p-4 sm:p-5 lg:scroll-mt-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-surface-elevated px-2 py-0.5 font-mono text-[11.5px] font-semibold text-foreground">
            Q{displayNumber}
          </span>
          {!isFocusedExam && q.topic ? (
            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-secondary">
              {q.topic}
            </span>
          ) : null}
          {!isFocusedExam && q.difficulty ? (
            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px] text-muted-foreground capitalize">
              {q.difficulty}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {!submitted ? (
            <button
              type="button"
              data-testid={`flag-q-${q.id}`}
              aria-pressed={flagged}
              title={flagged ? "Remove flag" : "Flag for review"}
              onClick={() => onToggleFlag(q.id)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors print:hidden",
                flagged
                  ? "border-amber-500/40 bg-amber-500/12 text-amber-500"
                  : "border-border bg-background text-muted-foreground hover:bg-surface-hover hover:text-foreground",
              )}
            >
              <Flag className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">
                {flagged ? "Flagged" : "Flag"}
              </span>
            </button>
          ) : null}
          {submitted && (confidence || itemResult?.confidence) ? (() => {
            const effectiveConf = itemResult?.confidence ?? confidence;
            if (!effectiveConf) return null;
            const isLuckyGuess =
              itemResult?.isCorrect === true && effectiveConf === "guessed";
            if (isLuckyGuess) {
              return (
                <span
                  data-testid={`lucky-guess-${q.id}`}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-500"
                  title="You answered correctly but marked it as a guess — review this concept!"
                >
                  Lucky guess
                </span>
              );
            }
            const meta = CONFIDENCE_OPTIONS.find(
              (o) => o.value === effectiveConf,
            );
            return meta ? (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium",
                  meta.activeClass,
                )}
              >
                {meta.label}
              </span>
            ) : null;
          })() : null}
          {statusBadge}
        </div>
      </div>

      <div className="mb-3">
        <RichMarkdown text={q.prompt} />
        {q.svg ? <SafeSvg svg={q.svg} /> : null}
        {q.code ? (
          <CodeBlock
            language={q.code.language}
            filename={q.code.filename}
            content={q.code.content}
          />
        ) : null}
      </div>

      {!submitted &&
      mode === "practice" &&
      showHintsInPractice &&
      "hint" in q &&
      q.hint ? (
        <div className={cn("mb-3", !hintOpen && "print:hidden")}>
          <button
            type="button"
            onClick={() => setHintOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[12px] font-medium text-primary-text hover:underline print:hidden"
          >
            <CircleHelp className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
            <span>{hintOpen ? "Hide hint" : "Show hint"}</span>
          </button>
          {hintOpen ? (
            <div className="mt-1.5 rounded-lg border border-primary-border bg-primary-soft px-3 py-2 text-[12.5px] text-foreground">
              <RichMarkdown text={q.hint} />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Question Input Controls by Type */}
      {q.type === "mcq_single" ? (
        <div
          className="flex flex-col gap-2"
          role="radiogroup"
          aria-label={`Question ${displayNumber}`}
        >
          {q.options.map((opt, idx) => {
            const checked = answer === opt.id;
            const letter = String.fromCharCode(65 + idx);
            const isCorrectOpt =
              submitted && hasSolution(q) && q.solution.optionId === opt.id;
            const isWrongChosen = submitted && checked && !isCorrectOpt;
            return (
              <label
                key={opt.id}
                data-testid={`q-${q.id}-opt-${opt.id}`}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-2.5 transition-colors",
                  submitted && "cursor-default",
                  isCorrectOpt
                    ? "border-primary-border bg-primary-soft"
                    : isWrongChosen
                      ? "border-destructive-border bg-destructive-bg"
                      : checked
                        ? "border-primary-border bg-primary-soft"
                        : "border-border bg-background hover:bg-surface-hover",
                )}
              >
                <input
                  type="radio"
                  name={`q-${q.id}`}
                  value={opt.id}
                  checked={checked}
                  disabled={submitted}
                  onChange={() => onChangeAnswer(q.id, opt.id)}
                  className="mt-0.5 accent-primary"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2 text-[13.5px] text-foreground">
                    <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                      {letter}.
                    </span>
                    <RichMarkdown text={opt.text} inline />
                  </span>
                  {submitted &&
                  hasSolution(q) &&
                  "explanation" in opt &&
                  opt.explanation ? (
                    <span className="mt-1 block text-[12px] text-secondary">
                      <RichMarkdown text={opt.explanation} inline />
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      ) : null}

      {q.type === "mcq_multi" ? (
        <div className="flex flex-col gap-2">
          <div className="text-[11.5px] text-muted-foreground">
            Select all that apply
            {q.scoring === "partial" ? " (partial credit enabled)" : ""}.
          </div>
          {q.options.map((opt, idx) => {
            const selectedArr = Array.isArray(answer)
              ? (answer as string[])
              : [];
            const checked = selectedArr.includes(opt.id);
            const letter = String.fromCharCode(65 + idx);
            const isCorrectOpt =
              submitted &&
              hasSolution(q) &&
              q.solution.optionIds.includes(opt.id);
            const isWrongChosen = submitted && checked && !isCorrectOpt;
            return (
              <label
                key={opt.id}
                data-testid={`q-${q.id}-opt-${opt.id}`}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-2.5 transition-colors",
                  submitted && "cursor-default",
                  isCorrectOpt
                    ? "border-primary-border bg-primary-soft"
                    : isWrongChosen
                      ? "border-destructive-border bg-destructive-bg"
                      : checked
                        ? "border-primary-border bg-primary-soft"
                        : "border-border bg-background hover:bg-surface-hover",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={submitted}
                  onChange={() => {
                    const next = checked
                      ? selectedArr.filter((id) => id !== opt.id)
                      : [...selectedArr, opt.id];
                    onChangeAnswer(q.id, next);
                  }}
                  className="mt-0.5 accent-primary"
                />
                <span className="flex min-w-0 flex-1 items-baseline gap-2 text-[13.5px] text-foreground">
                  <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                    {letter}.
                  </span>
                  <RichMarkdown text={opt.text} inline />
                </span>
              </label>
            );
          })}
        </div>
      ) : null}

      {q.type === "true_false" ? (
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "true", label: "True" },
              { value: "false", label: "False" },
              ...(q.allowNotGiven
                ? [{ value: "not_given", label: "Not Given" }]
                : []),
            ] as const
          ).map((choice) => {
            const checked = answer === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                data-testid={`q-${q.id}-tf-${choice.value}`}
                disabled={submitted}
                aria-pressed={checked}
                onClick={() => onChangeAnswer(q.id, choice.value)}
                className={cn(
                  "cursor-pointer rounded-lg border px-4 py-2 text-[13px] font-medium transition-colors disabled:cursor-default",
                  checked
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-border bg-background text-foreground hover:bg-surface-hover",
                )}
              >
                {choice.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {q.type === "fill_blank" ? (
        <div className="rounded-lg border border-border bg-background p-3.5 text-[14px] leading-[2.1] text-foreground">
          {q.template.split(/(\{\{[A-Za-z0-9_-]+\}\})/g).map((part, idx) => {
            const match = /^\{\{([A-Za-z0-9_-]+)\}\}$/.exec(part);
            if (!match) {
              return (
                <Fragment key={idx}>
                  <RichMarkdown text={part} inline />
                </Fragment>
              );
            }
            const blankId = match[1];
            const blank = q.blanks.find((b) => b.id === blankId);
            const map =
              answer && typeof answer === "object" && !Array.isArray(answer)
                ? (answer as Record<string, string>)
                : {};
            const val = map[blankId] ?? "";
            const choices = blank?.options ?? blank?.wordBank;

            if (blank?.mode === "select" && choices?.length) {
              return (
                <Fragment key={idx}>
                  <select
                    data-testid={`q-${q.id}-blank-${blankId}`}
                    aria-label={`Blank ${blankId}`}
                    disabled={submitted}
                    value={val}
                    onChange={(e) =>
                      onChangeAnswer(q.id, {
                        ...map,
                        [blankId]: e.target.value,
                      })
                    }
                    className="mx-1 inline-block rounded-md border border-border-strong bg-surface px-2.5 py-1 text-[13px] text-foreground focus:border-primary focus:outline-none print:hidden"
                  >
                    <option value="">Select…</option>
                    {choices.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span className="mx-1 hidden print:inline">
                    {val ? (
                      <span className="rounded border border-border-strong px-2 py-0.5 font-medium">
                        {val}
                      </span>
                    ) : (
                      <>
                        <span className="inline-block w-24 border-b border-border-strong align-baseline" />{" "}
                        <span className="text-[11.5px] text-muted-foreground">
                          ({choices.join(" / ")})
                        </span>
                      </>
                    )}
                  </span>
                </Fragment>
              );
            }

            return (
              <input
                key={idx}
                type="text"
                data-testid={`q-${q.id}-blank-${blankId}`}
                aria-label={`Blank ${blankId}`}
                disabled={submitted}
                placeholder={blank?.placeholder ?? blankId}
                value={val}
                onChange={(e) =>
                  onChangeAnswer(q.id, { ...map, [blankId]: e.target.value })
                }
                className="mx-1 inline-block w-36 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-[13px] text-foreground focus:border-primary focus:outline-none"
              />
            );
          })}
        </div>
      ) : null}

      {q.type === "short_answer" ? (
        <input
          type="text"
          data-testid={`q-${q.id}-input`}
          disabled={submitted}
          maxLength={q.maxLength}
          placeholder={q.placeholder ?? "Type your answer…"}
          value={typeof answer === "string" ? answer : ""}
          onChange={(e) => onChangeAnswer(q.id, e.target.value)}
          className="w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-[13.5px] text-foreground focus:border-primary focus:outline-none disabled:opacity-75"
        />
      ) : null}

      {q.type === "numeric" ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            inputMode="decimal"
            data-testid={`q-${q.id}-input`}
            disabled={submitted}
            placeholder={
              q.placeholder ??
              (q.allowFractions ? "e.g. 3/4 or 0.75" : "Enter a number")
            }
            value={
              typeof answer === "string" || typeof answer === "number"
                ? String(answer)
                : ""
            }
            onChange={(e) => onChangeAnswer(q.id, e.target.value)}
            className="w-56 rounded-lg border border-border-strong bg-background px-3 py-2 font-mono text-[13.5px] text-foreground focus:border-primary focus:outline-none disabled:opacity-75"
          />
          {q.unit ? (
            <span className="rounded-md border border-border bg-surface-elevated px-2.5 py-1.5 font-mono text-[12px] text-secondary">
              {q.unit}
            </span>
          ) : null}
          {q.allowFractions ? (
            <span className="text-[11.5px] text-muted-foreground">
              Decimals or fractions accepted
            </span>
          ) : null}
        </div>
      ) : null}

      {q.type === "matching" ? (
        <div className="flex flex-col gap-2">
          {q.left.map((leftItem) => {
            const map =
              answer && typeof answer === "object" && !Array.isArray(answer)
                ? (answer as Record<string, string>)
                : {};
            const selectedRight = map[leftItem.id] ?? "";
            const selectedRightItem = q.right.find(
              (r) => r.id === selectedRight,
            );
            return (
              <div
                key={leftItem.id}
                className="flex flex-col gap-2 rounded-lg border border-border bg-background p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-[13px] font-medium text-foreground">
                  <RichMarkdown text={leftItem.text} inline />
                </div>
                <select
                  data-testid={`q-${q.id}-match-${leftItem.id}`}
                  aria-label={`Match for ${leftItem.text}`}
                  disabled={submitted}
                  value={selectedRight}
                  onChange={(e) =>
                    onChangeAnswer(q.id, {
                      ...map,
                      [leftItem.id]: e.target.value,
                    })
                  }
                  className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-[12.5px] text-foreground focus:border-primary focus:outline-none sm:min-w-[200px] print:hidden"
                >
                  <option value="">Select match…</option>
                  {q.right.map((rightItem) => (
                    <option key={rightItem.id} value={rightItem.id}>
                      {rightItem.text}
                    </option>
                  ))}
                </select>
                <span className="hidden text-[12.5px] text-foreground print:inline-block">
                  {selectedRightItem ? (
                    selectedRightItem.text
                  ) : (
                    <span className="inline-block w-28 border-b border-border-strong" />
                  )}
                </span>
              </div>
            );
          })}
          <div className="mt-1 hidden rounded-lg border border-border bg-surface p-2.5 text-[12px] text-secondary print:block">
            <span className="font-semibold text-foreground">Choices: </span>
            {q.right
              .map((r, idx) => `${String.fromCharCode(65 + idx)}. ${r.text}`)
              .join("   ·   ")}
          </div>
        </div>
      ) : null}

      {q.type === "ordering" ? (
        <div className="flex flex-col gap-1.5">
          <div className="text-[11.5px] text-muted-foreground">
            Arrange from first (top) to last (bottom).
          </div>
          {orderingValue.map((itemId, idx) => {
            const item = q.items.find((x) => x.id === itemId);
            return (
              <div
                key={itemId}
                data-testid={`q-${q.id}-order-${itemId}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-foreground">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-elevated font-mono text-[11px] font-semibold text-secondary">
                    {idx + 1}
                  </span>
                  <RichMarkdown text={item?.text ?? itemId} inline />
                </div>
                {!submitted ? (
                  <div className="flex shrink-0 items-center gap-1 print:hidden">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move ${item?.text ?? itemId} up`}
                      disabled={idx === 0}
                      onClick={() => moveOrderItem(idx, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move ${item?.text ?? itemId} down`}
                      disabled={idx === orderingValue.length - 1}
                      onClick={() => moveOrderItem(idx, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {q.type === "free_response" ? (
        <div className="space-y-2.5">
          <textarea
            data-testid={`q-${q.id}-textarea`}
            rows={4}
            disabled={submitted}
            maxLength={q.maxLength}
            placeholder={
              q.placeholder ??
              "Write your complete response here, or paste/attach a photo of your handwritten derivation."
            }
            value={typeof answer === "string" ? answer : ""}
            onChange={(e) => onChangeAnswer(q.id, e.target.value)}
            onPaste={(e) => {
              if (submitted || !canUploadWorkPhoto || !onUploadWorkPhoto) return;
              const items = Array.from(e.clipboardData?.items ?? []);
              const imgItem = items.find((it) => it.type.startsWith("image/"));
              const file = imgItem?.getAsFile();
              if (file) {
                e.preventDefault();
                onUploadWorkPhoto(q.id, file);
              }
            }}
            className="w-full resize-y rounded-lg border border-border-strong bg-background p-3 text-[13.5px] leading-[1.6] text-foreground focus:border-primary focus:outline-none disabled:opacity-80"
          />
          <div className="flex justify-end text-[11px] text-muted-foreground tabular-nums print:hidden">
            <span>
              {typeof answer === "string" ? answer.length : 0} / {q.maxLength}
            </span>
          </div>

          {/* Handwritten Work Photo Attachments */}
          {(canUploadWorkPhoto && !submitted) || attachments.length > 0 ? (
            <div
              data-testid={`q-${q.id}-work-photos`}
              onDragOver={(e) => {
                if (submitted || !canUploadWorkPhoto) return;
                if (Array.from(e.dataTransfer.types ?? []).includes("Files")) {
                  e.preventDefault();
                  e.stopPropagation();
                  setPhotoDragOver(true);
                }
              }}
              onDragLeave={() => setPhotoDragOver(false)}
              onDrop={(e) => {
                if (submitted || !canUploadWorkPhoto || !onUploadWorkPhoto) {
                  return;
                }
                const files = Array.from(e.dataTransfer.files ?? []).filter(
                  (f) => f.type.startsWith("image/"),
                );
                setPhotoDragOver(false);
                if (files.length === 0) return;
                e.preventDefault();
                e.stopPropagation();
                for (const file of files.slice(0, 4 - attachments.length)) {
                  onUploadWorkPhoto(q.id, file);
                }
              }}
              className={cn(
                "rounded-lg border border-dashed p-2.5 transition-colors",
                photoDragOver
                  ? "border-primary bg-primary-soft/50"
                  : "border-border-strong bg-background/60",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-secondary">
                  <Camera className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>
                    Handwritten work photos
                    {attachments.length > 0 ? ` (${attachments.length}/4)` : ""}
                  </span>
                </div>
                {canUploadWorkPhoto && !submitted && attachments.length < 4 ? (
                  <>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file && onUploadWorkPhoto) {
                          onUploadWorkPhoto(q.id, file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      data-testid={`q-${q.id}-upload-photo`}
                      disabled={isUploadingWorkPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-50 print:hidden"
                    >
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isUploadingWorkPhoto
                          ? "Uploading…"
                          : "Attach / Snap Photo"}
                      </span>
                    </button>
                  </>
                ) : null}
              </div>

              {attachments.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="group relative overflow-hidden rounded-lg border border-border bg-surface"
                    >
                      <button
                        type="button"
                        onClick={() => onPreviewWorkPhoto?.(att)}
                        className="block cursor-pointer border-0 bg-transparent p-0"
                        title={`View ${att.filename}`}
                      >
                        <img
                          src={att.url}
                          alt={att.filename}
                          className="h-20 w-24 object-cover transition-transform duration-150 group-hover:scale-105"
                        />
                      </button>
                      {!submitted && onDeleteWorkPhoto ? (
                        <button
                          type="button"
                          aria-label={`Remove ${att.filename}`}
                          onClick={() => onDeleteWorkPhoto(att.id)}
                          className="absolute top-1 right-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-background/85 text-foreground shadow-sm transition-colors hover:bg-destructive hover:text-white print:hidden"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 mb-0 text-[11px] text-muted-foreground print:hidden">
                  {isFocusedExam
                    ? "Drop, paste (⌘V), or snap a photo of your handwritten work."
                    : "Drop, paste (⌘V), or snap a photo of handwritten math/physics work — AI tutors can inspect it directly via MCP."}
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Confidence Tag Toggle (Sure / Unsure / Guessed) — Practice Mode only */}
      {!submitted && !isFocusedExam ? (
        <div
          data-testid={`confidence-bar-${q.id}`}
          className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 print:hidden"
        >
          <span className="text-[11px] font-medium text-muted-foreground">
            Confidence
          </span>
          <div className="inline-flex items-center gap-1" role="group" aria-label={`Confidence for question ${displayNumber}`}>
            {CONFIDENCE_OPTIONS.map((opt) => {
              const selected = confidence === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`confidence-${q.id}-${opt.value}`}
                  aria-pressed={selected}
                  onClick={() =>
                    onChangeConfidence(q.id, selected ? null : opt.value)
                  }
                  className={cn(
                    "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    selected
                      ? opt.activeClass
                      : "border-border bg-background text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Post-Submission Review, Solution, Rubric & Feedback */}
      {submitted && hasSolution(q) ? (
        <div className="mt-4 space-y-2.5 rounded-lg border border-border bg-background p-3.5 text-[12.5px]">
          <div>
            <span className="font-semibold text-foreground">
              {q.type === "free_response"
                ? "Model Answer: "
                : "Correct Answer: "}
            </span>
            <span className="text-secondary">
              <RichMarkdown text={formatSolutionReadable(q)} inline />
            </span>
          </div>

          {q.type === "free_response" && q.solution.rubric.length > 0 ? (
            <div>
              <div className="mb-1 font-semibold text-foreground">Rubric:</div>
              <ul className="m-0 list-disc space-y-0.5 pl-5 text-secondary">
                {q.solution.rubric.map((r, idx) => (
                  <li key={idx}>
                    {r.criterion}{" "}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      ({r.points} {r.points === 1 ? "pt" : "pts"})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {q.solution.explanation || q.explanation ? (
            <div className="border-t border-border pt-2 text-secondary">
              <span className="font-semibold text-foreground">
                Explanation:{" "}
              </span>
              <RichMarkdown
                text={q.solution.explanation ?? q.explanation ?? ""}
                inline
              />
            </div>
          ) : null}

          {itemResult?.feedback ? (
            <div
              data-testid={`feedback-${q.id}`}
              className="rounded-md border border-primary-border bg-primary-soft px-3 py-2 text-foreground"
            >
              <div className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-primary-text uppercase">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>
                  {itemResult.gradedBy === "mcp_ai_draft"
                    ? "AI Tutor Feedback"
                    : itemResult.gradedBy === "self"
                      ? "Self-Assessment Note"
                      : "Feedback"}
                </span>
              </div>
              <RichMarkdown text={itemResult.feedback} />
            </div>
          ) : null}

          {canSelfGrade ? (
            <div className="mt-2 border-t border-border pt-2.5 print:hidden">
              <div className="mb-1.5 text-[11.5px] font-semibold text-foreground">
                Self-grade this open-ended response (0–{q.points} pts)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={q.points}
                  step="0.5"
                  aria-label={`Self-grade points for ${q.id}`}
                  value={selfPoints}
                  onChange={(e) => setSelfPoints(e.target.value)}
                  className="w-24 rounded-md border border-border-strong bg-surface px-2.5 py-1 font-mono text-[12.5px] text-foreground"
                />
                <input
                  type="text"
                  placeholder="Optional reflection note…"
                  value={selfNote}
                  onChange={(e) => setSelfNote(e.target.value)}
                  className="min-w-[180px] flex-1 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-[12.5px] text-foreground"
                />
                <Button
                  type="button"
                  variant="default"
                  disabled={isSelfGrading}
                  onClick={() => {
                    const parsed = Number(selfPoints);
                    if (
                      !Number.isFinite(parsed) ||
                      parsed < 0 ||
                      parsed > q.points
                    ) {
                      toast.error(`Enter a score between 0 and ${q.points}.`);
                      return;
                    }
                    onSelfGrade(q.id, parsed, selfNote.trim() || undefined);
                  }}
                >
                  Save self-grade
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

interface QuestionMiniMapProps {
  questions: Array<{ question: AnyQuestion; displayNumber: string }>;
  answers: Record<string, unknown>;
  flaggedIds: Set<string>;
  activeQuestionId: string | null;
  submitted: boolean;
  itemsByQuestionId: Map<string, QuizAttemptItemRecord>;
  onJumpToQuestion: (questionId: string) => void;
}

function QuestionMiniMap({
  questions,
  answers,
  flaggedIds,
  activeQuestionId,
  submitted,
  itemsByQuestionId,
  onJumpToQuestion,
}: QuestionMiniMapProps) {
  return (
    <div
      data-testid="question-minimap"
      className="grid grid-cols-3 gap-2"
      role="navigation"
      aria-label="Question navigator"
    >
      {questions.map(({ question: q, displayNumber }) => {
        const answered = isAnswered(q, answers[q.id]);
        const flagged = flaggedIds.has(q.id);
        const isActive = activeQuestionId === q.id;
        const result = submitted ? itemsByQuestionId.get(q.id) : undefined;

        let tileTone =
          "border-border bg-background text-foreground hover:border-border-hover hover:bg-surface-hover";
        let indicator: React.ReactNode = (
          <span
            aria-label="Unanswered"
            className="font-mono text-[13px] leading-none tracking-[-0.1em] text-muted-foreground"
          >
            --
          </span>
        );

        if (submitted && result) {
          if (result.gradedBy === "pending") {
            tileTone =
              "border-border-strong bg-surface-elevated text-secondary hover:bg-surface-hover";
            indicator = (
              <Clock
                className="h-3.5 w-3.5 text-secondary"
                aria-label="Pending grading"
                aria-hidden={undefined}
              />
            );
          } else if (result.isCorrect) {
            tileTone =
              "border-primary-border bg-primary-soft text-primary-text hover:opacity-90";
            indicator = (
              <Check
                className="h-3.5 w-3.5 text-primary-text"
                strokeWidth={2.6}
                aria-label="Correct"
                aria-hidden={undefined}
              />
            );
          } else if (result.pointsAwarded > 0) {
            tileTone =
              "border-amber-500/40 bg-amber-500/12 text-amber-500 hover:opacity-90";
            indicator = (
              <span
                aria-label="Partial credit"
                className="font-mono text-[10.5px] leading-none font-semibold"
              >
                {result.pointsAwarded}/{result.maxPoints}
              </span>
            );
          } else {
            tileTone =
              "border-destructive-border bg-destructive-bg text-destructive hover:opacity-90";
            indicator = (
              <X
                className="h-3.5 w-3.5 text-destructive"
                strokeWidth={2.5}
                aria-label="Incorrect"
                aria-hidden={undefined}
              />
            );
          }
        } else if (answered) {
          tileTone =
            "border-primary-border/70 bg-primary-soft/60 text-foreground hover:bg-primary-soft";
          indicator = (
            <Check
              className="h-3.5 w-3.5 text-primary-text"
              strokeWidth={2.6}
              aria-label="Answered"
              aria-hidden={undefined}
            />
          );
        }

        const shortLabel = displayNumber.replace("(", "").replace(")", "");

        return (
          <button
            key={q.id}
            type="button"
            data-testid={`minimap-tile-${q.id}`}
            aria-current={isActive ? "step" : undefined}
            title={`Question ${displayNumber}${flagged ? " (flagged)" : ""}`}
            onClick={() => onJumpToQuestion(q.id)}
            className={cn(
              "relative flex h-[54px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 transition-colors",
              tileTone,
              isActive &&
                "border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]",
            )}
          >
            {flagged && !submitted ? (
              <span
                aria-label="Flagged"
                className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-amber-500"
              />
            ) : null}
            <span className="font-mono text-[12.5px] leading-none font-semibold text-primary-text">
              {shortLabel}
            </span>
            <span className="flex h-4 items-center justify-center">
              {indicator}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface QuizPlayerProps {
  document: DocumentMetadata;
  entitlements?: WorkspaceEntitlementsSummary;
  featureUsage?: WorkspaceFeatureUsageSummary;
  attemptId?: string | null;
  onChangeAttemptId?: (attemptId: string | null) => void;
  publicQuiz?: QuizDocumentResponse;
  publicPasscode?: string;
  authenticated?: boolean;
  onSaveGuestAttempt?: (attempt: QuizAttemptDetail) => void;
  onAttemptCompleted?: () => void;
  onOpenUpgrade?: () => void;
}

function readStoredPublicAttempt(documentId: string): QuizAttemptDetail | null {
  try {
    const raw = window.sessionStorage.getItem(
      `hd-public-attempt:${documentId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QuizAttemptDetail;
    if (
      parsed &&
      parsed.documentId === documentId &&
      typeof parsed.id === "string"
    ) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStoredPublicAttempt(
  documentId: string,
  attempt: QuizAttemptDetail | null,
) {
  try {
    const key = `hd-public-attempt:${documentId}`;
    if (!attempt) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(attempt));
    }
  } catch {
    // ignore storage errors
  }
}

function readStoredFlags(attemptId: string | null): Set<string> {
  if (!attemptId) return new Set();
  try {
    const raw = window.sessionStorage.getItem(`hd-quiz-flags:${attemptId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === "string"));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

export function QuizPlayer({
  document: doc,
  entitlements,
  featureUsage,
  attemptId,
  onChangeAttemptId,
  publicQuiz,
  publicPasscode,
  authenticated = false,
  onSaveGuestAttempt,
  onAttemptCompleted,
  onOpenUpgrade,
}: QuizPlayerProps) {
  const isPublic = Boolean(publicQuiz);
  const canUseExamMode = isPublic || (entitlements?.canUseExamMode ?? true);
  const maxExamRuns = isPublic ? null : (entitlements?.maxExamRuns ?? null);
  const examRunsUsed = featureUsage?.examRunsUsed ?? 0;
  const examRunsRemaining =
    maxExamRuns === null ? null : Math.max(0, maxExamRuns - examRunsUsed);
  const examModeLocked =
    !isPublic &&
    (!canUseExamMode || (examRunsRemaining !== null && examRunsRemaining <= 0));

  const maxPdfExports = isPublic ? null : (entitlements?.maxPdfExports ?? null);
  const pdfExportsUsed = featureUsage?.pdfExportsUsed ?? 0;
  const pdfExportsRemaining =
    maxPdfExports === null ? null : Math.max(0, maxPdfExports - pdfExportsUsed);
  const pdfExportLocked =
    !isPublic &&
    (!(entitlements?.canExportPdf ?? true) ||
      (pdfExportsRemaining !== null && pdfExportsRemaining <= 0));
  const showPrintWatermark =
    !isPublic && Boolean(entitlements?.pdfExportWatermark);

  const queryClient = useQueryClient();
  const [selectedMode, setSelectedMode] = useState<QuizMode>("practice");

  useEffect(() => {
    if (examModeLocked && selectedMode === "exam") {
      setSelectedMode("practice");
    }
  }, [examModeLocked, selectedMode]);
  const [localPublicAttempt, setLocalPublicAttempt] =
    useState<QuizAttemptDetail | null>(() =>
      isPublic ? readStoredPublicAttempt(doc.id) : null,
    );
  const [uncontrolledAttemptId, setUncontrolledAttemptId] = useState<
    string | null
  >(null);
  const activeAttemptId = isPublic
    ? (localPublicAttempt?.id ?? null)
    : onChangeAttemptId !== undefined
      ? (attemptId ?? null)
      : uncontrolledAttemptId;
  const setActiveAttemptId = useCallback(
    (nextId: string | null) => {
      if (isPublic) {
        if (!nextId) {
          setLocalPublicAttempt(null);
          writeStoredPublicAttempt(doc.id, null);
        }
        return;
      }
      if (onChangeAttemptId) {
        onChangeAttemptId(nextId);
      } else {
        setUncontrolledAttemptId(nextId);
      }
    },
    [isPublic, doc.id, onChangeAttemptId],
  );
  const [answers, setAnswers] = useState<Record<string, unknown>>(() =>
    isPublic ? (readStoredPublicAttempt(doc.id)?.answers ?? {}) : {},
  );
  const [confidenceByQuestion, setConfidenceByQuestion] = useState<
    Record<string, QuestionConfidence>
  >(() =>
    isPublic ? (readStoredPublicAttempt(doc.id)?.confidence ?? {}) : {},
  );
  const [attachmentsByQuestion, setAttachmentsByQuestion] = useState<
    Record<string, AttemptWorkAttachment[]>
  >({});
  const [previewAttachment, setPreviewAttachment] =
    useState<AttemptWorkAttachment | null>(null);
  const [uploadingPhotoQuestionId, setUploadingPhotoQuestionId] = useState<
    string | null
  >(null);
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() =>
    readStoredFlags(activeAttemptId),
  );
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const [confirmBlankOpen, setConfirmBlankOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollSpyLockedRef = useRef(false);
  const scrollSpyUnlockTimerRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);
  const attemptVersionRef = useRef<number>(1);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pendingSaveRef = useRef<{
    attemptId: string;
    answers: Record<string, unknown>;
    confidence: Record<string, QuestionConfidence>;
  } | null>(null);
  const latestAnswersRef = useRef<Record<string, unknown>>(answers);
  latestAnswersRef.current = answers;
  const latestConfidenceRef = useRef<Record<string, QuestionConfidence>>(
    confidenceByQuestion,
  );
  latestConfidenceRef.current = confidenceByQuestion;
  const latestElapsedSecRef = useRef(0);
  latestElapsedSecRef.current = elapsedSec;

  // Reset local player UI state when switching quizzes or attempts.
  useEffect(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = undefined;
    }
    pendingSaveRef.current = null;
    if (!isPublic) {
      setAnswers({});
      setConfidenceByQuestion({});
      setAttachmentsByQuestion({});
    }
    setPreviewAttachment(null);
    setFlaggedIds(readStoredFlags(activeAttemptId));
    setActiveQuestionId(null);
    setMobileMapOpen(false);
    setElapsedSec(0);
    setCopiedPrompt(false);
  }, [doc.id, activeAttemptId, isPublic]);

  const quizQuery = useQuery({
    queryKey: documentKeys.quiz(doc.id),
    queryFn: async ({ signal }) => {
      const res = await getQuizDocument(
        doc.id,
        { includeAttempts: true },
        signal,
      );
      if (res.attempts) {
        queryClient.setQueryData(documentKeys.attempts(doc.id), {
          attempts: res.attempts,
        });
      }
      return res;
    },
    enabled: !isPublic && !activeAttemptId,
  });

  const attemptsQuery = useQuery({
    queryKey: documentKeys.attempts(doc.id),
    queryFn: ({ signal }) => listAttempts(doc.id, signal),
    enabled: !isPublic && (Boolean(activeAttemptId) || !quizQuery.isPending),
  });

  const attemptDetailQuery = useQuery({
    queryKey: documentKeys.attemptDetail(activeAttemptId ?? ""),
    queryFn: ({ signal }) => getAttemptDetail(activeAttemptId!, signal),
    enabled: !isPublic && Boolean(activeAttemptId),
  });

  // Sync local answers & version when loading an attempt detail.
  const loadedAttempt = isPublic
    ? localPublicAttempt
    : (attemptDetailQuery.data ?? null);
  const activeAttempt =
    loadedAttempt && loadedAttempt.documentId === doc.id ? loadedAttempt : null;
  useEffect(() => {
    const targetQuiz = activeAttempt?.quiz ?? publicQuiz?.quiz ?? quizQuery.data?.quiz;
    if (!targetQuiz) return;
    if (hasMathSyntax(JSON.stringify(targetQuiz))) {
      void preloadKatex();
    }
  }, [activeAttempt?.quiz, publicQuiz?.quiz, quizQuery.data?.quiz]);
  useEffect(() => {
    if (!activeAttempt) return;
    attemptVersionRef.current = activeAttempt.version;
    setAnswers(activeAttempt.answers ?? {});
    setConfidenceByQuestion(activeAttempt.confidence ?? {});
    setAttachmentsByQuestion(activeAttempt.attachments ?? {});
    if (activeAttempt.status === "in_progress") {
      const startMs = Date.parse(activeAttempt.startedAt);
      if (Number.isFinite(startMs)) {
        setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
      }
    } else if (activeAttempt.durationSec !== null) {
      setElapsedSec(activeAttempt.durationSec);
    }
  }, [activeAttempt?.id, activeAttempt?.status]);

  // Refetch submitted attempt automatically when returning to tab (e.g. after Claude/ChatGPT MCP grading!).
  useEffect(() => {
    if (
      isPublic ||
      !activeAttemptId ||
      activeAttempt?.status === "in_progress"
    ) {
      return;
    }
    const onFocus = () => {
      void queryClient.invalidateQueries({
        queryKey: documentKeys.attemptDetail(activeAttemptId),
      });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isPublic, activeAttemptId, activeAttempt?.status, queryClient]);

  // Live timer while attempt is in progress.
  useEffect(() => {
    if (!activeAttempt || activeAttempt.status !== "in_progress") return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeAttempt?.id, activeAttempt?.status]);

  const startMutation = useMutation({
    mutationFn: async (mode: QuizMode): Promise<QuizAttemptDetail> => {
      if (isPublic && publicQuiz) {
        const now = new Date().toISOString();
        return {
          id: `pub_${Math.random().toString(36).slice(2, 12)}`,
          workspaceId: "",
          documentId: doc.id,
          documentTitle: doc.title,
          documentVersion: doc.version,
          userId: "guest",
          assignmentId: null,
          mode,
          status: "in_progress",
          startedAt: now,
          submittedAt: null,
          durationSec: null,
          autoScore: 0,
          manualScore: 0,
          finalScore: 0,
          maxScore: 0,
          scorePercent: 0,
          overallFeedback: null,
          version: 1,
          updatedAt: now,
          answers: {},
          items: [],
          quiz: publicQuiz.quiz,
          solutionsStripped: true,
          pendingManualCount: 0,
          deepLinks: null,
        };
      }
      return startQuizAttempt({ documentId: doc.id, mode });
    },
    onSuccess: async (started) => {
      attemptVersionRef.current = started.version;
      if (isPublic) {
        setLocalPublicAttempt(started);
        setAnswers({});
        setElapsedSec(0);
        writeStoredPublicAttempt(doc.id, started);
        return;
      }
      queryClient.setQueryData(documentKeys.attemptDetail(started.id), started);
      setActiveAttemptId(started.id);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: documentKeys.attempts(doc.id),
        }),
        ...(started.mode === "exam"
          ? [
              queryClient.invalidateQueries({
                queryKey: documentKeys.session(),
              }),
              queryClient.invalidateQueries({
                queryKey: documentKeys.billing(),
              }),
            ]
          : []),
      ]);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not start quiz attempt.",
      );
      if (
        err instanceof ApiClientError &&
        err.code === "PLAN_UPGRADE_REQUIRED"
      ) {
        onOpenUpgrade?.();
      }
    },
  });

  const pdfExportMutation = useMutation({
    mutationFn: () => consumeDocumentPdfExport(doc.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.session() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.billing() }),
      ]);
      window.print();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to export PDF.");
      if (
        err instanceof ApiClientError &&
        err.code === "PLAN_UPGRADE_REQUIRED"
      ) {
        onOpenUpgrade?.();
      }
    },
  });

  const handlePrintPdf = () => {
    if (isPublic || maxPdfExports === null) {
      window.print();
      return;
    }
    if (pdfExportLocked) {
      if (onOpenUpgrade) {
        onOpenUpgrade();
      } else {
        toast.error(
          "You've used all free PDF exports. Upgrade to Bloom or grab a $9.99 Semester Pass.",
        );
      }
      return;
    }
    pdfExportMutation.mutate();
  };

  const autosaveMutation = useMutation({
    mutationFn: (payload: {
      attemptId: string;
      version: number;
      answers: Record<string, unknown>;
      confidence: Record<string, QuestionConfidence>;
      durationSec: number;
    }) => saveAttemptProgress(payload),
    onSuccess: (saved) => {
      attemptVersionRef.current = saved.version;
      pendingSaveRef.current = null;
    },
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: async (input: { questionId: string; file: File }) => {
      if (!activeAttempt || isPublic) {
        throw new Error("Sign in and start an attempt to upload work photos.");
      }
      setUploadingPhotoQuestionId(input.questionId);
      return uploadAttemptWorkAttachment({
        attemptId: activeAttempt.id,
        questionId: input.questionId,
        file: input.file,
      });
    },
    onSuccess: (res) => {
      setAttachmentsByQuestion(res.attachments);
      if (activeAttempt) {
        queryClient.setQueryData<QuizAttemptDetail>(
          documentKeys.attemptDetail(activeAttempt.id),
          (prev) => (prev ? { ...prev, attachments: res.attachments } : prev),
        );
      }
      toast.success("Handwritten work photo attached.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not upload photo.",
      );
    },
    onSettled: () => {
      setUploadingPhotoQuestionId(null);
    },
  });

  const deletePhotoMutation = useMutation({
    mutationFn: async (attachmentId: string) => {
      if (!activeAttempt || isPublic) throw new Error("No active attempt.");
      return deleteAttemptWorkAttachment({
        attemptId: activeAttempt.id,
        attachmentId,
      });
    },
    onSuccess: (res) => {
      setAttachmentsByQuestion(res.attachments);
      if (activeAttempt) {
        queryClient.setQueryData<QuizAttemptDetail>(
          documentKeys.attemptDetail(activeAttempt.id),
          (prev) => (prev ? { ...prev, attachments: res.attachments } : prev),
        );
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not remove photo.",
      );
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!activeAttempt) throw new Error("No active attempt.");
      if (isPublic) {
        return gradePublicQuiz({
          documentId: doc.id,
          answers,
          mode: activeAttempt.mode,
          durationSec: elapsedSec,
          passcode: publicPasscode,
        });
      }
      return submitQuizAttempt({
        attemptId: activeAttempt.id,
        version: attemptVersionRef.current,
        answers,
        confidence: confidenceByQuestion,
        durationSec: elapsedSec,
      });
    },
    onSuccess: async (graded) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = undefined;
      }
      pendingSaveRef.current = null;
      attemptVersionRef.current = graded.version;
      if (isPublic) {
        setLocalPublicAttempt(graded);
        writeStoredPublicAttempt(doc.id, graded);
      } else {
        queryClient.setQueryData(documentKeys.attemptDetail(graded.id), graded);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: documentKeys.attempts(doc.id),
          }),
          queryClient.invalidateQueries({ queryKey: documentKeys.growth() }),
          queryClient.invalidateQueries({ queryKey: documentKeys.mistakes() }),
        ]);
      }
      onAttemptCompleted?.();
      toast.success(
        graded.pendingManualCount > 0
          ? `Submitted! Auto-graded ${graded.autoScore}/${graded.maxScore}. ${graded.pendingManualCount} open-ended question(s) ready for review.`
          : `Graded! Score: ${graded.finalScore}/${graded.maxScore} (${graded.scorePercent}%).`,
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to submit quiz.",
      );
    },
  });

  const selfGradeMutation = useMutation({
    mutationFn: async (input: {
      questionId: string;
      pointsAwarded: number;
      feedback?: string;
    }): Promise<QuizAttemptDetail> => {
      if (!activeAttempt) throw new Error("No active attempt.");
      if (isPublic) {
        const nextItems = activeAttempt.items.map((item) => {
          if (item.questionId !== input.questionId) return item;
          const clamped = Math.max(
            0,
            Math.min(item.maxPoints, input.pointsAwarded),
          );
          return {
            ...item,
            pointsAwarded: clamped,
            isCorrect: clamped >= item.maxPoints,
            gradedBy: "self" as const,
            feedback: input.feedback ?? item.feedback,
          };
        });
        const manualScore =
          Math.round(
            nextItems
              .filter((i) => i.gradedBy !== "auto" && i.gradedBy !== "pending")
              .reduce((sum, i) => sum + i.pointsAwarded, 0) * 100,
          ) / 100;
        const finalScore =
          Math.round((activeAttempt.autoScore + manualScore) * 100) / 100;
        const pendingManualCount = nextItems.filter(
          (i) => i.gradedBy === "pending",
        ).length;
        const scorePercent =
          activeAttempt.maxScore > 0
            ? Math.round((finalScore / activeAttempt.maxScore) * 1000) / 10
            : 0;
        return {
          ...activeAttempt,
          items: nextItems,
          manualScore,
          finalScore,
          scorePercent,
          pendingManualCount,
          status: pendingManualCount > 0 ? "submitted" : "graded",
          version: activeAttempt.version + 1,
        };
      }
      return selfGradeAttemptItem({
        attemptId: activeAttempt.id,
        version: attemptVersionRef.current,
        ...input,
      });
    },
    onSuccess: async (updated) => {
      attemptVersionRef.current = updated.version;
      if (isPublic) {
        setLocalPublicAttempt(updated);
        writeStoredPublicAttempt(doc.id, updated);
      } else {
        queryClient.setQueryData(
          documentKeys.attemptDetail(updated.id),
          updated,
        );
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: documentKeys.attempts(doc.id),
          }),
          queryClient.invalidateQueries({ queryKey: documentKeys.growth() }),
          queryClient.invalidateQueries({ queryKey: documentKeys.mistakes() }),
        ]);
      }
      toast.success("Self-grade saved.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to save self-grade.",
      );
    },
  });

  const scheduleAttemptAutosave = useCallback(
    (
      nextAnswers: Record<string, unknown>,
      nextConfidence: Record<string, QuestionConfidence>,
    ) => {
      if (!activeAttempt || activeAttempt.status !== "in_progress") return;
      if (isPublic) {
        const updated: QuizAttemptDetail = {
          ...activeAttempt,
          answers: nextAnswers,
          confidence: nextConfidence,
        };
        setLocalPublicAttempt(updated);
        writeStoredPublicAttempt(doc.id, updated);
        return;
      }
      pendingSaveRef.current = {
        attemptId: activeAttempt.id,
        answers: nextAnswers,
        confidence: nextConfidence,
      };
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = undefined;
        autosaveMutation.mutate({
          attemptId: activeAttempt.id,
          version: attemptVersionRef.current,
          answers: nextAnswers,
          confidence: nextConfidence,
          durationSec: latestElapsedSecRef.current,
        });
      }, 500);
    },
    [activeAttempt, autosaveMutation, isPublic, doc.id],
  );

  const handleChangeAnswer = useCallback(
    (questionId: string, value: unknown) => {
      setAnswers((prev) => {
        const next = { ...prev, [questionId]: value };
        scheduleAttemptAutosave(next, latestConfidenceRef.current);
        return next;
      });
    },
    [scheduleAttemptAutosave],
  );

  const handleChangeConfidence = useCallback(
    (questionId: string, nextValue: QuestionConfidence | null) => {
      setConfidenceByQuestion((prev) => {
        const next = { ...prev };
        if (nextValue === null) {
          delete next[questionId];
        } else {
          next[questionId] = nextValue;
        }
        scheduleAttemptAutosave(latestAnswersRef.current, next);
        return next;
      });
    },
    [scheduleAttemptAutosave],
  );

  // Flush any pending unsaved answers if the user refreshes or closes the tab.
  useEffect(() => {
    const flushPending = () => {
      const pending = pendingSaveRef.current;
      if (!pending) return;
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = undefined;
      }
      pendingSaveRef.current = null;
      void saveAttemptProgress({
        attemptId: pending.attemptId,
        version: attemptVersionRef.current,
        answers: pending.answers,
        confidence: pending.confidence,
        durationSec: latestElapsedSecRef.current,
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", flushPending);
    return () => {
      window.removeEventListener("pagehide", flushPending);
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = undefined;
      }
    };
  }, []);

  const quizData: AnyQuiz | null =
    activeAttempt?.quiz ??
    (isPublic ? publicQuiz?.quiz : quizQuery.data?.quiz) ??
    null;
  const flatQuestions = useMemo(
    () => (quizData ? flattenAnyQuiz(quizData) : []),
    [quizData],
  );
  const unansweredQuestions = useMemo(
    () =>
      flatQuestions.filter(
        (entry) =>
          !isAnswered(
            entry.question,
            answers[entry.question.id],
            attachmentsByQuestion[entry.question.id],
          ),
      ),
    [flatQuestions, answers, attachmentsByQuestion],
  );
  const answeredCount = flatQuestions.length - unansweredQuestions.length;

  const handleRequestSubmit = useCallback(() => {
    if (submitMutation.isPending) return;
    if (unansweredQuestions.length > 0) {
      setConfirmBlankOpen(true);
      return;
    }
    submitMutation.mutate();
  }, [submitMutation, unansweredQuestions.length]);

  const itemsByQuestionId = useMemo(() => {
    const map = new Map<string, QuizAttemptItemRecord>();
    for (const item of activeAttempt?.items ?? []) {
      map.set(item.questionId, item);
    }
    return map;
  }, [activeAttempt?.items]);

  const handleToggleFlag = useCallback(
    (questionId: string) => {
      setFlaggedIds((prev) => {
        const next = new Set(prev);
        if (next.has(questionId)) {
          next.delete(questionId);
        } else {
          next.add(questionId);
        }
        if (activeAttemptId) {
          try {
            window.sessionStorage.setItem(
              `hd-quiz-flags:${activeAttemptId}`,
              JSON.stringify([...next]),
            );
          } catch {
            // ignore storage errors
          }
        }
        return next;
      });
    },
    [activeAttemptId],
  );

  const handleJumpToQuestion = useCallback((questionId: string) => {
    scrollSpyLockedRef.current = true;
    if (scrollSpyUnlockTimerRef.current) {
      clearTimeout(scrollSpyUnlockTimerRef.current);
    }
    setActiveQuestionId(questionId);
    setMobileMapOpen(false);
    const el = document.getElementById(`quiz-q-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const root = scrollContainerRef.current;
    const unlock = () => {
      scrollSpyLockedRef.current = false;
      if (scrollSpyUnlockTimerRef.current) {
        clearTimeout(scrollSpyUnlockTimerRef.current);
        scrollSpyUnlockTimerRef.current = undefined;
      }
    };
    if (root) {
      root.addEventListener("scrollend", unlock, { once: true });
    }
    scrollSpyUnlockTimerRef.current = setTimeout(() => {
      if (root) {
        root.removeEventListener("scrollend", unlock);
      }
      unlock();
    }, 800);
  }, []);

  // Track which question card is currently in view for the mini-map highlight
  // without fighting programmatic smooth-scroll jumps from clicking tiles.
  useEffect(() => {
    if (!activeAttempt || flatQuestions.length === 0) return;
    setActiveQuestionId((prev) => prev ?? flatQuestions[0].question.id);
    const root = scrollContainerRef.current;
    if (!root) return;

    let rafId = 0;

    const syncActiveFromScroll = () => {
      rafId = 0;
      if (scrollSpyLockedRef.current) return;

      const nodes = root.querySelectorAll<HTMLElement>("[data-question-id]");
      if (nodes.length === 0) return;

      const atBottom =
        root.scrollTop + root.clientHeight >= root.scrollHeight - 8;
      if (atBottom) {
        const lastId = nodes[nodes.length - 1]?.dataset.questionId;
        if (lastId) {
          setActiveQuestionId((prev) => (prev === lastId ? prev : lastId));
        }
        return;
      }

      const rootTop = root.getBoundingClientRect().top;
      const anchorOffset = 120;
      let nextId = nodes[0]?.dataset.questionId ?? null;

      for (const node of nodes) {
        const relTop = node.getBoundingClientRect().top - rootTop;
        if (relTop <= anchorOffset) {
          nextId = node.dataset.questionId ?? nextId;
        } else {
          break;
        }
      }

      if (nextId) {
        setActiveQuestionId((prev) => (prev === nextId ? prev : nextId));
      }
    };

    const handleScroll = () => {
      if (scrollSpyLockedRef.current || rafId !== 0) return;
      rafId = window.requestAnimationFrame(syncActiveFromScroll);
    };

    const handleUserScrollIntent = () => {
      if (!scrollSpyLockedRef.current) return;
      scrollSpyLockedRef.current = false;
      if (scrollSpyUnlockTimerRef.current) {
        clearTimeout(scrollSpyUnlockTimerRef.current);
        scrollSpyUnlockTimerRef.current = undefined;
      }
    };

    root.addEventListener("scroll", handleScroll, { passive: true });
    root.addEventListener("wheel", handleUserScrollIntent, { passive: true });
    root.addEventListener("touchstart", handleUserScrollIntent, {
      passive: true,
    });

    return () => {
      root.removeEventListener("scroll", handleScroll);
      root.removeEventListener("wheel", handleUserScrollIntent);
      root.removeEventListener("touchstart", handleUserScrollIntent);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      if (scrollSpyUnlockTimerRef.current) {
        clearTimeout(scrollSpyUnlockTimerRef.current);
        scrollSpyUnlockTimerRef.current = undefined;
      }
    };
  }, [activeAttempt?.id, flatQuestions]);

  const handleCopyPrompt = async (promptText: string) => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      toast.success("Grading prompt copied for any LLM.");
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      toast.error("Unable to copy prompt.");
    }
  };

  if (
    !isPublic &&
    (quizQuery.isLoading ||
      (Boolean(activeAttemptId) && attemptDetailQuery.isPending))
  ) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-8 text-[13px] text-muted-foreground">
        {activeAttemptId ? "Loading attempt…" : "Loading quiz…"}
      </div>
    );
  }

  if (
    !isPublic &&
    activeAttemptId &&
    (attemptDetailQuery.error ||
      (loadedAttempt && loadedAttempt.documentId !== doc.id))
  ) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background p-8 text-center">
        <p className="m-0 text-[13px] text-destructive">
          {attemptDetailQuery.error instanceof Error
            ? attemptDetailQuery.error.message
            : "This attempt could not be found for this quiz."}
        </p>
        <Button
          type="button"
          variant="default"
          onClick={() => setActiveAttemptId(null)}
        >
          Back to quiz
        </Button>
      </div>
    );
  }

  if (quizQuery.error || !quizData) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background p-8 text-[13px] text-destructive">
        {quizQuery.error instanceof Error
          ? quizQuery.error.message
          : "Unable to load quiz."}
      </div>
    );
  }

  const submitted = Boolean(
    activeAttempt && activeAttempt.status !== "in_progress",
  );
  const isFocusedExam = Boolean(
    activeAttempt && activeAttempt.mode === "exam" && !submitted,
  );
  const timeLimitSec = quizData.settings?.timeLimitSec ?? null;
  const remainingSec =
    timeLimitSec !== null && activeAttempt?.mode === "exam"
      ? Math.max(0, timeLimitSec - elapsedSec)
      : null;
  const totalPoints = flatQuestions.reduce(
    (sum, entry) => sum + (entry.question.points ?? 1),
    0,
  );
  const attempts = attemptsQuery.data?.attempts ?? [];
  const completedAttempts = attempts.filter((a) => a.status !== "in_progress");
  const bestScorePercent =
    completedAttempts.length > 0
      ? Math.max(...completedAttempts.map((a) => a.scorePercent))
      : null;

  const renderItems = (items: PublicQuizItem[]) => {
    let top = 0;
    return items.map((item) => {
      top += 1;
      if (item.type === "stimulus_group") {
        const groupNum = top;
        return (
          <section
            key={item.id}
            data-testid={`stimulus-group-${item.id}`}
            className="space-y-3 rounded-xl border border-border-strong bg-surface-sub p-4"
          >
            <div className="border-b border-border pb-3">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="rounded bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-text">
                  Passage / Stimulus {groupNum}
                </span>
                {item.title ? (
                  <h3 className="m-0 text-[14px] font-semibold text-foreground">
                    {item.title}
                  </h3>
                ) : null}
              </div>
              {item.stimulus.markdown ? (
                <RichMarkdown text={item.stimulus.markdown} />
              ) : null}
              {item.stimulus.svg ? <SafeSvg svg={item.stimulus.svg} /> : null}
              {item.stimulus.code ? (
                <CodeBlock
                  language={item.stimulus.code.language}
                  filename={item.stimulus.code.filename}
                  content={item.stimulus.code.content}
                />
              ) : null}
            </div>
            <div className="space-y-3">
              {item.questions.map((subQ, subIdx) => (
                <QuestionCard
                  key={subQ.id}
                  question={subQ}
                  displayNumber={`${groupNum}(${String.fromCharCode(97 + (subIdx % 26))})`}
                  mode={activeAttempt?.mode ?? selectedMode}
                  submitted={submitted}
                  answer={answers[subQ.id]}
                  confidence={confidenceByQuestion[subQ.id] ?? null}
                  attachments={
                    itemsByQuestionId.get(subQ.id)?.attachments ??
                    attachmentsByQuestion[subQ.id] ??
                    []
                  }
                  canUploadWorkPhoto={!isPublic && Boolean(activeAttempt)}
                  isUploadingWorkPhoto={uploadingPhotoQuestionId === subQ.id}
                  flagged={flaggedIds.has(subQ.id)}
                  itemResult={itemsByQuestionId.get(subQ.id)}
                  showHintsInPractice={
                    quizData.settings?.showHintsInPractice ?? true
                  }
                  allowSelfGradeInPractice={
                    quizData.settings?.allowSelfGradeInPractice ?? true
                  }
                  isSelfGrading={selfGradeMutation.isPending}
                  onToggleFlag={handleToggleFlag}
                  onChangeConfidence={handleChangeConfidence}
                  onUploadWorkPhoto={(questionId, file) =>
                    uploadPhotoMutation.mutate({ questionId, file })
                  }
                  onDeleteWorkPhoto={(attachmentId) =>
                    deletePhotoMutation.mutate(attachmentId)
                  }
                  onPreviewWorkPhoto={setPreviewAttachment}
                  onChangeAnswer={handleChangeAnswer}
                  onSelfGrade={(questionId, pointsAwarded, feedback) =>
                    selfGradeMutation.mutate({
                      questionId,
                      pointsAwarded,
                      feedback,
                    })
                  }
                />
              ))}
            </div>
          </section>
        );
      }

      return (
        <QuestionCard
          key={item.id}
          question={item}
          displayNumber={String(top)}
          mode={activeAttempt?.mode ?? selectedMode}
          submitted={submitted}
          answer={answers[item.id]}
          confidence={confidenceByQuestion[item.id] ?? null}
          attachments={
            itemsByQuestionId.get(item.id)?.attachments ??
            attachmentsByQuestion[item.id] ??
            []
          }
          canUploadWorkPhoto={!isPublic && Boolean(activeAttempt)}
          isUploadingWorkPhoto={uploadingPhotoQuestionId === item.id}
          flagged={flaggedIds.has(item.id)}
          itemResult={itemsByQuestionId.get(item.id)}
          showHintsInPractice={quizData.settings?.showHintsInPractice ?? true}
          allowSelfGradeInPractice={
            quizData.settings?.allowSelfGradeInPractice ?? true
          }
          isSelfGrading={selfGradeMutation.isPending}
          onToggleFlag={handleToggleFlag}
          onChangeConfidence={handleChangeConfidence}
          onUploadWorkPhoto={(questionId, file) =>
            uploadPhotoMutation.mutate({ questionId, file })
          }
          onDeleteWorkPhoto={(attachmentId) =>
            deletePhotoMutation.mutate(attachmentId)
          }
          onPreviewWorkPhoto={setPreviewAttachment}
          onChangeAnswer={handleChangeAnswer}
          onSelfGrade={(questionId, pointsAwarded, feedback) =>
            selfGradeMutation.mutate({ questionId, pointsAwarded, feedback })
          }
        />
      );
    });
  };

  return (
    <div
      ref={scrollContainerRef}
      id="quiz-player"
      className="quiz-printable library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto rounded-xl border border-border bg-background"
    >
      <div
        className={cn(
          "mx-auto w-full print:block print:max-w-none print:p-0",
          activeAttempt
            ? "max-w-[1080px] p-4 sm:p-6 lg:grid lg:grid-cols-[minmax(0,1fr)_224px] lg:items-start lg:gap-5"
            : "max-w-[780px] px-4 py-6 sm:px-8 sm:py-10",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 flex-col",
            activeAttempt ? "gap-5" : "gap-7",
          )}
        >
          {activeAttempt ? (
            /* Compact Header Card while taking / reviewing a quiz */
            <div className="rounded-xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {!isFocusedExam ? (
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-text">
                        <BookOpenLine className="h-3 w-3" aria-hidden="true" />
                        Quiz · {flatQuestions.length}{" "}
                        {flatQuestions.length === 1 ? "question" : "questions"}
                      </span>
                      {doc.subject ? (
                        <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-secondary">
                          {doc.subject}
                        </span>
                      ) : null}
                      {doc.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px] text-muted-foreground"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <h1 className="m-0 text-[18px] font-semibold tracking-[-0.3px] text-foreground">
                    {quizData.title}
                  </h1>
                  {quizData.description ? (
                    <div className="mt-1.5 text-[13px] text-secondary">
                      <RichMarkdown text={quizData.description} />
                    </div>
                  ) : null}
                </div>

                {!isFocusedExam ? (
                  <div className="flex shrink-0 items-center gap-1.5 print:hidden">
                    <Button
                      id="print-pdf-btn"
                      type="button"
                      variant="default"
                      disabled={pdfExportMutation.isPending}
                      title={
                        pdfExportLocked
                          ? "Free PDF exports used — upgrade to Bloom for unlimited unbranded exports"
                          : pdfExportsRemaining !== null
                            ? `Print or save as PDF (${pdfExportsRemaining} free left)`
                            : "Print or save as PDF"
                      }
                      onClick={handlePrintPdf}
                    >
                      {pdfExportLocked ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {pdfExportMutation.isPending
                          ? "Preparing…"
                          : "Print / PDF"}
                      </span>
                      {pdfExportLocked ? (
                        <span
                          data-testid="pdf-export-bloom-badge"
                          className="ml-0.5 inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-text"
                        >
                          Bloom
                        </span>
                      ) : pdfExportsRemaining !== null ? (
                        <span
                          data-testid="pdf-export-free-badge"
                          className="ml-0.5 inline-flex items-center rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] leading-none font-medium text-secondary tabular-nums"
                        >
                          {pdfExportsRemaining} free
                        </span>
                      ) : null}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            /* Pre-Start Quiz Overview */
            <>
              {/* Hero Section */}
              <header className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary-text">
                      <BookOpenLine className="h-3 w-3" aria-hidden="true" />
                      Quiz
                    </span>
                    {doc.subject ? (
                      <span className="font-medium text-secondary">
                        {doc.subject}
                      </span>
                    ) : null}
                    {doc.tags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {doc.subject ? (
                          <span
                            className="text-muted-foreground/60"
                            aria-hidden="true"
                          >
                            /
                          </span>
                        ) : null}
                        {doc.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[11.5px] text-muted-foreground"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 print:hidden">
                    <Button
                      id="print-pdf-btn"
                      type="button"
                      variant="default"
                      size="sm"
                      className="rounded-lg border-border bg-surface hover:bg-surface-hover"
                      disabled={pdfExportMutation.isPending}
                      title={
                        pdfExportLocked
                          ? "Free PDF exports used — upgrade to Bloom for unlimited unbranded exports"
                          : pdfExportsRemaining !== null
                            ? `Print or save as PDF (${pdfExportsRemaining} free left)`
                            : "Print or save as PDF"
                      }
                      onClick={handlePrintPdf}
                    >
                      {pdfExportLocked ? (
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {pdfExportMutation.isPending
                          ? "Preparing…"
                          : "Print / PDF"}
                      </span>
                      {pdfExportLocked ? (
                        <span
                          data-testid="pdf-export-bloom-badge"
                          className="ml-0.5 inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-text"
                        >
                          Bloom
                        </span>
                      ) : pdfExportsRemaining !== null ? (
                        <span
                          data-testid="pdf-export-free-badge"
                          className="ml-0.5 inline-flex items-center rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] leading-none font-medium text-secondary tabular-nums"
                        >
                          {pdfExportsRemaining} free
                        </span>
                      ) : null}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <h1 className="m-0 text-[26px] leading-[1.18] font-semibold tracking-[-0.03em] text-foreground sm:text-[30px]">
                    {quizData.title}
                  </h1>
                  {quizData.description ? (
                    <div className="max-w-[62ch] text-[14.5px] leading-[1.6] text-secondary">
                      <RichMarkdown text={quizData.description} />
                    </div>
                  ) : null}
                </div>

                {/* Quick Meta Strip */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[12.5px] text-secondary">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <LayoutGrid
                      className="h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-foreground">
                      {flatQuestions.length}
                    </span>
                    <span>
                      {flatQuestions.length === 1 ? "question" : "questions"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Sparkles
                      className="h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-foreground">
                      {totalPoints}
                    </span>
                    <span>{totalPoints === 1 ? "point" : "points"}</span>
                  </span>
                  {timeLimitSec ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-foreground">
                        {Math.round(timeLimitSec / 60)} min
                      </span>
                      <span>limit</span>
                    </span>
                  ) : null}
                  {bestScorePercent !== null ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Award
                        className="h-3.5 w-3.5 text-primary-text"
                        aria-hidden="true"
                      />
                      <span>Best</span>
                      <span className="font-medium text-primary-text">
                        {bestScorePercent}%
                      </span>
                    </span>
                  ) : null}
                </div>
              </header>

              {/* Mode Selection & Launch */}
              <section className="space-y-4 print:hidden">
                <div className="text-[12px] font-medium text-muted-foreground">
                  Choose a mode
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* Practice Mode Card */}
                  <button
                    type="button"
                    data-kubai-trigger
                    data-testid="mode-practice"
                    aria-pressed={selectedMode === "practice"}
                    onClick={() => setSelectedMode("practice")}
                    className={cn(
                      "group relative flex cursor-pointer flex-col rounded-2xl border p-5 text-left transition-all duration-150",
                      selectedMode === "practice"
                        ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                        : "border-border bg-surface hover:border-border-hover hover:bg-surface-elevated/60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors",
                            selectedMode === "practice"
                              ? "border-primary-border bg-primary-soft text-primary-text"
                              : "border-border bg-background text-secondary group-hover:text-foreground",
                          )}
                        >
                          <BookOpen className="h-5 w-5" trigger="parent" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="text-[14.5px] font-semibold tracking-[-0.01em] text-foreground">
                            Practice Mode
                          </div>
                          <div className="text-[12px] text-secondary">
                            Learn at your own pace
                          </div>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                          selectedMode === "practice"
                            ? "border-primary bg-primary text-white"
                            : "border-border-strong bg-background",
                        )}
                        aria-hidden="true"
                      >
                        {selectedMode === "practice" ? (
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        ) : null}
                      </span>
                    </div>

                    <ul className="mt-4 space-y-2 border-t border-border/70 pt-3.5 text-[12.5px] text-secondary">
                      <li className="flex items-center gap-2">
                        <Lightbulb
                          className="h-3.5 w-3.5 shrink-0 text-primary-text/80"
                          aria-hidden="true"
                        />
                        <span>Hints available anytime</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Sparkles
                          className="h-3.5 w-3.5 shrink-0 text-primary-text/80"
                          aria-hidden="true"
                        />
                        <span>Instant explanations &amp; AI review</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <RotateCcw
                          className="h-3.5 w-3.5 shrink-0 text-primary-text/80"
                          aria-hidden="true"
                        />
                        <span>Unlimited retries</span>
                      </li>
                    </ul>
                  </button>

                  {/* Exam Mode Card */}
                  <button
                    type="button"
                    data-kubai-trigger
                    data-testid="mode-exam"
                    aria-pressed={selectedMode === "exam" && !examModeLocked}
                    onClick={() => {
                      if (examModeLocked) {
                        if (onOpenUpgrade) {
                          onOpenUpgrade();
                        } else {
                          toast.error(
                            "You've used all free Exam Simulation runs. Upgrade to Bloom or grab a $9.99 Semester Pass.",
                          );
                        }
                        return;
                      }
                      setSelectedMode("exam");
                    }}
                    className={cn(
                      "group relative flex cursor-pointer flex-col rounded-2xl border p-5 text-left transition-all duration-150",
                      selectedMode === "exam" && !examModeLocked
                        ? "border-primary-border bg-primary-soft/60 ring-1 ring-primary-border/40"
                        : "border-border bg-surface hover:border-border-hover hover:bg-surface-elevated/60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors",
                            selectedMode === "exam" && !examModeLocked
                              ? "border-primary-border bg-primary-soft text-primary-text"
                              : "border-border bg-background text-secondary group-hover:text-foreground",
                          )}
                        >
                          <ShieldCheck className="h-5 w-5" trigger="parent" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="text-[14.5px] font-semibold tracking-[-0.01em] text-foreground">
                            Exam Mode
                          </div>
                          <div className="text-[12px] text-secondary">
                            Real test conditions
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {examModeLocked ? (
                          <span
                            data-testid="exam-mode-bloom-badge"
                            className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] font-semibold text-primary-text"
                          >
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            Bloom
                          </span>
                        ) : examRunsRemaining !== null ? (
                          <span
                            data-testid="exam-mode-free-badge"
                            className="inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] font-semibold text-primary-text tabular-nums"
                          >
                            {examRunsRemaining} free left
                          </span>
                        ) : null}

                        {!examModeLocked ? (
                          <span
                            className={cn(
                              "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                              selectedMode === "exam"
                                ? "border-primary bg-primary text-white"
                                : "border-border-strong bg-background",
                            )}
                            aria-hidden="true"
                          >
                            {selectedMode === "exam" ? (
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {examModeLocked && maxExamRuns !== null ? (
                      <p className="mt-4 border-t border-border/70 pt-3.5 text-[12.5px] leading-relaxed text-secondary">
                        All {maxExamRuns} free timed exam runs used. Upgrade to
                        Bloom or grab a $9.99 Semester Pass for unlimited exam
                        runs.
                      </p>
                    ) : (
                      <ul className="mt-4 space-y-2 border-t border-border/70 pt-3.5 text-[12.5px] text-secondary">
                        <li className="flex items-center gap-2">
                          <Ban
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span>Distraction-free — no hints or topic tags</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Timer
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span>
                            {timeLimitSec
                              ? `${Math.round(timeLimitSec / 60)}-minute countdown timer`
                              : "Timed session"}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Lock
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span>One final submission, no retries</span>
                        </li>
                      </ul>
                    )}
                  </button>
                </div>

                {/* Primary CTA Row */}
                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <Button
                    id="start-quiz-btn"
                    type="button"
                    variant="primary"
                    className="h-10 rounded-xl px-5 text-[13.5px] font-medium shadow-sm"
                    disabled={startMutation.isPending}
                    onClick={() => startMutation.mutate(selectedMode)}
                  >
                    <Play
                      className="h-3.5 w-3.5"
                      variant="fill"
                      trigger="parent"
                      aria-hidden="true"
                    />
                    <span>
                      {startMutation.isPending
                        ? "Starting…"
                        : selectedMode === "exam"
                          ? "Start Exam"
                          : "Start Practice"}
                    </span>
                  </Button>
                  <span className="text-[12.5px] text-muted-foreground">
                    {selectedMode === "exam"
                      ? timeLimitSec
                        ? `Timer starts immediately (${Math.round(timeLimitSec / 60)} min).`
                        : "Timer starts when you begin."
                      : "Progress saves automatically as you go."}
                  </span>
                </div>
              </section>

              {/* Recent Attempts */}
              {attempts.length > 0 ? (
                <section className="space-y-2.5 print:hidden">
                  <div className="flex items-center justify-between">
                    <h2 className="m-0 text-[12px] font-medium text-muted-foreground">
                      Recent attempts
                    </h2>
                    <span className="text-[11.5px] text-muted-foreground tabular-nums">
                      {attempts.length}{" "}
                      {attempts.length === 1 ? "attempt" : "attempts"}
                    </span>
                  </div>

                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                    {attempts.slice(0, 6).map((att) => {
                      const isInProgress = att.status === "in_progress";
                      const scoreTone =
                        att.scorePercent >= 80
                          ? "border-primary-border bg-primary-soft text-primary-text"
                          : att.scorePercent >= 50
                            ? "border-border-strong bg-surface-elevated text-foreground"
                            : "border-border bg-background text-secondary";
                      return (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => setActiveAttemptId(att.id)}
                          className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover/70"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize",
                                att.mode === "exam"
                                  ? "border-primary-border/60 bg-primary-soft/50 text-primary-text"
                                  : "border-border bg-background text-secondary",
                              )}
                            >
                              {att.mode === "exam" ? (
                                <ShieldCheckLine
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : (
                                <BookOpenLine
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              )}
                              {att.mode}
                            </span>
                            <span className="text-[13px] text-foreground">
                              {formatDateTime(att.startedAt)}
                            </span>
                            {!isInProgress && att.durationSec ? (
                              <span className="text-[12px] text-muted-foreground tabular-nums">
                                · {formatDuration(att.durationSec)}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            {isInProgress ? (
                              <span className="inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[11.5px] font-medium text-primary-text">
                                Resume
                              </span>
                            ) : (
                              <div className="flex items-center gap-2 tabular-nums">
                                <span className="text-[12.5px] text-secondary">
                                  {att.finalScore}/{att.maxScore}
                                </span>
                                <span
                                  className={cn(
                                    "inline-flex min-w-[48px] justify-center rounded-full border px-2 py-0.5 text-[11.5px] font-medium",
                                    scoreTone,
                                  )}
                                >
                                  {att.scorePercent}%
                                </span>
                              </div>
                            )}
                            <ChevronRight
                              className="h-4 w-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </>
          )}

          {/* Active Attempt Sticky Status Bar (Mobile / Tablet only; desktop uses the right rail) */}
          {activeAttempt && !submitted ? (
            <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-strong bg-surface-elevated px-4 py-2.5 shadow-sm lg:hidden print:hidden">
              <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
                <span className="rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-text capitalize">
                  {activeAttempt.mode} mode
                </span>
                <span className="font-medium text-foreground tabular-nums">
                  {answeredCount} / {flatQuestions.length} answered
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[12px] text-secondary tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {remainingSec !== null
                    ? `${formatDuration(remainingSec)} left`
                    : formatDuration(elapsedSec)}
                </span>
                {autosaveMutation.isPending ? (
                  <span className="text-[11px] text-muted-foreground">
                    Saving…
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="default"
                  aria-expanded={mobileMapOpen}
                  onClick={() => setMobileMapOpen((open) => !open)}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Questions</span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={submitMutation.isPending}
                  onClick={handleRequestSubmit}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {submitMutation.isPending ? "Grading…" : "Submit Quiz"}
                  </span>
                </Button>
              </div>
              {mobileMapOpen ? (
                <div className="w-full border-t border-border pt-3">
                  <QuestionMiniMap
                    questions={flatQuestions}
                    answers={answers}
                    flaggedIds={flaggedIds}
                    activeQuestionId={activeQuestionId}
                    submitted={submitted}
                    itemsByQuestionId={itemsByQuestionId}
                    onJumpToQuestion={handleJumpToQuestion}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Submitted Results Summary & 1-Click AI Tutor Deep Links */}
          {activeAttempt && submitted ? (
            <div
              data-testid="quiz-results-summary"
              className="space-y-4 rounded-xl border border-primary-border bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold tracking-wider text-primary-text uppercase">
                      Attempt Results
                    </span>
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                      {activeAttempt.id}
                    </span>
                    <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px] text-secondary capitalize">
                      {activeAttempt.status.replace("_", " ")}
                    </span>
                    {(activeAttempt.luckyGuessCount ?? 0) > 0 ? (
                      <span
                        data-testid="attempt-lucky-guesses-badge"
                        className="rounded-full border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 text-[10.5px] font-medium text-amber-500"
                        title="Questions you got right after marking them as Guessed — worth reviewing!"
                      >
                        {activeAttempt.luckyGuessCount} lucky{" "}
                        {activeAttempt.luckyGuessCount === 1
                          ? "guess"
                          : "guesses"}
                      </span>
                    ) : null}
                  </div>
                  <div
                    data-testid="quiz-final-score"
                    className="mt-1 text-[24px] font-bold tracking-[-0.5px] text-foreground tabular-nums"
                  >
                    {activeAttempt.finalScore} / {activeAttempt.maxScore}{" "}
                    <span className="text-[16px] font-semibold text-primary-text">
                      ({activeAttempt.scorePercent}%)
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-secondary">
                    Auto-graded: {activeAttempt.autoScore} pts · Open-ended:{" "}
                    {activeAttempt.manualScore} pts
                    {activeAttempt.durationSec !== null
                      ? ` · Time: ${formatDuration(activeAttempt.durationSec)}`
                      : ""}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  {!isPublic ? (
                    <Button
                      id="refresh-attempt-feedback"
                      type="button"
                      variant="default"
                      disabled={attemptDetailQuery.isFetching}
                      onClick={() => void attemptDetailQuery.refetch()}
                    >
                      <Sync
                        className={cn(
                          "h-3.5 w-3.5",
                          attemptDetailQuery.isFetching && "animate-spin",
                        )}
                        trigger="parent"
                        aria-hidden="true"
                      />
                      <span>Refresh feedback</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => {
                      setActiveAttemptId(null);
                      setAnswers({});
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retake</span>
                  </Button>
                </div>
              </div>

              {isPublic && !authenticated && onSaveGuestAttempt
                ? (() => {
                    const missedCount = activeAttempt.items.filter(
                      (i) => i.isCorrect === false,
                    ).length;
                    return (
                      <div
                        data-testid="guest-signup-conversion-card"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-border bg-primary-soft/75 px-4 py-3.5 print:hidden"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                            <Sparkles
                              className="h-3.5 w-3.5 shrink-0 text-primary-text"
                              aria-hidden="true"
                            />
                            <span>
                              {missedCount > 0
                                ? `You missed ${missedCount} ${missedCount === 1 ? "question" : "questions"} — save ${missedCount === 1 ? "it" : "them"} to your own Mistake Bank in 1 click`
                                : "Nice score! Save this quiz & attempt to your free Bonsai account"}
                            </span>
                          </div>
                          <p className="m-0 text-[12px] leading-[1.5] text-secondary">
                            {missedCount > 0
                              ? "Create a free account and we’ll carry this attempt and your missed questions straight into your Mistake Bank."
                              : "Create a free account to keep this quiz, track your progress, and drill weak topics anytime."}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="primary"
                          data-testid="guest-save-mistake-bank-btn"
                          onClick={() => onSaveGuestAttempt(activeAttempt)}
                          className="shrink-0"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {missedCount > 0
                              ? "Save to Mistake Bank (Free)"
                              : "Save to Free Account"}
                          </span>
                        </Button>
                      </div>
                    );
                  })()
                : null}

              {!isPublic &&
              activeAttempt.mode === "exam" &&
              maxExamRuns !== null ? (
                <div
                  data-testid="exam-results-free-nudge"
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-primary-border/70 bg-primary-soft/60 px-3.5 py-2.5 text-[12px] print:hidden"
                >
                  <span className="text-foreground">
                    {examRunsRemaining === 0 ? (
                      <>
                        You&apos;ve used all <strong>{maxExamRuns} free</strong>{" "}
                        Exam Simulation runs. Unlock unlimited timed exams with{" "}
                        <strong>Bloom</strong> or the{" "}
                        <strong>$9.99 Semester Pass</strong>.
                      </>
                    ) : (
                      <>
                        <strong>{examRunsRemaining}</strong> free Exam
                        Simulation {examRunsRemaining === 1 ? "run" : "runs"}{" "}
                        remaining on Free.
                      </>
                    )}
                  </span>
                  {onOpenUpgrade ? (
                    <Button
                      type="button"
                      variant={examRunsRemaining === 0 ? "primary" : "default"}
                      size="sm"
                      onClick={onOpenUpgrade}
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>Upgrade to Bloom</span>
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {activeAttempt.overallFeedback ? (
                <div
                  data-testid="attempt-overall-feedback"
                  className="rounded-lg border border-primary-border bg-primary-soft p-3.5"
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-primary-text">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI Tutor Summary &amp; Coaching</span>
                  </div>
                  <RichMarkdown text={activeAttempt.overallFeedback} />
                </div>
              ) : null}

              {/* 1-Click Claude / ChatGPT Prefill Deep Links */}
              {activeAttempt.deepLinks ? (
                <div
                  data-testid="ai-tutor-deeplinks"
                  className="rounded-lg border border-border bg-background p-3.5 print:hidden"
                >
                  <div className="mb-1 text-[12.5px] font-semibold text-foreground">
                    Review &amp; Grade with your AI Tutor (via Remote MCP)
                  </div>
                  <p className="mt-0 mb-2.5 text-[11.5px] leading-[1.5] text-secondary">
                    Open Claude or ChatGPT with your attempt ID prefilled. Your
                    AI fetches the rubric via MCP, grades open-ended answers,
                    saves feedback back here, and coaches you on weak topics.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      data-testid="deeplink-claude"
                      href={activeAttempt.deepLinks.claudeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-primary-border bg-primary px-3 py-1.5 text-[12px] font-medium text-white no-underline transition-colors hover:bg-primary-hover"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Review &amp; Grade in Claude</span>
                      <ExternalLink
                        className="h-3 w-3 opacity-80"
                        aria-hidden="true"
                      />
                    </a>
                    <a
                      data-testid="deeplink-chatgpt"
                      href={activeAttempt.deepLinks.chatgptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface-elevated px-3 py-1.5 text-[12px] font-medium text-foreground no-underline transition-colors hover:bg-surface-hover"
                    >
                      <span>Review &amp; Grade in ChatGPT</span>
                      <ExternalLink
                        className="h-3 w-3 opacity-75"
                        aria-hidden="true"
                      />
                    </a>
                    <Button
                      type="button"
                      variant="default"
                      onClick={() =>
                        void handleCopyPrompt(activeAttempt.deepLinks!.prompt)
                      }
                    >
                      {copiedPrompt ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedPrompt ? "Copied" : "Copy prompt"}</span>
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Questions List (shown during active attempt, post-submit review, or print preview) */}
          <div
            className={cn("space-y-4", !activeAttempt && "hidden print:block")}
          >
            {renderItems(quizData.items)}
            {activeAttempt && !submitted ? (
              <div className="flex justify-end pt-2 print:hidden">
                <Button
                  type="button"
                  variant="primary"
                  disabled={submitMutation.isPending}
                  onClick={handleRequestSubmit}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {submitMutation.isPending
                      ? "Grading…"
                      : "Submit & Grade Quiz"}
                  </span>
                </Button>
              </div>
            ) : null}
          </div>

          {showPrintWatermark ? (
            <footer
              data-testid="print-bonsai-footer"
              className="print-bonsai-footer hidden items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground print:mt-6 print:flex"
            >
              <span>Made with Bonsai</span>
              <span>Interactive quizzes &amp; worksheets</span>
            </footer>
          ) : null}
        </div>

        {/* Sticky Side Question Mini-Map & Attempt Status (Desktop) */}
        {activeAttempt ? (
          <aside
            data-testid="question-minimap-rail"
            className="sticky top-4 hidden rounded-xl border border-border bg-surface p-3.5 lg:block print:hidden"
          >
            {!submitted ? (
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-2.5">
                <span className="rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] font-semibold text-primary-text capitalize">
                  {activeAttempt.mode} mode
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-secondary tabular-nums">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {remainingSec !== null
                    ? `${formatDuration(remainingSec)} left`
                    : formatDuration(elapsedSec)}
                </span>
              </div>
            ) : null}

            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold tracking-wide text-foreground uppercase">
                Questions
              </span>
              <div className="flex items-center gap-2">
                {autosaveMutation.isPending ? (
                  <span className="text-[10.5px] text-muted-foreground">
                    Saving…
                  </span>
                ) : null}
                <span className="font-mono text-[11.5px] text-secondary tabular-nums">
                  {answeredCount}/{flatQuestions.length}
                </span>
              </div>
            </div>

            {/* Compact progress bar */}
            <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{
                  width: `${
                    flatQuestions.length > 0
                      ? Math.round((answeredCount / flatQuestions.length) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>

            <div className="library-scroll max-h-[calc(100dvh-330px)] overflow-y-auto pr-0.5">
              <QuestionMiniMap
                questions={flatQuestions}
                answers={answers}
                flaggedIds={flaggedIds}
                activeQuestionId={activeQuestionId}
                submitted={submitted}
                itemsByQuestionId={itemsByQuestionId}
                onJumpToQuestion={handleJumpToQuestion}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
              {!submitted ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Check
                      className="h-3 w-3 text-primary-text"
                      aria-hidden="true"
                    />
                    Answered
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="font-mono">--</span>
                    Left
                  </span>
                  {flaggedIds.size > 0 ? (
                    <span className="inline-flex items-center gap-1 text-amber-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                      {flaggedIds.size} flagged
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 text-primary-text">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Correct
                  </span>
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <X className="h-3 w-3" aria-hidden="true" />
                    Missed
                  </span>
                </>
              )}
            </div>

            {!submitted ? (
              <Button
                id="submit-quiz-btn"
                type="button"
                variant="primary"
                className="mt-3 w-full"
                disabled={submitMutation.isPending}
                onClick={handleRequestSubmit}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {submitMutation.isPending ? "Grading…" : "Submit Quiz"}
                </span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="default"
                className="mt-3 w-full"
                onClick={() =>
                  scrollContainerRef.current?.scrollTo({
                    top: 0,
                    behavior: "smooth",
                  })
                }
              >
                <span>Back to summary</span>
              </Button>
            )}
          </aside>
        ) : null}
      </div>

      {/* Confirm Submission with Blank Questions */}
      <Dialog
        id="confirm-blank-submit-dialog"
        open={confirmBlankOpen}
        onOpenChange={setConfirmBlankOpen}
        className="max-w-[460px] rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-destructive-border bg-destructive-bg text-destructive">
            <TriangleAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.01em] text-foreground">
              Submit with {unansweredQuestions.length} blank{" "}
              {unansweredQuestions.length === 1 ? "question" : "questions"}?
            </h2>
            <p className="mt-1 mb-0 text-[13px] leading-[1.5] text-secondary">
              {activeAttempt?.mode === "exam"
                ? "You won't be able to change your answers after submitting in Exam Mode."
                : "Blank questions will be marked as unanswered. Click any question below to jump to it."}
            </p>
          </div>
        </div>

        <div
          data-testid="blank-questions-list"
          className="library-scroll mt-4 max-h-[220px] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface"
        >
          {unansweredQuestions.map((entry) => {
            const plainPrompt = entry.question.prompt
              .replace(/[#*_`~$>[\]()]/g, " ")
              .replace(/\s+/g, " ")
              .trim();
            return (
              <button
                key={entry.question.id}
                type="button"
                onClick={() => {
                  setConfirmBlankOpen(false);
                  handleJumpToQuestion(entry.question.id);
                }}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover/70"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex shrink-0 items-center rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-secondary">
                    Q{entry.displayNumber}
                  </span>
                  <span className="truncate text-[12.5px] text-foreground">
                    {plainPrompt || "Unanswered question"}
                  </span>
                </div>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="default"
            data-autofocus
            className="rounded-lg"
            onClick={() => {
              setConfirmBlankOpen(false);
              const first = unansweredQuestions[0];
              if (first) handleJumpToQuestion(first.question.id);
            }}
          >
            Review blank{" "}
            {unansweredQuestions.length === 1 ? "question" : "questions"}
          </Button>
          <Button
            id="confirm-submit-quiz-btn"
            type="button"
            variant="primary"
            className="rounded-lg"
            disabled={submitMutation.isPending}
            onClick={() => {
              setConfirmBlankOpen(false);
              submitMutation.mutate();
            }}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Submit anyway</span>
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(previewAttachment)}
        onOpenChange={(open) => {
          if (!open) setPreviewAttachment(null);
        }}
        className="max-w-3xl"
      >
        {previewAttachment ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="m-0 truncate text-[14px] font-semibold text-foreground">
                {previewAttachment.filename}
              </h3>
              <button
                type="button"
                aria-label="Close photo preview"
                onClick={() => setPreviewAttachment(null)}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-hidden rounded-lg border border-border bg-background">
              <img
                src={previewAttachment.url}
                alt={previewAttachment.filename}
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
            <div className="flex items-center justify-between text-[12px] text-muted-foreground">
              <span className="truncate">{previewAttachment.filename}</span>
              <a
                href={previewAttachment.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary-text hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open original</span>
              </a>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
