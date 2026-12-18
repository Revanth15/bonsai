import { useEffect, useRef, type ReactNode } from "react";
import { X } from "kubai-icons-react/line";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DialogProps {
  id?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}

export function Dialog({
  id,
  open,
  onOpenChange,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      const autofocusEl = dialog.querySelector<HTMLElement>("[data-autofocus]");
      autofocusEl?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      id={id}
      ref={ref}
      className={cn("hd-dialog", className)}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === ref.current) onOpenChange(false);
      }}
    >
      {children}
    </dialog>
  );
}

export function DialogHeader({
  title,
  description,
  icon,
  onClose,
  closeLabel = "Close dialog",
  closeDisabled = false,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  closeDisabled?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 border-b border-border px-5 py-3.5",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {icon ? <span className="shrink-0">{icon}</span> : null}
          <h2 className="m-0 truncate text-[15px] font-semibold tracking-[-0.015em] text-foreground">
            {title}
          </h2>
        </div>
        {description ? (
          <p className="mt-0.5 mb-0 truncate text-[12px] text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {onClose ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={closeLabel}
          disabled={closeDisabled}
          onClick={onClose}
          className="-mt-0.5 -mr-1 shrink-0"
        >
          <X className="h-4 w-4" trigger="parent" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

export function DialogBody({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "library-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function DialogFooter({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2 border-t border-border px-5 py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
