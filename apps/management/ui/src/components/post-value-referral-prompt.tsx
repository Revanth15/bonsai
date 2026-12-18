import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { documentKeys, updateAccountSettings } from "@/lib/api";
import {
  FIRST_VALUE_EVENT,
  readFirstValueAchieved,
  writeFirstValueAchieved,
} from "@/lib/first-value";
import { REFERRAL_OPTIONS, type ReferralSourceId } from "@/lib/referral-options";
import { cn } from "@/lib/utils";

interface PostValueReferralPromptProps {
  session: SessionResponse | null;
}

function PromptBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 360 240"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full text-foreground"
    >
      <g stroke="currentColor" strokeOpacity="0.055" strokeWidth="1">
        <line x1="0" y1="22" x2="360" y2="22" />
        <line x1="0" y1="126" x2="360" y2="126" />
        <line x1="264" y1="0" x2="264" y2="240" />
      </g>
      <g stroke="currentColor" strokeOpacity="0.065" strokeWidth="1">
        <path d="M 42 240 C 86 164, 140 70, 200 0" />
        <path d="M -14 156 C 92 104, 218 100, 366 134" />
      </g>
      <g fill="currentColor" fillOpacity="0.1">
        <circle cx="264" cy="126" r="3.5" />
      </g>
    </svg>
  );
}

/**
 * Lightweight, non-blocking referral question shown strictly *after* a newly
 * onboarded user achieves first study value (e.g. completing their first quiz
 * attempt or reviewing a flashcard). Matches CornerNoticeCard tokens &
 * concentric corner radii (`rounded-3xl` outer + `p-4` -> `rounded-lg` inner).
 */
export function PostValueReferralPrompt({
  session,
}: PostValueReferralPromptProps) {
  const qc = useQueryClient();
  const userId = session?.user?.id ?? null;
  const onboardingDone =
    typeof session?.settings?.onboardingCompletedAt === "string" &&
    session.settings.onboardingCompletedAt.length > 0;
  const referralUnanswered = session?.settings?.referralSource === undefined;

  const [firstValueAchieved, setFirstValueAchieved] = useState(() =>
    readFirstValueAchieved(userId),
  );
  const [selectedId, setSelectedId] = useState<ReferralSourceId | null>(null);
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setFirstValueAchieved(readFirstValueAchieved(userId));
    setSelectedId(null);
    setHidden(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const handleFirstValue = () => {
      writeFirstValueAchieved(userId);
      setFirstValueAchieved(true);
    };
    window.addEventListener(FIRST_VALUE_EVENT, handleFirstValue);
    return () => {
      window.removeEventListener(FIRST_VALUE_EVENT, handleFirstValue);
    };
  }, [userId]);

  const visible =
    Boolean(session?.authenticated) &&
    onboardingDone &&
    referralUnanswered &&
    firstValueAchieved &&
    !hidden;

  if (!visible) return null;

  const patchReferral = async (source: ReferralSourceId | null) => {
    if (saving) return;
    setSaving(true);
    setSelectedId(source);
    try {
      const updated = await updateAccountSettings({ referralSource: source });
      qc.setQueryData<SessionResponse | undefined>(
        documentKeys.session(),
        (prev) =>
          prev
            ? {
                ...prev,
                settings: updated.settings,
              }
            : prev,
      );
      setHidden(true);
      if (source) {
        toast.success("Thanks for sharing!");
      }
    } catch {
      if (source === null) {
        setHidden(true);
      } else {
        setSelectedId(null);
        toast.error("Could not save your response. Try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pointer-events-none fixed right-4 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4rem))] z-30 w-[calc(100vw-2rem)] max-w-[368px] sm:right-5 sm:bottom-[max(1.25rem,env(safe-area-inset-bottom))]">
      <aside
        role="region"
        aria-label="How did you hear about Bonsai?"
        data-testid="post-value-referral-prompt"
        className="corner-notice-enter pointer-events-auto relative overflow-hidden rounded-3xl border border-border bg-surface p-4 text-foreground shadow-[var(--peek-shadow)]"
      >
        <PromptBackdrop />

        <div className="relative z-10 flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center rounded-full border border-primary-border bg-primary-soft px-2.5 py-0.5 text-[10px] font-medium tracking-[0.08em] text-primary-text uppercase">
              Quick question
            </span>

            <button
              type="button"
              data-testid="post-value-referral-dismiss"
              aria-label="Dismiss referral question"
              disabled={saving}
              onClick={() => void patchReferral(null)}
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3">
            <h3 className="m-0 text-[15px] leading-[1.35] font-semibold tracking-[-0.015em] text-balance text-foreground">
              How did you hear about Bonsai?
            </h3>
            <p className="mt-1 mb-0 text-[12.5px] leading-[1.5] text-secondary">
              One tap helps us learn where students discover Bonsai.
            </p>
          </div>

          {/* Outer card rounded-3xl (24px) - p-4 (16px) = inner rounded-lg (8px) */}
          <div
            role="radiogroup"
            aria-label="Referral source"
            className="mt-3.5 flex flex-wrap gap-1.5 rounded-lg border border-border bg-surface-sub p-2"
          >
            {REFERRAL_OPTIONS.map((opt) => {
              const isSelected = selectedId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={saving}
                  onClick={() => void patchReferral(opt.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors disabled:opacity-50",
                    isSelected
                      ? "border-primary-border bg-primary-soft text-primary-text"
                      : "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover",
                  )}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
