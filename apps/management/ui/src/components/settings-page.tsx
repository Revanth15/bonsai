import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { User } from "kubai-icons-react";
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash,
  TriangleAlert,
} from "kubai-icons-react/line";
import { toast } from "sonner";
import {
  type CreatedApiKey,
  type SessionResponse,
  type WorkspaceMembershipSummary,
} from "../../../../../packages/contracts/src/index";
import { AppearancePanel } from "@/components/appearance-panel";
import {
  BillingTabPanel,
  type BillingSyncState,
} from "@/components/billing-tab";
import type { Theme } from "@/hooks/use-theme";
import { KeyboardShortcutsPanel } from "@/components/keyboard-shortcuts-panel";
import { McpIntegrationsPanel } from "@/components/mcp-integrations-panel";
import { SettingsCardSection } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SidebarIcon } from "@/components/ui/sidebar-icon";
import {
  changeAccountPassword,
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

interface SettingsPageProps {
  section: SettingsSectionId;
  session: SessionResponse | null;
  sidebarCollapsed: boolean;
  isMobile: boolean;
  onToggleSidebar: () => void;
  onExitSettings: () => void;
  onSwitchWorkspace: (workspace: WorkspaceMembershipSummary) => void;
  onAccountDeleted: () => Promise<void>;
  billingSyncState?: BillingSyncState | null;
  onRetryBillingSync?: () => void;
  onDismissBillingSync?: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  textSize: number;
  canIncreaseTextSize: boolean;
  canDecreaseTextSize: boolean;
  onSetTextSize: (size: number) => void;
  onIncreaseTextSize: () => void;
  onDecreaseTextSize: () => void;
  onResetTextSize: () => void;
}

export function SettingsPage({
  section,
  session,
  sidebarCollapsed,
  isMobile,
  onToggleSidebar,
  onExitSettings,
  onSwitchWorkspace,
  onAccountDeleted,
  billingSyncState,
  onRetryBillingSync,
  onDismissBillingSync,
  theme,
  onToggleTheme,
  textSize,
  canIncreaseTextSize,
  canDecreaseTextSize,
  onSetTextSize,
  onIncreaseTextSize,
  onDecreaseTextSize,
  onResetTextSize,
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
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
      setDeleteConfirmText("");
      setDeletePassword("");
      setDeleteError(null);
    }
    if (section !== "integrations") {
      setRevealedKey(null);
      setCopiedKey(false);
    }
  }, [section]);

  const apiKeysQuery = useQuery({
    queryKey: documentKeys.apiKeys(),
    queryFn: ({ signal }) => listApiKeys(signal),
    enabled: section === "integrations",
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
    mutationFn: (input: { currentPassword?: string; newPassword: string }) =>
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
      setDeleteFlowOpen(false);
      toast.success("Account deleted.");
      await onAccountDeleted();
    },
    onError: (err) => {
      const msg =
        err instanceof Error ? err.message : "Unable to delete account.";
      setDeleteError(msg);
      toast.error(msg);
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

  const handleDeleteDialogOpenChange = (open: boolean) => {
    if (!open && deleteAccountMutation.isPending) return;
    setDeleteFlowOpen(open);
    if (!open) {
      setDeleteConfirmText("");
      setDeletePassword("");
      setDeleteError(null);
    }
  };

  const handleDeleteAccount = (event: FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    const hasExistingPassword = session?.user?.hasPassword !== false;
    if (deleteConfirmText.trim() !== "CONFIRM") {
      setDeleteError('Type "CONFIRM" to continue.');
      return;
    }
    if (hasExistingPassword && !deletePassword) {
      setDeleteError("Enter your current password.");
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

  const handleDismissRevealedKey = useCallback(() => {
    setRevealedKey(null);
    setCopiedKey(false);
  }, []);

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
                <ArrowLeft
                  className="h-3.5 w-3.5"
                  trigger="parent"
                  aria-hidden="true"
                />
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

            {section === "billing" ? (
              <BillingTabPanel
                open
                syncState={billingSyncState}
                onRetrySync={onRetryBillingSync}
                onDismissSync={onDismissBillingSync}
              />
            ) : null}

            {section === "profile" ? (
              <div className="flex flex-col gap-6">
                <SettingsCardSection
                  title="Avatar & identity"
                  caption="Managed through your sign-in provider."
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-medium text-foreground">
                        {session?.user?.name || session?.user?.email || "Account"}
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-muted-foreground">
                        Signed in as{" "}
                        <span className="font-medium text-secondary">
                          {session?.user?.email || "—"}
                        </span>
                      </div>
                    </div>
                    {session?.user?.image ? (
                      <img
                        src={session.user.image}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-[15px] font-semibold tracking-tight text-primary-text">
                        {getInitials(
                          session?.user?.name,
                          session?.user?.email,
                        ) || <User className="h-5 w-5" aria-hidden="true" />}
                      </span>
                    )}
                  </div>
                </SettingsCardSection>

                <SettingsCardSection
                  title="Display name"
                  titleAs="label"
                  htmlFor="profile-name-input"
                  caption="Shown in your sidebar account menu and workspace activity. Changes apply immediately across your session."
                >
                  <form
                    onSubmit={handleUpdateDisplayName}
                    className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch"
                  >
                    <Input
                      id="profile-name-input"
                      type="text"
                      maxLength={120}
                      placeholder="Your name"
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      disabled={updateProfileMutation.isPending}
                      className="flex-1"
                    />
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
                  </form>
                </SettingsCardSection>

                <SettingsCardSection
                  title="Account details"
                  cardClassName="px-5 py-1"
                >
                  <dl className="m-0 divide-y divide-border/75 text-[13px]">
                    <div className="flex items-center justify-between gap-4 py-3">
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
                    <div className="flex items-center justify-between gap-4 py-3">
                      <dt className="shrink-0 text-muted-foreground">
                        Active workspace
                      </dt>
                      <dd className="m-0 truncate text-right font-medium text-foreground">
                        {activeWs?.name ?? "Personal Library"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 py-3">
                      <dt className="shrink-0 text-muted-foreground">Plan</dt>
                      <dd className="m-0 text-right font-medium text-foreground capitalize">
                        {activeWs?.planTier ?? "free"}
                      </dd>
                    </div>
                    {session?.user?.id ? (
                      <div className="flex items-center justify-between gap-4 py-3">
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
                </SettingsCardSection>

                {session?.user?.hasPassword !== false ? (
                  <SettingsCardSection
                    id="profile-password-section"
                    title={
                      <>
                        <Lock
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>Change password</span>
                      </>
                    }
                    action={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowPasswords((prev) => !prev)}
                        className="h-7 gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground"
                      >
                        {showPasswords ? (
                          <EyeOff
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{showPasswords ? "Hide" : "Show"}</span>
                      </Button>
                    }
                    caption="Use at least 8 characters. Updating your password signs out all other active sessions."
                  >
                    <form
                      onSubmit={handleChangePassword}
                      noValidate
                      className="flex flex-col gap-3"
                    >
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

                      <div className="flex justify-end pt-1">
                        <Button
                          id="change-password-submit"
                          type="submit"
                          variant="primary"
                          disabled={
                            changePasswordMutation.isPending ||
                            !newPassword ||
                            !confirmNewPassword ||
                            !currentPassword
                          }
                        >
                          <span>
                            {changePasswordMutation.isPending
                              ? "Updating…"
                              : "Update password"}
                          </span>
                        </Button>
                      </div>
                    </form>
                  </SettingsCardSection>
                ) : null}

                <SettingsCardSection
                  id="delete-account-section"
                  title="Delete account"
                  titleClassName="text-destructive"
                  cardClassName="border-destructive-border"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="m-0 text-[12.5px] leading-relaxed text-secondary">
                      Permanently delete your account and all of your data.
                    </p>
                    <Button
                      id="open-delete-account-btn"
                      type="button"
                      variant="destructive"
                      onClick={() => handleDeleteDialogOpenChange(true)}
                      className="shrink-0 self-start sm:self-center"
                    >
                      <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete account</span>
                    </Button>
                  </div>
                </SettingsCardSection>

                <Dialog
                  id="delete-account-dialog"
                  open={deleteFlowOpen}
                  onOpenChange={handleDeleteDialogOpenChange}
                >
                  {deleteFlowOpen ? (
                    <form
                      id="delete-account-confirm-panel"
                      onSubmit={handleDeleteAccount}
                      noValidate
                    >
                      <p className="mt-0 mb-2 text-[10px] font-semibold tracking-[1.6px] text-destructive">
                        DELETE ACCOUNT
                      </p>
                      <h2 className="mt-0 mb-3 text-[19px] font-semibold tracking-[-0.3px] text-foreground">
                        Delete your account?
                      </h2>

                      <div
                        data-testid="delete-account-warning"
                        className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive-border bg-destructive-bg px-3.5 py-2.5 text-[12.5px] leading-relaxed text-secondary"
                      >
                        <TriangleAlert
                          className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                          aria-hidden="true"
                        />
                        <p className="m-0">
                          Everything will be permanently deleted, including your
                          files, study progress, and workspaces. This cannot be
                          undone.
                        </p>
                      </div>

                      <div className="flex flex-col gap-3">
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
                              data-autofocus=""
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
                              CONFIRM
                            </code>{" "}
                            to delete
                          </label>
                          <Input
                            id="delete-account-confirm-input"
                            type="text"
                            autoComplete="off"
                            placeholder="CONFIRM"
                            data-autofocus={
                              session?.user?.hasPassword === false
                                ? ""
                                : undefined
                            }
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
                      </div>

                      <div className="mt-[22px] flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="default"
                          disabled={deleteAccountMutation.isPending}
                          onClick={() => handleDeleteDialogOpenChange(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          id="delete-account-submit"
                          type="submit"
                          variant="destructive"
                          disabled={
                            deleteAccountMutation.isPending ||
                            deleteConfirmText.trim() !== "CONFIRM" ||
                            (session?.user?.hasPassword !== false &&
                              !deletePassword)
                          }
                        >
                          <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {deleteAccountMutation.isPending
                              ? "Deleting…"
                              : "Delete account"}
                          </span>
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </Dialog>
              </div>
            ) : null}

            {section === "workspace" ? (
              <div className="flex flex-col gap-6">
                <SettingsCardSection
                  title="Your workspaces"
                  action={
                    (session?.workspaces?.length ?? 0) > 0 ? (
                      <span className="inline-flex items-center rounded-full border border-border bg-surface-sub px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {session?.workspaces?.length}{" "}
                        {session?.workspaces?.length === 1
                          ? "workspace"
                          : "workspaces"}
                      </span>
                    ) : null
                  }
                  caption="Select a workspace to switch your active library and billing context."
                >
                  <div className="flex flex-col gap-2">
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
                </SettingsCardSection>
              </div>
            ) : null}

            {section === "integrations" ? (
              <McpIntegrationsPanel
                tokens={oauthTokensQuery.data?.tokens ?? []}
                isLoadingTokens={oauthTokensQuery.isLoading}
                isRevokingToken={revokeOAuthMutation.isPending}
                onRevokeToken={(tokenId) => revokeOAuthMutation.mutate(tokenId)}
                apiKeys={apiKeysQuery.data?.apiKeys ?? []}
                isLoadingApiKeys={apiKeysQuery.isLoading}
                isCreatingApiKey={createKeyMutation.isPending}
                isRevokingApiKey={revokeKeyMutation.isPending}
                newKeyName={newKeyName}
                onNewKeyNameChange={setNewKeyName}
                onCreateKey={handleCreateKey}
                onRevokeKey={(keyId) => revokeKeyMutation.mutate(keyId)}
                revealedKey={revealedKey}
                copiedKey={copiedKey}
                onCopyRevealedKey={() => void handleCopyRevealedKey()}
                onDismissRevealedKey={handleDismissRevealedKey}
                activeWorkspaceName={activeWs?.name ?? "your workspace"}
              />
            ) : null}

            {section === "appearance" ? (
              <AppearancePanel
                textSize={textSize}
                canIncreaseTextSize={canIncreaseTextSize}
                canDecreaseTextSize={canDecreaseTextSize}
                onSetTextSize={onSetTextSize}
                onIncreaseTextSize={onIncreaseTextSize}
                onDecreaseTextSize={onDecreaseTextSize}
                onResetTextSize={onResetTextSize}
                theme={theme}
                onToggleTheme={onToggleTheme}
              />
            ) : null}

            {section === "shortcuts" ? <KeyboardShortcutsPanel /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
