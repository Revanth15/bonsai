import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  KeyRound,
  Link2,
  Plug,
  Plus,
  Trash2,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  STATE_TOKEN,
  UUID,
  type CreatedApiKey,
  type SessionResponse,
  type WorkspaceMembershipSummary,
} from "../../../../../packages/contracts/src/index";
import { BillingTabPanel } from "@/components/billing-tab";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  claimLegacyState,
  createApiKey,
  createOrganizationWorkspace,
  documentKeys,
  listApiKeys,
  listConnectedOAuthTokens,
  revokeApiKey,
  revokeConnectedOAuthToken,
} from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/utils";

export type AccountDialogTab =
  "profile" | "billing" | "workspace" | "api-keys" | "integrations";

function getInitials(
  name: string | undefined,
  email: string | undefined,
): string {
  const source = (name || email || "").trim();
  if (!source) return "";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

interface AccountSettingsDialogProps {
  open: boolean;
  initialTab?: AccountDialogTab;
  session: SessionResponse;
  selectedDocumentId?: string;
  onOpenChange: (open: boolean) => void;
  onSwitchWorkspace: (workspace: WorkspaceMembershipSummary) => void;
}

function parseLegacyLinkOrToken(
  rawInput: string,
  fallbackDocumentId?: string,
): { documentId: string; token: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (STATE_TOKEN.test(trimmed)) {
    if (!fallbackDocumentId || !UUID.test(fallbackDocumentId)) return null;
    return { documentId: fallbackDocumentId, token: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const pathId = parsed.pathname.match(/^\/d\/([^/]+)$/)?.[1];
    const hostId = parsed.hostname.split(".")[0];
    const documentId =
      pathId && UUID.test(pathId)
        ? pathId
        : hostId && UUID.test(hostId)
          ? hostId
          : fallbackDocumentId;
    const rawHash = parsed.hash.startsWith("#")
      ? parsed.hash.slice(1)
      : parsed.hash;
    const token = new URLSearchParams(rawHash).get("s");
    if (
      documentId &&
      UUID.test(documentId) &&
      token &&
      STATE_TOKEN.test(token)
    ) {
      return { documentId, token };
    }
  } catch {
    // Not a full URL; check for bare #s=... fragment.
    const match = /#?s=([A-Za-z0-9_-]{32,128})/.exec(trimmed);
    if (match && fallbackDocumentId && UUID.test(fallbackDocumentId)) {
      return { documentId: fallbackDocumentId, token: match[1] };
    }
  }
  return null;
}

export function AccountSettingsDialog({
  open,
  initialTab = "workspace",
  session,
  selectedDocumentId,
  onOpenChange,
  onSwitchWorkspace,
}: AccountSettingsDialogProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AccountDialogTab>(initialTab);
  const [newKeyName, setNewKeyName] = useState("");

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  const [revealedKey, setRevealedKey] = useState<CreatedApiKey | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedUserId, setCopiedUserId] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [claimInput, setClaimInput] = useState("");
  const [claimOverwrite, setClaimOverwrite] = useState(false);

  const apiKeysQuery = useQuery({
    queryKey: documentKeys.apiKeys(),
    queryFn: ({ signal }) => listApiKeys(signal),
    enabled: open && tab === "api-keys",
  });

  const oauthTokensQuery = useQuery({
    queryKey: documentKeys.oauthTokens(),
    queryFn: ({ signal }) => listConnectedOAuthTokens(signal),
    enabled: open && tab === "integrations",
  });

  const revokeOAuthMutation = useMutation({
    mutationFn: (tokenId: string) => revokeConnectedOAuthToken(tokenId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: documentKeys.oauthTokens(),
      });
      toast.success("Connected MCP app revoked.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to revoke MCP app.",
      );
    },
  });

  const createKeyMutation = useMutation({
    mutationFn: (name: string) => createApiKey({ name }),
    onSuccess: async (created) => {
      setNewKeyName("");
      setRevealedKey(created);
      setCopiedKey(false);
      await queryClient.invalidateQueries({ queryKey: documentKeys.apiKeys() });
      toast.success("API key created.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to create API key.",
      );
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (keyId: string) => revokeApiKey(keyId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: documentKeys.apiKeys() });
      toast.success("API key revoked.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to revoke API key.",
      );
    },
  });

  const createWorkspaceMutation = useMutation({
    mutationFn: (name: string) => createOrganizationWorkspace({ name }),
    onSuccess: async (workspace) => {
      setOrgName("");
      await queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      onSwitchWorkspace(workspace);
      toast.success(`Workspace "${workspace.name}" created.`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to create workspace.",
      );
    },
  });

  const claimMutation = useMutation({
    mutationFn: (input: {
      documentId: string;
      token: string;
      overwrite: boolean;
    }) => claimLegacyState(input),
    onSuccess: async (_, vars) => {
      setClaimInput("");
      setClaimOverwrite(false);
      await queryClient.invalidateQueries({
        queryKey: documentKeys.states(vars.documentId),
      });
      toast.success("Legacy cloud state claimed into your account.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to claim cloud state.",
      );
    },
  });

  const handleCreateKey = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) return;
    createKeyMutation.mutate(trimmed);
  };

  const handleCreateWorkspace = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = orgName.trim();
    if (!trimmed) return;
    createWorkspaceMutation.mutate(trimmed);
  };

  const handleClaim = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseLegacyLinkOrToken(claimInput, selectedDocumentId);
    if (!parsed) {
      toast.error(
        "Paste a full viewing link with #s=... (or a token while the document is open).",
      );
      return;
    }
    claimMutation.mutate({
      documentId: parsed.documentId,
      token: parsed.token,
      overwrite: claimOverwrite,
    });
  };

  const handleCopyRevealedKey = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey.key);
      setCopiedKey(true);
      toast.success("API key copied to clipboard.");
    } catch {
      toast.error("Unable to copy API key.");
    }
  };

  const handleCopyUserId = async () => {
    if (!session.user?.id) return;
    try {
      await navigator.clipboard.writeText(session.user.id);
      setCopiedUserId(true);
      toast.success("Account ID copied.");
      setTimeout(() => setCopiedUserId(false), 1800);
    } catch {
      toast.error("Unable to copy account ID.");
    }
  };

  const activeWs = session.activeWorkspace;

  return (
    <Dialog
      id="account-settings-dialog"
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setRevealedKey(null);
          setCopiedKey(false);
        }
        onOpenChange(next);
      }}
      className={
        tab === "billing"
          ? "max-w-[680px]! p-0! overflow-hidden"
          : "max-w-[580px]! p-0! overflow-hidden"
      }
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-foreground">
            Settings
          </h2>
          <p className="mt-0.5 mb-0 text-[11.5px] text-muted-foreground">
            {session.user?.email}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close dialog"
          onClick={() => onOpenChange(false)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div
        role="tablist"
        aria-label="Account sections"
        className="flex flex-wrap gap-1 border-b border-border bg-surface px-5 py-2"
      >
        {(
          [
            { id: "profile", label: "Profile", icon: User },
            { id: "billing", label: "Billing", icon: CreditCard },
            { id: "workspace", label: "Workspaces", icon: Building2 },
            { id: "api-keys", label: "API keys", icon: KeyRound },
            { id: "integrations", label: "MCP & CLI", icon: Plug },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                active
                  ? "bg-surface-active text-foreground"
                  : "bg-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="library-scroll max-h-[68vh] overflow-y-auto px-5 py-4">
        {tab === "billing" ? <BillingTabPanel open={open} compact /> : null}

        {tab === "profile" ? (
          <div className="flex flex-col gap-5 py-1">
            <div className="flex items-center gap-3.5 px-1">
              {session.user?.image ? (
                <img
                  src={session.user.image}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-13 w-13 shrink-0 rounded-2xl border border-border object-cover"
                />
              ) : (
                <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-[15px] font-semibold tracking-tight text-primary-text">
                  {getInitials(session.user?.name, session.user?.email) || (
                    <User className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15.5px] leading-snug font-semibold tracking-tight text-foreground">
                  {session.user?.name || session.user?.email || "Account"}
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
                  {session.user?.email || "—"}
                </div>
              </div>
            </div>

            <dl className="m-0 divide-y divide-border/75 overflow-hidden rounded-xl border border-border bg-background/70 text-[12.5px]">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="shrink-0 text-muted-foreground">Name</dt>
                <dd className="m-0 truncate text-right font-medium text-foreground">
                  {session.user?.name || "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="shrink-0 text-muted-foreground">Email</dt>
                <dd className="m-0 flex min-w-0 items-center justify-end gap-2 font-medium text-foreground">
                  <span className="truncate">
                    {session.user?.email || "—"}
                  </span>
                  {session.user?.emailVerified ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-1.5 py-0.5 text-[10px] leading-none font-medium text-primary-text">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                      Verified
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="shrink-0 text-muted-foreground">Workspace</dt>
                <dd className="m-0 truncate text-right font-medium text-foreground">
                  {activeWs?.name ?? "Personal Library"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="shrink-0 text-muted-foreground">Plan</dt>
                <dd className="m-0 text-right font-medium text-foreground capitalize">
                  {activeWs?.planTier ?? "free"}
                </dd>
              </div>
              {session.user?.id ? (
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Account ID</dt>
                  <dd className="m-0 flex min-w-0 items-center justify-end gap-1.5">
                    <code className="truncate font-mono text-[11.5px] text-secondary">
                      {session.user.id}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Copy account ID"
                      title="Copy account ID"
                      onClick={() => void handleCopyUserId()}
                      className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      {copiedUserId ? (
                        <Check
                          className="h-3 w-3 text-primary-text"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                    </Button>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}

        {tab === "workspace" ? (
          <div className="flex flex-col gap-4">
            <div>
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Your workspaces
              </div>
              <div className="flex flex-col gap-1.5">
                {session.workspaces.map((ws) => {
                  const isActive = ws.id === activeWs?.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => {
                        onSwitchWorkspace(ws);
                        onOpenChange(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? "border-primary-border bg-primary-soft"
                          : "border-border bg-background hover:bg-surface-hover"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {ws.name}
                          </span>
                          <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground capitalize">
                            {ws.planTier}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {ws.type === "personal" ? "Personal" : "Organization"}{" "}
                          · {ws.role} · {formatBytes(ws.storageUsedBytes)} used
                        </div>
                      </div>
                      {isActive ? (
                        <Check
                          className="h-4 w-4 shrink-0 text-primary-text"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Create organization workspace
              </div>
              <form
                onSubmit={handleCreateWorkspace}
                className="flex items-center gap-2"
              >
                <Input
                  id="new-workspace-name"
                  type="text"
                  placeholder="e.g. Physics Study Group"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  disabled={createWorkspaceMutation.isPending}
                />
                <Button
                  type="submit"
                  variant="default"
                  disabled={
                    createWorkspaceMutation.isPending || !orgName.trim()
                  }
                  className="shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Create</span>
                </Button>
              </form>
            </div>

            <details
              id="legacy-claim-section"
              className="group border-t border-border pt-3.5"
            >
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90"
                  aria-hidden="true"
                />
                <span>Advanced</span>
              </summary>
              <form
                onSubmit={handleClaim}
                className="mt-3 flex flex-col gap-3 rounded-lg border border-border bg-background p-3.5"
              >
                <div>
                  <div className="text-[12px] font-semibold text-foreground">
                    Claim legacy #s= link
                  </div>
                  <p className="mt-1 mb-0 text-[11.5px] leading-[1.5] text-secondary">
                    Paste a legacy sync link (containing{" "}
                    <code className="font-mono text-[11px]">#s=...</code>) to
                    transfer its saved progress into your signed-in account and
                    revoke the anonymous share token.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="claim-link-input"
                    className="mb-1 block text-[12px] font-medium text-secondary"
                  >
                    Legacy sync URL or token
                  </label>
                  <Input
                    id="claim-link-input"
                    type="text"
                    placeholder="https://111416.xyz/d/...#s=..."
                    value={claimInput}
                    onChange={(e) => setClaimInput(e.target.value)}
                    disabled={claimMutation.isPending}
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-secondary">
                  <input
                    type="checkbox"
                    checked={claimOverwrite}
                    onChange={(e) => setClaimOverwrite(e.target.checked)}
                    disabled={claimMutation.isPending}
                  />
                  <span>
                    Overwrite existing account state if one already exists
                  </span>
                </label>
                <div className="flex justify-end pt-1">
                  <Button
                    id="claim-link-submit"
                    type="submit"
                    variant="primary"
                    disabled={claimMutation.isPending || !claimInput.trim()}
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {claimMutation.isPending
                        ? "Claiming…"
                        : "Claim into account"}
                    </span>
                  </Button>
                </div>
              </form>
            </details>
          </div>
        ) : null}

        {tab === "api-keys" ? (
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[12px] leading-[1.5] text-secondary">
              Use API keys with the CLI or agent skills via{" "}
              <code className="font-mono text-[11px]">
                Authorization: Bearer hd_live_...
              </code>
              . Keys are scoped to{" "}
              <strong className="text-foreground">
                {activeWs?.name ?? "your workspace"}
              </strong>
              .
            </p>

            <form
              onSubmit={handleCreateKey}
              className="flex items-center gap-2"
            >
              <Input
                id="new-api-key-name"
                type="text"
                placeholder="Key name (e.g. Laptop CLI)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                disabled={createKeyMutation.isPending}
              />
              <Button
                id="create-api-key-submit"
                type="submit"
                variant="primary"
                disabled={createKeyMutation.isPending || !newKeyName.trim()}
                className="shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Create key</span>
              </Button>
            </form>

            {revealedKey ? (
              <div
                id="revealed-api-key"
                className="rounded-lg border border-primary-border bg-primary-soft p-3"
              >
                <div className="mb-1.5 text-[11.5px] font-semibold text-primary-text">
                  Copy your new API key now — it won&apos;t be shown again.
                </div>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 overflow-x-auto rounded border border-border bg-background px-2.5 py-1.5 font-mono text-[11.5px] text-foreground">
                    {revealedKey.key}
                  </code>
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => void handleCopyRevealedKey()}
                    className="shrink-0"
                  >
                    {copiedKey ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              {apiKeysQuery.isLoading ? (
                <p className="py-4 text-center text-[12px] text-muted-foreground">
                  Loading API keys…
                </p>
              ) : (apiKeysQuery.data?.apiKeys.length ?? 0) === 0 ? (
                <p className="py-4 text-center text-[12px] text-muted-foreground">
                  No API keys yet.
                </p>
              ) : (
                apiKeysQuery.data!.apiKeys.map((key) => {
                  const isRevoked = Boolean(key.revokedAt);
                  return (
                    <div
                      key={key.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[12.5px] font-medium text-foreground">
                            {key.name}
                          </span>
                          <code className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                            {key.keyPrefix}…
                          </code>
                          {isRevoked ? (
                            <span className="rounded-full border border-destructive-border bg-destructive-bg px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                              Revoked
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          Created {formatDate(key.createdAt)}
                          {key.lastUsedAt
                            ? ` · Last used ${formatDate(key.lastUsedAt)}`
                            : " · Never used"}
                        </div>
                      </div>
                      {!isRevoked ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Revoke ${key.name}`}
                          title="Revoke API key"
                          disabled={revokeKeyMutation.isPending}
                          onClick={() => revokeKeyMutation.mutate(key.id)}
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        {tab === "integrations" ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-border bg-background p-3.5">
              <div className="mb-1 text-[12px] font-semibold text-foreground">
                Remote MCP Server (OAuth 2.1)
              </div>
              <p className="mt-0 mb-2.5 text-[11.5px] leading-[1.5] text-secondary">
                Connect Claude.ai, ChatGPT, or Claude Desktop using this
                Streamable HTTP MCP URL. Clients automatically discover OAuth
                2.1 PKCE endpoints.
              </p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto rounded border border-border bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-foreground">
                  {window.location.origin}/mcp
                </code>
                <Button
                  type="button"
                  variant="default"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        `${window.location.origin}/mcp`,
                      );
                      toast.success("MCP server URL copied.");
                    } catch {
                      toast.error("Unable to copy MCP URL.");
                    }
                  }}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </Button>
              </div>
            </div>

            <div>
              <div className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Connected OAuth 2.1 Clients
              </div>
              {oauthTokensQuery.isLoading ? (
                <p className="py-3 text-center text-[12px] text-muted-foreground">
                  Loading connected apps…
                </p>
              ) : (oauthTokensQuery.data?.tokens.length ?? 0) === 0 ? (
                <p className="rounded-lg border border-border bg-background py-4 text-center text-[12px] text-muted-foreground">
                  No active OAuth 2.1 MCP connections yet.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {oauthTokensQuery.data!.tokens.map((tok) => (
                    <div
                      key={tok.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-medium text-foreground">
                          {tok.clientName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          Scopes: {tok.scopes.join(", ")} · Connected{" "}
                          {formatDate(tok.createdAt)}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Revoke ${tok.clientName}`}
                        title="Revoke OAuth connection"
                        disabled={revokeOAuthMutation.isPending}
                        onClick={() => revokeOAuthMutation.mutate(tok.id)}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-background p-3.5">
              <div className="mb-1 text-[12px] font-semibold text-foreground">
                Public CLI &amp; Agent Skill
              </div>
              <p className="mt-0 mb-2 text-[11.5px] leading-[1.5] text-secondary">
                Create an API key in the <strong>API keys</strong> tab, then
                run:
              </p>
              <pre className="m-0 overflow-x-auto rounded border border-border bg-surface p-2.5 font-mono text-[11px] text-foreground">
                {`python3 skills/html-daemon/scripts/html_daemon.py login --api-key hd_live_...
python3 skills/html-daemon/scripts/html_daemon.py upload-quiz ./quiz.json`}
              </pre>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
