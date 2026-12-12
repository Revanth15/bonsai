import { useState, type FormEvent } from "react";
import type {
  DocumentMetadata,
  DocumentStateSummary,
  WorkspaceTagSummary,
} from "../../../../../packages/contracts/src/index";
import { HashtagEditor } from "@/components/hashtag";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatBytes, formatDateTime } from "@/lib/utils";

interface RenameDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  workspaceTags?: WorkspaceTagSummary[];
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { title: string; filename: string; tags: string[] }) => void;
}

function RenameForm({
  kind,
  initialTitle,
  initialFilename,
  initialTags,
  suggestedTags,
  isPending,
  onCancel,
  onSubmit,
}: {
  kind: DocumentMetadata["kind"];
  initialTitle: string;
  initialFilename: string;
  initialTags: string[];
  suggestedTags: string[];
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: { title: string; filename: string; tags: string[] }) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [filename, setFilename] = useState(initialFilename);
  const [tags, setTags] = useState<string[]>(initialTags);
  const filenamePattern =
    kind === "html"
      ? "[^\\/\\\\]+\\.[hH][tT][mM][lL]"
      : kind === "quiz" || kind === "deck"
        ? "[^\\/\\\\]+\\.[jJ][sS][oO][nN]"
        : "[^\\/\\\\]+";

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ title, filename, tags });
  };

  return (
    <form id="rename-form" onSubmit={handleSubmit}>
      <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
        DOCUMENT DETAILS
      </p>
      <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
        Rename {kind === "file" ? "file" : kind === "quiz" ? "quiz" : kind === "deck" ? "deck" : "document"}
      </h2>
      <label className="my-3.5 block text-xs text-secondary">
        Title
        <Input
          id="rename-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          required
          className="mt-1.5"
        />
      </label>
      <label className="my-3.5 block text-xs text-secondary">
        Filename
        <Input
          id="rename-filename"
          value={filename}
          onChange={(event) => setFilename(event.target.value)}
          maxLength={200}
          pattern={filenamePattern}
          required
          className="mt-1.5"
        />
      </label>
      <div className="my-3.5 block text-xs text-secondary">
        <span className="mb-1.5 block">Hashtags</span>
        <HashtagEditor
          id="rename-tags"
          tags={tags}
          onChange={setTags}
          suggestions={suggestedTags}
          disabled={isPending}
        />
      </div>
      <div className="mt-[22px] flex justify-end gap-2">
        <Button id="rename-cancel" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function RenameDialog({
  open,
  document: doc,
  workspaceTags = [],
  isPending,
  onOpenChange,
  onSubmit,
}: RenameDialogProps) {
  return (
    <Dialog id="rename-dialog" open={open} onOpenChange={onOpenChange}>
      {open && doc ? (
        <RenameForm
          key={doc.id}
          kind={doc.kind}
          initialTitle={doc.title}
          initialFilename={doc.filename}
          initialTags={doc.tags}
          suggestedTags={workspaceTags.map((t) => t.tag)}
          isPending={isPending}
          onCancel={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </Dialog>
  );
}

interface DeleteDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteDialog({
  open,
  document: doc,
  isPending,
  onOpenChange,
  onConfirm,
}: DeleteDialogProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  return (
    <Dialog id="delete-dialog" open={open} onOpenChange={onOpenChange}>
      {open && doc ? (
        <form id="delete-form" onSubmit={handleSubmit}>
          <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
            DELETE DOCUMENT
          </p>
          <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
            Delete this file?
          </h2>
          <p
            id="delete-name"
            className="my-3 text-[13.5px] [overflow-wrap:anywhere] text-foreground"
          >
            {doc.title}
          </p>
          <p className="m-0 text-[13px] leading-[1.5] text-secondary">
            {doc.kind === "file"
              ? "This permanently removes the file and all of its saved versions."
              : doc.kind === "quiz"
                ? "This permanently removes the quiz and its version history."
                : doc.kind === "deck"
                  ? "This permanently removes the flashcard deck and its review progress."
                  : "This permanently removes the saved HTML and all of its cloud-synced versions."}
          </p>
          <div className="mt-[22px] flex justify-end gap-2">
            <Button
              id="delete-cancel"
              type="button"
              onClick={() => onOpenChange(false)}
            >
              Keep file
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending}>
              Delete file
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}

interface DeleteStateDialogProps {
  open: boolean;
  state?: DocumentStateSummary;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteStateDialog({
  open,
  state,
  isPending,
  onOpenChange,
  onConfirm,
}: DeleteStateDialogProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  return (
    <Dialog id="delete-state-dialog" open={open} onOpenChange={onOpenChange}>
      {open && state ? (
        <form id="delete-state-form" onSubmit={handleSubmit}>
          <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
            DELETE CLOUD SYNC
          </p>
          <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
            Delete this synced version?
          </h2>
          <p
            id="delete-state-name"
            className="my-3 font-mono text-[13px] text-foreground"
          >
            {state.id.slice(0, 8)} · v{state.version} ·{" "}
            {formatBytes(state.sizeBytes)} · {formatDateTime(state.updatedAt)}
          </p>
          <p className="m-0 text-[13px] leading-[1.5] text-secondary">
            This permanently removes this cloud-synced progress. The HTML file
            and any other synced versions are kept.
          </p>
          <div className="mt-[22px] flex justify-end gap-2">
            <Button
              id="delete-state-cancel"
              type="button"
              onClick={() => onOpenChange(false)}
            >
              Keep version
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending}>
              Delete version
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}
