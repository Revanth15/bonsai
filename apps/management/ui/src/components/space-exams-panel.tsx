import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  FileText,
  Paperclip,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  ExamDetail,
  ExamStatus,
  ExamSyllabusTopicDetail,
  ExamTopicStatus,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addExamTopic,
  createExam,
  deleteExam,
  deleteExamTopic,
  documentKeys,
  listDocuments,
  listExams,
  updateExam,
  updateExamTopic,
  uploadFile,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface SpaceExamsPanelProps {
  spaceId: string;
  spaceName: string;
  canFetch: boolean;
  showList?: boolean;
  createRequestToken?: number;
}

const STATUS_OPTIONS: ReadonlyArray<{ value: ExamStatus; label: string }> = [
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

const TOPIC_STATUS_STYLE: Record<
  ExamTopicStatus,
  { label: string; badgeClass: string }
> = {
  unpracticed: {
    label: "Unpracticed",
    badgeClass: "bg-surface-elevated text-secondary border-border",
  },
  weak: {
    label: "Needs focus",
    badgeClass: "bg-destructive-bg text-destructive border-destructive/20",
  },
  developing: {
    label: "Building",
    badgeClass:
      "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  },
  strong: {
    label: "Mastered",
    badgeClass: "bg-primary-soft text-primary-text border-primary-border",
  },
};

function formatCountdown(exam: ExamDetail): {
  label: string;
  urgent: boolean;
} | null {
  if (exam.status === "completed") {
    return { label: "Completed", urgent: false };
  }
  if (exam.status === "archived") {
    return { label: "Archived", urgent: false };
  }
  if (exam.daysUntilExam === null) return null;
  if (exam.daysUntilExam < 0) {
    const ago = Math.abs(exam.daysUntilExam);
    return {
      label: ago === 1 ? "1 day ago" : `${ago} days ago`,
      urgent: false,
    };
  }
  if (exam.daysUntilExam === 0) {
    return { label: "Today", urgent: true };
  }
  if (exam.daysUntilExam === 1) {
    return { label: "Tomorrow", urgent: true };
  }
  return {
    label: `In ${exam.daysUntilExam} days`,
    urgent: exam.daysUntilExam <= 7,
  };
}

interface DraftTopicRow {
  title: string;
  marksWeight: string;
  description: string;
}

export function SpaceExamsPanel({
  spaceId,
  spaceName,
  canFetch,
  showList = true,
  createRequestToken = 0,
}: SpaceExamsPanelProps) {
  const queryClient = useQueryClient();
  const rubricFileInputRef = useRef<HTMLInputElement>(null);

  const [expandedExamIds, setExpandedExamIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamDetail | null>(null);

  // Dialog form state
  const [title, setTitle] = useState("");
  const [examDate, setExamDate] = useState("");
  const [totalMarks, setTotalMarks] = useState("");
  const [weightPercent, setWeightPercent] = useState("");
  const [rubricNotes, setRubricNotes] = useState("");
  const [rubricDocumentId, setRubricDocumentId] = useState<string>("");
  const [rubricDocumentLabel, setRubricDocumentLabel] = useState<string | null>(
    null,
  );
  const [status, setStatus] = useState<ExamStatus>("upcoming");
  const [draftTopics, setDraftTopics] = useState<DraftTopicRow[]>([
    { title: "", marksWeight: "", description: "" },
  ]);

  // Inline quick-add topic state per exam
  const [quickTopicByExam, setQuickTopicByExam] = useState<
    Record<string, { title: string; marksWeight: string; description: string }>
  >({});

  const examsQuery = useQuery({
    queryKey: documentKeys.exams(spaceId),
    queryFn: ({ signal }) => listExams({ spaceId }, signal),
    enabled: canFetch,
  });

  // Load files in this Space (and subfolders) when the dialog is open so the student can pick an existing rubric file.
  const spaceFilesQuery = useQuery({
    queryKey: documentKeys.list("", spaceId, true),
    queryFn: ({ signal }) =>
      listDocuments("", null, signal, spaceId, {
        includeSubfolders: true,
        limit: 100,
      }),
    enabled: canFetch && dialogOpen,
  });

  const invalidateExams = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: documentKeys.exams(spaceId) }),
      queryClient.invalidateQueries({ queryKey: documentKeys.exams() }),
      queryClient.invalidateQueries({ queryKey: ["analytics", "growth"] }),
    ]);
  };

  const uploadRubricMutation = useMutation({
    mutationFn: (file: File) =>
      uploadFile({
        file,
        folderId: spaceId,
        subject: spaceName,
        tags: ["rubric"],
        description: `Exam rubric attached to ${title.trim() || spaceName}`,
      }),
    onSuccess: async (doc) => {
      setRubricDocumentId(doc.id);
      setRubricDocumentLabel(doc.filename || doc.title);
      await queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      toast.success(`Attached "${doc.filename || doc.title}"`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not upload rubric file.",
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: createExam,
    onSuccess: async (created) => {
      await invalidateExams();
      setExpandedExamIds((prev) => new Set(prev).add(created.id));
      setDialogOpen(false);
      toast.success(`Added "${created.title}" to ${spaceName}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not create exam.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      examId,
      patch,
    }: {
      examId: string;
      patch: Parameters<typeof updateExam>[1];
    }) => updateExam(examId, patch),
    onSuccess: async (updated) => {
      await invalidateExams();
      setDialogOpen(false);
      toast.success(`Updated "${updated.title}"`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update exam.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteExam,
    onSuccess: async () => {
      await invalidateExams();
      toast.success("Exam deleted");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not delete exam.");
    },
  });

  const addTopicMutation = useMutation({
    mutationFn: ({
      examId,
      input,
    }: {
      examId: string;
      input: Parameters<typeof addExamTopic>[1];
    }) => addExamTopic(examId, input),
    onSuccess: async (_, vars) => {
      setQuickTopicByExam((prev) => ({
        ...prev,
        [vars.examId]: { title: "", marksWeight: "", description: "" },
      }));
      await invalidateExams();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not add topic.");
    },
  });

  const toggleTopicMutation = useMutation({
    mutationFn: ({
      examId,
      topicId,
      isCovered,
    }: {
      examId: string;
      topicId: string;
      isCovered: boolean;
    }) => updateExamTopic(examId, topicId, { isCovered }),
    onSuccess: async () => {
      await invalidateExams();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not update topic.");
    },
  });

  const deleteTopicMutation = useMutation({
    mutationFn: ({ examId, topicId }: { examId: string; topicId: string }) =>
      deleteExamTopic(examId, topicId),
    onSuccess: async () => {
      await invalidateExams();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not remove topic.");
    },
  });

  const openCreateDialog = () => {
    setEditingExam(null);
    setTitle("");
    setExamDate("");
    setTotalMarks("");
    setWeightPercent("");
    setRubricNotes("");
    setRubricDocumentId("");
    setRubricDocumentLabel(null);
    setStatus("upcoming");
    setDraftTopics([{ title: "", marksWeight: "", description: "" }]);
    setDialogOpen(true);
  };

  const openEditDialog = (exam: ExamDetail) => {
    setEditingExam(exam);
    setTitle(exam.title);
    setExamDate(exam.examDate ?? "");
    setTotalMarks(exam.totalMarks !== null ? String(exam.totalMarks) : "");
    setWeightPercent(
      exam.weightPercent !== null ? String(exam.weightPercent) : "",
    );
    setRubricNotes(exam.rubricNotes ?? "");
    setRubricDocumentId(exam.rubricDocumentId ?? "");
    setRubricDocumentLabel(
      exam.rubricDocument
        ? exam.rubricDocument.filename || exam.rubricDocument.title
        : null,
    );
    setStatus(exam.status);
    setDialogOpen(true);
  };

  const lastHandledCreateTokenRef = useRef(createRequestToken);

  useEffect(() => {
    if (createRequestToken > lastHandledCreateTokenRef.current) {
      lastHandledCreateTokenRef.current = createRequestToken;
      openCreateDialog();
    }
  }, [createRequestToken]);

  const handleRubricFilePicked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    uploadRubricMutation.mutate(file);
  };

  const handleSubmitDialog = (event: FormEvent) => {
    event.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      toast.error("Please enter an exam title.");
      return;
    }
    const parsedTotalMarks =
      totalMarks.trim() === "" ? null : Number(totalMarks.trim());
    if (
      parsedTotalMarks !== null &&
      (!Number.isFinite(parsedTotalMarks) || parsedTotalMarks <= 0)
    ) {
      toast.error("Total marks must be a positive number.");
      return;
    }
    const parsedWeight =
      weightPercent.trim() === "" ? null : Number(weightPercent.trim());
    if (
      parsedWeight !== null &&
      (!Number.isFinite(parsedWeight) || parsedWeight < 0 || parsedWeight > 100)
    ) {
      toast.error("Grade weight must be between 0 and 100.");
      return;
    }

    if (editingExam) {
      updateMutation.mutate({
        examId: editingExam.id,
        patch: {
          title: cleanedTitle,
          examDate: examDate.trim() || null,
          totalMarks: parsedTotalMarks,
          weightPercent: parsedWeight,
          rubricNotes: rubricNotes.trim() || null,
          rubricDocumentId: rubricDocumentId.trim() || null,
          status,
        },
      });
      return;
    }

    const cleanedTopics = draftTopics
      .map((row) => ({
        title: row.title.trim(),
        description: row.description.trim() || null,
        marksWeight:
          row.marksWeight.trim() === ""
            ? null
            : Number.isFinite(Number(row.marksWeight.trim()))
              ? Number(row.marksWeight.trim())
              : null,
      }))
      .filter((row) => row.title.length > 0);

    createMutation.mutate({
      spaceId,
      title: cleanedTitle,
      examDate: examDate.trim() || null,
      totalMarks: parsedTotalMarks,
      weightPercent: parsedWeight,
      rubricNotes: rubricNotes.trim() || null,
      rubricDocumentId: rubricDocumentId.trim() || null,
      status,
      topics: cleanedTopics,
    });
  };

  const handleQuickAddTopic = (examId: string, event: FormEvent) => {
    event.preventDefault();
    const draft = quickTopicByExam[examId] ?? {
      title: "",
      marksWeight: "",
      description: "",
    };
    const cleaned = draft.title.trim();
    if (!cleaned) return;
    const marks =
      draft.marksWeight.trim() === ""
        ? null
        : Number(draft.marksWeight.trim());
    if (marks !== null && (!Number.isFinite(marks) || marks < 0)) {
      toast.error("Marks must be a non-negative number.");
      return;
    }
    addTopicMutation.mutate({
      examId,
      input: {
        title: cleaned,
        marksWeight: marks,
        description: draft.description.trim() || null,
      },
    });
  };

  const exams = examsQuery.data?.exams ?? [];
  const spaceFileOptions = (spaceFilesQuery.data?.documents ?? [])
    .filter((doc) => doc.kind === "file" || doc.kind === "html")
    .map((doc) => ({
      value: doc.id,
      label: doc.title || doc.filename,
      description: doc.filename !== doc.title ? doc.filename : undefined,
    }));

  const isExpanded = (examId: string) =>
    expandedExamIds.has(examId) ||
    (expandedExamIds.size === 0 &&
      exams.length === 1 &&
      exams[0]?.id === examId);

  const toggleExpanded = (examId: string) => {
    setExpandedExamIds((prev) => {
      const next = new Set(prev);
      if (next.has(examId)) next.delete(examId);
      else next.add(examId);
      return next;
    });
  };

  const showExamsSection = showList && exams.length > 0;

  if (!showExamsSection && !dialogOpen) {
    return null;
  }

  return (
    <>
      {showExamsSection ? (
        <section
          aria-label="Exams and Syllabus"
          data-testid="space-exams-panel"
          className="rounded-xl border border-border bg-surface-elevated/70 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="m-0 text-[13px] font-semibold text-foreground">
                  Exams &amp; Syllabus
                </h2>
                <p className="m-0 text-[11px] text-secondary">
                  {`${exams.length} ${exams.length === 1 ? "exam" : "exams"} tracked in ${spaceName}`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
          {exams.map((exam) => {
            const open = isExpanded(exam.id);
            const countdown = formatCountdown(exam);
            const quickDraft = quickTopicByExam[exam.id] ?? {
              title: "",
              marksWeight: "",
              description: "",
            };

            return (
              <div
                key={exam.id}
                data-testid={`exam-card-${exam.id}`}
                className="rounded-lg border border-border bg-surface p-3"
              >
                {/* Exam header row */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(exam.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 border-0 bg-transparent p-0 text-left"
                  >
                    <span className="mt-0.5 text-muted-foreground">
                      {open ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-foreground">
                          {exam.title}
                        </span>
                        {countdown ? (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium tabular-nums",
                              countdown.urgent
                                ? "border-destructive/30 bg-destructive-bg text-destructive"
                                : "border-border bg-surface-elevated text-secondary",
                            )}
                          >
                            <Calendar className="h-3 w-3" aria-hidden="true" />
                            {countdown.label}
                          </span>
                        ) : null}
                        {exam.weightPercent !== null ? (
                          <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[10.5px] text-secondary tabular-nums">
                            {exam.weightPercent}% of grade
                          </span>
                        ) : null}
                        {exam.totalMarks !== null ? (
                          <span className="rounded-full bg-surface-elevated px-2 py-0.5 text-[10.5px] text-secondary tabular-nums">
                            {exam.totalMarks} marks
                          </span>
                        ) : null}
                      </div>

                      {/* Readiness progress summary */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-secondary tabular-nums">
                        {exam.readinessPercent !== null ? (
                          <span className="font-medium text-foreground">
                            {exam.readinessPercent}% ready
                          </span>
                        ) : (
                          <span>Not practiced yet</span>
                        )}
                        {exam.estimatedMarks !== null &&
                        exam.totalMarks !== null ? (
                          <span>
                            Est. {exam.estimatedMarks}/{exam.totalMarks} marks
                          </span>
                        ) : null}
                        {exam.potentialMarksGain !== null &&
                        exam.potentialMarksGain > 0 ? (
                          <span className="font-medium text-primary-text">
                            +{exam.potentialMarksGain} marks to gain
                          </span>
                        ) : null}
                        {exam.totalTopicsCount > 0 ? (
                          <span>
                            {exam.coveredTopicsCount}/{exam.totalTopicsCount}{" "}
                            topics checked · {exam.practicedTopicsCount}{" "}
                            practiced
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      title="Edit exam"
                      aria-label={`Edit ${exam.title}`}
                      onClick={() => openEditDialog(exam)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      title="Delete exam"
                      aria-label={`Delete ${exam.title}`}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete "${exam.title}" and its syllabus checklist?`,
                          )
                        ) {
                          deleteMutation.mutate(exam.id);
                        }
                      }}
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </div>

                {/* Progress bar */}
                {exam.readinessPercent !== null ? (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        exam.readinessPercent >= 80
                          ? "bg-primary"
                          : exam.readinessPercent >= 50
                            ? "bg-amber-400"
                            : "bg-destructive",
                      )}
                      style={{
                        width: `${Math.min(100, Math.max(2, exam.readinessPercent))}%`,
                      }}
                    />
                  </div>
                ) : null}

                {/* Top highest-ROI priority strip */}
                {exam.topPriorityTopics.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary">
                      <Target
                        className="h-3 w-3 text-primary-text"
                        aria-hidden="true"
                      />
                      Most marks to gain:
                    </span>
                    {exam.topPriorityTopics.map((priority) => (
                      <span
                        key={priority.topicId}
                        className="inline-flex items-center gap-1 rounded-md border border-primary-border/60 bg-primary-soft/60 px-2 py-0.5 text-[11px] font-medium text-primary-text"
                      >
                        <span>{priority.title}</span>
                        {priority.potentialMarksGain !== null ? (
                          <span className="opacity-85 tabular-nums">
                            (+{priority.potentialMarksGain}m)
                          </span>
                        ) : (
                          <span className="opacity-80">
                            (
                            {priority.status === "unpracticed"
                              ? "unpracticed"
                              : `${priority.masteryPercent}%`}
                            )
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                ) : null}

                {/* Expanded body: rubric + attached file + syllabus checklist + AI study links */}
                {open ? (
                  <div className="mt-3 space-y-3 border-t border-border pt-3">
                    {exam.rubricNotes || exam.rubricDocument ? (
                      <div className="rounded-md border border-border bg-surface-elevated/60 p-2.5">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold tracking-wide text-secondary uppercase">
                            Exam Rubric &amp; What&apos;s Tested
                          </span>
                          {exam.rubricDocument ? (
                            <a
                              href={exam.rubricDocument.appUrl}
                              className="inline-flex items-center gap-1.5 rounded-md border border-primary-border bg-primary-soft/70 px-2 py-0.5 text-[11px] font-medium text-primary-text no-underline transition-colors hover:bg-primary-soft"
                            >
                              <FileText className="h-3 w-3" aria-hidden="true" />
                              <span className="max-w-[200px] truncate">
                                {exam.rubricDocument.filename ||
                                  exam.rubricDocument.title}
                              </span>
                            </a>
                          ) : null}
                        </div>
                        {exam.rubricNotes ? (
                          <p className="m-0 whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">
                            {exam.rubricNotes}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Syllabus checklist */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-semibold tracking-wide text-secondary uppercase">
                          Syllabus Checklist
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          Matched automatically with your quiz attempts
                        </span>
                      </div>

                      {exam.topics.length > 0 ? (
                        <ul className="m-0 list-none space-y-1.5 p-0">
                          {exam.topics.map((topic: ExamSyllabusTopicDetail) => {
                            const statusMeta = TOPIC_STATUS_STYLE[topic.status];
                            return (
                              <li
                                key={topic.id}
                                className="flex items-start justify-between gap-2 rounded-md border border-border bg-surface-elevated/40 px-2.5 py-2"
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-2">
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={topic.isCovered}
                                    aria-label={`Mark ${topic.title} as covered`}
                                    onClick={() =>
                                      toggleTopicMutation.mutate({
                                        examId: exam.id,
                                        topicId: topic.id,
                                        isCovered: !topic.isCovered,
                                      })
                                    }
                                    className={cn(
                                      "mt-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors",
                                      topic.isCovered
                                        ? "border-primary bg-primary text-white"
                                        : "border-border-strong bg-surface hover:border-primary",
                                    )}
                                  >
                                    {topic.isCovered ? (
                                      <Check
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={cn(
                                          "text-[12.5px] font-medium text-foreground",
                                          topic.isCovered &&
                                            "line-through opacity-70",
                                        )}
                                      >
                                        {topic.title}
                                      </span>
                                      {topic.marksWeight !== null ? (
                                        <span className="rounded bg-surface px-1.5 py-0.5 text-[10.5px] text-secondary tabular-nums">
                                          {topic.marksWeight} marks
                                        </span>
                                      ) : null}
                                      <span
                                        className={cn(
                                          "rounded-full border px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                                          statusMeta.badgeClass,
                                        )}
                                      >
                                        {topic.masteryPercent !== null
                                          ? `${topic.masteryPercent}% · ${statusMeta.label}`
                                          : statusMeta.label}
                                      </span>
                                      {topic.potentialMarksGain !== null &&
                                      topic.potentialMarksGain > 0 ? (
                                        <span className="text-[10.5px] font-medium text-primary-text tabular-nums">
                                          +{topic.potentialMarksGain} marks gain
                                        </span>
                                      ) : null}
                                    </div>
                                    {topic.description ? (
                                      <p className="m-0 mt-0.5 text-[11.5px] text-secondary">
                                        {topic.description}
                                      </p>
                                    ) : null}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  aria-label={`Remove ${topic.title}`}
                                  onClick={() =>
                                    deleteTopicMutation.mutate({
                                      examId: exam.id,
                                      topicId: topic.id,
                                    })
                                  }
                                  className="cursor-pointer rounded border-0 bg-transparent p-1 text-muted-foreground hover:bg-surface-hover hover:text-destructive"
                                >
                                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="m-0 text-[12px] text-muted-foreground">
                          No syllabus topics yet. Add topics below with optional
                          mark weights to track where you can gain the most
                          marks.
                        </p>
                      )}

                      {/* Inline add topic form (clean CSS grid so inputs never collapse) */}
                      <form
                        onSubmit={(e) => handleQuickAddTopic(exam.id, e)}
                        className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1.3fr)_88px_minmax(0,1fr)_auto]"
                      >
                        <Input
                          type="text"
                          value={quickDraft.title}
                          onChange={(e) =>
                            setQuickTopicByExam((prev) => ({
                              ...prev,
                              [exam.id]: {
                                ...quickDraft,
                                title: e.target.value,
                              },
                            }))
                          }
                          placeholder="Add syllabus topic (e.g. Electromagnetism)"
                          className="py-1.5 text-xs"
                        />
                        <Input
                          type="number"
                          min="0"
                          step="0.5"
                          value={quickDraft.marksWeight}
                          onChange={(e) =>
                            setQuickTopicByExam((prev) => ({
                              ...prev,
                              [exam.id]: {
                                ...quickDraft,
                                marksWeight: e.target.value,
                              },
                            }))
                          }
                          placeholder="Marks"
                          className="py-1.5 text-xs"
                        />
                        <Input
                          type="text"
                          value={quickDraft.description}
                          onChange={(e) =>
                            setQuickTopicByExam((prev) => ({
                              ...prev,
                              [exam.id]: {
                                ...quickDraft,
                                description: e.target.value,
                              },
                            }))
                          }
                          placeholder="What's tested (optional)"
                          className="py-1.5 text-xs"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          variant="default"
                          disabled={
                            !quickDraft.title.trim() ||
                            addTopicMutation.isPending
                          }
                          className="h-[34px] text-xs"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>Add</span>
                        </Button>
                      </form>
                    </div>

                    {/* AI Tutor deep links */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-secondary">
                        <Sparkles
                          className="h-3.5 w-3.5 text-primary-text"
                          aria-hidden="true"
                        />
                        Generate a rubric-aligned drill for your weakest marks:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={exam.deepLinks.claudeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11.5px] font-medium text-foreground no-underline transition-colors hover:bg-surface-hover"
                        >
                          <span>Claude</span>
                          <ExternalLink
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </a>
                        <a
                          href={exam.deepLinks.chatgptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11.5px] font-medium text-foreground no-underline transition-colors hover:bg-surface-hover"
                        >
                          <span>ChatGPT</span>
                          <ExternalLink
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                        </a>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
          </div>
        </section>
      ) : null}

      {/* Create / Edit Exam Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        className="max-w-[500px] overflow-visible p-5"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
              {editingExam
                ? `Edit ${editingExam.title}`
                : `Add Exam to ${spaceName}`}
            </h2>
            <p className="m-0 mt-1 text-[12.5px] leading-[1.45] text-secondary">
              Track exam date, rubric, and syllabus topics so AI and Growth
              prioritize your highest mark gains.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => setDialogOpen(false)}
            className="-mt-1 -mr-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmitDialog} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="exam-title-field"
                className="block text-[12px] font-medium text-secondary"
              >
                Exam title <span className="text-destructive">*</span>
              </label>
              <Input
                id="exam-title-field"
                type="text"
                required
                data-autofocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Midterm 1, Final Exam"
                data-testid="exam-title-input"
              />
            </div>

            <div className="space-y-1">
              <span className="block text-[12px] font-medium text-secondary">
                Exam date
              </span>
              <DatePicker
                value={examDate}
                onChange={setExamDate}
                placeholder="Pick exam date"
                testId="exam-date-input"
              />
            </div>

            <div className="space-y-1">
              <span className="block text-[12px] font-medium text-secondary">
                Status
              </span>
              <Select
                value={status}
                onValueChange={setStatus}
                options={STATUS_OPTIONS}
                ariaLabel="Exam status"
                testId="exam-status-select"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="exam-total-marks-field"
                className="block text-[12px] font-medium text-secondary"
              >
                Total marks
              </label>
              <Input
                id="exam-total-marks-field"
                type="number"
                min="1"
                step="0.5"
                value={totalMarks}
                onChange={(e) => setTotalMarks(e.target.value)}
                placeholder="e.g. 100"
                data-testid="exam-total-marks-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="exam-weight-field"
                className="block text-[12px] font-medium text-secondary"
              >
                Grade weight (%)
              </label>
              <Input
                id="exam-weight-field"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={weightPercent}
                onChange={(e) => setWeightPercent(e.target.value)}
                placeholder="e.g. 30"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="exam-rubric-field"
              className="block text-[12px] font-medium text-secondary"
            >
              Exam rubric &amp; what&apos;s tested
            </label>
            <Textarea
              id="exam-rubric-field"
              rows={3}
              value={rubricNotes}
              onChange={(e) => setRubricNotes(e.target.value)}
              placeholder="e.g. 20 MCQs (40 marks) + 3 derivations (60 marks). Show all working and units. 1-page formula sheet allowed."
              data-testid="exam-rubric-input"
            />

            {/* Optional Rubric File Attachment */}
            <input
              ref={rubricFileInputRef}
              type="file"
              className="hidden"
              onChange={handleRubricFilePicked}
            />
            {rubricDocumentId ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary-border bg-primary-soft/60 px-2.5 py-1.5 text-xs text-primary-text">
                <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
                  <FileText
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {rubricDocumentLabel ??
                      spaceFileOptions.find((f) => f.value === rubricDocumentId)
                        ?.label ??
                      "Attached rubric file"}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Remove attached rubric file"
                  onClick={() => {
                    setRubricDocumentId("");
                    setRubricDocumentLabel(null);
                  }}
                  className="cursor-pointer rounded border-0 bg-transparent p-0.5 text-primary-text hover:bg-primary-soft"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border-strong bg-background/50 px-2.5 py-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] text-secondary">
                  <Paperclip
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    Attach rubric or syllabus file (optional)
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={uploadRubricMutation.isPending}
                  onClick={() => rubricFileInputRef.current?.click()}
                  className="h-7 shrink-0 text-[11.5px]"
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {uploadRubricMutation.isPending ? "Uploading…" : "Upload"}
                  </span>
                </Button>
              </div>
            )}
            {!rubricDocumentId && spaceFileOptions.length > 0 ? (
              <Select
                value={rubricDocumentId}
                onValueChange={(nextId) => {
                  setRubricDocumentId(nextId);
                  const picked = spaceFileOptions.find(
                    (f) => f.value === nextId,
                  );
                  setRubricDocumentLabel(picked?.label ?? null);
                }}
                options={spaceFileOptions}
                placeholder={`Or pick an existing file from ${spaceName}…`}
                ariaLabel="Choose existing rubric file"
              />
            ) : null}
          </div>

          {!editingExam ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-secondary">
                  Syllabus topics (optional)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDraftTopics((prev) => [
                      ...prev,
                      { title: "", marksWeight: "", description: "" },
                    ])
                  }
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-[12px] font-medium text-primary-text hover:underline"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Add row</span>
                </button>
              </div>

              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                {draftTopics.map((row, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "grid items-center gap-2",
                      draftTopics.length > 1
                        ? "grid-cols-[minmax(0,1fr)_88px_auto]"
                        : "grid-cols-[minmax(0,1fr)_88px]",
                    )}
                  >
                    <Input
                      type="text"
                      value={row.title}
                      onChange={(e) =>
                        setDraftTopics((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, title: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder={`Topic ${idx + 1} (e.g. Kinematics)`}
                      className="py-1.5 text-xs"
                    />
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={row.marksWeight}
                      onChange={(e) =>
                        setDraftTopics((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, marksWeight: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="Marks"
                      className="py-1.5 text-xs"
                    />
                    {draftTopics.length > 1 ? (
                      <button
                        type="button"
                        aria-label="Remove topic row"
                        onClick={() =>
                          setDraftTopics((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="default"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              data-testid="save-exam-btn"
              disabled={
                createMutation.isPending ||
                updateMutation.isPending ||
                uploadRubricMutation.isPending
              }
            >
              {editingExam ? "Save Changes" : "Create Exam"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
