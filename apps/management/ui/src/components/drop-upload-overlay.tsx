import { CloudUpload } from "kubai-icons-react";

interface DropUploadOverlayProps {
  visible: boolean;
  targetLabel: string;
}

export function DropUploadOverlay({
  visible,
  targetLabel,
}: DropUploadOverlayProps) {
  if (!visible) return null;

  return (
    <div
      data-testid="global-drop-overlay"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/75 p-6 backdrop-blur-md transition-opacity"
    >
      <div className="flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-primary bg-surface-elevated/95 px-8 py-9 text-center shadow-2xl">
        <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-primary-text">
          <CloudUpload className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 className="m-0 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
          Drop files or folders to upload
        </h2>
        <p className="mt-1.5 mb-3 text-[13px] leading-[1.5] text-secondary">
          Uploading to{" "}
          <span className="font-semibold text-foreground">{targetLabel}</span>
        </p>
        <p className="m-0 text-[11.5px] text-muted-foreground">
          Anki .apkg, PDF, DOCX, PPTX, Markdown, TXT, CSV, Images, HTML &amp;
          Quiz JSON
        </p>
      </div>
    </div>
  );
}
