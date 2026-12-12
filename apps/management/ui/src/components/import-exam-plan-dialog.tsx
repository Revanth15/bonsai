import { useMemo, useState, type FormEvent } from "react";
import { Calendar, CheckCircle2, Layers, Sparkles } from "lucide-react";
import type { FolderRecord } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  buildImportedExamPlan,
  formatShortDisplayDate,
  type ExamPlanImportParams,
  type ImportedExamPlan,
} from "@/lib/exam-plan-import";

interface ImportExamPlanDialogProps {
  open: boolean;
  plan: ExamPlanImportParams;
  spaces: FolderRecord[];
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (payload: {
    mode: "new" | "existing";
    spaceName: string;
    existingSpaceId: string;
    createScheduleDoc: boolean;
    imported: ImportedExamPlan;
  }) => void;
}

export function ImportExamPlanDialog({
  open,
  plan,
  spaces,
  isPending,
  onCancel,
  onConfirm,
}: ImportExamPlanDialogProps) {
  const imported = useMemo(() => buildImportedExamPlan(plan), [plan]);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [spaceName, setSpaceName] = useState<string>(plan.examTitle);
  const [existingSpaceId, setExistingSpaceId] = useState<string>(
    spaces[0]?.id ?? "",
  );
  const [createScheduleDoc, setCreateScheduleDoc] = useState<boolean>(true);

  const effectiveExistingId =
    existingSpaceId && spaces.some((s) => s.id === existingSpaceId)
      ? existingSpaceId
      : (spaces[0]?.id ?? "");

  const canSubmit =
    !isPending &&
    (mode === "new"
      ? spaceName.trim().length > 0
      : effectiveExistingId.length > 0);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      mode,
      spaceName: spaceName.trim(),
      existingSpaceId: effectiveExistingId,
      createScheduleDoc,
      imported,
    });
  };

  return (
    <Dialog
      id="import-exam-plan-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary-text">
            <Sparkles className="h-3 w-3" />
            Exam Countdown Planner
          </div>
          <h2 className="mt-2 mb-1 text-[19px] font-semibold tracking-[-0.3px] text-foreground">
            Load schedule into a Bonsai Space
          </h2>
          <p className="m-0 text-[13px] leading-[1.5] text-secondary">
            Imports your exam countdown, all {imported.topics.length} syllabus
            topics, and spaced-repetition schedule straight into Bonsai.
          </p>
        </div>

        {/* Imported Plan Summary */}
        <div className="rounded-xl border border-border bg-surface-elevated p-3">
          <div className="text-[14px] font-semibold text-foreground">
            {imported.params.examTitle}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-secondary">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-primary-text" />
              {formatShortDisplayDate(imported.params.examDate)} (
              {imported.totalDaysUntilExam}d)
            </span>
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 text-primary-text" />
              {imported.topics.length} topics · {imported.totalSessions}{" "}
              sessions
            </span>
          </div>
        </div>

        {/* Destination Space Selector */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-surface-elevated p-1">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                mode === "new"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-secondary hover:text-foreground"
              }`}
            >
              Create new Space
            </button>
            <button
              type="button"
              disabled={spaces.length === 0}
              onClick={() => setMode("existing")}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                mode === "existing"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-secondary hover:text-foreground"
              }`}
            >
              Existing Space ({spaces.length})
            </button>
          </div>

          {mode === "new" ? (
            <label className="block text-xs text-secondary">
              Space name
              <Input
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="e.g. Organic Chemistry Midterm"
                maxLength={100}
                required
                className="mt-1.5"
              />
            </label>
          ) : (
            <div className="block text-xs text-secondary">
              <span>Choose Space</span>
              <Select
                value={effectiveExistingId}
                onValueChange={setExistingSpaceId}
                options={spaces.map((space) => ({
                  value: space.id,
                  label: space.name,
                }))}
                ariaLabel="Choose Space"
                className="mt-1.5"
              />
            </div>
          )}
        </div>

        {/* Interactive Schedule Doc Option */}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-elevated/60 p-2.5 text-[12.5px] text-secondary">
          <input
            type="checkbox"
            checked={createScheduleDoc}
            onChange={(e) => setCreateScheduleDoc(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
          />
          <span>
            <span className="font-medium text-foreground">
              Save interactive day-by-day checklist doc
            </span>
            <span className="mt-0.5 block text-[11.5px] text-muted">
              Adds a checkable spaced-repetition calendar file inside the Space
              alongside the exam tracker.
            </span>
          </span>
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            disabled={isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!canSubmit}
            className="gap-1.5"
          >
            <CheckCircle2 className="h-4 w-4" />
            {isPending ? "Loading into Space…" : "Load into Space"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
