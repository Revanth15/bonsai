import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CreditCard, ShieldCheck, Sparkles, Zap } from "kubai-icons-react";
import { Check, ExternalLink, Minus } from "kubai-icons-react/line";
import { Loader2, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import type { CheckoutPlanId } from "../../../../../packages/contracts/src/index";
import { SettingsCardSection } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import {
  createBillingCheckout,
  createBillingPortal,
  documentKeys,
  getBillingStatus,
} from "@/lib/api";
import { cn, formatBytes, formatDate } from "@/lib/utils";

interface BloomCycleOption {
  planId: CheckoutPlanId;
  label: string;
  pill?: string;
  heroPrice: string;
  heroUnit: string;
  strikePrice?: string;
  billingCaption: string;
  cardBadge: string;
  ctaLabel: string;
}

const BLOOM_CYCLE_OPTIONS: ReadonlyArray<BloomCycleOption> = [
  {
    planId: "bloom_annual",
    label: "Annual",
    pill: "Save 39%",
    heroPrice: "$2.42",
    heroUnit: "/ month",
    strikePrice: "$3.99",
    billingCaption: "Billed $29 yearly · Save 39% vs. monthly",
    cardBadge: "Best value",
    ctaLabel: "Upgrade to Bloom — $29/yr",
  },
  {
    planId: "bloom_monthly",
    label: "Monthly",
    heroPrice: "$3.99",
    heroUnit: "/ month",
    billingCaption: "Billed monthly · Cancel anytime",
    cardBadge: "Flexible",
    ctaLabel: "Upgrade to Bloom — $3.99/mo",
  },
  {
    planId: "bloom_semester_pass",
    label: "Semester Pass",
    pill: "4 mo",
    heroPrice: "$9.99",
    heroUnit: "one-time",
    billingCaption: "4 months of full Bloom access · No auto-renew",
    cardBadge: "No auto-renew",
    ctaLabel: "Buy 4-Month Pass — $9.99",
  },
];

const FREE_HIGHLIGHTS: ReadonlyArray<{ title: string; detail: string }> = [
  {
    title: "20 study items",
    detail: "Docs, quizzes, decks & PDFs · 25 MB storage",
  },
  {
    title: "Flashcard Decks & SM-2 Review",
    detail: "Daily spaced repetition & Review Due",
  },
  {
    title: "Study Drive & PDF Active Reading",
    detail: "10 MB PDFs, highlights & Split View",
  },
  {
    title: "Practice, Exam Mode & Space Rubrics",
    detail: "Unlimited runs & syllabus checklists",
  },
  {
    title: "Remote MCP & 3 cloud-synced docs",
    detail: "128 KB state · 1 active API key",
  },
  {
    title: "Free Bloom samples",
    detail: "1 retry drill · 2 PDF exports · 5 versions",
  },
];

const BLOOM_HIGHLIGHTS: ReadonlyArray<{ title: string; detail: string }> = [
  {
    title: "2,000 study items & 5 GB storage",
    detail: "25 MB PDFs · 10 MB HTML docs",
  },
  {
    title: "Unlimited cloud sync",
    detail: "1 MB saved state per doc",
  },
  {
    title: "Unlimited Retry Drills",
    detail: "Plus MCP growth & mistake tools",
  },
  {
    title: "Unbranded Print & PDF",
    detail: "Unlimited clean worksheet exports",
  },
  {
    title: "30-version history",
    detail: "1-click snapshot restore",
  },
  {
    title: "Protected share links",
    detail: "Passcodes, expiry & 10 API keys",
  },
];

type ComparisonValue = boolean | string;

interface ComparisonSection {
  category: string;
  rows: ReadonlyArray<{
    label: string;
    free: ComparisonValue;
    bloom: ComparisonValue;
  }>;
}

const PLAN_COMPARISON: ReadonlyArray<ComparisonSection> = [
  {
    category: "Library, Study Drive & storage",
    rows: [
      { label: "Documents, quizzes, decks & files", free: "20", bloom: "2,000" },
      { label: "Max PDF & study file upload", free: "10 MB", bloom: "25 MB" },
      { label: "Max HTML file size", free: "1 MB", bloom: "10 MB" },
      { label: "Workspace storage", free: "25 MB", bloom: "5 GB" },
      { label: "Cloud-synced docs", free: "3", bloom: "Unlimited" },
      { label: "Saved state per doc", free: "128 KB", bloom: "1 MB" },
    ],
  },
  {
    category: "Study, exams & active reading",
    rows: [
      { label: "Interactive practice & Exam Mode", free: true, bloom: true },
      { label: "Flashcard Decks & SM-2 Review", free: true, bloom: true },
      { label: "Study Drive & PDF Active Reading", free: true, bloom: true },
      { label: "Space Exams, syllabi & rubrics", free: true, bloom: true },
      { label: "Side-by-side Split View", free: true, bloom: true },
      { label: "Weak-topic & mistake insights", free: true, bloom: true },
      {
        label: "Retry Missed drills",
        free: "1 free drill",
        bloom: "Unlimited",
      },
      { label: "MCP growth & mistake tools", free: false, bloom: true },
      {
        label: "Print & PDF worksheet export",
        free: "2 free (Bonsai footer)",
        bloom: "Unlimited, unbranded",
      },
    ],
  },
  {
    category: "Sharing, history & automation",
    rows: [
      { label: "Version history snapshots", free: "5", bloom: "30" },
      { label: "1-click version restore", free: false, bloom: true },
      { label: "Passcode & expiring share links", free: false, bloom: true },
      { label: "Remote MCP, AI deep links & CLI", free: true, bloom: true },
      { label: "Active API keys", free: "1", bloom: "10" },
    ],
  },
];

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function NumericText({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  let digitOrder = 0;
  return (
    <span className={cn("numeric-text", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {Array.from(value).map((char, index) => {
          const isDigit = char >= "0" && char <= "9";
          if (!isDigit) {
            return (
              <span key={`static-${index}`} className="leading-[1.12em]">
                {char}
              </span>
            );
          }
          const digit = Number(char);
          const delayMs = digitOrder * 24;
          digitOrder += 1;
          return (
            <span key={`digit-${index}`} className="numeric-digit-window">
              <span
                className="numeric-digit-reel"
                style={{
                  transform: `translate3d(0, ${-digit * 1.12}em, 0)`,
                  transitionDelay: `${delayMs}ms`,
                }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className="numeric-digit-cell">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

function BillingCycleSwitcher({
  selectedPlan,
  onSelect,
  open,
}: {
  selectedPlan: CheckoutPlanId;
  onSelect: (planId: CheckoutPlanId) => void;
  open: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasMeasuredRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    animate: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      hasMeasuredRef.current = false;
      return;
    }

    const measure = (allowAnimate: boolean) => {
      const btn = buttonRefs.current[selectedPlan];
      if (!btn || btn.offsetWidth === 0) return;
      setIndicator({
        x: btn.offsetLeft,
        y: btn.offsetTop,
        width: btn.offsetWidth,
        height: btn.offsetHeight,
        animate: allowAnimate && hasMeasuredRef.current,
      });
      hasMeasuredRef.current = true;
    };

    measure(true);
    const rafId = requestAnimationFrame(() => {
      if (!hasMeasuredRef.current) measure(false);
    });

    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(container);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [selectedPlan, open]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        ref={containerRef}
        role="radiogroup"
        aria-label="Billing cycle"
        className="relative inline-flex flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface-sub p-1"
      >
        {indicator ? (
          <span
            aria-hidden="true"
            data-animate={indicator.animate}
            className="billing-segment-indicator"
            style={{
              width: `${indicator.width}px`,
              height: `${indicator.height}px`,
              transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`,
            }}
          />
        ) : null}
        {BLOOM_CYCLE_OPTIONS.map((opt) => {
          const active = selectedPlan === opt.planId;
          return (
            <button
              key={opt.planId}
              ref={(el) => {
                buttonRefs.current[opt.planId] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`plan-option-${opt.planId}`}
              onClick={() => onSelect(opt.planId)}
              className={cn(
                "relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-transparent bg-transparent px-3 py-1.5 text-[12px] font-medium transition-colors duration-200",
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{opt.label}</span>
              {opt.pill ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold transition-colors duration-200",
                    opt.planId === "bloom_annual"
                      ? "bg-primary-soft text-primary-text"
                      : active
                        ? "bg-surface-hover text-secondary"
                        : "bg-surface text-muted-foreground",
                  )}
                >
                  {opt.pill}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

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
  const clamped = ratio === null ? 0 : Math.min(1, Math.max(0, ratio));
  const nearLimit = ratio !== null && ratio >= 0.85;
  const elevated = ratio !== null && ratio >= 0.65 && !nearLimit;
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    ratio === null
      ? circumference * 0.75
      : circumference * (1 - (clamped > 0 ? Math.max(clamped, 0.06) : 0));

  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          className="shrink-0 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="8"
            cy="8"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-border-strong"
          />
          {ratio === null || clamped > 0 ? (
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className={cn(
                nearLimit
                  ? "text-destructive"
                  : elevated
                    ? "text-amber-500"
                    : "text-primary",
              )}
            />
          ) : null}
        </svg>
        <span className="truncate text-[12.5px] font-medium text-foreground">
          {label}
        </span>
      </div>
      <div className="shrink-0 font-mono text-[12px] tabular-nums">
        <span className="font-medium text-foreground">{currentLabel}</span>
        <span className="text-muted-foreground"> / {limitLabel}</span>
      </div>
    </div>
  );
}

function ComparisonCell({
  value,
  highlight = false,
}: {
  value: ComparisonValue;
  highlight?: boolean;
}) {
  if (typeof value === "boolean") {
    return value ? (
      <span
        className={cn(
          "inline-flex h-5 w-5 items-center justify-center rounded-full",
          highlight
            ? "bg-primary-soft text-primary-text"
            : "bg-surface-hover text-secondary",
        )}
        aria-label="Included"
      >
        <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
      </span>
    ) : (
      <span
        className="inline-flex h-5 w-5 items-center justify-center text-muted-foreground/50"
        aria-label="Not included"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "text-[12px] tabular-nums",
        highlight
          ? "font-semibold text-foreground"
          : "font-medium text-secondary",
      )}
    >
      {value}
    </span>
  );
}

export interface BillingSyncState {
  status: "confirming" | "activated" | "pending" | "error";
  sessionId?: string | null;
  message?: string;
}

export function BillingTabPanel({
  open,
  syncState,
  onRetrySync,
  onDismissSync,
}: {
  open: boolean;
  syncState?: BillingSyncState | null;
  onRetrySync?: () => void;
  onDismissSync?: () => void;
}) {
  const [selectedPlan, setSelectedPlan] =
    useState<CheckoutPlanId>("bloom_annual");

  const billingQuery = useQuery({
    queryKey: documentKeys.billing(),
    queryFn: ({ signal }) => getBillingStatus(signal),
    enabled: open,
  });

  const checkoutMutation = useMutation({
    mutationFn: (planId: CheckoutPlanId) =>
      createBillingCheckout({
        planId,
        successPath: "/settings/billing?billing=success",
        cancelPath: "/settings/billing?billing=canceled",
      }),
    onSuccess: (res) => {
      window.location.assign(res.url);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to start Stripe Checkout.",
      );
    },
  });

  const portalMutation = useMutation({
    mutationFn: () =>
      createBillingPortal({ returnPath: "/settings/billing?billing=portal" }),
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

  const data = billingQuery.data;
  const isLoading = billingQuery.isLoading && !data;
  const entitlements = data?.entitlements;
  const usage = data?.usage;
  const subscription = data?.subscription ?? null;
  const isPaid = data ? data.planTier !== "free" : false;
  const isSemesterPass = subscription?.billingCycle === "semester_pass";
  const hasStripeCustomer = Boolean(subscription);
  const activeOption =
    BLOOM_CYCLE_OPTIONS.find((opt) => opt.planId === selectedPlan) ??
    BLOOM_CYCLE_OPTIONS[0];

  return (
    <div id="billing-panel" className="flex flex-col gap-5">
      {syncState ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="billing-sync-banner"
          data-sync-status={syncState.status}
          className={cn(
            "flex flex-col gap-3 rounded-3xl border p-4 sm:flex-row sm:items-center sm:justify-between",
            syncState.status === "activated"
              ? "border-primary-border bg-primary-soft/60 text-foreground"
              : syncState.status === "error"
                ? "border-destructive/35 bg-destructive/5 text-foreground"
                : "border-primary-border/60 bg-surface text-foreground",
          )}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                syncState.status === "activated"
                  ? "border-primary-border bg-primary-soft text-primary-text"
                  : syncState.status === "error"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-border bg-background text-primary-text",
              )}
              aria-hidden="true"
            >
              {syncState.status === "confirming" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : syncState.status === "activated" ? (
                <Check className="h-4 w-4" strokeWidth={2.5} />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold tracking-tight text-foreground">
                {syncState.status === "confirming"
                  ? "Confirming your payment with Stripe…"
                  : syncState.status === "activated"
                    ? "Welcome to Bloom — your upgrade is active"
                    : syncState.status === "pending"
                      ? "Payment received — finalizing your Bloom upgrade"
                      : "We couldn’t verify your payment just yet"}
              </div>
              <p className="mt-0.5 mb-0 text-[12px] leading-relaxed text-secondary">
                {syncState.message ??
                  (syncState.status === "confirming"
                    ? "We’re syncing your Stripe checkout and unlocking Bloom for this workspace. This usually takes a second."
                    : syncState.status === "activated"
                      ? "Your workspace entitlements and limits have been updated."
                      : syncState.status === "pending"
                        ? "Stripe is still finishing your payment confirmation. Your workspace will switch to Bloom automatically as soon as it completes."
                        : "If you were charged, click Check status to sync your workspace with Stripe.")}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
            {syncState.status === "pending" || syncState.status === "error" ? (
              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={onRetrySync}
                className="rounded-lg"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Check status</span>
              </Button>
            ) : null}
            {syncState.status !== "confirming" && onDismissSync ? (
              <button
                type="button"
                aria-label="Dismiss payment status"
                onClick={onDismissSync}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
        {/* Sticky Left Usage Card (Vercel-style) */}
      <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-[276px]">
        <SettingsCardSection
          title={
            <span className="truncate">
              {data ? data.workspaceName : "Workspace usage"}
            </span>
          }
          action={
            data ? (
              <span
                data-testid="billing-current-tier"
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-[10px] leading-none font-semibold uppercase tracking-wider",
                  isPaid
                    ? "border-primary-border bg-primary-soft text-primary-text"
                    : "border-border-strong bg-surface text-secondary",
                )}
              >
                {data.planTier}
              </span>
            ) : null
          }
          caption={
            data ? (
              subscription ? (
                isSemesterPass ? (
                  <>
                    Semester Pass · Until{" "}
                    <strong className="font-medium text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                ) : subscription.cancelAtPeriodEnd ? (
                  <>
                    Cancels{" "}
                    <strong className="font-medium text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                ) : (
                  <>
                    {subscription.billingCycle === "annual"
                      ? "Annual"
                      : "Monthly"}{" "}
                    · Renews{" "}
                    <strong className="font-medium text-foreground">
                      {formatDate(subscription.currentPeriodEnd)}
                    </strong>
                  </>
                )
              ) : isPaid ? (
                "Active paid plan"
              ) : (
                "Workspace usage"
              )
            ) : undefined
          }
        >
          {isLoading ? (
            <div
              data-testid="billing-usage-meters"
              className="flex flex-col gap-2.5"
            >
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton-block h-6 rounded-md" />
              ))}
            </div>
          ) : billingQuery.error && !data ? (
            <p className="m-0 text-center text-[12.5px] text-destructive">
              {billingQuery.error instanceof Error
                ? billingQuery.error.message
                : "Unable to load billing status."}
            </p>
          ) : data && entitlements && usage ? (
            <div className="flex flex-col gap-3">
              <div
                data-testid="billing-usage-meters"
                className="-my-1.5 divide-y divide-border/60"
              >
                <UsageMeter
                  label="Documents"
                  currentLabel={String(usage.documentCount)}
                  limitLabel={entitlements.maxDocuments.toLocaleString()}
                  ratio={usage.documentCount / entitlements.maxDocuments}
                />
                <UsageMeter
                  label="Storage"
                  currentLabel={formatBytes(usage.storageUsedBytes)}
                  limitLabel={formatBytes(entitlements.maxStorageBytes)}
                  ratio={usage.storageUsedBytes / entitlements.maxStorageBytes}
                />
                <UsageMeter
                  label="Cloud sync"
                  currentLabel={String(usage.cloudSyncedDocCount)}
                  limitLabel={
                    entitlements.maxCloudSyncedDocs === null
                      ? "∞"
                      : String(entitlements.maxCloudSyncedDocs)
                  }
                  ratio={
                    entitlements.maxCloudSyncedDocs === null
                      ? null
                      : usage.cloudSyncedDocCount /
                        entitlements.maxCloudSyncedDocs
                  }
                />
                <UsageMeter
                  label="API keys"
                  currentLabel={String(usage.activeApiKeyCount)}
                  limitLabel={String(entitlements.maxApiKeys)}
                  ratio={usage.activeApiKeyCount / entitlements.maxApiKeys}
                />
              </div>

              {hasStripeCustomer && data.canManageBilling && !isSemesterPass ? (
                <div className="border-t border-border pt-3">
                  <Button
                    id="manage-billing-btn"
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={
                      portalMutation.isPending || !data.stripeConfigured
                    }
                    onClick={() => portalMutation.mutate()}
                    className="w-full justify-center"
                  >
                    <CreditCard
                      className="h-4 w-4"
                      trigger="parent"
                      aria-hidden="true"
                    />
                    <span>
                      {portalMutation.isPending ? "Opening…" : "Manage billing"}
                    </span>
                    <ExternalLink
                      className="h-3 w-3 opacity-70"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </SettingsCardSection>
      </aside>

      {/* Right Column: Plans & Comparison */}
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        {/* Billing Cycle Segmented Switcher */}
        <BillingCycleSwitcher
          selectedPlan={selectedPlan}
          onSelect={setSelectedPlan}
          open={open}
        />

        {/* Side-by-Side Plan Cards: Free vs Bloom */}
        <div className="grid grid-cols-1 items-stretch gap-3.5 md:grid-cols-2">
          {/* Free Plan Card */}
          <div className="flex flex-col rounded-3xl border border-border bg-background/75 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
                Free
              </h3>
              {data && !isPaid ? (
                <span className="rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-[10.5px] font-medium text-secondary">
                  Current plan
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 mb-0 text-[12px] leading-relaxed text-muted-foreground">
              Quizzes, SM-2 flashcards, PDF active reading, space exams, and MCP
              tools to get started.
            </p>

            <div className="mt-4 mb-4">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[32px] leading-none font-bold tracking-tight text-foreground tabular-nums">
                  $0
                </span>
                <span className="text-[12.5px] font-medium text-muted-foreground">
                  / forever
                </span>
              </div>
              <p className="mt-1.5 mb-0 text-[11.5px] text-muted-foreground">
                No credit card required
              </p>
            </div>

            <div className="mb-5">
              <div className="flex h-9 w-full items-center justify-center rounded-lg border border-border bg-surface text-[12px] font-medium text-muted-foreground select-none">
                {!data
                  ? "Free plan"
                  : !isPaid
                    ? "Current plan"
                    : "Included in Bloom"}
              </div>
            </div>

            <div className="border-t border-border/80 pt-4">
              <div className="mb-2.5 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                Includes
              </div>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {FREE_HIGHLIGHTS.map((item) => (
                  <li
                    key={item.title}
                    className="flex items-start gap-2.5 text-[12px] leading-snug"
                  >
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                    <span className="text-secondary">
                      <strong className="font-medium text-foreground">
                        {item.title}
                      </strong>{" "}
                      <span className="text-muted-foreground">
                        · {item.detail}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bloom Plan Card (Recommended Hero) */}
          <div
            data-testid="bloom-upgrade-card"
            className="billing-hero-card relative flex flex-col rounded-3xl border p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles
                  className="h-4 w-4 text-primary-text"
                  aria-hidden="true"
                />
                <h3 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
                  Bloom
                </h3>
              </div>
              <span className="rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[10.5px] font-semibold text-primary-text">
                {isPaid && !isSemesterPass
                  ? "Active plan"
                  : activeOption.cardBadge}
              </span>
            </div>
            <p className="mt-1.5 mb-0 text-[12px] leading-relaxed text-secondary">
              Built for full semesters — 5 GB for lecture PDFs, unlimited drills,
              AI growth tools, and scale.
            </p>

            <div className="mt-4 mb-4">
              <div className="flex items-baseline gap-1.5">
                <NumericText
                  value={activeOption.heroPrice}
                  className="text-[32px] leading-none font-bold tracking-tight text-foreground"
                />
                <span
                  key={activeOption.heroUnit}
                  className="billing-price-meta-enter text-[12.5px] font-medium text-secondary"
                >
                  {activeOption.heroUnit}
                </span>
                {activeOption.strikePrice ? (
                  <span
                    key={activeOption.strikePrice}
                    className="billing-price-meta-enter ml-1 text-[13px] font-medium text-muted-foreground line-through tabular-nums"
                  >
                    {activeOption.strikePrice}
                  </span>
                ) : null}
              </div>
              <p
                key={activeOption.billingCaption}
                className="billing-price-meta-enter mt-1.5 mb-0 text-[11.5px] text-secondary"
              >
                {activeOption.billingCaption}
              </p>
            </div>

            <div className="mb-5">
              {!data ? (
                <button
                  id="upgrade-bloom-btn"
                  type="button"
                  disabled
                  className="billing-cta-btn inline-flex h-9 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold opacity-65"
                >
                  <Zap className="h-4 w-4" trigger="parent" aria-hidden="true" />
                  <span>{activeOption.ctaLabel}</span>
                </button>
              ) : !isPaid || isSemesterPass ? (
                data.canManageBilling ? (
                  <button
                    id="upgrade-bloom-btn"
                    type="button"
                    disabled={
                      checkoutMutation.isPending || !data.stripeConfigured
                    }
                    onClick={() => checkoutMutation.mutate(selectedPlan)}
                    className="billing-cta-btn inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-65"
                  >
                    <Zap className="h-4 w-4" trigger="parent" aria-hidden="true" />
                    <span>
                      {checkoutMutation.isPending
                        ? "Redirecting to Stripe…"
                        : activeOption.ctaLabel}
                    </span>
                  </button>
                ) : (
                  <div className="flex h-9 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-center text-[11.5px] text-muted-foreground">
                    Workspace owners &amp; admins manage upgrades
                  </div>
                )
              ) : hasStripeCustomer && data.canManageBilling ? (
                <Button
                  type="button"
                  variant="default"
                  disabled={portalMutation.isPending || !data.stripeConfigured}
                  onClick={() => portalMutation.mutate()}
                  className="h-9 w-full justify-center rounded-lg text-[12.5px]"
                >
                  <CreditCard className="h-4 w-4" trigger="parent" aria-hidden="true" />
                  <span>
                    {portalMutation.isPending
                      ? "Opening Stripe…"
                      : "Manage subscription"}
                  </span>
                  <ExternalLink
                    className="h-3 w-3 opacity-70"
                    aria-hidden="true"
                  />
                </Button>
              ) : (
                <div className="flex h-9 w-full items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-[12px] font-semibold text-primary-text select-none">
                  Current active plan
                </div>
              )}
            </div>

            <div className="border-t border-primary-border/40 pt-4">
              <div className="mb-2.5 text-[10.5px] font-semibold tracking-wider text-primary-text uppercase">
                Everything in Free, plus
              </div>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {BLOOM_HIGHLIGHTS.map((item) => (
                  <li
                    key={item.title}
                    className="flex items-start gap-2.5 text-[12px] leading-snug"
                  >
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-text"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                    <span className="text-secondary">
                      <strong className="font-medium text-foreground">
                        {item.title}
                      </strong>{" "}
                      <span className="text-muted-foreground">
                        · {item.detail}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Detailed Feature Comparison Matrix */}
        <SettingsCardSection
          title="Compare plans"
          action={
            <span className="text-[11.5px] text-muted-foreground">
              Side-by-side limits &amp; study tools
            </span>
          }
          cardClassName="p-0"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[11px] font-semibold text-muted-foreground">
                  <th className="py-2.5 pr-3 pl-4 font-medium">Feature</th>
                  <th className="w-[96px] px-3 py-2.5 text-center font-semibold text-secondary sm:w-[120px]">
                    Free
                  </th>
                  <th className="w-[104px] bg-primary-soft/45 px-3 py-2.5 text-center font-semibold text-primary-text sm:w-[130px]">
                    Bloom
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[12px]">
                {PLAN_COMPARISON.map((section) => (
                  <Fragment key={section.category}>
                    <tr className="bg-surface-sub/60">
                      <td
                        colSpan={3}
                        className="px-4 py-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase"
                      >
                        {section.category}
                      </td>
                    </tr>
                    {section.rows.map((row) => (
                      <tr
                        key={row.label}
                        className="transition-colors hover:bg-surface-hover/40"
                      >
                        <td className="py-2 pr-3 pl-4 text-secondary">
                          {row.label}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <ComparisonCell value={row.free} />
                        </td>
                        <td className="bg-primary-soft/20 px-3 py-2 text-center">
                          <ComparisonCell value={row.bloom} highlight />
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </SettingsCardSection>

        {/* Trust & Legal Footer */}
        <div className="flex flex-col items-center gap-2 text-center text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <ShieldCheck
              className="h-3.5 w-3.5 text-primary-text"
              aria-hidden="true"
            />
            <span>
              Secured by Stripe · 14-day refund guarantee · Switch or cancel
              anytime · Instant workspace activation
            </span>
          </div>
          <nav
            aria-label="Billing legal links"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]"
          >
            <a
              href="https://mybonsai.space/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Terms of Service
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://mybonsai.space/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://mybonsai.space/refunds"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Refund Policy
            </a>
          </nav>
        </div>
      </div>
      </div>
    </div>
  );
}
