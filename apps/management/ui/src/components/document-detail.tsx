import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  Link2,
  MoreVertical,
  Pencil,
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
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface DocumentDetailProps {
  document: DocumentMetadata;
  reloadNonce: number;
  isReplacing: boolean;
  onOpenRename: () => void;
  onReplaceFile: (file: File) => void;
  onCopyUrl: () => void;
  onCopyId: () => void;
  onOpenDelete: () => void;
}

export function DocumentDetail({
  document: doc,
  reloadNonce,
  isReplacing,
  onOpenRename,
  onReplaceFile,
  onCopyUrl,
  onCopyId,
  onOpenDelete,
}: DocumentDetailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [doc.id]);

  return (
    <div id="selected" className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col items-start justify-between gap-2.5 border-b border-border bg-surface px-[18px] py-2.5 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2
              id="title"
              className="m-0 text-[15px] font-semibold tracking-[-0.3px] [overflow-wrap:anywhere]"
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
          </div>
          <p
            id="meta"
            className="mt-0.5 mb-0 text-[11px] leading-[1.5] [overflow-wrap:anywhere] text-muted-foreground"
          >
            {doc.filename} · {formatBytes(doc.sizeBytes)} · v{doc.version} ·
            Updated {formatDate(doc.updatedAt)}
          </p>
        </div>

        <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <a
            id="open"
            href={doc.viewUrl}
            target="_blank"
            rel="noopener noreferrer"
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
                  setMenuOpen((prev) => !prev);
                }}
                className={cn(
                  "h-[31px] w-[31px] text-secondary hover:text-foreground",
                  menuOpen &&
                    "border-border-hover bg-surface-hover text-foreground",
                )}
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>
            }
          >
            <DropdownMenuItem
              id="replace"
              disabled={isReplacing}
              onClick={() => {
                setMenuOpen(false);
                replaceInputRef.current?.click();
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

          <input
            ref={replaceInputRef}
            id="replace-file"
            type="file"
            accept=".html,text/html"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onReplaceFile(file);
            }}
          />
        </div>
      </div>

      <PreviewStage document={doc} reloadNonce={reloadNonce} />

      <p className="m-0 shrink-0 border-t border-border bg-surface-sub px-[18px] py-1.5 text-[11px] leading-[1.4] text-muted-foreground">
        Page data defaults to browser local storage. Hover or click the
        &lt;/&gt; badge on any page to sync its data to Cloudflare D1 via a
        private link.
      </p>
    </div>
  );
}
