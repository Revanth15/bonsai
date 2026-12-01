import { Sparkles, X } from "lucide-react";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { BillingTabPanel } from "@/components/billing-tab";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

interface PlanBillingDialogProps {
  open: boolean;
  session: SessionResponse;
  onOpenChange: (open: boolean) => void;
}

export function PlanBillingDialog({
  open,
  session,
  onOpenChange,
}: PlanBillingDialogProps) {
  return (
    <Dialog
      id="plan-billing-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="billing-dialog-surface max-w-[820px]! rounded-2xl! p-0! overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary-text">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="m-0 text-[15.5px] leading-tight font-semibold tracking-tight text-foreground">
              Plan &amp; billing
            </h2>
            <p className="mt-0.5 mb-0 truncate text-[12px] text-muted-foreground">
              Compare plans, monitor usage, and manage billing for{" "}
              <span className="font-medium text-secondary">
                {session.activeWorkspace?.name ?? "your workspace"}
              </span>
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close plan and billing dialog"
          onClick={() => onOpenChange(false)}
          className="shrink-0 rounded-lg"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="library-scroll max-h-[82vh] overflow-y-auto px-5 py-5 sm:px-6">
        <BillingTabPanel open={open} />
      </div>
    </Dialog>
  );
}
