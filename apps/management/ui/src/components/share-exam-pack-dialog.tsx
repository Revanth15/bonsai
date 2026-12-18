import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Lock } from "kubai-icons-react";
import { Copy } from "kubai-icons-react/line";
import { FileCode, FileText, Layers, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  ExamDetail,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import {
  MultiSelectDropdown,
  type MultiSelectOption,
} from "@/components/ui/multi-select-dropdown";
import { Select } from "@/components/ui/select";
import { documentKeys, listDocuments, updateExam } from "@/lib/api";

interface ShareExamPackDialogProps {
  open: boolean;
  exam: ExamDetail | null;
  onOpenChange: (open: boolean) => void;
}

function renderDocIcon(doc: DocumentMetadata) {
  if (doc.kind === "quiz") {
    return <Sparkles className="h-3.5 w-3.5 text-primary-text" />;
  }
  if (doc.kind === "deck") {
    return <Layers className="h-3.5 w-3.5 text-amber-500" />;
  }
  if (doc.kind === "html") {
    return <FileCode className="h-3.5 w-3.5 text-violet-500" />;
  }
  return <FileText className="h-3.5 w-3.5 text-sky-500" />;
}

export function ShareExamPackDialog({
  open,
  exam,
  onOpenChange,
}: ShareExamPackDialogProps) {
  const queryClient = useQueryClient();
  const [visibility, setVisibility] = useState<"private" | "unlisted">(
    "private",
  );
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(
    () => new Set(),
  );
  const didAutoSelectRef = useRef(false);

  const spaceDocsQuery = useQuery({
    queryKey: [
      ...documentKeys.list("", exam?.folderId ?? null, true),
      "exam-pack-docs",
    ],
    queryFn: ({ signal }) =>
      listDocuments("", null, signal, exam?.folderId ?? null, {
        includeSubfolders: true,
        limit: 80,
      }),
    enabled: open && Boolean(exam?.folderId),
  });

  const spaceDocs = spaceDocsQuery.data?.documents ?? [];

  useEffect(() => {
    if (!open || !exam) {
      didAutoSelectRef.current = false;
      return;
    }
    setVisibility(exam.visibility === "unlisted" ? "unlisted" : "private");
    setSelectedDocIds(new Set(exam.sharedDocumentIds));
    didAutoSelectRef.current =
      exam.sharedDocumentIds.length > 0 || exam.visibility === "unlisted";
  }, [open, exam?.id]);

  useEffect(() => {
    if (
      !open ||
      !exam ||
      didAutoSelectRef.current ||
      !spaceDocsQuery.isSuccess
    ) {
      return;
    }
    didAutoSelectRef.current = true;
    const docs = spaceDocsQuery.data?.documents ?? [];
    if (
      docs.length > 0 &&
      exam.visibility === "private" &&
      exam.sharedDocumentIds.length === 0
    ) {
      setSelectedDocIds(
        new Set(
          docs
            .filter((d) => d.kind === "quiz" || d.kind === "deck")
            .map((d) => d.id),
        ),
      );
    }
  }, [open, exam, spaceDocsQuery.isSuccess, spaceDocsQuery.data]);

  const materialOptions = useMemo<MultiSelectOption[]>(
    () =>
      spaceDocs.map((doc) => ({
        value: doc.id,
        label: doc.title,
        badge: doc.kind,
        icon: renderDocIcon(doc),
      })),
    [spaceDocs],
  );

  const visibilityOptions = useMemo(
    () => [
      {
        value: "private" as const,
        label: "Private",
        description: "Only visible in your workspace",
        icon: <Lock className="h-3.5 w-3.5 text-muted-foreground" />,
      },
      {
        value: "unlisted" as const,
        label: "Unlisted link",
        description: "Anyone with the link can practice & clone",
        icon: <Globe className="h-3.5 w-3.5 text-primary-text" />,
      },
    ],
    [],
  );

  const shareUrl = useMemo(() => {
    if (!exam) return "";
    if (exam.shareUrl.startsWith("http")) return exam.shareUrl;
    if (typeof window !== "undefined") {
      return `${window.location.origin}/e/${encodeURIComponent(exam.id)}`;
    }
    return `/e/${exam.id}`;
  }, [exam]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!exam) throw new Error("No exam selected.");
      return updateExam(exam.id, {
        visibility,
        sharedDocumentIds: Array.from(selectedDocIds),
      });
    },
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: documentKeys.exams(updated.folderId),
        }),
        queryClient.invalidateQueries({ queryKey: documentKeys.exams() }),
      ]);
      toast.success(
        updated.visibility === "unlisted"
          ? "Exam Pack is now shareable!"
          : "Exam Pack set to private.",
      );
      onOpenChange(false);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not update Exam Pack sharing.",
      );
    },
  });

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Exam Pack link copied.");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate();
  };

  return (
    <Dialog
      id="share-exam-pack-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saveMutation.isPending) onOpenChange(false);
      }}
      className="max-w-[440px]! overflow-hidden p-0!"
    >
      {exam ? (
        <form
          onSubmit={handleSubmit}
          data-testid="share-exam-pack-dialog"
          className="flex max-h-[85dvh] flex-col"
        >
          <DialogHeader
            title="Share Exam Pack"
            description={`${exam.title} · ${exam.spaceName}`}
            onClose={() => onOpenChange(false)}
            closeLabel="Close share exam pack dialog"
            closeDisabled={saveMutation.isPending}
          />

          <DialogBody>
            <div className="text-[12px] font-medium text-secondary">
              <span>Access</span>
              <Select
                testId="exam-share-visibility-select"
                ariaLabel="Exam Pack access"
                value={visibility}
                onValueChange={setVisibility}
                options={visibilityOptions}
                className="mt-1.5"
              />
            </div>

            {visibility === "unlisted" ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-foreground">
                  {shareUrl}
                </code>
                <Button
                  type="button"
                  variant="default"
                  onClick={() => void handleCopy()}
                  className="h-7 shrink-0 px-2.5 text-[11.5px]"
                >
                  <Copy
                    className="h-3 w-3"
                    trigger="parent"
                    aria-hidden="true"
                  />
                  <span>Copy</span>
                </Button>
              </div>
            ) : null}

            <div className="text-[12px] font-medium text-secondary">
              <span>Bundled materials</span>
              <MultiSelectDropdown
                testId="exam-share-materials-dropdown"
                ariaLabel="Bundled study materials"
                options={materialOptions}
                selectedValues={selectedDocIds}
                onToggle={toggleDoc}
                onSelectAll={() =>
                  setSelectedDocIds(new Set(spaceDocs.map((d) => d.id)))
                }
                onClear={() => setSelectedDocIds(new Set())}
                loading={spaceDocsQuery.isPending}
                loadingMessage="Loading Space materials…"
                placeholder="Include quizzes, decks, or notes…"
                emptyMessage="No materials in this Space yet — syllabus & rubric still share."
                searchPlaceholder="Search materials…"
                selectedLabel={(count, first) =>
                  count === 1 && first ? first : `${count} materials included`
                }
                className="mt-1.5"
              />
              <p className="mt-1.5 mb-0 text-[11px] font-normal text-muted-foreground">
                Only selected items are shared. Your progress stays private.
              </p>
            </div>
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              data-testid="save-exam-pack-share-btn"
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      ) : null}
    </Dialog>
  );
}
