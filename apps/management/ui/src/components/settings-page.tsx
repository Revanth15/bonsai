import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { User } from "kubai-icons-react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Plus,
  Trash,
  TriangleAlert,
} from "kubai-icons-react/line";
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
import { Input } from "@/components/ui/input";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import {
  changeAccountPassword,
  claimLegacyState,
  createApiKey,
  deleteAccount,
  documentKeys,
  listApiKeys,
  listConnectedOAuthTokens,
  revokeApiKey,
  revokeConnectedOAuthToken,
  updateAccountProfile,
} from "@/lib/api";
import {
  getSettingsNavItem,
  type SettingsSectionId,
} from "@/lib/sidebar-config";
import { cn, formatBytes, formatDate } from "@/lib/utils";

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
    const match = /#?s=([A-Za-z0-9_-]{32,128})/.exec(trimmed);
    if (match && fallbackDocumentId && UUID.test(fallbackDocumentId)) {
      return { documentId: fallbackDocumentId, token: match[1] };
    }
  }
  return null;
}

interface SettingsPageProps {
  section: SettingsSectionId;
  session: SessionResponse | null;
  selectedDocumentId?: string;
  sidebarCollapsed: boolean;
  isMobile: boolean;
  onToggleSidebar: () => void;
  onExitSettings: () => void;
  onSwitchWorkspace: (workspace: WorkspaceMembershipSummary) => void;
  onAccountDeleted: () => Promise<void>;
}

export function SettingsPage({
  section,
  session,
  selectedDocumentId,
  sidebarCollapsed,
  isMobile,
  onToggleSidebar,
  onExitSettings,
  onSwitchWorkspace,
  onAccountDeleted,
}: SettingsPageProps) {
  const queryClient = useQueryClient();
  const [newKeyName, setNewKeyName] = useState("");
  const [revealedKey, setRevealedKey] = useState<CreatedApiKey | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedUserId, setCopiedUserId] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState(
    session?.user?.name ?? "",
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [deleteFlowOpen, setDeleteFlowOpen] = useState(false);
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [claimInput, setClaimInput] = useState("");
  const [claimOverwrite, setClaimOverwrite] = useState(false);

  useEffect(() => {
    setDisplayNameInput(session?.user?.name ?? "");
  }, [session?.user?.name]);

  useEffect(() => {
    if (section !== "profile") {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setShowPasswords(false);
      setPasswordError(null);
      setDeleteFlowOpen(false);
      setDeleteAck(false);
      setDeleteConfirmText("");
      setDeletePassword("");
      setDeleteError(null);
    }
    if (section !== "api-keys") {
      setRevealedKey(null);
      setCopiedKey(false);
    }
  }, [section]);

  const apiKeysQuery = useQuery({
    queryKey: documentKeys.apiKeys(),
    queryFn: ({ signal }) => listApiKeys(signal),
    enabled: section === "api-keys",
  });

  const oauthTokensQuery = useQuery({
    queryKey: documentKeys.oauthTokens(),
    queryFn: ({ signal }) => listConnectedOAuthTokens(signal),
    enabled: section === "integrations",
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

  const updateProfileMutation = useMutation({
    mutationFn: (name: string) => updateAccountProfile({ name }),
    onSuccess: async (res) => {
      setDisplayNameInput(res.user.name);
      await queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      toast.success("Display name updated.");
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Unable to update display name.",
      );
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: (input: {
      currentPassword?: string;
      newPassword: string;
    }) =>
      changeAccountPassword({
        ...input,
        revokeOtherSessions: true,
      }),
    onSuccess: async () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordError(null);
      await queryClient.invalidateQueries({ queryKey: documentKeys.session() });
      toast.success("Password updated.");
    },
    onError: (err) => {
      const msg =
        err instanceof Error ? err.message : "Unable to update password.";
      setPasswordError(msg);
      toast.error(msg);
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (input: { confirmation: string; password?: string }) =>
      deleteAccount(input),
    onSuccess: async () => {
      toast.success(
        "Your account, files, and all associated data have been permanently deleted.",
      );
      await onAccountDeleted();
    },
    onError: (err) => {
      const msg =
        err instanceof Error ? err.message : "Unable to delete account.";
      setDeleteError(msg);
      toast.error(msg);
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

  const handleUpdateDisplayName = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = displayNameInput.trim();
    if (!trimmed || trimmed === (session?.user?.name ?? "").trim()) return;
    updateProfileMutation.mutate(trimmed);
  };

  const handleChangePassword = (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    const hasExistingPassword = session?.user?.hasPassword !== false;
    if (hasExistingPassword && !currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    changePasswordMutation.mutate({
      ...(hasExistingPassword ? { currentPassword } : {}),
      newPassword,
    });
  };

  const handleDeleteAccount = (event: FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    const hasExistingPassword = session?.user?.hasPassword !== false;
    if (!deleteAck) {
      setDeleteError(
        "Please acknowledge that all your files and account data will be permanently deleted.",
      );
      return;
    }
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteError('Type "DELETE" in all caps to confirm.');
      return;
    }
    if (hasExistingPassword && !deletePassword) {
      setDeleteError("Enter your current password to confirm deletion.");
      return;
    }
    deleteAccountMutation.mutate({
      confirmation: deleteConfirmText.trim(),
      ...(hasExistingPassword ? { password: deletePassword } : {}),
    });
  };

  const handleCreateKey = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) return;
    createKeyMutation.mutate(trimmed);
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
    if (!session?.user?.id) return;
    try {
      await navigator.clipboard.writeText(session.user.id);
      setCopiedUserId(true);
      toast.success("Account ID copied.");
      setTimeout(() => setCopiedUserId(false), 1800);
    } catch {
      toast.error("Unable to copy account ID.");
    }
  };

  const activeWs = session?.activeWorkspace;
  const activeNav = getSettingsNavItem(section);
  const showHeaderControls = sidebarCollapsed || isMobile;

  return (
    <div id="settings-page" className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-[50px] shrink-0 items-center justify-between gap-2 bg-frame px-2.5 sm:px-3">
        <div className="flex min-w-0 items-center gap-2">
          {showHeaderControls ? (
            <>
              <Button
                id={sidebarCollapsed ? "toggle-sidebar" : undefined}
                type="button"
                variant="ghost"
                size="icon"
                aria-label={
                  sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
                }
                aria-expanded={!sidebarCollapsed}
                aria-controls="library"
                title={
                  sidebarCollapsed
                    ? "Expand sidebar (⌘B)"
                    : "Collapse sidebar (⌘B)"
                }
                onClick={onToggleSidebar}
                className="shrink-0"
              >
                <SidebarIcon
                  open={!sidebarCollapsed}
                  className="h-4 w-4"
                  aria-hidden="true"
                />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onExitSettings}
                className="gap-1.5 text-secondary hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                <span>Back</span>
              </Button>
            </>
          ) : null}
        </div>

        <div className="min-w-0 truncate text-[13px] font-medium text-foreground">
          {activeNav.title}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-secondary sm:inline-block">
            {activeWs?.name ?? "Personal Library"}
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:pb-2.5">
        <div className="library-scroll min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-background">
          <div
            className={cn(
              "mx-auto flex w-full flex-col gap-6 px-5 py-6 sm:px-8 sm:py-8",
              section === "billing" ? "max-w-[1060px]" : "max-w-[820px]",
            )}
          >
            <div className="border-b border-border pb-4">
              <h1 className="m-0 text-[20px] leading-tight font-semibold tracking-tight text-foreground">
                {activeNav.title}
              </h1>
              <p className="mt-1 mb-0 text-[13px] text-muted-foreground">
                {activeNav.description}
              </p>
            </div>

            {section === "billing" ? <BillingTabPanel open /> : null}

            {section === "profile" ? (
              <div className="flex flex-col gap-5">
                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <div className="flex items-center justify-between gap-4 p-5">
                    <div className="min-w-0">
                      <h2 className="m-0 text-[15px] font-semibold text-foreground">
                        Avatar &amp; identity
                      </h2>
                      <p className="mt-1 mb-0 text-[12.5px] text-muted-foreground">
                        Managed through your sign-in provider.
                      </p>
                    </div>
                    {session?.user?.image ? (
                      <img
                        src={session.user.image}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 shrink-0 rounded-2xl border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-primary-border bg-primary-soft text-[16px] font-semibold tracking-tight text-primary-text">
                        {getInitials(
                          session?.user?.name,
                          session?.user?.email,
                        ) || <User className="h-5 w-5" aria-hidden="true" />}
                      </span>
                    )}
                  </div>
                  <div className="border-t border-border bg-surface/60 px-5 py-2.5 text-[11.5px] text-muted-foreground">
                    Signed in as{" "}
                    <span className="font-medium text-secondary">
                      {session?.user?.email || "—"}
                    </span>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <form onSubmit={handleUpdateDisplayName}>
                    <div className="p-5">
                      <label
                        htmlFor="profile-name-input"
                        className="block text-[14.5px] font-semibold text-foreground"
                      >
                        Display name
                      </label>
                      <p className="mt-1 mb-3.5 text-[12px] text-muted-foreground">
                        Shown in your sidebar account menu and workspace
                        activity.
                      </p>
                      <Input
                        id="profile-name-input"
                        type="text"
                        maxLength={120}
                        placeholder="Your name"
                        value={displayNameInput}
                        onChange={(e) => setDisplayNameInput(e.target.value)}
                        disabled={updateProfileMutation.isPending}
                        className="max-w-md"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border bg-surface/60 px-5 py-3">
                      <span className="text-[11.5px] text-muted-foreground">
                        Changes apply immediately across your session.
                      </span>
                      <Button
                        id="profile-name-save"
                        type="submit"
                        variant="primary"
                        disabled={
                          updateProfileMutation.isPending ||
                          !displayNameInput.trim() ||
                          displayNameInput.trim() ===
                            (session?.user?.name ?? "").trim()
                        }
                        className="shrink-0"
                      >
                        <span>
                          {updateProfileMutation.isPending
                            ? "Saving…"
                            : "Save name"}
                        </span>
                      </Button>
                    </div>
                  </form>
                </div>

                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <div className="border-b border-border px-5 py-3.5">
                    <h2 className="m-0 text-[14px] font-semibold text-foreground">
                      Account details
                    </h2>
                  </div>
                  <dl className="m-0 divide-y divide-border/75 text-[13px]">
                    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <dt className="shrink-0 text-muted-foreground">Email</dt>
                      <dd className="m-0 flex min-w-0 items-center justify-end gap-2 font-medium text-foreground">
                        <span className="truncate">
                          {session?.user?.email || "—"}
                        </span>
                        {session?.user?.emailVerified ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary-border bg-primary-soft px-2 py-0.5 text-[10.5px] leading-none font-medium text-primary-text">
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            Verified
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <dt className="shrink-0 text-muted-foreground">
                        Active workspace
                      </dt>
                      <dd className="m-0 truncate text-right font-medium text-foreground">
                        {activeWs?.name ?? "Personal Library"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <dt className="shrink-0 text-muted-foreground">Plan</dt>
                      <dd className="m-0 text-right font-medium text-foreground capitalize">
                        {activeWs?.planTier ?? "free"}
                      </dd>
                    </div>
                    {session?.user?.id ? (
                      <div className="flex items-center justify-between gap-4 px-5 py-3.5">
                        <dt className="shrink-0 text-muted-foreground">
                          Account ID
                        </dt>
                        <dd className="m-0 flex min-w-0 items-center justify-end gap-1.5">
                          <code className="truncate font-mono text-[12px] text-secondary">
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
                                className="h-3.5 w-3.5 text-primary-text"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </Button>
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>

                <div
                  id="profile-password-section"
                  className="overflow-hidden rounded-xl border border-border bg-surface-sub"
                >
                  <form onSubmit={handleChangePassword} noValidate>
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="m-0 flex items-center gap-2 text-[14.5px] font-semibold text-foreground">
                          <Lock
                            className="h-4 w-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span>
                            {session?.user?.hasPassword === false
                              ? "Set a password"
                              : "Change password"}
                          </span>
                        </h2>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowPasswords((prev) => !prev)}
                          className="h-7 gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground"
                        >
                          {showPasswords ? (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{showPasswords ? "Hide" : "Show"}</span>
                        </Button>
                      </div>
                      <p className="mt-1 mb-4 text-[12px] leading-relaxed text-muted-foreground">
                        {session?.user?.hasPassword === false
                          ? "You currently sign in with Google. Set a password below if you would also like to sign in with email and password."
                          : "Use at least 8 characters. Updating your password signs out all other active sessions."}
                      </p>

                      <div className="flex max-w-md flex-col gap-3">
                        {session?.user?.hasPassword !== false ? (
                          <div>
                            <label
                              htmlFor="current-password-input"
                              className="mb-1.5 block text-[12px] font-medium text-secondary"
                            >
                              Current password
                            </label>
                            <Input
                              id="current-password-input"
                              type={showPasswords ? "text" : "password"}
                              autoComplete="current-password"
                              placeholder="Enter current password"
                              value={currentPassword}
                              onChange={(e) => {
                                setCurrentPassword(e.target.value);
                                setPasswordError(null);
                              }}
                              disabled={changePasswordMutation.isPending}
                            />
                          </div>
                        ) : null}

                        <div>
                          <label
                            htmlFor="new-password-input"
                            className="mb-1.5 block text-[12px] font-medium text-secondary"
                          >
                            New password
                          </label>
                          <Input
                            id="new-password-input"
                            type={showPasswords ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            value={newPassword}
                            onChange={(e) => {
                              setNewPassword(e.target.value);
                              setPasswordError(null);
                            }}
                            disabled={changePasswordMutation.isPending}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="confirm-password-input"
                            className="mb-1.5 block text-[12px] font-medium text-secondary"
                          >
                            Confirm new password
                          </label>
                          <Input
                            id="confirm-password-input"
                            type={showPasswords ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="Re-enter new password"
                            value={confirmNewPassword}
                            onChange={(e) => {
                              setConfirmNewPassword(e.target.value);
                              setPasswordError(null);
                            }}
                            disabled={changePasswordMutation.isPending}
                          />
                        </div>

                        {passwordError ? (
                          <div
                            id="profile-password-error"
                            role="alert"
                            className="rounded-lg border border-destructive-border bg-destructive-bg px-3 py-2 text-[12px] text-destructive"
                          >
                            {passwordError}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border bg-surface/60 px-5 py-3">
                      <span className="text-[11.5px] text-muted-foreground">
                        {session?.user?.hasPassword === false
                          ? "Your Google sign-in remains linked."
                          : "Other devices will need to sign in again."}
                      </span>
                      <Button
                        id="change-password-submit"
                        type="submit"
                        variant="primary"
                        disabled={
                          changePasswordMutation.isPending ||
                          !newPassword ||
                          !confirmNewPassword ||
                          (session?.user?.hasPassword !== false &&
                            !currentPassword)
                        }
                        className="shrink-0"
                      >
                        <span>
                          {changePasswordMutation.isPending
                            ? "Updating…"
                            : session?.user?.hasPassword === false
                              ? "Set password"
                              : "Update password"}
                        </span>
                      </Button>
                    </div>
                  </form>
                </div>

                <div
                  id="delete-account-section"
                  className="overflow-hidden rounded-xl border border-destructive-border bg-surface-sub"
                >
                  <div className="p-5">
                    <div className="flex items-start gap-2.5">
                      <TriangleAlert
                        className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="m-0 text-[14.5px] font-semibold text-destructive">
                          Delete account
                        </h2>
                        <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-secondary">
                          Permanently delete your Bonsai account and wipe all
                          stored data.{" "}
                          <strong className="font-semibold text-foreground">
                            Once deleted, all of your files and everything
                            related to your account are permanently erased and
                            cannot be recovered.
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div
                      data-testid="delete-account-warning"
                      className="mt-4 rounded-lg border border-destructive-border bg-destructive-bg px-4 py-3 text-[12px] leading-relaxed text-foreground"
                    >
                      <div className="mb-1.5 font-semibold text-destructive">
                        Everything below will be permanently deleted immediately:
                      </div>
                      <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-secondary">
                        <li>
                          <strong className="font-medium text-foreground">
                            All your files &amp; study materials:
                          </strong>{" "}
                          every uploaded PDF, image, HTML study guide, quiz,
                          flashcard deck, and saved version history.
                        </li>
                        <li>
                          <strong className="font-medium text-foreground">
                            All your study progress &amp; notes:
                          </strong>{" "}
                          every quiz attempt, score, handwritten work photo, PDF
                          highlight &amp; annotation, SM-2 flashcard review
                          schedule, exam syllabus, and cloud-synced state.
                        </li>
                        <li>
                          <strong className="font-medium text-foreground">
                            Everything linked to your account:
                          </strong>{" "}
                          your profile, personal workspace (and any solo
                          organization workspaces), shared links, API keys,
                          connected AI/MCP apps, and active recurring
                          subscriptions.
                        </li>
                      </ul>
                    </div>

                    {deleteFlowOpen ? (
                      <form
                        id="delete-account-confirm-panel"
                        onSubmit={handleDeleteAccount}
                        noValidate
                        className="mt-4 flex max-w-md flex-col gap-3 border-t border-destructive-border/60 pt-4"
                      >
                        <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-snug text-foreground">
                          <input
                            id="delete-account-ack"
                            type="checkbox"
                            checked={deleteAck}
                            onChange={(e) => {
                              setDeleteAck(e.target.checked);
                              setDeleteError(null);
                            }}
                            disabled={deleteAccountMutation.isPending}
                            className="mt-0.5 shrink-0"
                          />
                          <span>
                            I understand that once deleted, all my files, study
                            progress, and everything related to my account will
                            be permanently erased and cannot be recovered.
                          </span>
                        </label>

                        {session?.user?.hasPassword !== false ? (
                          <div>
                            <label
                              htmlFor="delete-account-password"
                              className="mb-1.5 block text-[12px] font-medium text-secondary"
                            >
                              Current password
                            </label>
                            <Input
                              id="delete-account-password"
                              type="password"
                              autoComplete="current-password"
                              placeholder="Enter your password"
                              value={deletePassword}
                              onChange={(e) => {
                                setDeletePassword(e.target.value);
                                setDeleteError(null);
                              }}
                              disabled={deleteAccountMutation.isPending}
                            />
                          </div>
                        ) : null}

                        <div>
                          <label
                            htmlFor="delete-account-confirm-input"
                            className="mb-1.5 block text-[12px] font-medium text-secondary"
                          >
                            Type{" "}
                            <code className="rounded border border-destructive-border bg-destructive-bg px-1.5 py-0.5 font-mono text-[11px] font-semibold text-destructive">
                              DELETE
                            </code>{" "}
                            to confirm
                          </label>
                          <Input
                            id="delete-account-confirm-input"
                            type="text"
                            autoComplete="off"
                            placeholder="DELETE"
                            value={deleteConfirmText}
                            onChange={(e) => {
                              setDeleteConfirmText(e.target.value);
                              setDeleteError(null);
                            }}
                            disabled={deleteAccountMutation.isPending}
                          />
                        </div>

                        {deleteError ? (
                          <div
                            id="delete-account-error"
                            role="alert"
                            className="rounded-lg border border-destructive-border bg-destructive-bg px-3 py-2 text-[12px] text-destructive"
                          >
                            {deleteError}
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            id="delete-account-submit"
                            type="submit"
                            variant="destructive"
                            disabled={
                              deleteAccountMutation.isPending ||
                              !deleteAck ||
                              deleteConfirmText.trim() !== "DELETE" ||
                              (session?.user?.hasPassword !== false &&
                                !deletePassword)
                            }
                          >
                            <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {deleteAccountMutation.isPending
                                ? "Deleting account & files…"
                                : "Permanently delete account"}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="default"
                            disabled={deleteAccountMutation.isPending}
                            onClick={() => {
                              setDeleteFlowOpen(false);
                              setDeleteAck(false);
                              setDeleteConfirmText("");
                              setDeletePassword("");
                              setDeleteError(null);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </div>

                  {!deleteFlowOpen ? (
                    <div className="flex items-center justify-between gap-3 border-t border-destructive-border/60 bg-destructive-bg/50 px-5 py-3">
                      <span className="text-[11.5px] text-secondary">
                        This action is irreversible. Download any files you want
                        to keep first.
                      </span>
                      <Button
                        id="open-delete-account-btn"
                        type="button"
                        variant="destructive"
                        onClick={() => setDeleteFlowOpen(true)}
                        className="shrink-0"
                      >
                        <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete account…</span>
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {section === "workspace" ? (
              <div className="flex flex-col gap-5">
                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <div className="border-b border-border px-5 py-4">
                    <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                      Your workspaces
                    </h2>
                    <p className="mt-1 mb-0 text-[12px] text-muted-foreground">
                      Select a workspace to switch your active library and
                      billing context.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 p-4">
                    {(session?.workspaces ?? []).map((ws) => {
                      const isActive = ws.id === activeWs?.id;
                      return (
                        <button
                          key={ws.id}
                          type="button"
                          onClick={() => onSwitchWorkspace(ws)}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between rounded-lg border px-3.5 py-3 text-left transition-colors",
                            isActive
                              ? "border-primary-border bg-primary-soft"
                              : "border-border bg-background hover:bg-surface-hover",
                          )}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13.5px] font-medium text-foreground">
                                {ws.name}
                              </span>
                              <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground capitalize">
                                {ws.planTier}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                              {ws.type === "personal"
                                ? "Personal"
                                : "Organization"}{" "}
                              · {ws.role} · {formatBytes(ws.storageUsedBytes)}{" "}
                              used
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

                <details
                  id="legacy-claim-section"
                  className="group overflow-hidden rounded-xl border border-border bg-surface-sub"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-[12.5px] font-semibold text-secondary transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90"
                      aria-hidden="true"
                    />
                    <span>Advanced · Claim legacy #s= link</span>
                  </summary>
                  <form
                    onSubmit={handleClaim}
                    className="flex flex-col gap-3 border-t border-border bg-background/60 p-5"
                  >
                    <p className="m-0 text-[12px] leading-[1.5] text-secondary">
                      Paste a legacy sync link (containing{" "}
                      <code className="font-mono text-[11.5px]">#s=...</code>)
                      to transfer its saved progress into your signed-in account
                      and revoke the anonymous share token.
                    </p>
                    <div>
                      <label
                        htmlFor="claim-link-input"
                        className="mb-1.5 block text-[12px] font-medium text-secondary"
                      >
                        Legacy sync URL or token
                      </label>
                      <Input
                        id="claim-link-input"
                        type="text"
                        placeholder="https://content.mybonsai.space/d/...#s=..."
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
                        <Link2 className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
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

            {section === "api-keys" ? (
              <div className="flex flex-col gap-5">
                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <form onSubmit={handleCreateKey}>
                    <div className="p-5">
                      <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                        Create API key
                      </h2>
                      <p className="mt-1 mb-3.5 text-[12px] leading-[1.5] text-muted-foreground">
                        Use API keys with the CLI or agent skills via{" "}
                        <code className="font-mono text-[11.5px] text-secondary">
                          Authorization: Bearer hd_live_...
                        </code>
                        . Keys are scoped to{" "}
                        <strong className="font-medium text-foreground">
                          {activeWs?.name ?? "your workspace"}
                        </strong>
                        .
                      </p>
                      <Input
                        id="new-api-key-name"
                        type="text"
                        placeholder="Key name (e.g. Laptop CLI)"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        disabled={createKeyMutation.isPending}
                        className="max-w-md"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border bg-surface/60 px-5 py-3">
                      <span className="text-[11.5px] text-muted-foreground">
                        The secret value is only displayed once on creation.
                      </span>
                      <Button
                        id="create-api-key-submit"
                        type="submit"
                        variant="primary"
                        disabled={
                          createKeyMutation.isPending || !newKeyName.trim()
                        }
                        className="shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                        <span>Create key</span>
                      </Button>
                    </div>
                  </form>
                </div>

                {revealedKey ? (
                  <div
                    id="revealed-api-key"
                    className="rounded-xl border border-primary-border bg-primary-soft p-4"
                  >
                    <div className="mb-2 text-[12px] font-semibold text-primary-text">
                      Copy your new API key now — it won&apos;t be shown again.
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-border bg-background px-3 py-2 font-mono text-[12px] text-foreground">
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

                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <div className="border-b border-border px-5 py-3.5">
                    <h2 className="m-0 text-[14px] font-semibold text-foreground">
                      Existing keys
                    </h2>
                  </div>
                  <div className="flex flex-col gap-2 p-4">
                    {apiKeysQuery.isLoading ? (
                      <div className="flex flex-col gap-2">
                        <div className="skeleton-block h-14 rounded-lg" />
                        <div className="skeleton-block h-14 rounded-lg" />
                      </div>
                    ) : (apiKeysQuery.data?.apiKeys.length ?? 0) === 0 ? (
                      <p className="m-0 py-6 text-center text-[12.5px] text-muted-foreground">
                        No API keys yet.
                      </p>
                    ) : (
                      apiKeysQuery.data!.apiKeys.map((key) => {
                        const isRevoked = Boolean(key.revokedAt);
                        return (
                          <div
                            key={key.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3.5 py-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-[13px] font-medium text-foreground">
                                  {key.name}
                                </span>
                                <code className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                                  {key.keyPrefix}…
                                </code>
                                {isRevoked ? (
                                  <span className="rounded-full border border-destructive-border bg-destructive-bg px-2 py-0.5 text-[10px] font-medium text-destructive">
                                    Revoked
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 text-[11.5px] text-muted-foreground">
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
                                <Trash
                                  className="h-3.5 w-3.5"
                                  trigger="parent"
                                  aria-hidden="true"
                                />
                              </Button>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {section === "integrations" ? (
              <div className="flex flex-col gap-5">
                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub p-5">
                  <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                    Remote MCP Server (OAuth 2.1)
                  </h2>
                  <p className="mt-1 mb-3.5 text-[12px] leading-[1.5] text-muted-foreground">
                    Connect Claude.ai, ChatGPT, or Claude Desktop using this
                    Streamable HTTP MCP URL. Clients automatically discover
                    OAuth 2.1 PKCE endpoints.
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-border bg-background px-3 py-2 font-mono text-[12px] text-foreground">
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
                      <Copy className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                      <span>Copy</span>
                    </Button>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
                  <div className="border-b border-border px-5 py-3.5">
                    <h2 className="m-0 text-[14px] font-semibold text-foreground">
                      Connected OAuth 2.1 Clients
                    </h2>
                  </div>
                  <div className="p-4">
                    {oauthTokensQuery.isLoading ? (
                      <div className="flex flex-col gap-2">
                        <div className="skeleton-block h-14 rounded-lg" />
                      </div>
                    ) : (oauthTokensQuery.data?.tokens.length ?? 0) === 0 ? (
                      <p className="m-0 py-5 text-center text-[12.5px] text-muted-foreground">
                        No active OAuth 2.1 MCP connections yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {oauthTokensQuery.data!.tokens.map((tok) => (
                          <div
                            key={tok.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3.5 py-3"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-medium text-foreground">
                                {tok.clientName}
                              </div>
                              <div className="mt-0.5 text-[11.5px] text-muted-foreground">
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
                              <Trash
                                className="h-3.5 w-3.5"
                                trigger="parent"
                                aria-hidden="true"
                              />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-border bg-surface-sub p-5">
                  <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
                    Public CLI &amp; Agent Skill
                  </h2>
                  <p className="mt-1 mb-3 text-[12px] leading-[1.5] text-muted-foreground">
                    Create an API key in the{" "}
                    <strong className="font-medium text-foreground">
                      API keys
                    </strong>{" "}
                    section, then run:
                  </p>
                  <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[11.5px] text-foreground">
                    {`python3 skills/html-daemon/scripts/html_daemon.py login --api-key hd_live_...
python3 skills/html-daemon/scripts/html_daemon.py upload-quiz ./quiz.json`}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
