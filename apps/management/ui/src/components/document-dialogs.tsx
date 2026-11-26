import { useState, type FormEvent } from "react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface RenameDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { title: string; filename: string }) => void;
}

function RenameForm({
  initialTitle,
  initialFilename,
  isPending,
  onCancel,
  onSubmit,
}: {
  initialTitle: string;
  initialFilename: string;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: { title: string; filename: string }) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [filename, setFilename] = useState(initialFilename);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({ title, filename });
  };

  return (
    <form id="rename-form" onSubmit={handleSubmit}>
      <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
        DOCUMENT DETAILS
      </p>
      <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
        Rename document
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
          pattern="[^\/\\]+\.[hH][tT][mM][lL]"
          required
          className="mt-1.5"
        />
      </label>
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
  isPending,
  onOpenChange,
  onSubmit,
}: RenameDialogProps) {
  return (
    <Dialog id="rename-dialog" open={open} onOpenChange={onOpenChange}>
      {open && doc ? (
        <RenameForm
          key={doc.id}
          initialTitle={doc.title}
          initialFilename={doc.filename}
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
            This permanently removes the saved HTML.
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
