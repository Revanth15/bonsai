import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  QuizDifficulty,
  QuizDocumentResponse,
  QuizDocumentV1,
  QuizItem,
  QuizMode,
  Tier1Question,
} from "../../../../../../packages/contracts/src/index";
import { QuizDocumentV1Schema } from "../../../../../../packages/contracts/src/quiz";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { documentKeys, getQuizDocument, replaceQuiz } from "@/lib/api";
import { applyDocumentPatchToCache } from "@/lib/optimistic-cache";
import { cn } from "@/lib/utils";

interface QuizEditorProps {
  document: DocumentMetadata;
  onClose: () => void;
  onSaved?: (updated: QuizDocumentResponse) => void;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  mcq_single: "Multiple Choice",
  mcq_multi: "Multi-Select",
  true_false: "True / False",
  short_answer: "Short Answer",
  numeric: "Numeric",
  free_response: "Free Response",
  fill_blank: "Fill in the Blank",
  matching: "Matching",
  ordering: "Ordering",
  stimulus_group: "Passage Group",
};

function nextQuestionId(items: ReadonlyArray<QuizItem>): string {
  const existing = new Set<string>();
  for (const item of items) {
    existing.add(item.id);
    if (item.type === "stimulus_group") {
      for (const q of item.questions) existing.add(q.id);
    }
  }
  let n = items.length + 1;
  while (existing.has(`q${n}`)) n += 1;
  return `q${n}`;
}

function createTemplateQuestion(
  type: "mcq_single" | "true_false" | "short_answer" | "numeric" | "free_response",
  id: string,
): Tier1Question {
  switch (type) {
    case "mcq_single":
      return {
        id,
        type: "mcq_single",
        prompt: "New multiple-choice question",
        points: 1,
        options: [
          { id: "a", text: "Option A" },
          { id: "b", text: "Option B" },
          { id: "c", text: "Option C" },
          { id: "d", text: "Option D" },
        ],
        solution: { optionId: "a" },
      };
    case "true_false":
      return {
        id,
        type: "true_false",
        prompt: "State whether the following claim is true or false.",
        points: 1,
        allowNotGiven: false,
        solution: { answer: "true" },
      };
    case "short_answer":
      return {
        id,
        type: "short_answer",
        prompt: "New short-answer question",
        points: 1,
        maxLength: 500,
        grading: "auto",
        caseSensitive: false,
        trim: true,
        solution: { acceptedAnswers: ["answer"] },
      };
    case "numeric":
      return {
        id,
        type: "numeric",
        prompt: "Compute the numerical result.",
        points: 1,
        allowFractions: true,
        solution: { value: 0, tolerance: 0, toleranceType: "abs" },
      };
    case "free_response":
      return {
        id,
        type: "free_response",
        prompt: "Explain the concept clearly with supporting reasoning.",
        points: 3,
        maxLength: 5000,
        solution: {
          modelAnswer: "Model explanation goes here.",
          rubric: [{ criterion: "Explains the core mechanism accurately", points: 3 }],
        },
      };
  }
}

export function QuizEditor({
  document: doc,
  onClose,
  onSaved,
}: QuizEditorProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<QuizDocumentV1 | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rawJsonDraftById, setRawJsonDraftById] = useState<Record<string, string>>({});
  const [shortAnswerDraftById, setShortAnswerDraftById] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const initializedRef = useRef<string | null>(null);

  const authorQuery = useQuery({
    queryKey: documentKeys.quizAuthor(doc.id),
    queryFn: ({ signal }) => getQuizDocument(doc.id, "author", signal),
  });

  useEffect(() => {
    if (!authorQuery.data) return;
    const initKey = `${doc.id}:${authorQuery.data.document.version}`;
    if (initializedRef.current === initKey) return;
    initializedRef.current = initKey;
    const loaded = authorQuery.data.quiz as QuizDocumentV1;
    setDraft(structuredClone(loaded));
    setShortAnswerDraftById({});
    if (loaded.items[0]) {
      setExpandedId(loaded.items[0].id);
    }
  }, [authorQuery.data, doc.id]);

  const saveMutation = useMutation({
    mutationFn: async (nextQuiz: QuizDocumentV1) => {
      const latestVersion = authorQuery.data?.document.version ?? doc.version;
      return replaceQuiz({
        id: doc.id,
        version: latestVersion,
        quiz: nextQuiz,
        changeSummary: "Edited quiz in Bonsai",
      });
    },
    onSuccess: (updated) => {
      applyDocumentPatchToCache(
        queryClient,
        updated.document.id,
        updated.document,
        updated.document,
      );
      queryClient.setQueryData(documentKeys.quiz(doc.id), updated);
      queryClient.setQueryData(documentKeys.quizAuthor(doc.id), updated);
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.success("Quiz saved.");
      onSaved?.(updated);
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save quiz.");
    },
  });

  const handleSave = () => {
    if (!draft) return;
    setValidationError(null);
    // Apply any advanced JSON edits and raw short-answer newline edits
    let nextItems = draft.items.map((item) => {
      if (item.type === "short_answer" && item.id in shortAnswerDraftById) {
        const answers = shortAnswerDraftById[item.id]
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          ...item,
          solution: {
            ...item.solution,
            acceptedAnswers: answers.length > 0 ? answers : undefined,
          },
        };
      }
      return item;
    });
    for (const [itemId, jsonStr] of Object.entries(rawJsonDraftById)) {
      const idx = nextItems.findIndex((i) => i.id === itemId);
      if (idx === -1) continue;
      try {
        nextItems[idx] = JSON.parse(jsonStr) as QuizItem;
      } catch {
        setValidationError(`Item "${itemId}" contains invalid JSON.`);
        return;
      }
    }

    const candidate: QuizDocumentV1 = {
      ...draft,
      title: draft.title.trim(),
      ...(draft.description?.trim()
        ? { description: draft.description.trim() }
        : { description: undefined }),
      ...(draft.subject?.trim()
        ? { subject: draft.subject.trim() }
        : { subject: undefined }),
      items: nextItems,
    };

    const parsed = QuizDocumentV1Schema.safeParse(candidate);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      setValidationError(
        first
          ? `${first.path.join(".") || "Quiz"}: ${first.message}`
          : "Quiz validation failed.",
      );
      return;
    }

    saveMutation.mutate(parsed.data);
  };

  const updateItemAt = (index: number, updater: (item: QuizItem) => QuizItem) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const items = [...prev.items];
      items[index] = updater(items[index]);
      return { ...prev, items };
    });
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.items.length) return prev;
      const items = [...prev.items];
      const [moved] = items.splice(index, 1);
      items.splice(target, 0, moved);
      return { ...prev, items };
    });
  };

  const removeItem = (index: number) => {
    setDraft((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      const items = prev.items.filter((_, idx) => idx !== index);
      return { ...prev, items };
    });
  };

  const addQuestion = (
    type: "mcq_single" | "true_false" | "short_answer" | "numeric" | "free_response",
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const id = nextQuestionId(prev.items);
      const q = createTemplateQuestion(type, id);
      setExpandedId(id);
      return { ...prev, items: [...prev.items, q] };
    });
  };

  if (authorQuery.isPending || !draft) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-none border-t border-border bg-background p-8 text-[13px] text-muted-foreground md:rounded-2xl md:border">
        Loading quiz editor…
      </div>
    );
  }

  if (authorQuery.isError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-none border-t border-border bg-background p-8 text-center md:rounded-2xl md:border">
        <p className="m-0 text-[13px] text-destructive">
          {authorQuery.error instanceof Error
            ? authorQuery.error.message
            : "Could not load quiz for editing."}
        </p>
        <Button type="button" onClick={onClose}>
          Back to quiz
        </Button>
      </div>
    );
  }

  const timeLimitMinutes =
    draft.settings?.timeLimitSec != null
      ? String(Math.round(draft.settings.timeLimitSec / 60))
      : "";

  return (
    <div
      data-testid="quiz-editor"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-t border-border bg-background md:rounded-2xl md:border"
    >
      {/* Sticky Editor Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/75 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={saveMutation.isPending}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </Button>
          <span className="text-[13.5px] font-semibold text-foreground">
            Edit quiz
          </span>
          <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-secondary tabular-nums">
            {draft.items.length}{" "}
            {draft.items.length === 1 ? "item" : "items"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={onClose}
            disabled={saveMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="quiz-editor-save-btn"
            disabled={saveMutation.isPending}
            onClick={handleSave}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saveMutation.isPending ? "Saving…" : "Save changes"}</span>
          </Button>
        </div>
      </div>

      {/* Scrollable Editor Body */}
      <div className="library-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto flex w-full max-w-[820px] flex-col gap-5">
          {validationError ? (
            <div
              role="alert"
              data-testid="quiz-editor-error"
              className="rounded-xl border border-destructive-border bg-destructive-bg px-3.5 py-2.5 text-[12.5px] text-destructive"
            >
              {validationError}
            </div>
          ) : null}

          {/* Quiz Metadata Card */}
          <section className="rounded-xl border border-border bg-surface p-4">
            <h3 className="m-0 mb-3 text-[12.5px] font-semibold tracking-wide text-secondary uppercase">
              Quiz Details
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12px] font-medium text-secondary sm:col-span-2">
                Title
                <Input
                  data-testid="quiz-editor-title"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, title: e.target.value } : prev,
                    )
                  }
                  maxLength={200}
                  className="mt-1 bg-background"
                />
              </label>

              <label className="block text-[12px] font-medium text-secondary">
                Subject
                <Input
                  value={draft.subject ?? ""}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, subject: e.target.value } : prev,
                    )
                  }
                  placeholder="e.g. Calculus"
                  maxLength={80}
                  className="mt-1 bg-background"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div className="block text-[12px] font-medium text-secondary">
                  <span>Default mode</span>
                  <Select
                    ariaLabel="Default quiz mode"
                    value={draft.settings?.defaultMode ?? "practice"}
                    onValueChange={(v) =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              settings: {
                                ...prev.settings,
                                defaultMode: v as QuizMode,
                              },
                            }
                          : prev,
                      )
                    }
                    options={[
                      { value: "practice", label: "Practice" },
                      { value: "exam", label: "Exam" },
                    ]}
                    className="mt-1"
                  />
                </div>
                <label className="block text-[12px] font-medium text-secondary">
                  Time limit (min)
                  <Input
                    type="number"
                    min={1}
                    max={1440}
                    placeholder="None"
                    value={timeLimitMinutes}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const mins = raw ? Number(raw) : null;
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              settings: {
                                ...prev.settings,
                                timeLimitSec:
                                  mins && Number.isFinite(mins) && mins >= 1
                                    ? Math.round(mins * 60)
                                    : null,
                              },
                            }
                          : prev,
                      );
                    }}
                    className="mt-1 bg-background"
                  />
                </label>
              </div>

              <label className="block text-[12px] font-medium text-secondary sm:col-span-2">
                Description (optional)
                <Textarea
                  value={draft.description ?? ""}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, description: e.target.value } : prev,
                    )
                  }
                  rows={2}
                  placeholder="Optional overview or instructions"
                  className="mt-1 resize-y bg-background text-[12.5px]"
                />
              </label>
            </div>
          </section>

          {/* Questions List */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-[12.5px] font-semibold tracking-wide text-secondary uppercase">
                Questions ({draft.items.length})
              </h3>
            </div>

            {draft.items.map((item, idx) => {
              const isOpen = expandedId === item.id;
              const label = QUESTION_TYPE_LABELS[item.type] ?? item.type;
              const summaryPrompt =
                item.type === "stimulus_group"
                  ? item.title || `Passage group (${item.questions.length} sub-questions)`
                  : item.prompt;

              return (
                <div
                  key={item.id}
                  data-testid={`quiz-editor-item-${idx}`}
                  className={cn(
                    "overflow-hidden rounded-xl border bg-surface transition-colors",
                    isOpen ? "border-primary-border" : "border-border",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : item.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-elevated font-mono text-[11px] font-semibold text-foreground">
                        {idx + 1}
                      </span>
                      <span className="shrink-0 rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px] font-medium text-secondary">
                        {label}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                        {summaryPrompt}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Move question ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Move question ${idx + 1} down`}
                        disabled={idx === draft.items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete question ${idx + 1}`}
                        disabled={draft.items.length <= 1}
                        onClick={() => removeItem(idx)}
                        className="hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {isOpen ? (
                    <div className="space-y-3 border-t border-border bg-background/60 p-4">
                      {item.type === "stimulus_group" ||
                      item.type === "fill_blank" ||
                      item.type === "matching" ||
                      item.type === "ordering" ? (
                        <label className="block text-[12px] font-medium text-secondary">
                          Advanced item JSON ({label})
                          <Textarea
                            value={
                              rawJsonDraftById[item.id] ??
                              JSON.stringify(item, null, 2)
                            }
                            onChange={(e) =>
                              setRawJsonDraftById((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            rows={10}
                            className="mt-1 font-mono text-[12px] bg-background"
                          />
                        </label>
                      ) : (
                        <>
                          <label className="block text-[12px] font-medium text-secondary">
                            Prompt (Markdown &amp; $KaTeX$)
                            <Textarea
                              data-testid={`quiz-editor-prompt-${idx}`}
                              value={item.prompt}
                              onChange={(e) =>
                                updateItemAt(idx, (cur) => ({
                                  ...(cur as Tier1Question),
                                  prompt: e.target.value,
                                }))
                              }
                              rows={3}
                              className="mt-1 resize-y bg-background text-[13px]"
                            />
                          </label>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                            <label className="block text-[12px] font-medium text-secondary">
                              Topic
                              <Input
                                value={item.topic ?? ""}
                                onChange={(e) =>
                                  updateItemAt(idx, (cur) => ({
                                    ...(cur as Tier1Question),
                                    topic: e.target.value.trim() || undefined,
                                  }))
                                }
                                placeholder="Optional topic"
                                className="mt-1 bg-background"
                              />
                            </label>
                            <div className="block text-[12px] font-medium text-secondary">
                              <span>Difficulty</span>
                              <Select
                                ariaLabel="Question difficulty"
                                value={item.difficulty ?? "none"}
                                onValueChange={(v) =>
                                  updateItemAt(idx, (cur) => ({
                                    ...(cur as Tier1Question),
                                    difficulty:
                                      v === "none"
                                        ? undefined
                                        : (v as QuizDifficulty),
                                  }))
                                }
                                options={[
                                  { value: "none", label: "Not set" },
                                  { value: "easy", label: "Easy" },
                                  { value: "medium", label: "Medium" },
                                  { value: "hard", label: "Hard" },
                                ]}
                                className="mt-1"
                              />
                            </div>
                            <label className="block text-[12px] font-medium text-secondary">
                              Points
                              <Input
                                type="number"
                                min={0.5}
                                step={0.5}
                                max={1000}
                                value={item.points}
                                onChange={(e) => {
                                  const n = Number(e.target.value);
                                  if (!Number.isFinite(n) || n <= 0) return;
                                  updateItemAt(idx, (cur) => ({
                                    ...(cur as Tier1Question),
                                    points: n,
                                  }));
                                }}
                                className="mt-1 bg-background"
                              />
                            </label>
                          </div>

                          {/* Type-specific Answer Editors */}
                          {item.type === "mcq_single" || item.type === "mcq_multi" ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[12px] font-medium text-secondary">
                                  Options (click check to mark correct)
                                </span>
                                {item.options.length < 12 ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      updateItemAt(idx, (cur) => {
                                        if (
                                          cur.type !== "mcq_single" &&
                                          cur.type !== "mcq_multi"
                                        )
                                          return cur;
                                        const used = new Set(
                                          cur.options.map((o) => o.id),
                                        );
                                        let code = 97;
                                        let nextId = String.fromCharCode(code);
                                        while (used.has(nextId)) {
                                          code += 1;
                                          nextId =
                                            code <= 122
                                              ? String.fromCharCode(code)
                                              : `opt${cur.options.length + 1}`;
                                        }
                                        return {
                                          ...cur,
                                          options: [
                                            ...cur.options,
                                            { id: nextId, text: "" },
                                          ],
                                        };
                                      })
                                    }
                                    className="h-7 px-2 text-[11.5px]"
                                  >
                                    <Plus className="h-3 w-3" />
                                    <span>Add option</span>
                                  </Button>
                                ) : null}
                              </div>

                              <div className="space-y-1.5">
                                {item.options.map((opt, optIdx) => {
                                  const isCorrect =
                                    item.type === "mcq_single"
                                      ? item.solution.optionId === opt.id
                                      : item.solution.optionIds.includes(opt.id);
                                  return (
                                    <div
                                      key={opt.id}
                                      className="flex items-center gap-2"
                                    >
                                      <button
                                        type="button"
                                        aria-pressed={isCorrect}
                                        title={
                                          isCorrect
                                            ? "Correct answer"
                                            : "Mark as correct"
                                        }
                                        onClick={() =>
                                          updateItemAt(idx, (cur) => {
                                            if (cur.type === "mcq_single") {
                                              return {
                                                ...cur,
                                                solution: {
                                                  ...cur.solution,
                                                  optionId: opt.id,
                                                },
                                              };
                                            }
                                            if (cur.type === "mcq_multi") {
                                              const has =
                                                cur.solution.optionIds.includes(
                                                  opt.id,
                                                );
                                              const nextIds = has
                                                ? cur.solution.optionIds.filter(
                                                    (id) => id !== opt.id,
                                                  )
                                                : [
                                                    ...cur.solution.optionIds,
                                                    opt.id,
                                                  ];
                                              return {
                                                ...cur,
                                                solution: {
                                                  ...cur.solution,
                                                  optionIds:
                                                    nextIds.length > 0
                                                      ? nextIds
                                                      : [opt.id],
                                                },
                                              };
                                            }
                                            return cur;
                                          })
                                        }
                                        className={cn(
                                          "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors",
                                          isCorrect
                                            ? "border-primary bg-primary text-white"
                                            : "border-border bg-surface text-muted-foreground hover:border-primary",
                                        )}
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                      </button>
                                      <Input
                                        value={opt.text}
                                        onChange={(e) =>
                                          updateItemAt(idx, (cur) => {
                                            if (
                                              cur.type !== "mcq_single" &&
                                              cur.type !== "mcq_multi"
                                            )
                                              return cur;
                                            return {
                                              ...cur,
                                              options: cur.options.map((o) =>
                                                o.id === opt.id
                                                  ? { ...o, text: e.target.value }
                                                  : o,
                                              ),
                                            };
                                          })
                                        }
                                        placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                                        className="flex-1 bg-background"
                                      />
                                      {item.options.length > 2 ? (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Remove option ${opt.id}`}
                                          onClick={() =>
                                            updateItemAt(idx, (cur) => {
                                              if (
                                                cur.type !== "mcq_single" &&
                                                cur.type !== "mcq_multi"
                                              )
                                                return cur;
                                              const nextOpts =
                                                cur.options.filter(
                                                  (o) => o.id !== opt.id,
                                                );
                                              if (cur.type === "mcq_single") {
                                                return {
                                                  ...cur,
                                                  options: nextOpts,
                                                  solution: {
                                                    ...cur.solution,
                                                    optionId:
                                                      cur.solution.optionId ===
                                                      opt.id
                                                        ? nextOpts[0].id
                                                        : cur.solution.optionId,
                                                  },
                                                };
                                              }
                                              const remaining =
                                                cur.solution.optionIds.filter(
                                                  (id) => id !== opt.id,
                                                );
                                              return {
                                                ...cur,
                                                options: nextOpts,
                                                solution: {
                                                  ...cur.solution,
                                                  optionIds:
                                                    remaining.length > 0
                                                      ? remaining
                                                      : [nextOpts[0].id],
                                                },
                                              };
                                            })
                                          }
                                          className="hover:text-destructive"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}

                          {item.type === "true_false" ? (
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="w-44 text-[12px] font-medium text-secondary">
                                <span>Correct answer</span>
                                <Select
                                  ariaLabel="Correct true/false answer"
                                  value={item.solution.answer}
                                  onValueChange={(v) =>
                                    updateItemAt(idx, (cur) =>
                                      cur.type === "true_false"
                                        ? {
                                            ...cur,
                                            allowNotGiven:
                                              v === "not_given"
                                                ? true
                                                : cur.allowNotGiven,
                                            solution: {
                                              ...cur.solution,
                                              answer: v as
                                                | "true"
                                                | "false"
                                                | "not_given",
                                            },
                                          }
                                        : cur,
                                    )
                                  }
                                  options={[
                                    { value: "true", label: "True" },
                                    { value: "false", label: "False" },
                                    { value: "not_given", label: "Not Given" },
                                  ]}
                                  className="mt-1"
                                />
                              </div>
                            </div>
                          ) : null}

                          {item.type === "short_answer" ? (
                            <label className="block text-[12px] font-medium text-secondary">
                              Accepted answers (one per line)
                              <Textarea
                                value={
                                  shortAnswerDraftById[item.id] ??
                                  (item.solution.acceptedAnswers ?? []).join("\n")
                                }
                                onChange={(e) => {
                                  const rawVal = e.target.value;
                                  setShortAnswerDraftById((prev) => ({
                                    ...prev,
                                    [item.id]: rawVal,
                                  }));
                                }}
                                rows={3}
                                placeholder="One accepted answer per line"
                                className="mt-1 resize-y bg-background text-[12.5px]"
                              />
                            </label>
                          ) : null}

                          {item.type === "numeric" ? (
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              <label className="block text-[12px] font-medium text-secondary">
                                Exact value
                                <Input
                                  type="number"
                                  step="any"
                                  value={item.solution.value}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    if (!Number.isFinite(val)) return;
                                    updateItemAt(idx, (cur) =>
                                      cur.type === "numeric"
                                        ? {
                                            ...cur,
                                            solution: { ...cur.solution, value: val },
                                          }
                                        : cur,
                                    );
                                  }}
                                  className="mt-1 bg-background"
                                />
                              </label>
                              <label className="block text-[12px] font-medium text-secondary">
                                Tolerance (±)
                                <Input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={item.solution.tolerance}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    if (!Number.isFinite(val) || val < 0) return;
                                    updateItemAt(idx, (cur) =>
                                      cur.type === "numeric"
                                        ? {
                                            ...cur,
                                            solution: {
                                              ...cur.solution,
                                              tolerance: val,
                                            },
                                          }
                                        : cur,
                                    );
                                  }}
                                  className="mt-1 bg-background"
                                />
                              </label>
                              <label className="block text-[12px] font-medium text-secondary">
                                Unit (optional)
                                <Input
                                  value={item.unit ?? ""}
                                  onChange={(e) =>
                                    updateItemAt(idx, (cur) =>
                                      cur.type === "numeric"
                                        ? {
                                            ...cur,
                                            unit: e.target.value.trim() || undefined,
                                          }
                                        : cur,
                                    )
                                  }
                                  placeholder="e.g. m/s"
                                  className="mt-1 bg-background"
                                />
                              </label>
                            </div>
                          ) : null}

                          {item.type === "free_response" ? (
                            <label className="block text-[12px] font-medium text-secondary">
                              Model answer
                              <Textarea
                                value={item.solution.modelAnswer}
                                onChange={(e) =>
                                  updateItemAt(idx, (cur) =>
                                    cur.type === "free_response"
                                      ? {
                                          ...cur,
                                          solution: {
                                            ...cur.solution,
                                            modelAnswer: e.target.value,
                                          },
                                        }
                                      : cur,
                                  )
                                }
                                rows={3}
                                className="mt-1 resize-y bg-background text-[12.5px]"
                              />
                            </label>
                          ) : null}

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <label className="block text-[12px] font-medium text-secondary">
                              Hint (optional)
                              <Input
                                value={item.hint ?? ""}
                                onChange={(e) =>
                                  updateItemAt(idx, (cur) => ({
                                    ...(cur as Tier1Question),
                                    hint: e.target.value.trim() || undefined,
                                  }))
                                }
                                placeholder="Optional student nudge"
                                className="mt-1 bg-background"
                              />
                            </label>
                            <label className="block text-[12px] font-medium text-secondary">
                              Explanation (optional)
                              <Input
                                value={
                                  item.solution.explanation ??
                                  item.explanation ??
                                  ""
                                }
                                onChange={(e) => {
                                  const text = e.target.value.trim() || undefined;
                                  updateItemAt(idx, (cur) => ({
                                    ...(cur as Tier1Question),
                                    explanation: text,
                                    solution: {
                                      ...(cur as Tier1Question).solution,
                                      explanation: text,
                                    } as never,
                                  }));
                                }}
                                placeholder="Why the answer is correct"
                                className="mt-1 bg-background"
                              />
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>

          {/* Add Question Bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface/60 p-3.5">
            <span className="mr-1 text-[12px] font-medium text-secondary">
              Add question:
            </span>
            {(
              [
                { type: "mcq_single", label: "Multiple Choice" },
                { type: "true_false", label: "True / False" },
                { type: "short_answer", label: "Short Answer" },
                { type: "numeric", label: "Numeric" },
                { type: "free_response", label: "Free Response" },
              ] as const
            ).map((btn) => (
              <Button
                key={btn.type}
                type="button"
                size="sm"
                data-testid={`quiz-editor-add-${btn.type}`}
                onClick={() => addQuestion(btn.type)}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>{btn.label}</span>
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
