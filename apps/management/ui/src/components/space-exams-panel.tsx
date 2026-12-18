import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Paperclip,
  Pencil,
  Plus,
  Share2,
  Sparkles,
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
import { ShareExamPackDialog } from "@/components/share-exam-pack-dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuLink,
} from "@/components/ui/dropdown-menu";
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
    badgeClass: "bg-background text-muted-foreground border-border",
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
  shortLabel: string;
  urgent: boolean;
} | null {
  if (exam.status === "completed") {
    return { label: "Completed", shortLabel: "Done", urgent: false };
  }
  if (exam.status === "archived") {
    return { label: "Archived", shortLabel: "Archived", urgent: false };
  }
  if (exam.daysUntilExam === null) return null;
  if (exam.daysUntilExam < 0) {
    const ago = Math.abs(exam.daysUntilExam);
    return {
      label: ago === 1 ? "1 day ago" : `${ago} days ago`,
      shortLabel: `${ago}d ago`,
      urgent: false,
    };
  }
  if (exam.daysUntilExam === 0) {
    return { label: "Today", shortLabel: "Today", urgent: true };
  }
  if (exam.daysUntilExam === 1) {
    return { label: "Tomorrow", shortLabel: "1d", urgent: true };
  }
  return {
    label: `In ${exam.daysUntilExam} days`,
    shortLabel: `In ${exam.daysUntilExam}d`,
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
  const examStripRef = useRef<HTMLDivElement>(null);

  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamDetail | null>(null);
  const [sharingExam, setSharingExam] = useState<ExamDetail | null>(null);
  const [aiDrillMenuOpen, setAiDrillMenuOpen] = useState(false);

  // Create / Edit dialog form state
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

  // Quick-add topic state inside Exam Details dialog
  const [quickTopicByExam, setQuickTopicByExam] = useState<
    Record<string, { title: string; marksWeight: string; description: string }>
  >({});

  const examsQuery = useQuery({
    queryKey: documentKeys.exams(spaceId),
    queryFn: ({ signal }) => listExams({ spaceId }, signal),
    enabled: canFetch,
  });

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
      setDialogOpen(false);
      setSelectedExamId(created.id);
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
    onSuccess: async (_, deletedId) => {
      if (selectedExamId === deletedId) setSelectedExamId(null);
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
    setSelectedExamId(null);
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

  const scrollExams = (direction: "left" | "right") => {
    const strip = examStripRef.current;
    if (!strip) return;
    strip.scrollBy({
      left: direction === "left" ? -300 : 300,
      behavior: "smooth",
    });
  };

  const exams = examsQuery.data?.exams ?? [];
  const selectedExam = selectedExamId
    ? exams.find((e) => e.id === selectedExamId) ?? null
    : null;
  const selectedCountdown = selectedExam ? formatCountdown(selectedExam) : null;
  const selectedQuickDraft = selectedExam
    ? (quickTopicByExam[selectedExam.id] ?? {
        title: "",
        marksWeight: "",
        description: "",
      })
    : { title: "", marksWeight: "", description: "" };

  const spaceFileOptions = (spaceFilesQuery.data?.documents ?? [])
    .filter((doc) => doc.kind === "file" || doc.kind === "html")
    .map((doc) => ({
      value: doc.id,
      label: doc.title || doc.filename,
      description: doc.filename !== doc.title ? doc.filename : undefined,
    }));

  const showExamsSection = showList && exams.length > 0;

  if (!showExamsSection && !dialogOpen && !selectedExam && !sharingExam) {
    return null;
  }

  return (
    <>
      {showExamsSection ? (
        <section
          aria-label="Exams"
          data-testid="space-exams-panel"
          className="space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-[11px] font-semibold tracking-[0.7px] text-muted-foreground uppercase">
              Exams ({exams.length})
            </h2>
            {exams.length > 2 ? (
              <div className="hidden items-center gap-1 sm:flex">
                <button
                  type="button"
                  aria-label="Scroll exams left"
                  onClick={() => scrollExams("left")}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll exams right"
                  onClick={() => scrollExams("right")}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>

          {/* Horizontal Scroll View (matching Greenhouse strip) */}
          <div
            ref={examStripRef}
            data-testid="space-exams-horizontal-strip"
            className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {exams.map((exam) => {
              const countdown = formatCountdown(exam);
              const readiness = exam.readinessPercent;

              return (
                <div
                  key={exam.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`exam-card-${exam.id}`}
                  onClick={() => setSelectedExamId(exam.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedExamId(exam.id);
                    }
                  }}
                  className="group flex w-[272px] shrink-0 snap-start cursor-pointer flex-col justify-between gap-2.5 rounded-2xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-border-hover hover:bg-surface-hover/50 focus:border-border-focus focus:outline-none sm:w-[292px]"
                >
                  {/* Top row: Title + Countdown */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-semibold text-foreground">
                        {exam.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                        {exam.weightPercent !== null ? (
                          <span>{exam.weightPercent}% of grade</span>
                        ) : null}
                        {exam.weightPercent !== null &&
                        exam.totalMarks !== null ? (
                          <span>·</span>
                        ) : null}
                        {exam.totalMarks !== null ? (
                          <span>{exam.totalMarks} marks</span>
                        ) : null}
                        {exam.weightPercent === null &&
                        exam.totalMarks === null ? (
                          <span>
                            {exam.totalTopicsCount > 0
                              ? `${exam.coveredTopicsCount}/${exam.totalTopicsCount} topics`
                              : "No topics yet"}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {countdown ? (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10.5px] font-medium tabular-nums",
                            countdown.urgent
                              ? "border-destructive/30 bg-destructive-bg text-destructive"
                              : "border-border bg-background text-secondary",
                          )}
                        >
                          {countdown.shortLabel}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        data-testid={`share-exam-pack-btn-${exam.id}`}
                        title={
                          exam.visibility === "unlisted"
                            ? "Shared Exam Pack — manage sharing"
                            : "Share Exam Pack"
                        }
                        aria-label={`Share ${exam.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSharingExam(exam);
                        }}
                        className={cn(
                          "inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 transition-colors",
                          exam.visibility === "unlisted"
                            ? "bg-primary-soft text-primary-text hover:bg-primary-soft/80"
                            : "bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                        )}
                      >
                        {exam.visibility === "unlisted" ? (
                          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Readiness bar */}
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          readiness === null
                            ? "bg-border"
                            : readiness >= 80
                              ? "bg-primary"
                              : readiness >= 50
                                ? "bg-amber-400"
                                : "bg-destructive",
                        )}
                        style={{
                          width: `${readiness === null ? 0 : Math.min(100, Math.max(3, readiness))}%`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-medium text-secondary">
                        {readiness !== null
                          ? `${readiness}% ready`
                          : "Not practiced"}
                      </span>
                      <span className="truncate text-muted-foreground">
                        {exam.visibility === "unlisted" ? (
                          <span className="text-primary-text">Shared Pack</span>
                        ) : exam.totalTopicsCount > 0 ? (
                          `${exam.coveredTopicsCount}/${exam.totalTopicsCount} topics`
                        ) : (
                          "View details"
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Exam Details Dialog (opened on horizontal exam card click) */}
      <Dialog
        id="exam-details-dialog"
        open={Boolean(selectedExam)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setSelectedExamId(null);
            setAiDrillMenuOpen(false);
          }
        }}
        className="max-w-[560px]! overflow-hidden p-0!"
      >
        {selectedExam ? (
          <div
            data-testid="exam-details-dialog"
            className="flex max-h-[86dvh] flex-col"
          >
            <DialogHeader
              title={
                <span className="inline-flex min-w-0 items-center gap-2">
                  <span className="truncate">{selectedExam.title}</span>
                  {selectedExam.visibility === "unlisted" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10px] font-medium text-primary-text">
                      <Globe className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Shared</span>
                    </span>
                  ) : null}
                </span>
              }
              description={
                [
                  selectedCountdown?.label,
                  selectedExam.weightPercent !== null
                    ? `${selectedExam.weightPercent}% of grade`
                    : null,
                  selectedExam.totalMarks !== null
                    ? `${selectedExam.totalMarks} marks`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || spaceName
              }
              onClose={() => {
                setSelectedExamId(null);
                setAiDrillMenuOpen(false);
              }}
              closeLabel="Close exam details"
            />

            <DialogBody className="gap-4">
              {/* Readiness Summary */}
              <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
                  <span className="font-semibold text-foreground">
                    {selectedExam.readinessPercent !== null
                      ? `${selectedExam.readinessPercent}% ready`
                      : "Not practiced yet"}
                  </span>
                  <div className="flex items-center gap-2 text-[11.5px] text-secondary">
                    {selectedExam.estimatedMarks !== null &&
                    selectedExam.totalMarks !== null ? (
                      <span>
                        Est. {selectedExam.estimatedMarks}/
                        {selectedExam.totalMarks} marks
                      </span>
                    ) : null}
                    {selectedExam.potentialMarksGain !== null &&
                    selectedExam.potentialMarksGain > 0 ? (
                      <span className="font-medium text-primary-text">
                        +{selectedExam.potentialMarksGain}m to gain
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      selectedExam.readinessPercent === null
                        ? "bg-border"
                        : selectedExam.readinessPercent >= 80
                          ? "bg-primary"
                          : selectedExam.readinessPercent >= 50
                            ? "bg-amber-400"
                            : "bg-destructive",
                    )}
                    style={{
                      width: `${selectedExam.readinessPercent === null ? 0 : Math.min(100, Math.max(2, selectedExam.readinessPercent))}%`,
                    }}
                  />
                </div>
                {selectedExam.topPriorityTopics.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      Top gains:
                    </span>
                    {selectedExam.topPriorityTopics.map((priority) => (
                      <span
                        key={priority.topicId}
                        className="inline-flex items-center gap-1 rounded-md border border-primary-border/50 bg-primary-soft/50 px-1.5 py-0.5 text-[11px] font-medium text-primary-text"
                      >
                        <span className="max-w-[160px] truncate">
                          {priority.title}
                        </span>
                        {priority.potentialMarksGain !== null ? (
                          <span className="opacity-80 tabular-nums">
                            +{priority.potentialMarksGain}m
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Rubric Notes & File */}
              {selectedExam.rubricNotes || selectedExam.rubricDocument ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-secondary">
                      Rubric &amp; format
                    </span>
                    {selectedExam.rubricDocument ? (
                      <a
                        href={selectedExam.rubricDocument.appUrl}
                        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-primary-text no-underline hover:underline"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        <span className="max-w-[200px] truncate">
                          {selectedExam.rubricDocument.filename ||
                            selectedExam.rubricDocument.title}
                        </span>
                      </a>
                    ) : null}
                  </div>
                  {selectedExam.rubricNotes ? (
                    <p className="m-0 rounded-lg border border-border bg-surface px-3 py-2.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-secondary">
                      {selectedExam.rubricNotes}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Syllabus Checklist */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-secondary">
                    Syllabus checklist
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {selectedExam.coveredTopicsCount}/
                    {selectedExam.totalTopicsCount} checked ·{" "}
                    {selectedExam.practicedTopicsCount} practiced
                  </span>
                </div>

                {selectedExam.topics.length > 0 ? (
                  <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface p-0">
                    {selectedExam.topics.map(
                      (topic: ExamSyllabusTopicDetail) => {
                        const statusMeta = TOPIC_STATUS_STYLE[topic.status];
                        return (
                          <li
                            key={topic.id}
                            className="group flex items-start gap-2.5 px-3 py-2.5"
                          >
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={topic.isCovered}
                              aria-label={`Mark ${topic.title} as covered`}
                              onClick={() =>
                                toggleTopicMutation.mutate({
                                  examId: selectedExam.id,
                                  topicId: topic.id,
                                  isCovered: !topic.isCovered,
                                })
                              }
                              className={cn(
                                "mt-0.5 inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors",
                                topic.isCovered
                                  ? "border-primary bg-primary text-white"
                                  : "border-border-strong bg-background hover:border-primary",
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
                                      "line-through opacity-60",
                                  )}
                                >
                                  {topic.title}
                                </span>
                                <span
                                  className={cn(
                                    "rounded-full border px-1.5 py-0.2 text-[10px] font-medium tabular-nums",
                                    statusMeta.badgeClass,
                                  )}
                                >
                                  {topic.masteryPercent !== null
                                    ? `${topic.masteryPercent}%`
                                    : statusMeta.label}
                                </span>
                              </div>
                              {topic.description ? (
                                <p className="m-0 mt-0.5 text-[11.5px] text-muted-foreground">
                                  {topic.description}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {topic.marksWeight !== null ? (
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {topic.marksWeight}m
                                </span>
                              ) : null}
                              <button
                                type="button"
                                aria-label={`Remove ${topic.title}`}
                                onClick={() =>
                                  deleteTopicMutation.mutate({
                                    examId: selectedExam.id,
                                    topicId: topic.id,
                                  })
                                }
                                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground opacity-60 transition-opacity hover:bg-surface-hover hover:text-destructive hover:opacity-100"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      },
                    )}
                  </ul>
                ) : (
                  <p className="m-0 rounded-lg border border-dashed border-border bg-surface/50 px-3 py-3 text-[12px] text-muted-foreground">
                    No syllabus topics yet. Add topics below with optional marks
                    to track mark gains.
                  </p>
                )}

                {/* Compact Add Topic Row */}
                <form
                  onSubmit={(e) => handleQuickAddTopic(selectedExam.id, e)}
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_76px_auto]"
                >
                  <Input
                    type="text"
                    value={selectedQuickDraft.title}
                    onChange={(e) =>
                      setQuickTopicByExam((prev) => ({
                        ...prev,
                        [selectedExam.id]: {
                          ...selectedQuickDraft,
                          title: e.target.value,
                        },
                      }))
                    }
                    placeholder="Add syllabus topic…"
                    className="h-8 py-1 text-xs"
                  />
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={selectedQuickDraft.marksWeight}
                    onChange={(e) =>
                      setQuickTopicByExam((prev) => ({
                        ...prev,
                        [selectedExam.id]: {
                          ...selectedQuickDraft,
                          marksWeight: e.target.value,
                        },
                      }))
                    }
                    placeholder="Marks"
                    className="h-8 py-1 text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="default"
                    disabled={
                      !selectedQuickDraft.title.trim() ||
                      addTopicMutation.isPending
                    }
                    className="h-8 text-xs"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add</span>
                  </Button>
                </form>
              </div>
            </DialogBody>

            <DialogFooter>
              <div className="mr-auto flex items-center gap-1">
                <DropdownMenu
                  menuId="exam-details-ai-drill-menu"
                  open={aiDrillMenuOpen}
                  onOpenChange={setAiDrillMenuOpen}
                  anchored
                  align="start"
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAiDrillMenuOpen((v) => !v)}
                    >
                      <Sparkles
                        className="h-3.5 w-3.5 text-primary-text"
                        aria-hidden="true"
                      />
                      <span>Drill with AI</span>
                      <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                    </Button>
                  }
                >
                  <DropdownMenuLink
                    href={selectedExam.deepLinks.claudeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setAiDrillMenuOpen(false)}
                    className="justify-between"
                  >
                    <span>Claude</span>
                    <ExternalLink className="h-3 w-3 text-muted-foreground" />
                  </DropdownMenuLink>
                  <DropdownMenuLink
                    href={selectedExam.deepLinks.chatgptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setAiDrillMenuOpen(false)}
                    className="justify-between"
                  >
                    <span>ChatGPT</span>
                    <ExternalLink className="h-3 w-3 text-muted-foreground" />
                  </DropdownMenuLink>
                </DropdownMenu>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Delete exam"
                  aria-label={`Delete ${selectedExam.title}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete "${selectedExam.title}" and its syllabus checklist?`,
                      )
                    ) {
                      deleteMutation.mutate(selectedExam.id);
                    }
                  }}
                >
                  <Trash2
                    className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive"
                    aria-hidden="true"
                  />
                </Button>
              </div>

              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => openEditDialog(selectedExam)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  const target = selectedExam;
                  setSelectedExamId(null);
                  setSharingExam(target);
                }}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {selectedExam.visibility === "unlisted"
                    ? "Share settings"
                    : "Share Pack"}
                </span>
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </Dialog>

      {/* Create / Edit Exam Dialog (unified shadcn layout) */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        className="max-w-[480px]! overflow-hidden p-0!"
      >
        <form
          onSubmit={handleSubmitDialog}
          className="flex max-h-[86dvh] flex-col"
        >
          <DialogHeader
            title={editingExam ? `Edit ${editingExam.title}` : "Add exam"}
            description={spaceName}
            onClose={() => setDialogOpen(false)}
            closeLabel="Close exam dialog"
          />

          <DialogBody>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12px] font-medium text-secondary sm:col-span-2">
                Exam title <span className="text-destructive">*</span>
                <Input
                  id="exam-title-field"
                  type="text"
                  required
                  data-autofocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Midterm 1, Final Exam"
                  data-testid="exam-title-input"
                  className="mt-1.5"
                />
              </label>

              <div className="text-[12px] font-medium text-secondary">
                <span>Exam date</span>
                <div className="mt-1.5">
                  <DatePicker
                    value={examDate}
                    onChange={setExamDate}
                    placeholder="Pick exam date"
                    testId="exam-date-input"
                  />
                </div>
              </div>

              <div className="text-[12px] font-medium text-secondary">
                <span>Status</span>
                <Select
                  value={status}
                  onValueChange={setStatus}
                  options={STATUS_OPTIONS}
                  ariaLabel="Exam status"
                  testId="exam-status-select"
                  className="mt-1.5"
                />
              </div>

              <label className="block text-[12px] font-medium text-secondary">
                Total marks
                <Input
                  id="exam-total-marks-field"
                  type="number"
                  min="1"
                  step="0.5"
                  value={totalMarks}
                  onChange={(e) => setTotalMarks(e.target.value)}
                  placeholder="e.g. 100"
                  data-testid="exam-total-marks-input"
                  className="mt-1.5"
                />
              </label>

              <label className="block text-[12px] font-medium text-secondary">
                Grade weight (%)
                <Input
                  id="exam-weight-field"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={weightPercent}
                  onChange={(e) => setWeightPercent(e.target.value)}
                  placeholder="e.g. 30"
                  className="mt-1.5"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="exam-rubric-field"
                className="block text-[12px] font-medium text-secondary"
              >
                Rubric &amp; format
              </label>
              <Textarea
                id="exam-rubric-field"
                rows={3}
                value={rubricNotes}
                onChange={(e) => setRubricNotes(e.target.value)}
                placeholder="e.g. 20 MCQs (40 marks) + 3 derivations (60 marks). 1-page formula sheet allowed."
                data-testid="exam-rubric-input"
              />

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
                        spaceFileOptions.find(
                          (f) => f.value === rubricDocumentId,
                        )?.label ??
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
                      Attach rubric file (optional)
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
                  placeholder={`Or pick a file from ${spaceName}…`}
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
                    className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-primary-text hover:underline"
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
                          ? "grid-cols-[minmax(0,1fr)_84px_auto]"
                          : "grid-cols-[minmax(0,1fr)_84px]",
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
          </DialogBody>

          <DialogFooter>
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
              {editingExam ? "Save" : "Create exam"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      <ShareExamPackDialog
        open={Boolean(sharingExam)}
        exam={sharingExam}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setSharingExam(null);
        }}
      />
    </>
  );
}
