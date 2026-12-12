import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  FolderPlus,
  ImagePlus,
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
  const [uploadingState, setUploadingState] = useState<{
    completed: number;
    total: number;
  } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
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
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary-text">
              <Camera className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="m-0 text-[15px] font-semibold tracking-[-0.015em] text-foreground">
                Quick Camera Snap
              </h2>
              <p className="m-0 mt-0.5 text-[12px] text-secondary">
                Snap handwritten tutorials straight into a Space
              </p>
            </div>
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

        {/* Hidden native camera & photo library inputs */}
        <input
          ref={cameraInputRef}
          data-testid="camera-capture-input"
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            appendFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={galleryInputRef}
          data-testid="camera-gallery-input"
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            appendFiles(event.target.files);
            event.target.value = "";
          }}
        />

        {/* Capture / Preview Surface (concentric radius: 24px - 16px = 8px => rounded-lg) */}
        {photos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-strong bg-surface p-5 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-lg border border-primary-border/60 bg-primary-soft/80 text-primary-text">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="m-0 text-[13.5px] font-medium text-foreground">
                Capture handwritten pages or whiteboard notes
              </p>
              <p className="m-0 text-[12px] text-secondary">
                Photos are optimized automatically and indexed as Vision Ready
                for Claude &amp; ChatGPT MCP.
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                variant="primary"
                data-testid="camera-take-photo-btn"
                data-autofocus
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[44px] w-full text-[13px]"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Take Photo</span>
              </Button>
              <Button
                type="button"
                variant="default"
                data-testid="camera-choose-photos-btn"
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[44px] w-full text-[13px]"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Choose Photos</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-secondary tabular-nums">
                {photos.length} {photos.length === 1 ? "page" : "pages"} ready
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={isUploading}
                  onClick={() => cameraInputRef.current?.click()}
                  className="h-7 px-2.5 text-[11.5px]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Page</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isUploading}
                  onClick={() => galleryInputRef.current?.click()}
                  className="h-7 px-2 text-[11.5px] text-secondary"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Library</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {photos.map((snap, idx) => (
                <div
                  key={snap.id}
                  data-testid={`camera-snap-preview-${idx}`}
                  className="group relative overflow-hidden rounded-lg border border-border bg-surface-sub"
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
          </div>
        )}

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
