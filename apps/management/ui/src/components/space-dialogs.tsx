import { useMemo, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Layers } from "kubai-icons-react";
import { Check, Plus } from "kubai-icons-react/line";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import {
  CompactIconPopover,
  CreateSpaceWizardContent,
  LiveCreatePreview,
  type CreateSpaceWizardResult,
} from "@/components/create-space-wizard";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { buildFolderTreeIndex } from "@/lib/folder-tree";
import { cn } from "@/lib/utils";

interface CreateSpaceDialogProps {
  open: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: CreateSpaceWizardResult) => void;
}

export function CreateSpaceDialog({
  open,
  isPending,
  onOpenChange,
  onSubmit,
}: CreateSpaceDialogProps) {
  return (
    <Dialog
      id="create-space-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="onboarding-dialog-shell max-w-[940px] w-[calc(100%-24px)] sm:w-[calc(100%-40px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open ? (
        <CreateSpaceWizardContent
          mode="space"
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
  isSubfolder,
  isPending,
  onCancel,
  onSubmit,
}: {
  initialName: string;
  initialIcon: string | null;
  isSubfolder: boolean;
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
    <form
      id="rename-space-form"
      onSubmit={handleSubmit}
      className="relative grid grid-cols-1 md:h-[min(460px,calc(100dvh-48px))] md:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)]"
    >
      <button
        type="button"
        aria-label={isSubfolder ? "Close edit folder dialog" : "Close edit space dialog"}
        onClick={onCancel}
        className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated/85 text-secondary backdrop-blur-md transition-colors hover:bg-surface-hover hover:text-foreground md:border-black/10 md:bg-white/55 md:text-neutral-700 md:hover:bg-white/85 md:hover:text-neutral-950"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* LEFT PANEL */}
      <div className="flex min-h-0 flex-col bg-surface px-6 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-5">
        <div className="flex min-h-0 flex-1 flex-col space-y-6">
          <div className="pr-10 md:pr-0">
            <h2 className="m-0 text-[26px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
              {isSubfolder ? "Edit Folder" : "Edit Space"}
            </h2>
            <p className="mt-2.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
              Update the name and icon so it&apos;s easy to spot in your sidebar
              and Drive.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="rename-space-name"
              className="block text-[12px] font-medium text-secondary"
            >
              {isSubfolder ? "Folder name" : "Space name"}
            </label>
            <div className="flex items-center gap-2">
              <CompactIconPopover
                value={icon}
                onChange={setIcon}
                ariaLabel={
                  isSubfolder ? "Choose folder icon" : "Choose space icon"
                }
              />
              <input
                id="rename-space-name"
                data-autofocus
                autoFocus
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={100}
                required
                className="h-[42px] min-w-0 flex-1 rounded-lg border border-border-strong bg-surface-elevated px-3 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border-hover focus:border-primary"
              />
            </div>
          </div>
        </div>

        <div className="mt-6 flex shrink-0 items-center justify-between gap-3 border-t border-border/70 pt-3.5">
          <Button
            id="rename-space-cancel"
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="px-2 text-muted-foreground"
          >
            Cancel
          </Button>
          <Button
            id="rename-space-submit"
            type="submit"
            variant="primary"
            disabled={isPending || !name.trim()}
            className="h-9 rounded-lg px-4 text-[13px]"
          >
            {isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>

      {/* RIGHT PANEL */}
      <div className="onboarding-preview-backdrop relative hidden items-center justify-center overflow-hidden p-8 md:flex">
        <LiveCreatePreview
          mode={isSubfolder ? "folder" : "space"}
          step={1}
          name={name}
          icon={icon}
          selectedFolders={[]}
          files={[]}
        />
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
    <Dialog
      id="rename-space-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="onboarding-dialog-shell max-w-[940px] w-[calc(100%-24px)] sm:w-[calc(100%-40px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open && space ? (
        <RenameSpaceForm
          key={`${space.id}:${space.updatedAt}`}
          initialName={space.name}
          initialIcon={space.icon ?? null}
          isSubfolder={Boolean(space.parentId)}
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
    <Dialog
      id="delete-space-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="max-w-[460px] w-[calc(100%-24px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open && space ? (
        <form
          id="delete-space-form"
          onSubmit={handleSubmit}
          className="relative flex flex-col px-6 pt-6 pb-5 sm:px-7 sm:pt-7 sm:pb-5"
        >
          <button
            type="button"
            aria-label="Close delete space dialog"
            onClick={() => onOpenChange(false)}
            className="absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated/85 text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <h2 className="m-0 pr-10 text-[24px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
            Delete this Space?
          </h2>

          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-border bg-surface-sub px-3.5 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-foreground">
              <SpaceIcon
                icon={space.icon}
                className="h-3.5 w-3.5"
                emojiClassName="text-[14px] leading-none"
                showFallbackFolder
              />
            </span>
            <span
              id="delete-space-name"
              className="min-w-0 truncate text-[13.5px] font-medium text-foreground"
            >
              {space.name}
            </span>
          </div>

          <p className="mt-3.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
            Files and quizzes inside this Space won&apos;t be deleted — they
            will remain available in All Documents.
          </p>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-border/70 pt-3.5">
            <Button
              id="delete-space-cancel"
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="px-2 text-muted-foreground"
            >
              Keep Space
            </Button>
            <Button
              id="delete-space-confirm"
              type="submit"
              variant="destructive"
              disabled={isPending}
              className="h-9 rounded-lg px-4 text-[13px]"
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
  onSubmit: (values: CreateSpaceWizardResult) => void;
}

export function CreateSubfolderDialog({
  open,
  parentFolderName,
  isPending,
  onOpenChange,
  onSubmit,
}: CreateSubfolderDialogProps) {
  return (
    <Dialog
      id="create-subfolder-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="onboarding-dialog-shell max-w-[940px] w-[calc(100%-24px)] sm:w-[calc(100%-40px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open ? (
        <CreateSpaceWizardContent
          mode="folder"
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
    <Dialog
      id="delete-subfolder-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="max-w-[460px] w-[calc(100%-24px)] overflow-hidden rounded-3xl border border-border-strong bg-surface p-0"
    >
      {open && folder ? (
        <form
          id="delete-subfolder-form"
          onSubmit={handleSubmit}
          className="relative flex flex-col px-6 pt-6 pb-5 sm:px-7 sm:pt-7 sm:pb-5"
        >
          <button
            type="button"
            aria-label="Close delete folder dialog"
            onClick={() => onOpenChange(false)}
            className="absolute top-3.5 right-3.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border-strong bg-surface-elevated/85 text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <h2 className="m-0 pr-10 text-[24px] leading-[1.15] font-semibold tracking-[-0.03em] text-foreground">
            Delete this folder?
          </h2>

          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-border bg-surface-sub px-3.5 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-foreground">
              <SpaceIcon
                icon={folder.icon}
                className="h-3.5 w-3.5"
                emojiClassName="text-[14px] leading-none"
                showFallbackFolder
              />
            </span>
            <span className="min-w-0 truncate text-[13.5px] font-medium text-foreground">
              {folder.name}
            </span>
          </div>

          <p className="mt-3.5 mb-0 text-[13.5px] leading-[1.55] text-secondary">
            Files and subfolders inside won&apos;t be deleted — they will move
            up to{" "}
            <span className="font-medium text-foreground">
              {parentFolderName ?? "the parent Space"}
            </span>
            .
          </p>

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-border/70 pt-3.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="px-2 text-muted-foreground"
            >
              Keep Folder
            </Button>
            <Button
              id="delete-subfolder-confirm"
              type="submit"
              variant="destructive"
              disabled={isPending}
              className="h-9 rounded-lg px-4 text-[13px]"
            >
              {isPending ? "Deleting…" : "Delete Folder"}
            </Button>
          </div>
        </form>
      ) : null}
    </Dialog>
  );
}
