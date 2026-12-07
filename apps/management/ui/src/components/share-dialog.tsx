import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Globe, KeyRound, Lock } from "kubai-icons-react";
import { Clock, Copy, Sparkles, Trash, X } from "kubai-icons-react/line";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  WorkspaceEntitlementsSummary,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { documentKeys, updateDocumentDetails } from "@/lib/api";
import { applyDocumentPatchToCache } from "@/lib/optimistic-cache";
import { formatDateTime } from "@/lib/utils";

interface ShareDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  entitlements?: WorkspaceEntitlementsSummary;
  shareUrl: string;
  onOpenChange: (open: boolean) => void;
  onUpdated: (doc: DocumentMetadata) => void;
  onOpenUpgrade: () => void;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ShareDialogForm({
  doc,
  entitlements,
  shareUrl,
  onClose,
  onUpdated,
  onOpenUpgrade,
}: {
  doc: DocumentMetadata;
  entitlements?: WorkspaceEntitlementsSummary;
  shareUrl: string;
  onClose: () => void;
  onUpdated: (doc: DocumentMetadata) => void;
  onOpenUpgrade: () => void;
}) {
  const queryClient = useQueryClient();
  const canUsePasscodeLinks = Boolean(entitlements?.canUsePasscodeLinks);
  const [isUnlisted, setIsUnlisted] = useState(doc.visibility === "unlisted");
  const [passcodeDraft, setPasscodeDraft] = useState("");
  const [clearPasscode, setClearPasscode] = useState(false);
  const [expiresLocal, setExpiresLocal] = useState(() =>
    toDatetimeLocalValue(doc.expiresAt),
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: Parameters<typeof updateDocumentDetails>[0] = {
        id: doc.id,
        version: doc.version,
        visibility: isUnlisted ? "unlisted" : "private",
      };
      if (clearPasscode) {
        payload.passcode = null;
      } else if (passcodeDraft.trim().length > 0) {
        payload.passcode = passcodeDraft.trim();
      }
      const nextIso = expiresLocal
        ? new Date(expiresLocal).toISOString()
        : null;
      if (nextIso !== doc.expiresAt) {
        payload.expiresAt = nextIso;
      }
      return updateDocumentDetails(payload);
    },
    onSuccess: (updated) => {
      applyDocumentPatchToCache(queryClient, updated.id, updated, updated);
      void queryClient.invalidateQueries({ queryKey: documentKeys.lists() });
      onUpdated(updated);
      toast.success("Share settings updated.");
      onClose();
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to save share settings.",
      );
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate();
  };

  const applyExpiryPreset = (hours: number) => {
    const target = new Date(Date.now() + hours * 3600 * 1000);
    setExpiresLocal(toDatetimeLocalValue(target.toISOString()));
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Share link copied.");
    } catch {
      toast.error("Unable to copy link.");
    }
  };

  return (
    <form id="share-settings-form" onSubmit={handleSubmit}>
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="m-0 text-[15px] font-semibold text-foreground">
            Share &amp; access
          </h2>
          <p className="mt-0.5 mb-0 truncate text-[11.5px] text-muted-foreground">
            {doc.title}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close share settings"
          onClick={onClose}
        >
          <X className="h-4 w-4" trigger="parent" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        {/* Visibility selector */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="share-visibility-private"
            onClick={() => setIsUnlisted(false)}
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
              !isUnlisted
                ? "border-primary-border bg-primary-soft"
                : "border-border bg-background hover:bg-surface-hover"
            }`}
          >
            <Lock
              className="mt-0.5 h-4 w-4 shrink-0 text-primary-text"
              trigger="parent"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-foreground">
                Private
              </div>
              <div className="mt-0.5 text-[11px] text-secondary">
                Only workspace members can access.
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="share-visibility-unlisted"
            onClick={() => setIsUnlisted(true)}
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
              isUnlisted
                ? "border-primary-border bg-primary-soft"
                : "border-border bg-background hover:bg-surface-hover"
            }`}
          >
            <Globe
              className="mt-0.5 h-4 w-4 shrink-0 text-primary-text"
              trigger="parent"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-foreground">
                Unlisted link
              </div>
              <div className="mt-0.5 text-[11px] text-secondary">
                Anyone with the link can view or clone.
              </div>
            </div>
          </button>
        </div>

        {/* Share URL preview */}
        {isUnlisted ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-foreground">
                {shareUrl}
              </code>
              <Button
                type="button"
                variant="default"
                onClick={() => void handleCopyLink()}
                className="h-7 shrink-0 px-2.5 text-[11.5px]"
              >
                <Copy className="h-3 w-3" trigger="parent" aria-hidden="true" />
                <span>Copy</span>
              </Button>
            </div>
            {doc.kind === "html" && doc.viewUrl && doc.viewUrl !== shareUrl ? (
              <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                <span className="truncate">
                  Direct page URL: <span className="font-mono">{doc.viewUrl}</span>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(doc.viewUrl);
                      toast.success("Direct page URL copied.");
                    } catch {
                      toast.error("Unable to copy link.");
                    }
                  }}
                  className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[11px] font-medium text-secondary hover:text-foreground hover:underline"
                >
                  Copy direct
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Passcode & Expiration (Bloom) */}
        <div className="rounded-lg border border-border bg-surface p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
              <span>Passcode &amp; link expiration</span>
            </div>
            {!canUsePasscodeLinks ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-text">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Bloom
              </span>
            ) : null}
          </div>

          {!canUsePasscodeLinks ? (
            <div
              data-testid="share-passcode-upgrade-gate"
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3"
            >
              <p className="m-0 text-[11.5px] leading-[1.5] text-secondary">
                Protect shared HTML pages &amp; quizzes with a passcode or
                automatic expiry date on the Bloom plan.
              </p>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  onClose();
                  onOpenUpgrade();
                }}
                className="shrink-0"
              >
                Upgrade
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <label
                    htmlFor="share-passcode-input"
                    className="font-medium text-secondary"
                  >
                    Passcode (4–64 chars)
                  </label>
                  {doc.hasPasscode && !clearPasscode ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary-text">
                      Passcode active
                      <button
                        type="button"
                        data-testid="clear-passcode-btn"
                        onClick={() => {
                          setClearPasscode(true);
                          setPasscodeDraft("");
                        }}
                        className="inline-flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-[11px] text-destructive hover:underline"
                      >
                        <Trash className="h-3 w-3" trigger="parent" aria-hidden="true" />
                        Remove
                      </button>
                    </span>
                  ) : clearPasscode ? (
                    <span className="text-[11px] text-destructive">
                      Will be removed on save
                    </span>
                  ) : null}
                </div>
                <Input
                  id="share-passcode-input"
                  type="password"
                  placeholder={
                    doc.hasPasscode && !clearPasscode
                      ? "Enter new passcode to rotate…"
                      : "Optional passcode…"
                  }
                  value={passcodeDraft}
                  onChange={(e) => {
                    setPasscodeDraft(e.target.value);
                    if (clearPasscode) setClearPasscode(false);
                  }}
                  minLength={4}
                  maxLength={64}
                  disabled={saveMutation.isPending}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11.5px]">
                  <label
                    htmlFor="share-expires-input"
                    className="inline-flex items-center gap-1 font-medium text-secondary"
                  >
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span>Link expiration</span>
                  </label>
                  {expiresLocal ? (
                    <button
                      type="button"
                      onClick={() => setExpiresLocal("")}
                      className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-muted-foreground hover:text-destructive"
                    >
                      Clear expiry
                    </button>
                  ) : null}
                </div>
                <Input
                  id="share-expires-input"
                  type="datetime-local"
                  value={expiresLocal}
                  onChange={(e) => setExpiresLocal(e.target.value)}
                  disabled={saveMutation.isPending}
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[
                    { label: "+24h", hours: 24 },
                    { label: "+7 days", hours: 24 * 7 },
                    { label: "+30 days", hours: 24 * 30 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyExpiryPreset(preset.hours)}
                      className="cursor-pointer rounded border border-border bg-background px-2 py-0.5 text-[10.5px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {doc.expiresAt ? (
                  <p className="mt-1 mb-0 text-[10.5px] text-muted-foreground">
                    Current expiry: {formatDateTime(doc.expiresAt)}
                  </p>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
        <Button type="button" onClick={onClose} disabled={saveMutation.isPending}>
          Cancel
        </Button>
        <Button
          id="save-share-settings"
          type="submit"
          variant="primary"
          disabled={saveMutation.isPending}
        >
          {saveMutation.isPending ? "Saving…" : "Save access"}
        </Button>
      </div>
    </form>
  );
}

export function ShareDialog({
  open,
  document: doc,
  entitlements,
  shareUrl,
  onOpenChange,
  onUpdated,
  onOpenUpgrade,
}: ShareDialogProps) {
  return (
    <Dialog
      id="share-settings-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="max-w-[480px]! p-0! overflow-hidden"
    >
      {open && doc ? (
        <ShareDialogForm
          key={`${doc.id}-${doc.version}`}
          doc={doc}
          entitlements={entitlements}
          shareUrl={shareUrl}
          onClose={() => onOpenChange(false)}
          onUpdated={onUpdated}
          onOpenUpgrade={onOpenUpgrade}
        />
      ) : null}
    </Dialog>
  );
}
