import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Check,
  CreditCard,
  ExternalLink,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import type { CheckoutPlanId } from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import {
  createBillingCheckout,
  createBillingPortal,
  documentKeys,
  getBillingStatus,
} from "@/lib/api";
import { cn, formatBytes, formatDate } from "@/lib/utils";

const DEMON_CYCLE_OPTIONS: ReadonlyArray<{
  planId: CheckoutPlanId;
  label: string;
  price: string;
  sublabel: string;
  badge?: string;
}> = [
  {
    planId: "demon_annual",
    label: "Annual",
    price: "$29/yr",
    sublabel: "$2.42/mo · Save 39%",
    badge: "Best value",
  },
  {
    planId: "demon_monthly",
    label: "Monthly",
    price: "$3.99/mo",
    sublabel: "Cancel anytime",
  },
  {
    planId: "demon_semester_pass",
    label: "Semester Pass",
    price: "$9.99",
    sublabel: "4 months · One-time",
    badge: "No auto-renew",
  },
];

const FREE_FEATURES = [
  "20 documents & quizzes (1 MiB HTML, 25 MiB R2)",
  "Remote MCP + 1-Click Claude/ChatGPT Deep Links + CLI",
  "3 cloud-synced HTML docs (128 KiB state)",
  "Practice mode & 1 active API key",
];

const DEMON_FEATURES = [
  "Unlimited docs & quizzes (2,000 soft cap · 10 MiB HTML · 5 GiB R2)",
  "Unlimited cloud sync (1 MiB state) & 10 API keys",
  "Mistake Bank, Retry Missed Questions & Topic Mastery + MCP Growth",
  "Exam Simulation Mode + Print/PDF export",
  "30-version history & 1-click restore",
  "Passcode-protected & expiring share links",
];

function UsageMeter({
  label,
  currentLabel,
  limitLabel,
  ratio,
}: {
  label: string;
  currentLabel: string;
  limitLabel: string;
  ratio: number | null;
}) {
  const pct = ratio === null ? 0 : Math.min(100, Math.round(ratio * 100));
  const nearLimit = ratio !== null && ratio >= 0.85;
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2">
      <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
        <span className="font-medium text-secondary">{label}</span>
        <span className="font-mono text-[11px] text-foreground tabular-nums">
          {currentLabel}{" "}
          <span className="text-muted-foreground">/ {limitLabel}</span>
        </span>
      </div>
      {ratio !== null ? (
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
          <div
            className={cn(
              "h-full rounded-full transition-all",
              nearLimit ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function BillingTabPanel({ open }: { open: boolean }) {
  const [selectedPlan, setSelectedPlan] =
    useState<CheckoutPlanId>("demon_annual");

  const billingQuery = useQuery({
    queryKey: documentKeys.billing(),
    queryFn: ({ signal }) => getBillingStatus(signal),
    enabled: open,
  });

  const checkoutMutation = useMutation({
    mutationFn: (planId: CheckoutPlanId) =>
      createBillingCheckout({
        planId,
        successPath: "/?billing=success",
        cancelPath: "/?billing=canceled",
      }),
    onSuccess: (res) => {
      window.location.assign(res.url);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Unable to start Stripe Checkout.",
      );
    },
  });

  const portalMutation = useMutation({
    mutationFn: () => createBillingPortal({ returnPath: "/?billing=portal" }),
    onSuccess: (res) => {
      window.location.assign(res.url);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error
          ? err.message
          : "Unable to open Stripe Billing Portal.",
      );
    },
  });

  if (billingQuery.isLoading) {
    return (
      <p className="py-6 text-center text-[12.5px] text-muted-foreground">
        Loading plan &amp; usage…
      </p>
    );
  }

  if (billingQuery.error || !billingQuery.data) {
    return (
      <p className="py-6 text-center text-[12.5px] text-destructive">
        {billingQuery.error instanceof Error
          ? billingQuery.error.message
          : "Unable to load billing status."}
      </p>
    );
  }

  const data = billingQuery.data;
  const { entitlements, usage, subscription } = data;
  const isPaid = data.planTier === "demon" || data.planTier === "centre";
  const isSemesterPass = subscription?.billingCycle === "semester_pass";
  const hasStripeCustomer = Boolean(subscription);

  return (
    <div id="billing-panel" className="flex flex-col gap-4">
      {/* Current Plan Summary */}
      <div className="rounded-xl border border-border bg-background p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-semibold text-foreground">
                {data.workspaceName}
              </span>
              <span
                data-testid="billing-current-tier"
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide",
                  isPaid
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-border bg-surface text-muted-foreground",
                )}
              >
                {data.planTier}
              </span>
              {subscription ? (
                <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-secondary capitalize">
                  {subscription.status.replace("_", " ")}
                </span>
              ) : null}
            </div>
            <p className="mt-1 mb-0 text-[11.5px] text-muted-foreground">
              {subscription ? (
                isSemesterPass ? (
                  <>
                    4-Month Semester Pass · Active until{" "}
                    <strong className="text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                ) : subscription.cancelAtPeriodEnd ? (
                  <>
                    Cancels at period end on{" "}
                    <strong className="text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                ) : (
                  <>
                    {subscription.billingCycle === "annual"
                      ? "Annual plan"
                      : "Monthly plan"}{" "}
                    · Renews{" "}
                    <strong className="text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                )
              ) : isPaid ? (
                "Active paid tier enabled on this workspace."
              ) : (
                "Free tier — upgrade to Demon for serious study & unlimited scale."
              )}
            </p>
          </div>

          {hasStripeCustomer && data.canManageBilling && !isSemesterPass ? (
            <Button
              id="manage-billing-btn"
              type="button"
              variant="default"
              disabled={portalMutation.isPending || !data.stripeConfigured}
              onClick={() => portalMutation.mutate()}
            >
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {portalMutation.isPending ? "Opening…" : "Manage billing"}
              </span>
              <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        {/* Live Usage Meters */}
        <div
          data-testid="billing-usage-meters"
          className="mt-3 grid grid-cols-2 gap-2"
        >
          <UsageMeter
            label="Documents"
            currentLabel={String(usage.documentCount)}
            limitLabel={entitlements.maxDocuments.toLocaleString()}
            ratio={usage.documentCount / entitlements.maxDocuments}
          />
          <UsageMeter
            label="R2 Storage"
            currentLabel={formatBytes(usage.storageUsedBytes)}
            limitLabel={formatBytes(entitlements.maxStorageBytes)}
            ratio={usage.storageUsedBytes / entitlements.maxStorageBytes}
          />
          <UsageMeter
            label="Cloud-synced docs"
            currentLabel={String(usage.cloudSyncedDocCount)}
            limitLabel={
              entitlements.maxCloudSyncedDocs === null
                ? "Unlimited"
                : String(entitlements.maxCloudSyncedDocs)
            }
            ratio={
              entitlements.maxCloudSyncedDocs === null
                ? null
                : usage.cloudSyncedDocCount / entitlements.maxCloudSyncedDocs
            }
          />
          <UsageMeter
            label="Active API keys"
            currentLabel={String(usage.activeApiKeyCount)}
            limitLabel={String(entitlements.maxApiKeys)}
            ratio={usage.activeApiKeyCount / entitlements.maxApiKeys}
          />
        </div>
      </div>

      {/* Pricing & Tier Options */}
      <div
        data-testid="demon-upgrade-card"
        className="rounded-xl border border-primary-border bg-surface p-4"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
            <Sparkles
              className="h-4 w-4 text-primary-text"
              aria-hidden="true"
            />
            <span>
              {isPaid && !isSemesterPass
                ? "Demon Plan"
                : isSemesterPass
                  ? "Extend or Switch to Demon"
                  : "Upgrade to Demon"}
            </span>
          </div>
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10.5px] font-semibold text-primary-text">
            {isPaid && !isSemesterPass ? "Active plan" : "Student-calibrated"}
          </span>
        </div>

        {/* Billing Cycle Picker */}
        <div className="mb-3 grid grid-cols-3 gap-1.5">
          {DEMON_CYCLE_OPTIONS.map((opt) => {
            const active = selectedPlan === opt.planId;
            return (
              <button
                key={opt.planId}
                type="button"
                data-testid={`plan-option-${opt.planId}`}
                onClick={() => setSelectedPlan(opt.planId)}
                className={cn(
                  "flex cursor-pointer flex-col rounded-lg border p-2.5 text-left transition-colors",
                  active
                    ? "border-primary bg-primary-soft"
                    : "border-border bg-background hover:bg-surface-hover",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-foreground">
                    {opt.label}
                  </span>
                </div>
                <div className="mt-1 text-[14px] font-bold text-foreground tabular-nums">
                  {opt.price}
                </div>
                <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                  {opt.sublabel}
                </div>
              </button>
            );
          })}
        </div>

        <ul className="m-0 mb-3.5 list-none space-y-1.5 p-0 text-[12px] text-secondary">
          {DEMON_FEATURES.map((feat) => (
            <li key={feat} className="flex items-start gap-2">
              <Check
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text"
                aria-hidden="true"
              />
              <span>{feat}</span>
            </li>
          ))}
        </ul>

        {!isPaid || isSemesterPass ? (
          data.canManageBilling ? (
            <div className="flex flex-col gap-2">
              <Button
                id="upgrade-demon-btn"
                type="button"
                variant="primary"
                disabled={checkoutMutation.isPending || !data.stripeConfigured}
                onClick={() => checkoutMutation.mutate(selectedPlan)}
                className="w-full justify-center"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {checkoutMutation.isPending
                    ? "Redirecting to Stripe…"
                    : selectedPlan === "demon_semester_pass"
                      ? "Buy 4-Month Semester Pass ($9.99)"
                      : selectedPlan === "demon_annual"
                        ? "Upgrade to Demon Annual ($29/yr)"
                        : "Upgrade to Demon Monthly ($3.99/mo)"}
                </span>
              </Button>
              {!data.stripeConfigured ? (
                <p className="m-0 text-center text-[11px] text-muted-foreground">
                  Local mode: configure{" "}
                  <code className="font-mono text-[10.5px]">
                    STRIPE_SECRET_KEY
                  </code>{" "}
                  &amp; price IDs in{" "}
                  <code className="font-mono text-[10.5px]">.dev.vars</code> to
                  launch live Stripe Checkout.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="m-0 text-[11.5px] text-muted-foreground">
              Only workspace owners and admins can manage billing upgrades.
            </p>
          )
        ) : null}
      </div>

      {/* Free vs Centre Quick Comparison */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-background p-3">
          <div className="mb-1.5 text-[11.5px] font-semibold text-foreground">
            Free Tier ($0)
          </div>
          <ul className="m-0 list-none space-y-1 p-0 text-[11px] text-muted-foreground">
            {FREE_FEATURES.map((f) => (
              <li key={f}>· {f}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-border bg-background p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold text-foreground">
            <span>Tuition Centre</span>
            <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
              Stage 5
            </span>
          </div>
          <p className="m-0 text-[11px] leading-[1.5] text-muted-foreground">
            Seat-based organization workspaces with classes, join codes,
            version-pinned assignments, timed anti-cheat exams, and a teacher
            grading queue.
          </p>
        </div>
      </div>
    </div>
  );
}
