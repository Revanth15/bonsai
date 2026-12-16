import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  FolderPlus,
  Loader2,
  RotateCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  buildSnapPageTitle,
  defaultSnapTitle,
  prepareCameraPhoto,
  type PhotoRotationDeg,
} from "@/lib/camera-image";
import { buildFolderTreeIndex } from "@/lib/folder-tree";
import { cn, formatBytes } from "@/lib/utils";

interface CapturedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  rotationDeg: PhotoRotationDeg;
}

interface QuickCameraSnapDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spaces: FolderRecord[];
  allFolders: FolderRecord[];
  defaultFolderId: string | null;
  onRequestCreateSpace?: () => void;
  onUploadPhoto: (input: {
    file: File;
    title: string;
    folderId: string | null;
    tags?: string[];
    description?: string;
  }) => Promise<DocumentMetadata>;
  onUploadComplete: (
    uploaded: DocumentMetadata[],
    targetFolderId: string | null,
  ) => void;
}

const NEXT_ROTATION: Record<PhotoRotationDeg, PhotoRotationDeg> = {
  0: 90,
  90: 180,
  180: 270,
  270: 0,
};

export function QuickCameraSnapDialog({
  open,
  onOpenChange,
  spaces,
  allFolders,
  defaultFolderId,
  onRequestCreateSpace,
  onUploadPhoto,
  onUploadComplete,
}: QuickCameraSnapDialogProps) {
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [tagHandwritten, setTagHandwritten] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [uploadingState, setUploadingState] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<CapturedPhoto[]>(photos);
  photosRef.current = photos;
  const wasOpenRef = useRef(false);
  const prevSpaceIdsRef = useRef<Set<string>>(new Set());

  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders),
    [allFolders],
  );
  const flattenedFolders = useMemo(
    () => folderTree.flattenTree(null),
    [folderTree],
  );

  // Sync default folder on open, and auto-select any brand-new Space created while open
  useEffect(() => {
    const currentIds = new Set(spaces.map((s) => s.id));
    if (open && !wasOpenRef.current) {
      if (defaultFolderId && folderTree.byId.has(defaultFolderId)) {
        setSelectedFolderId(defaultFolderId);
      } else if (spaces.length > 0) {
        setSelectedFolderId(spaces[0].id);
      } else {
        setSelectedFolderId("");
      }
    } else if (open && wasOpenRef.current) {
      const newlyAdded = spaces.find((s) => !prevSpaceIdsRef.current.has(s.id));
      if (newlyAdded) {
        setSelectedFolderId(newlyAdded.id);
      }
    }
    wasOpenRef.current = open;
    prevSpaceIdsRef.current = currentIds;
  }, [open, defaultFolderId, folderTree, spaces]);

  const clearPhotos = useCallback(() => {
    for (const item of photosRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setPhotos([]);
  }, []);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of photosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const handleClose = useCallback(
    (nextOpen: boolean) => {
      if (uploadingState) return;
      if (!nextOpen) {
        clearPhotos();
        setTitle("");
        setNote("");
        setIsDragOver(false);
      }
      onOpenChange(nextOpen);
    },
    [uploadingState, clearPhotos, onOpenChange],
  );

  const appendFiles = useCallback((files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const accepted = Array.from(files).filter((file) => {
      if (file.size === 0) return false;
      if (file.type.startsWith("image/")) return true;
      return /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(file.name);
    });
    if (accepted.length === 0) {
      toast.error("Please capture or choose an image file.");
      return;
    }
    const nextItems: CapturedPhoto[] = accepted.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      rotationDeg: 0,
    }));
    setPhotos((prev) => [...prev, ...nextItems]);
  }, []);

  const handleRotatePhoto = useCallback((id: string) => {
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, rotationDeg: NEXT_ROTATION[item.rotationDeg] }
          : item,
      ),
    );
  }, []);

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const handleUploadAll = async () => {
    if (photos.length === 0 || uploadingState) return;

    const targetFolderId = selectedFolderId || null;
    const resolvedBaseTitle = title.trim() || defaultSnapTitle();
    const trimmedNote = note.trim();
    const tags = tagHandwritten
      ? ["handwritten", "camera-snap"]
      : ["camera-snap"];

    setUploadingState({ completed: 0, total: photos.length });
    const uploaded: DocumentMetadata[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < photos.length; i += 1) {
        const snap = photos[i];
        setUploadingState({ completed: i, total: photos.length });
        try {
          const prepared = await prepareCameraPhoto(snap.file, {
            rotationDeg: snap.rotationDeg,
            baseTitle: resolvedBaseTitle,
            pageIndex: i,
            totalPages: photos.length,
          });
          const pageTitle = buildSnapPageTitle(
            resolvedBaseTitle,
            i,
            photos.length,
          );
          const created = await onUploadPhoto({
            file: prepared,
            title: pageTitle,
            folderId: targetFolderId,
            tags,
            ...(trimmedNote ? { description: trimmedNote } : {}),
          });
          uploaded.push(created);
        } catch (err) {
          errors.push(
            err instanceof Error ? err.message : "Could not upload photo.",
          );
        }
      }
    } finally {
      setUploadingState(null);
    }

    if (uploaded.length > 0) {
      onUploadComplete(uploaded, targetFolderId);
      clearPhotos();
      setTitle("");
      setNote("");
      onOpenChange(false);
    }
    if (errors.length > 0) {
      toast.error(errors[0]);
    }
  };

  const targetLabel = selectedFolderId
    ? folderTree.getPathLabel(selectedFolderId) || "Selected Space"
    : "All Documents";
  const isUploading = Boolean(uploadingState);

  return (
    <Dialog
      id="quick-camera-snap-dialog"
      open={open}
      onOpenChange={handleClose}
      className="max-w-[480px] rounded-3xl p-4"
    >
      <div
        data-testid="quick-camera-snap-dialog"
        className="flex flex-col gap-3.5"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary-text">
              <Camera className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="m-0 truncate text-[15px] font-semibold tracking-[-0.015em] text-foreground">
              Quick Camera Snap
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close camera snap"
            disabled={isUploading}
            onClick={() => handleClose(false)}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Single native file input (mobile OS offers Take Photo / Photo Library / Files natively) */}
        <input
          ref={fileInputRef}
          data-testid="camera-capture-input"
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            appendFiles(event.target.files);
            event.target.value = "";
          }}
        />

        {/* Dropzone & Preview Surface (concentric radius: 24px - 16px = 8px => rounded-lg) */}
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            if (!isUploading) setIsDragOver(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!isUploading) setIsDragOver(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) {
              setIsDragOver(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragOver(false);
            if (isUploading) return;
            appendFiles(event.dataTransfer.files);
          }}
          className={cn(
            "flex flex-col gap-2 rounded-lg border p-1 transition-colors",
            isDragOver
              ? "border-primary bg-primary-soft/60"
              : photos.length > 0
                ? "border-border-strong bg-surface-sub"
                : "border-dashed border-border-strong bg-surface-sub hover:border-border-hover",
          )}
        >
          <button
            type="button"
            data-testid="camera-dropzone-btn"
            data-autofocus
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded border-0 bg-surface-elevated/65 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover/80 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-primary-text">
                <Camera className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {photos.length > 0 ? "Add more photos" : "Add photos"}
                  </span>
                  {photos.length > 0 ? (
                    <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-[1px] text-[10px] font-medium text-primary-text tabular-nums">
                      {photos.length}
                    </span>
                  ) : null}
                </div>
                <p className="m-0 truncate text-[11.5px] text-muted-foreground">
                  {isDragOver
                    ? "Release to drop photos"
                    : "Drop photos here or click to take or choose"}
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-surface px-2.5 py-1 text-[11.5px] font-medium text-secondary">
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>Add</span>
            </span>
          </button>

          {photos.length > 0 ? (
            <div className="grid grid-cols-2 gap-2 px-0.5 pb-0.5 sm:grid-cols-3">
              {photos.map((snap, idx) => (
                <div
                  key={snap.id}
                  data-testid={`camera-snap-preview-${idx}`}
                  className="group relative overflow-hidden rounded-md border border-border bg-surface"
                >
                  <div className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden bg-background">
                    <img
                      src={snap.previewUrl}
                      alt={`Captured page ${idx + 1}`}
                      style={{
                        transform: `rotate(${snap.rotationDeg}deg)`,
                      }}
                      className="h-full w-full object-cover transition-transform duration-200"
                    />
                  </div>
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-background/85 px-1.5 py-0.5 text-[10px] font-semibold text-foreground backdrop-blur-xs tabular-nums">
                    Page {idx + 1} · {formatBytes(snap.file.size)}
                  </span>
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Rotate page ${idx + 1}`}
                      title="Rotate 90°"
                      disabled={isUploading}
                      onClick={() => handleRotatePhoto(snap.id)}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border/80 bg-background/85 text-foreground backdrop-blur-xs transition-colors hover:bg-surface-hover"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove page ${idx + 1}`}
                      title="Remove photo"
                      disabled={isUploading}
                      onClick={() => handleRemovePhoto(snap.id)}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border/80 bg-background/85 text-destructive backdrop-blur-xs transition-colors hover:bg-destructive-bg"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Destination Space / Folder */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="camera-snap-space-select"
              className="text-[12px] font-medium text-secondary"
            >
              Upload into Space
            </label>
            {onRequestCreateSpace ? (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  onRequestCreateSpace();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-1 py-0.5 text-[11.5px] font-medium text-primary-text hover:underline"
              >
                <FolderPlus className="h-3 w-3" aria-hidden="true" />
                <span>New Space</span>
              </button>
            ) : null}
          </div>
          <select
            id="camera-snap-space-select"
            data-testid="camera-snap-space-select"
            value={selectedFolderId}
            disabled={isUploading}
            onChange={(event) => setSelectedFolderId(event.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-[16px] text-foreground transition-colors outline-none focus:border-border-focus sm:h-9 sm:text-[13px]"
          >
            <option value="">All Documents (Workspace root)</option>
            {flattenedFolders.map(({ folder, depth, pathLabel }) => (
              <option key={folder.id} value={folder.id}>
                {depth > 0 ? `${"— ".repeat(depth)}${folder.name}` : pathLabel}
              </option>
            ))}
          </select>
        </div>

        {/* Tutorial Title & Context Note */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="camera-snap-title-input"
              className="text-[12px] font-medium text-secondary"
            >
              Tutorial title{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <Input
              id="camera-snap-title-input"
              data-testid="camera-snap-title-input"
              value={title}
              disabled={isUploading}
              maxLength={140}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Week 5 Integration Tutorial"
              className="h-10 rounded-lg bg-surface text-[16px] sm:h-9 sm:text-[13px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="camera-snap-note-input"
              className="text-[12px] font-medium text-secondary"
            >
              Note for AI{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <Input
              id="camera-snap-note-input"
              data-testid="camera-snap-note-input"
              value={note}
              disabled={isUploading}
              maxLength={400}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Check my working on Q3b or turn into flashcards"
              className="h-10 rounded-lg bg-surface text-[16px] sm:h-9 sm:text-[13px]"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/80 bg-surface px-3 py-2 text-[12px] text-secondary select-none">
            <input
              type="checkbox"
              checked={tagHandwritten}
              disabled={isUploading}
              onChange={(event) => setTagHandwritten(event.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-primary-text"
              aria-hidden="true"
            />
            <span className="flex-1 text-foreground">
              Tag as handwritten tutorial
            </span>
          </label>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="min-w-0 truncate text-[11.5px] text-muted-foreground">
            Saving to <strong className="text-secondary">{targetLabel}</strong>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={isUploading}
              onClick={() => handleClose(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              data-testid="camera-snap-submit-btn"
              disabled={photos.length === 0 || isUploading}
              onClick={() => void handleUploadAll()}
              className="min-h-[40px] px-4 sm:min-h-0"
            >
              {uploadingState ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>
                    Uploading {uploadingState.completed + 1}/
                    {uploadingState.total}…
                  </span>
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {photos.length <= 1
                      ? "Snap to Space"
                      : `Upload ${photos.length} Pages`}
                  </span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
