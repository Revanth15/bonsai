import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, FolderPlus, Layers, X } from "kubai-icons-react/line";
import { toast } from "sonner";
import type {
  DocumentKind,
  DocumentMetadata,
} from "../../../../../packages/contracts/src/index";
import { SpaceIcon } from "@/components/space-icon";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  cloneSharedDocument,
  createFolder,
  documentKeys,
  listFolders,
} from "@/lib/api";
import { buildFolderTreeIndex } from "@/lib/folder-tree";
import { cn } from "@/lib/utils";

interface CloneToSpaceDialogProps {
  open: boolean;
  sourceDocumentId: string;
  sourceTitle: string;
  sourceKind: DocumentKind;
  passcode?: string;
  onOpenChange: (open: boolean) => void;
  onCloned: (cloned: DocumentMetadata) => void;
}

const KIND_LABELS: Record<DocumentKind, string> = {
  quiz: "quiz",
  html: "interactive guide",
  deck: "flashcard deck",
  file: "study file",
};

function CloneToSpaceForm({
  sourceDocumentId,
  sourceTitle,
  sourceKind,
  passcode,
  onClose,
  onCloned,
}: Omit<CloneToSpaceDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(sourceTitle);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [showNewSpace, setShowNewSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState("");

  const foldersQuery = useQuery({
    queryKey: documentKeys.folders(),
    queryFn: ({ signal }) => listFolders(signal),
  });

  const flattenedFolders = useMemo(() => {
    const folders = foldersQuery.data?.folders ?? [];
    return buildFolderTreeIndex(folders).flattenTree();
  }, [foldersQuery.data?.folders]);

  const createSpaceMutation = useMutation({
    mutationFn: (name: string) => createFolder({ name }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.folders() });
      setSelectedFolderId(created.id);
      setNewSpaceName("");
      setShowNewSpace(false);
      toast.success(`Space “${created.name}” created.`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not create Space.",
      );
    },
  });

  const cloneMutation = useMutation({
    mutationFn: () =>
      cloneSharedDocument({
        sourceDocumentId,
        folderId: selectedFolderId,
        title: title.trim() || sourceTitle,
        passcode,
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      const targetName = selectedFolderId
        ? flattenedFolders.find((f) => f.folder.id === selectedFolderId)?.folder
            .name
        : null;
      toast.success(
        targetName
          ? `Cloned to ${targetName}!`
          : "Cloned to your Library!",
      );
      onClose();
      onCloned(result.document);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not clone document.",
      );
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    cloneMutation.mutate();
  };

  const handleCreateSpace = () => {
    const trimmed = newSpaceName.trim();
    if (!trimmed) return;
    createSpaceMutation.mutate(trimmed);
  };

  const kindLabel = KIND_LABELS[sourceKind] ?? "document";

  return (
    <form id="clone-to-space-form" onSubmit={handleSubmit}>
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="m-0 text-[15px] font-semibold text-foreground">
            Clone to my Space
          </h2>
          <p className="mt-0.5 mb-0 truncate text-[11.5px] text-muted-foreground">
            Save a personal copy of this {kindLabel} to edit, practice, and
            track progress privately.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close clone dialog"
          onClick={onClose}
        >
          <X className="h-4 w-4" trigger="parent" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        <div>
          <label
            htmlFor="clone-title-input"
            className="mb-1.5 block text-[12px] font-medium text-secondary"
          >
            Title
          </label>
          <Input
            id="clone-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={sourceTitle}
            maxLength={200}
            required
            disabled={cloneMutation.isPending}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-secondary">
              Destination Space
            </span>
            <button
              type="button"
              data-testid="clone-new-space-toggle"
              onClick={() => setShowNewSpace((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[11.5px] font-medium text-primary-text hover:underline"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showNewSpace ? "Cancel" : "New Space"}</span>
            </button>
          </div>

          {showNewSpace ? (
            <div className="mb-2.5 flex items-center gap-1.5">
              <Input
                id="clone-new-space-input"
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder="e.g. Physics, Organic Chemistry"
                maxLength={100}
                autoFocus
                disabled={createSpaceMutation.isPending}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreateSpace();
                  }
                }}
              />
              <Button
                type="button"
                data-testid="clone-new-space-create"
                variant="primary"
                disabled={
                  !newSpaceName.trim() || createSpaceMutation.isPending
                }
                onClick={handleCreateSpace}
                className="shrink-0"
              >
                {createSpaceMutation.isPending ? "Creating…" : "Create"}
              </Button>
            </div>
          ) : null}

          <div
            role="radiogroup"
            aria-label="Destination Space"
            className="max-h-[220px] overflow-y-auto rounded-lg border border-border bg-surface p-1.5"
          >
            <button
              type="button"
              role="radio"
              aria-checked={selectedFolderId === null}
              data-testid="clone-destination-root"
              onClick={() => setSelectedFolderId(null)}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border-0 px-2.5 py-2 text-left text-[12.5px] transition-colors",
                selectedFolderId === null
                  ? "bg-primary-soft font-medium text-primary-text"
                  : "bg-transparent text-foreground hover:bg-surface-hover",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Library (no Space)</span>
              </span>
              {selectedFolderId === null ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : null}
            </button>

            {foldersQuery.isPending ? (
              <div className="px-2.5 py-3 text-[12px] text-muted-foreground">
                Loading your Spaces…
              </div>
            ) : (
              flattenedFolders.map(({ folder, depth }) => {
                const isSelected = selectedFolderId === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-testid={`clone-destination-${folder.id}`}
                    onClick={() => setSelectedFolderId(folder.id)}
                    style={{ paddingLeft: `${10 + depth * 16}px` }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border-0 py-2 pr-2.5 text-left text-[12.5px] transition-colors",
                      isSelected
                        ? "bg-primary-soft font-medium text-primary-text"
                        : "bg-transparent text-foreground hover:bg-surface-hover",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SpaceIcon
                        icon={folder.icon}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span className="truncate">{folder.name}</span>
                    </span>
                    {isSelected ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
        <Button
          type="button"
          onClick={onClose}
          disabled={cloneMutation.isPending}
        >
          Cancel
        </Button>
        <Button
          id="confirm-clone-to-space"
          type="submit"
          variant="primary"
          disabled={cloneMutation.isPending || !title.trim()}
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{cloneMutation.isPending ? "Cloning…" : "Clone to Space"}</span>
        </Button>
      </div>
    </form>
  );
}

export function CloneToSpaceDialog({
  open,
  sourceDocumentId,
  sourceTitle,
  sourceKind,
  passcode,
  onOpenChange,
  onCloned,
}: CloneToSpaceDialogProps) {
  return (
    <Dialog
      id="clone-to-space-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="max-w-[460px]! p-0! overflow-hidden"
    >
      {open ? (
        <CloneToSpaceForm
          key={sourceDocumentId}
          sourceDocumentId={sourceDocumentId}
          sourceTitle={sourceTitle}
          sourceKind={sourceKind}
          passcode={passcode}
          onClose={() => onOpenChange(false)}
          onCloned={onCloned}
        />
      ) : null}
    </Dialog>
  );
}
