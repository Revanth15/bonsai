import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Sparkles } from "kubai-icons-react";
import { Download, Lock, RotateCcw, X } from "kubai-icons-react/line";
import { toast } from "sonner";
import type {
  DocumentMetadata,
  WorkspaceEntitlementsSummary,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  documentKeys,
  listDocumentVersions,
  restoreDocumentVersion,
} from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/utils";

interface VersionHistoryDialogProps {
  open: boolean;
  document?: DocumentMetadata;
  entitlements?: WorkspaceEntitlementsSummary;
  onOpenChange: (open: boolean) => void;
  onRestored: (doc: DocumentMetadata) => void;
  onOpenUpgrade: () => void;
}

export function VersionHistoryDialog({
  open,
  document: doc,
  entitlements,
  onOpenChange,
  onRestored,
  onOpenUpgrade,
}: VersionHistoryDialogProps) {
  const queryClient = useQueryClient();
  const canRestore = Boolean(entitlements?.canRestoreVersions);
  const maxHistory = entitlements?.maxVersionHistory ?? 5;

  const versionsQuery = useQuery({
    queryKey: documentKeys.versions(doc?.id ?? ""),
    queryFn: ({ signal }) => listDocumentVersions(doc!.id, signal),
    enabled: open && Boolean(doc),
  });

  const restoreMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      restoreDocumentVersion({
        id: doc!.id,
        targetVersion,
        expectedVersion: doc!.version,
      }),
    onSuccess: async (restored, targetVersion) => {
      queryClient.setQueryData(documentKeys.detail(restored.id), restored);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({
          queryKey: documentKeys.versions(restored.id),
        }),
        queryClient.invalidateQueries({
          queryKey: documentKeys.quiz(restored.id),
        }),
      ]);
      onRestored(restored);
      toast.success(`Restored v${targetVersion} as v${restored.version}.`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to restore version.",
      );
    },
  });

  const versions = versionsQuery.data?.versions ?? [];

  return (
    <Dialog
      id="version-history-dialog"
      open={open}
      onOpenChange={onOpenChange}
      className="max-w-[540px]! p-0! overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 shrink-0 text-primary-text"
              aria-hidden="true"
            />
            <h2 className="m-0 truncate text-[15px] font-semibold text-foreground">
              Version history
            </h2>
          </div>
          {doc ? (
            <p className="mt-0.5 mb-0 truncate text-[11.5px] text-muted-foreground">
              {doc.title} · Showing up to {maxHistory} versions
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close version history"
          onClick={() => onOpenChange(false)}
        >
          <X className="h-4 w-4" trigger="parent" aria-hidden="true" />
        </Button>
      </div>

      <div className="max-h-[65vh] overflow-y-auto px-5 py-4">
        {!canRestore ? (
          <div
            data-testid="version-restore-upgrade-banner"
            className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-primary-border bg-primary-soft px-3.5 py-2.5"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-primary-text">
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Restore &amp; 30-version history on Bloom</span>
              </div>
              <p className="mt-0.5 mb-0 text-[11.5px] text-secondary">
                Free plans can view &amp; download the last 5 versions. Upgrade
                to restore any previous snapshot in one click.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                onOpenChange(false);
                onOpenUpgrade();
              }}
              className="shrink-0"
            >
              Upgrade
            </Button>
          </div>
        ) : null}

        {versionsQuery.isLoading ? (
          <p className="py-8 text-center text-[12.5px] text-muted-foreground">
            Loading versions…
          </p>
        ) : versions.length === 0 ? (
          <p className="py-8 text-center text-[12.5px] text-muted-foreground">
            No version snapshots found yet.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {versions.map((item, idx) => {
              const isCurrent = idx === 0;
              return (
                <div
                  key={item.id}
                  data-testid={`version-row-v${item.version}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                        v{item.version}
                      </span>
                      {isCurrent ? (
                        <span className="rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-text">
                          Current
                        </span>
                      ) : null}
                      <span className="truncate text-[12.5px] font-medium text-foreground">
                        {item.changeSummary || `Version ${item.version}`}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {formatBytes(item.sizeBytes)} ·{" "}
                      {formatDateTime(item.createdAt)}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {doc ? (
                      <a
                        href={`/v1/documents/${doc.id}/versions/${item.version}/content`}
                        title={`Download v${item.version}`}
                        aria-label={`Download v${item.version}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface text-secondary no-underline transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground"
                      >
                        <Download className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                      </a>
                    ) : null}
                    {!isCurrent ? (
                      canRestore ? (
                        <Button
                          type="button"
                          variant="default"
                          data-testid={`restore-version-v${item.version}`}
                          disabled={restoreMutation.isPending}
                          onClick={() => restoreMutation.mutate(item.version)}
                          className="h-7 px-2.5 text-[11.5px]"
                        >
                          <RotateCcw
                            className="h-3 w-3"
                            trigger="parent"
                            aria-hidden="true"
                          />
                          <span>Restore</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          data-testid={`restore-locked-v${item.version}`}
                          onClick={() => {
                            onOpenChange(false);
                            onOpenUpgrade();
                          }}
                          className="h-7 px-2 text-[11px] text-muted-foreground"
                          title="Upgrade to Bloom to restore versions"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>Bloom</span>
                        </Button>
                      )
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Dialog>
  );
}
