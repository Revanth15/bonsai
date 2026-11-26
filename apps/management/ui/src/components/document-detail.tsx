import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  Link2,
  Moon,
  MoreVertical,
  PanelLeft,
  Pencil,
  Plus,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import type { DocumentMetadata } from "../../../../../packages/contracts/src/index";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLink,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PreviewStage } from "@/components/preview-stage";
import type { Theme } from "@/hooks/use-theme";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface DocumentDetailProps {
  document: DocumentMetadata;
  reloadNonce: number;
  isReplacing: boolean;
  isUploading: boolean;
  sidebarCollapsed: boolean;
  theme: Theme;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  onUpload: () => void;
  onToggleTheme: () => void;
  onOpenRename: () => void;
  onTriggerReplace: () => void;
  onCopyUrl: () => void;
  onCopyId: () => void;
  onOpenDelete: () => void;
}

export function DocumentDetail({
  document: doc,
  reloadNonce,
  isReplacing,
  isUploading,
  sidebarCollapsed,
  theme,
  onToggleSidebar,
  onGoHome,
  onUpload,
  onToggleTheme,
  onOpenRename,
  onTriggerReplace,
  onCopyUrl,
  onCopyId,
  onOpenDelete,
}: DocumentDetailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const metaWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setMetaOpen(false);
  }, [doc.id]);

  useEffect(() => {
    if (!metaOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        metaWrapRef.current &&
        !metaWrapRef.current.contains(event.target as Node)
      ) {
        setMetaOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMetaOpen(false);
        metaWrapRef.current
          ?.querySelector<HTMLButtonElement>("button")
          ?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [metaOpen]);

  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  const formattedSize = formatBytes(doc.sizeBytes);
  const formattedUpdated = formatDate(doc.updatedAt);

  return (
    <div id="selected" className="flex h-full min-h-0 flex-1 flex-col bg-frame">
      <header className="flex h-[50px] shrink-0 items-center justify-between gap-3 bg-frame px-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {sidebarCollapsed ? (
            <>
              <Button
                id="toggle-sidebar"
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Expand sidebar"
                aria-expanded={false}
                aria-controls="library"
                title="Expand sidebar (⌘B)"
                onClick={onToggleSidebar}
                className="shrink-0"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <a
                href="/"
                aria-label="HTML Daemon home"
                title="HTML Daemon home"
                onClick={(event) => {
                  if (
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey
                  ) {
                    event.preventDefault();
                    onGoHome();
                  }
                }}
                className="flex shrink-0 items-center rounded-md p-0.5 no-underline transition-colors hover:bg-surface-hover"
              >
                <span className="rounded-md bg-primary px-1.5 py-1 font-mono text-[12px] leading-none font-semibold text-white">
                  &lt;/&gt;
                </span>
              </a>
              <span
                aria-hidden="true"
                className="shrink-0 text-[15px] text-border-hover select-none"
              >
                /
              </span>
            </>
          ) : null}

          <div
            className={cn(
              "flex min-w-0 items-center gap-1.5",
              !sidebarCollapsed && "pl-1",
            )}
          >
            <h2
              id="title"
              title={doc.title}
              className="m-0 truncate text-[14.5px] font-semibold tracking-[-0.25px]"
            >
              {doc.title}
            </h2>
            <Button
              id="rename"
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Rename document"
              title="Rename document"
              onClick={onOpenRename}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>

            <div
              ref={metaWrapRef}
              className="relative hidden shrink-0 sm:block"
            >
              <button
                id="meta"
                type="button"
                aria-label="Document details"
                aria-expanded={metaOpen}
                aria-controls="meta-popover"
                title={`${doc.filename} · ${formattedSize} · v${doc.version} · Updated ${formattedUpdated}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                  setMetaOpen((prev) => !prev);
                }}
                className={cn(
                  "ml-0.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[11px] leading-none font-medium whitespace-nowrap transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-secondary",
                  metaOpen
                    ? "border-border-hover bg-surface-hover text-secondary"
                    : "border-border bg-surface-elevated text-muted-foreground",
                )}
              >
                <span>v{doc.version}</span>
                <span aria-hidden="true">·</span>
                <span>{formattedSize}</span>
              </button>

              <div
                id="meta-popover"
                role="region"
                aria-label="Document metadata"
                hidden={!metaOpen}
                className="actions-menu-surface absolute top-[calc(100%+6px)] left-0 z-30 min-w-[260px] rounded-lg border border-border-strong bg-surface-elevated px-3 py-2.5"
              >
                <dl className="m-0 grid grid-cols-[68px_1fr] gap-x-2.5 gap-y-1.5 text-[11.5px]">
                  <dt className="text-muted-foreground">Filename</dt>
                  <dd className="m-0 font-mono text-[11px] break-all text-foreground">
                    {doc.filename}
                  </dd>
                  <dt className="text-muted-foreground">Size</dt>
                  <dd className="m-0 text-foreground">{formattedSize}</dd>
                  <dt className="text-muted-foreground">Version</dt>
                  <dd className="m-0 text-foreground">v{doc.version}</dd>
                  <dt className="text-muted-foreground">Updated</dt>
                  <dd className="m-0 text-foreground">{formattedUpdated}</dd>
                  <dt className="text-muted-foreground">Doc ID</dt>
                  <dd className="m-0 font-mono text-[11px] break-all text-foreground">
                    {doc.id}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {sidebarCollapsed ? (
            <>
              <Button
                id="upload"
                type="button"
                variant="ghost"
                size="icon"
                disabled={isUploading}
                aria-label="Upload HTML"
                title="Upload HTML"
                onClick={onUpload}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                id="toggle-theme"
                type="button"
                variant="ghost"
                size="icon"
                aria-label={themeLabel}
                title={themeLabel}
                onClick={onToggleTheme}
              >
                {theme === "light" ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
              <span
                aria-hidden="true"
                className="mx-0.5 hidden h-[18px] w-px bg-border sm:block"
              />
            </>
          ) : null}

          <a
            id="open"
            href={doc.viewUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open page in new tab (⌘M)"
            className={cn(
              buttonVariants({ variant: "primary" }),
              "no-underline",
            )}
          >
            <span>Open page</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          <DropdownMenu
            id="actions-menu-wrap"
            menuId="actions-menu"
            open={menuOpen}
            onOpenChange={setMenuOpen}
            trigger={
              <Button
                id="more-actions"
                type="button"
                variant="default"
                size="icon"
                aria-label="Document options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="actions-menu"
                title="Document options"
                onClick={(event) => {
                  event.stopPropagation();
                  setMetaOpen(false);
                  setMenuOpen((prev) => !prev);
                }}
                className={cn(
                  menuOpen
                    ? "border-border-hover! bg-surface-hover! text-foreground!"
                    : "text-secondary! hover:text-foreground!",
                )}
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>
            }
          >
            <div className="mb-1 border-b border-border px-2.5 pt-1.5 pb-2">
              <div className="font-mono text-[11px] break-all text-foreground">
                {doc.filename}
              </div>
              <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                {formattedSize} · v{doc.version} · Updated {formattedUpdated}
              </div>
            </div>
            <DropdownMenuItem
              id="replace"
              disabled={isReplacing}
              onClick={() => {
                setMenuOpen(false);
                onTriggerReplace();
              }}
            >
              <Upload
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Replace file</span>
            </DropdownMenuItem>
            <DropdownMenuLink
              id="download"
              href={doc.downloadUrl}
              onClick={() => setMenuOpen(false)}
            >
              <Download
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Download</span>
            </DropdownMenuLink>
            <DropdownMenuItem
              id="copy-url"
              onClick={() => {
                setMenuOpen(false);
                onCopyUrl();
              }}
            >
              <Link2
                className="h-3.5 w-3.5 text-secondary"
                aria-hidden="true"
              />
              <span>Copy link</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              id="copy-id"
              onClick={() => {
                setMenuOpen(false);
                onCopyId();
              }}
            >
              <Copy className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
              <span>Copy ID</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              id="delete"
              destructive
              onClick={() => {
                setMenuOpen(false);
                onOpenDelete();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete</span>
            </DropdownMenuItem>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 px-2.5 pb-1.5">
        <PreviewStage document={doc} reloadNonce={reloadNonce} />
      </div>

      <p className="m-0 shrink-0 bg-frame px-4 pt-0.5 pb-2 text-[11px] leading-[1.4] text-muted-foreground">
        Progress is saved on this device. Use the &lt;/&gt; badge on any page to
        sync across devices with a private link.
      </p>
    </div>
  );
}
