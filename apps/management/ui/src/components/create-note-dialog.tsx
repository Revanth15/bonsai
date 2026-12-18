import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronRight, FileText } from "lucide-react";
import type { FolderRecord } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface CreateNoteConfirmPayload {
  title: string;
  filename: string;
  content: string;
  targetFolderId: string | null;
  subject?: string;
}

interface CreateNoteDialogProps {
  open: boolean;
  spaces: FolderRecord[];
  defaultFolderId?: string | null;
  defaultFolderLabel?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (payload: CreateNoteConfirmPayload) => void;
}

function slugifyMarkdownFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return `${slug || "study-note"}.md`;
}

export function CreateNoteDialog({
  open,
  spaces,
  defaultFolderId = null,
  defaultFolderLabel = null,
  isPending,
  onCancel,
  onConfirm,
}: CreateNoteDialogProps) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [showContent, setShowContent] = useState(false);
  const [selectedFolderValue, setSelectedFolderValue] = useState<string>(
    defaultFolderId ?? "root",
  );

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setSubject("");
    setContent("");
    setShowContent(false);
    setSelectedFolderValue(defaultFolderId ?? "root");
  }, [open, defaultFolderId]);

  const destinationOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "root", label: "Library root" },
      ...spaces.map((s) => ({ value: s.id, label: s.name })),
    ];
    if (
      defaultFolderId &&
      !spaces.some((s) => s.id === defaultFolderId) &&
      defaultFolderLabel
    ) {
      opts.splice(1, 0, {
        value: defaultFolderId,
        label: defaultFolderLabel,
      });
    }
    return opts;
  }, [spaces, defaultFolderId, defaultFolderLabel]);

  const effectiveDestination = destinationOptions.some(
    (opt) => opt.value === selectedFolderValue,
  )
    ? selectedFolderValue
    : "root";

  const canSubmit = !isPending && title.trim().length > 0;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle || isPending) return;
    const body =
      content.trim().length > 0
        ? content
        : `# ${cleanedTitle}\n\n## Key Concepts\n\n- \n\n## Questions to Review\n\n- [ ] \n`;

    onConfirm({
      title: cleanedTitle,
      filename: slugifyMarkdownFilename(cleanedTitle),
      content: body,
      targetFolderId:
        effectiveDestination === "root" ? null : effectiveDestination,
      ...(subject.trim() ? { subject: subject.trim() } : {}),
    });
  };

  return (
    <Dialog
      id="create-note-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
      className="max-w-[440px]! overflow-hidden p-0!"
    >
      <form
        onSubmit={handleSubmit}
        data-testid="create-note-dialog"
        className="flex max-h-[85dvh] flex-col"
      >
        <DialogHeader
          title="New note"
          icon={
            <FileText
              className="h-4 w-4 text-primary-text"
              aria-hidden="true"
            />
          }
          onClose={onCancel}
          closeLabel="Close new note dialog"
          closeDisabled={isPending}
        />

        <DialogBody>
          <label className="block text-[12px] font-medium text-secondary">
            Title
            <Input
              data-testid="create-note-title-input"
              data-autofocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Week 5 — Thermodynamics"
              maxLength={200}
              autoFocus
              required
              className="mt-1.5"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="block text-[12px] font-medium text-secondary">
              <span>Save to</span>
              <Select
                value={effectiveDestination}
                onValueChange={setSelectedFolderValue}
                options={destinationOptions}
                ariaLabel="Destination folder"
                className="mt-1.5"
              />
            </div>

            <label className="block text-[12px] font-medium text-secondary">
              Subject
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Optional"
                maxLength={80}
                className="mt-1.5"
              />
            </label>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowContent((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-secondary transition-colors hover:text-foreground"
            >
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  showContent && "rotate-90",
                )}
                aria-hidden="true"
              />
              <span>Write initial content</span>
            </button>

            {showContent ? (
              <Textarea
                data-testid="create-note-content-input"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={5}
                placeholder={"# Key Ideas\n\n- Markdown & $KaTeX$ supported"}
                className="mt-2 resize-y font-mono text-[12.5px] leading-relaxed"
              />
            ) : null}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button type="button" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            data-testid="create-note-submit"
            disabled={!canSubmit}
          >
            {isPending ? "Creating…" : "Create note"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
