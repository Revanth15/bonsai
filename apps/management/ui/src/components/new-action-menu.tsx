import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  FilePenLine,
  FileUp,
  FolderUp,
  Layers,
  Sparkles,
} from "lucide-react";
import { FolderPlus, Plus } from "kubai-icons-react/line";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

export interface NewActionMenuProps {
  /** Visual style of the trigger button. */
  variant?: "sidebar" | "header" | "icon" | "inline";
  /** Visual emphasis for sidebar/header triggers. */
  emphasis?: "primary" | "default";
  /** Preferred horizontal alignment of the dropdown relative to the trigger. */
  align?: "left" | "right" | "center";
  /** Label shown on the trigger button (defaults to "New"). */
  label?: string;
  /** Optional DOM id for the trigger button. */
  id?: string;
  /** Optional test id for the trigger button. */
  testId?: string;
  /** Optional test id prefix for menu items (defaults to "new-menu"). */
  menuTestIdPrefix?: string;
  /** Disable upload/capture actions while an upload batch is running. */
  isUploading?: boolean;
  /** Context label for "New folder" subtitle/title if inside a space/folder. */
  currentFolderName?: string | null;
  /** Handler to create a top-level Space. Omit to hide "New space". */
  onCreateSpace?: () => void;
  /** Handler to create a subfolder inside the current Space/folder. Omit to hide "New folder". */
  onCreateFolder?: () => void;
  /** Handler to create a blank flashcard deck. */
  onCreateDeck?: () => void;
  /** Handler to create a new Markdown note. */
  onCreateNote?: () => void;
  /** Handler to open the Zero-MCP AI Study Pack Bridge (Copy/Paste). */
  onOpenAiBridge?: () => void;
  /** Handler to open the file upload picker. */
  onUploadFiles?: () => void;
  /** Handler to open the folder upload picker. */
  onUploadFolder?: () => void;
  /** Handler to open Quick Camera Snap. */
  onOpenCameraSnap?: () => void;
  /** Handler to open the Anki / Quizlet / CSV flashcard importer. */
  onImportFlashcards?: () => void;
  /** Notifies parent (e.g. sidebar peek) when the menu opens/closes. */
  onOpenChange?: (open: boolean) => void;
  /** Additional classes on the trigger button. */
  className?: string;
}

const MENU_WIDTH = 236;
const VIEWPORT_MARGIN = 8;
const VERTICAL_GAP = 6;

export function NewActionMenu({
  variant = "sidebar",
  emphasis = "primary",
  align = "left",
  label = "New",
  id,
  testId,
  menuTestIdPrefix = "new-menu",
  isUploading = false,
  currentFolderName,
  onCreateSpace,
  onCreateFolder,
  onCreateDeck,
  onCreateNote,
  onOpenAiBridge,
  onUploadFiles,
  onUploadFolder,
  onOpenCameraSnap,
  onImportFlashcards,
  onOpenChange,
  className,
}: NewActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    origin: "top-left" | "top-right" | "top-center" | "bottom-left";
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const setMenuOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, [setMenuOpen]);

  useDismissable({
    open,
    refs: [triggerRef, menuRef],
    onClose: closeMenu,
    restoreFocus: () => triggerRef.current?.focus(),
    stopEscapePropagation: true,
  });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth =
      variant === "sidebar" ? Math.max(MENU_WIDTH, Math.round(rect.width)) : MENU_WIDTH;
    const menuHeight = menuRef.current?.offsetHeight || 340;

    let left: number;
    let origin: "top-left" | "top-right" | "top-center" | "bottom-left";
    if (align === "right") {
      left = rect.right - menuWidth;
      origin = "top-right";
    } else if (align === "center") {
      left = rect.left + rect.width / 2 - menuWidth / 2;
      origin = "top-center";
    } else {
      left = rect.left;
      origin = "top-left";
    }

    left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(left, window.innerWidth - menuWidth - VIEWPORT_MARGIN),
    );

    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    let top = rect.bottom + VERTICAL_GAP;
    if (spaceBelow < menuHeight && spaceAbove > spaceBelow) {
      top = Math.max(VIEWPORT_MARGIN, rect.top - menuHeight - VERTICAL_GAP);
      origin = "bottom-left";
    }

    setCoords({ top, left, width: menuWidth, origin });
  }, [align, variant]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleReposition = () => updatePosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    return () => {
      onOpenChange?.(false);
    };
  }, [onOpenChange]);

  const runAction = (action?: () => void) => {
    if (!action) return;
    closeMenu();
    action();
  };

  const hasCreateGroup = Boolean(onCreateSpace || onCreateFolder);
  const hasAuthorGroup = Boolean(onCreateDeck || onCreateNote || onOpenAiBridge);
  const hasUploadGroup = Boolean(
    onUploadFiles || onUploadFolder || onImportFlashcards,
  );
  const hasCaptureGroup = Boolean(onOpenCameraSnap);

  const menuStyle: CSSProperties | undefined = coords
    ? {
        position: "fixed",
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: `${coords.width}px`,
      }
    : undefined;

  const buttonToneClass =
    emphasis === "primary"
      ? "border-primary bg-primary text-white hover:border-primary-hover hover:bg-primary-hover"
      : "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover";

  const itemClass =
    "flex w-full cursor-pointer items-center gap-3 rounded-[10px] border-0 bg-transparent px-3 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none disabled:cursor-wait disabled:opacity-50";

  return (
    <>
      {variant === "inline" ? (
        <button
          ref={triggerRef}
          id={id}
          data-testid={testId}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setMenuOpen(!open)}
          className={cn(
            "inline cursor-pointer border-0 bg-transparent p-0 font-medium text-primary-text underline-offset-2 transition-colors hover:underline",
            className,
          )}
        >
          &ldquo;{label}&rdquo;
        </button>
      ) : variant === "icon" ? (
        <button
          ref={triggerRef}
          id={id}
          data-testid={testId}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="New space, folder, or upload"
          title={label}
          disabled={isUploading}
          onClick={() => setMenuOpen(!open)}
          className={cn(
            "inline-flex h-[30px] w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent p-0 text-secondary transition-colors select-none hover:bg-surface-hover hover:text-foreground disabled:cursor-wait disabled:opacity-50",
            open && "bg-surface-hover text-foreground",
            className,
          )}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : (
        <button
          ref={triggerRef}
          id={id}
          data-testid={testId}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={
            variant === "sidebar" ? "New space, folder, or upload" : undefined
          }
          disabled={variant === "header" ? isUploading : undefined}
          onClick={() => setMenuOpen(!open)}
          className={cn(
            "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium whitespace-nowrap transition-colors select-none disabled:cursor-wait disabled:opacity-50",
            variant === "header" ? "h-[30px] shrink-0" : "w-full py-[7px]",
            buttonToneClass,
            className,
          )}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isUploading ? "Uploading…" : label}</span>
        </button>
      )}

      {typeof document !== "undefined" && open && coords
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Create or upload"
              data-testid={`${menuTestIdPrefix}-popover`}
              data-open={open}
              data-origin={coords.origin}
              style={menuStyle}
              className="hd-popover actions-menu-surface z-[90] flex flex-col gap-0.5 rounded-2xl border border-border-strong bg-surface-elevated p-1.5"
            >
              {onCreateFolder ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-new-folder`}
                  onClick={() => runAction(onCreateFolder)}
                  className={itemClass}
                >
                  <FolderPlus
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    New folder
                    {currentFolderName ? (
                      <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">
                        in {currentFolderName}
                      </span>
                    ) : null}
                  </span>
                </button>
              ) : null}

              {onCreateSpace ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-new-space`}
                  onClick={() => runAction(onCreateSpace)}
                  className={itemClass}
                >
                  <FolderPlus
                    className="h-4 w-4 shrink-0 text-primary-text"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">New space</span>
                </button>
              ) : null}

              {hasCreateGroup && (hasAuthorGroup || hasUploadGroup) ? (
                <div
                  role="separator"
                  className="mx-1.5 my-1 h-px bg-border"
                />
              ) : null}

              {onCreateDeck ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-new-deck`}
                  disabled={isUploading}
                  onClick={() => runAction(onCreateDeck)}
                  className={itemClass}
                >
                  <Layers
                    className="h-4 w-4 shrink-0 text-amber-500"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    New flashcard deck
                  </span>
                </button>
              ) : null}

              {onCreateNote ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-new-note`}
                  disabled={isUploading}
                  onClick={() => runAction(onCreateNote)}
                  className={itemClass}
                >
                  <FilePenLine
                    className="h-4 w-4 shrink-0 text-sky-500"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">New note</span>
                </button>
              ) : null}

              {onOpenAiBridge ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-ai-bridge`}
                  disabled={isUploading}
                  onClick={() => runAction(onOpenAiBridge)}
                  className={itemClass}
                >
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-primary-text"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">AI Study Pack</span>
                </button>
              ) : null}

              {hasAuthorGroup && hasUploadGroup ? (
                <div
                  role="separator"
                  className="mx-1.5 my-1 h-px bg-border"
                />
              ) : null}

              {onUploadFiles ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-file-upload`}
                  disabled={isUploading}
                  onClick={() => runAction(onUploadFiles)}
                  className={itemClass}
                >
                  <FileUp
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">File upload</span>
                </button>
              ) : null}

              {onUploadFolder ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-folder-upload`}
                  disabled={isUploading}
                  onClick={() => runAction(onUploadFolder)}
                  className={itemClass}
                >
                  <FolderUp
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">Folder upload</span>
                </button>
              ) : null}

              {onImportFlashcards ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-import-flashcards`}
                  disabled={isUploading}
                  onClick={() => runAction(onImportFlashcards)}
                  className={itemClass}
                >
                  <Layers
                    className="h-4 w-4 shrink-0 text-primary-text"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    Import flashcards
                  </span>
                </button>
              ) : null}

              {hasCaptureGroup && (hasCreateGroup || hasUploadGroup) ? (
                <div
                  role="separator"
                  className="mx-1.5 my-1 h-px bg-border"
                />
              ) : null}

              {onOpenCameraSnap ? (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`${menuTestIdPrefix}-camera-snap`}
                  disabled={isUploading}
                  onClick={() => runAction(onOpenCameraSnap)}
                  className={itemClass}
                >
                  <Camera
                    className="h-4 w-4 shrink-0 text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">Snap note</span>
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
