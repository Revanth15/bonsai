import { useMemo, useState, type FormEvent } from "react";
import { Layers } from "kubai-icons-react";
import { Check, Plus } from "kubai-icons-react/line";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { SpaceIcon, SpaceIconPicker } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buildFolderTreeIndex } from "@/lib/folder-tree";
import { cn } from "@/lib/utils";

interface CreateSpaceDialogProps {
  open: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}

function CreateSpaceForm({
  isPending,
  onCancel,
  onSubmit,
}: {
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, icon });
  };

  return (
    <form id="create-space-form" onSubmit={handleSubmit}>
      <h2 className="mt-0 mb-2 text-[19px] font-semibold tracking-[-0.3px]">
        Create a Space
      </h2>
      <p className="mt-0 mb-4 text-[13px] leading-[1.5] text-secondary">
        Group quizzes, notes, and study files by subject, class, or exam.
      </p>
      <label className="my-3.5 block text-xs text-secondary">
        Space name
        <Input
          id="create-space-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Organic Chemistry, Finals..."
          maxLength={100}
          autoFocus
          required
          className="mt-1.5"
        />
      </label>
      <div className="my-3.5 text-xs text-secondary">
        <span>Icon</span>
        <SpaceIconPicker value={icon} onChange={setIcon} />
      </div>
      <div className="mt-[22px] flex justify-end gap-2">
        <Button id="create-space-cancel" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          id="create-space-submit"
          type="submit"
          variant="primary"
          disabled={isPending || !name.trim()}
        >
          {isPending ? "Creating…" : "Create Space"}
        </Button>
      </div>
    </form>
  );
}

export function CreateSpaceDialog({
  open,
  isPending,
  onOpenChange,
  onSubmit,
}: CreateSpaceDialogProps) {
  return (
    <Dialog id="create-space-dialog" open={open} onOpenChange={onOpenChange}>
      {open ? (
        <CreateSpaceForm
          isPending={isPending}
          onCancel={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </Dialog>
  );
}

interface RenameSpaceDialogProps {
  open: boolean;
  space?: FolderRecord;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}

function RenameSpaceForm({
  initialName,
  initialIcon,
  isPending,
  onCancel,
  onSubmit,
}: {
  initialName: string;
  initialIcon: string | null;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}) {
  const [name, setName] = useState(initialName);
  const [icon, setIcon] = useState<string | null>(initialIcon);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, icon });
  };

  return (
    <form id="rename-space-form" onSubmit={handleSubmit}>
      <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
        Edit Space
      </h2>
      <label className="my-3.5 block text-xs text-secondary">
        Space name
        <Input
          id="rename-space-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          autoFocus
          required
          className="mt-1.5"
        />
      </label>
      <div className="my-3.5 text-xs text-secondary">
        <span>Icon</span>
        <SpaceIconPicker value={icon} onChange={setIcon} />
      </div>
      <div className="mt-[22px] flex justify-end gap-2">
        <Button id="rename-space-cancel" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          id="rename-space-submit"
          type="submit"
          variant="primary"
          disabled={isPending || !name.trim()}
        >
          {isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

export function RenameSpaceDialog({
  open,
  space,
  isPending,
  onOpenChange,
  onSubmit,
}: RenameSpaceDialogProps) {
  return (
    <Dialog id="rename-space-dialog" open={open} onOpenChange={onOpenChange}>
      {open && space ? (
        <RenameSpaceForm
          key={`${space.id}:${space.updatedAt}`}
          initialName={space.name}
          initialIcon={space.icon ?? null}
          isPending={isPending}
          onCancel={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </Dialog>
  );
}

interface DeleteSpaceDialogProps {
  open: boolean;
  space?: FolderRecord;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteSpaceDialog({
  open,
  space,
  isPending,
  onOpenChange,
  onConfirm,
}: DeleteSpaceDialogProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  return (
    <Dialog id="delete-space-dialog" open={open} onOpenChange={onOpenChange}>
      {open && space ? (
        <form id="delete-space-form" onSubmit={handleSubmit}>
          <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
            DELETE SPACE
          </p>
          <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
            Delete this Space?
          </h2>
          <p
            id="delete-space-name"
            className="my-3 text-[13.5px] font-medium [overflow-wrap:anywhere] text-foreground"
          >
            {space.name}
          </p>
          <p className="m-0 text-[13px] leading-[1.5] text-secondary">
            Files and quizzes inside this Space won&apos;t be deleted — they
            will remain available in All Documents.
          </p>
          <div className="mt-[22px] flex justify-end gap-2">
            <Button
              id="delete-space-cancel"
              type="button"
              onClick={() => onOpenChange(false)}
            >
              Keep Space
            </Button>
            <Button
              id="delete-space-confirm"
              type="submit"
              variant="destructive"
              disabled={isPending}
            >
              {isPending ? "Deleting…" : "Delete Space"}
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}

interface MoveToSpaceDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  spaces: FolderRecord[];
  allFolders?: FolderRecord[];
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectSpace: (folderId: string | null) => void;
  onCreateSpace: () => void;
}

export function MoveToSpaceDialog({
  open,
  document: doc,
  spaces,
  allFolders,
  isPending,
  onOpenChange,
  onSelectSpace,
  onCreateSpace,
}: MoveToSpaceDialogProps) {
  const flatTree = useMemo(() => {
    const source = allFolders && allFolders.length > 0 ? allFolders : spaces;
    return buildFolderTreeIndex(source).flattenTree(null);
  }, [allFolders, spaces]);

  return (
    <Dialog id="move-space-dialog" open={open} onOpenChange={onOpenChange}>
      {open && doc ? (
        <div>
          <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
            ORGANIZE
          </p>
          <h2 className="mt-0 mb-1.5 text-[19px] font-semibold tracking-[-0.3px]">
            Move to Folder
          </h2>
          <p className="mt-0 mb-4 truncate text-[12.5px] text-secondary">
            {doc.title}
          </p>

          <div className="flex max-h-[300px] flex-col gap-1 overflow-y-auto pr-0.5">
            <button
              type="button"
              data-kubai-trigger
              disabled={isPending}
              onClick={() => onSelectSpace(null)}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-[13px] transition-colors disabled:opacity-60",
                doc.folderId === null
                  ? "border-primary-border bg-primary-soft text-primary-text"
                  : "border-transparent bg-surface text-foreground hover:bg-surface-hover",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Layers className="h-4 w-4 shrink-0 opacity-80" trigger="parent" />
                <span className="truncate font-medium">
                  No Space (All Documents)
                </span>
              </span>
              {doc.folderId === null ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : null}
            </button>

            {flatTree.map(({ folder, depth }) => {
              const isCurrent = doc.folderId === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  disabled={isPending}
                  onClick={() => onSelectSpace(folder.id)}
                  style={{ paddingLeft: `${12 + depth * 18}px` }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border py-2 pr-3 text-left text-[13px] transition-colors disabled:opacity-60",
                    isCurrent
                      ? "border-primary-border bg-primary-soft text-primary-text"
                      : "border-transparent bg-surface text-foreground hover:bg-surface-hover",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center opacity-85">
                      <SpaceIcon
                        icon={folder.icon}
                        className="h-3.5 w-3.5"
                        emojiClassName="text-[13px] leading-none"
                        showFallbackFolder
                      />
                    </span>
                    <span
                      className={cn(
                        "truncate",
                        depth === 0 ? "font-medium" : "font-normal",
                      )}
                    >
                      {folder.name}
                    </span>
                  </span>
                  {isCurrent ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onCreateSpace();
              }}
              className="text-xs"
            >
              <Plus className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
              <span>New Space</span>
            </Button>
            <Button type="button" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

interface CreateSubfolderDialogProps {
  open: boolean;
  parentFolderName?: string;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}

function CreateSubfolderForm({
  parentFolderName,
  isPending,
  onCancel,
  onSubmit,
}: {
  parentFolderName?: string;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; icon: string | null }) => void;
}) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, icon });
  };

  return (
    <form id="create-subfolder-form" onSubmit={handleSubmit}>
      <h2 className="mt-0 mb-2 text-[19px] font-semibold tracking-[-0.3px]">
        New Folder
      </h2>
      <p className="mt-0 mb-4 text-[13px] leading-[1.5] text-secondary">
        Create a subfolder inside{" "}
        <span className="font-medium text-foreground">
          {parentFolderName ?? "this Space"}
        </span>{" "}
        to organize rubrics, past year papers, or notes.
      </p>
      <label className="my-3.5 block text-xs text-secondary">
        Folder name
        <Input
          id="create-subfolder-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Past Year Papers, Grading Rubrics..."
          maxLength={100}
          autoFocus
          required
          className="mt-1.5"
        />
      </label>
      <div className="my-3.5 text-xs text-secondary">
        <span>Icon</span>
        <SpaceIconPicker value={icon} onChange={setIcon} />
      </div>
      <div className="mt-[22px] flex justify-end gap-2">
        <Button id="create-subfolder-cancel" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          id="create-subfolder-submit"
          type="submit"
          variant="primary"
          disabled={isPending || !name.trim()}
        >
          {isPending ? "Creating…" : "Create Folder"}
        </Button>
      </div>
    </form>
  );
}

export function CreateSubfolderDialog({
  open,
  parentFolderName,
  isPending,
  onOpenChange,
  onSubmit,
}: CreateSubfolderDialogProps) {
  return (
    <Dialog id="create-subfolder-dialog" open={open} onOpenChange={onOpenChange}>
      {open ? (
        <CreateSubfolderForm
          parentFolderName={parentFolderName}
          isPending={isPending}
          onCancel={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </Dialog>
  );
}

interface DeleteSubfolderDialogProps {
  open: boolean;
  folder?: FolderRecord;
  parentFolderName?: string;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

export function DeleteSubfolderDialog({
  open,
  folder,
  parentFolderName,
  isPending,
  onOpenChange,
  onConfirm,
}: DeleteSubfolderDialogProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };

  return (
    <Dialog id="delete-subfolder-dialog" open={open} onOpenChange={onOpenChange}>
      {open && folder ? (
        <form id="delete-subfolder-form" onSubmit={handleSubmit}>
          <p className="mt-0 mb-2.5 text-[10px] font-semibold tracking-[1.6px] text-muted-foreground">
            DELETE FOLDER
          </p>
          <h2 className="mt-0 mb-[18px] text-[19px] font-semibold tracking-[-0.3px]">
            Delete this folder?
          </h2>
          <p className="my-3 text-[13.5px] font-medium [overflow-wrap:anywhere] text-foreground">
            {folder.name}
          </p>
          <p className="m-0 text-[13px] leading-[1.5] text-secondary">
            Files and subfolders inside won&apos;t be deleted — they will move
            up to{" "}
            <span className="font-medium text-foreground">
              {parentFolderName ?? "the parent Space"}
            </span>
            .
          </p>
          <div className="mt-[22px] flex justify-end gap-2">
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
            >
              Keep Folder
            </Button>
            <Button
              id="delete-subfolder-confirm"
              type="submit"
              variant="destructive"
              disabled={isPending}
            >
              {isPending ? "Deleting…" : "Delete Folder"}
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}
