import { CircleDollarSign, X } from "lucide-react";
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
      className="max-w-[680px]! p-0! overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CircleDollarSign
              className="h-4 w-4 shrink-0 text-primary-text"
              aria-hidden="true"
            />
            <h2 className="m-0 text-[15px] font-semibold text-foreground">
              Plan &amp; billing
            </h2>
          </div>
          <p className="mt-0.5 mb-0 truncate text-[11.5px] text-muted-foreground">
            Compare plans, check workspace usage, and manage billing for{" "}
            {session.activeWorkspace?.name ?? "your workspace"}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close plan and billing dialog"
          onClick={() => onOpenChange(false)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="max-h-[75vh] overflow-y-auto px-5 py-4">
        <BillingTabPanel open={open} />
      </div>
    </Dialog>
  );
}
