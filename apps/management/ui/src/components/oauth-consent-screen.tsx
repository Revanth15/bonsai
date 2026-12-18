import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Check,
  FilePenLine,
  KeyRound,
  Layers,
  LoaderCircle,
  Lock,
  Moon,
  Plug,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
} from "lucide-react";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { useTheme } from "@/hooks/use-theme";
import { getOAuthAuthorizeInfo, submitOAuthAuthorizeDecision } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ScopeMeta {
  label: string;
  desc: string;
  icon: ReactNode;
  sensitive?: boolean;
}

const SCOPE_LABELS: Record<string, ScopeMeta> = {
  "documents:read": {
    label: "Read notes, quizzes & decks",
    desc: "List, search, and read materials in this workspace.",
    icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
  },
  "documents:write": {
    label: "Create & edit study materials",
    desc: "Build quizzes, edit questions, and upload notes.",
    icon: <FilePenLine className="h-4 w-4" aria-hidden="true" />,
  },
  "documents:delete": {
    label: "Delete documents & quizzes",
    desc: "Permanently remove files and their version history.",
    icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
    sensitive: true,
  },
  "attempts:read": {
    label: "Read study progress & analytics",
    desc: "Inspect attempt history, Mistake Bank, and mastery.",
    icon: <BarChart3 className="h-4 w-4" aria-hidden="true" />,
  },
  "attempts:write": {
    label: "Save AI grading & coaching",
    desc: "Grade self-study answers and add coaching notes.",
    icon: <Sparkles className="h-4 w-4" aria-hidden="true" />,
  },
};

function ClaudeMascotIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 7h14v7H5V7zm-2 3h2v3H3v-3zm16 0h2v3h-2v-3zM8 9.5v2h2v-2H8zm6 0v2h2v-2h-2zM7 14h2v3H7v-3zm4 0h2v3h-2v-3zm4 0h2v3h-2v-3z" />
    </svg>
  );
}

function renderClientLogo(clientName: string, redirectHost: string): ReactNode {
  const haystack = `${clientName} ${redirectHost}`.toLowerCase();

  if (haystack.includes("claude code") || haystack.includes("claude-code")) {
    return <ClaudeMascotIcon className="h-6 w-6 text-[#D97757]" />;
  }
  if (haystack.includes("claude") || haystack.includes("anthropic")) {
    return (
      <img
        src="/logos/claude.svg"
        alt=""
        aria-hidden="true"
        className="h-6 w-6 object-contain"
      />
    );
  }
  if (haystack.includes("codex")) {
    return (
      <img
        src="/logos/codex.svg"
        alt=""
        aria-hidden="true"
        className="h-6 w-6 rounded-[5px] object-cover"
      />
    );
  }
  if (haystack.includes("chatgpt") || haystack.includes("openai")) {
    return (
      <img
        src="/logos/openai.svg"
        alt=""
        aria-hidden="true"
        className="h-6 w-6 object-contain [html:not([data-theme='light'])_&]:invert"
      />
    );
  }
  if (haystack.includes("cursor")) {
    return (
      <img
        src="/logos/cursor.svg"
        alt=""
        aria-hidden="true"
        className="h-6 w-6 object-contain [html[data-theme='light']_&]:invert"
      />
    );
  }
  if (haystack.includes("gemini") || haystack.includes("google")) {
    return (
      <img
        src="/logos/gemini.svg"
        alt=""
        aria-hidden="true"
        className="h-6 w-6 object-contain"
      />
    );
  }

  return <Plug className="h-5 w-5 text-primary-text" aria-hidden="true" />;
}

function formatRedirectSummary(redirectUri: string): {
  hostLabel: string;
  isLoopback: boolean;
} {
  try {
    const parsed = new URL(redirectUri);
    const hostname = parsed.hostname.toLowerCase();
    const isLoopback =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]";
    return {
      hostLabel: isLoopback ? parsed.host : parsed.hostname,
      isLoopback,
    };
  } catch {
    return { hostLabel: redirectUri, isLoopback: false };
  }
}

function formatRoleLabel(role: string): string {
  if (!role) return "";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function getUserInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.split("@")[0] || "B";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function OAuthConsentScreen({ session }: { session: SessionResponse }) {
  const { theme, toggleTheme } = useTheme();
  const search = window.location.search;
  const sp = new URLSearchParams(search);

  const infoQuery = useQuery({
    queryKey: ["oauth-authorize-info", search],
    queryFn: ({ signal }) => getOAuthAuthorizeInfo(search, signal),
    retry: false,
  });

  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(
    session.activeWorkspace?.id ?? session.workspaces[0]?.id ?? "",
  );

  useEffect(() => {
    if (infoQuery.data && !selectedWorkspaceId) {
      setSelectedWorkspaceId(infoQuery.data.workspaces[0]?.id ?? "");
    }
  }, [infoQuery.data, selectedWorkspaceId]);

  const decisionMutation = useMutation({
    mutationFn: (decision: "approve" | "deny") =>
      submitOAuthAuthorizeDecision({
        decision,
        workspaceId: selectedWorkspaceId,
        response_type: sp.get("response_type"),
        client_id: sp.get("client_id"),
        redirect_uri: sp.get("redirect_uri"),
        scope: sp.get("scope"),
        state: sp.get("state"),
        code_challenge: sp.get("code_challenge"),
        code_challenge_method: sp.get("code_challenge_method"),
        resource: sp.get("resource"),
      }),
    onSuccess: ({ redirectTo }) => {
      window.location.assign(redirectTo);
    },
  });

  const info = infoQuery.data;

  const redirectMeta = useMemo(
    () => (info ? formatRedirectSummary(info.redirectUri) : null),
    [info],
  );

  const workspaceOptions = useMemo<ReadonlyArray<SelectOption<string>>>(
    () =>
      (info?.workspaces ?? []).map((ws) => ({
        value: ws.id,
        label: ws.name,
        description: `${formatRoleLabel(ws.role)} access`,
        icon: (
          <Layers
            className="h-3.5 w-3.5 text-primary-text"
            aria-hidden="true"
          />
        ),
      })),
    [info?.workspaces],
  );

  const selectedWorkspace = info?.workspaces.find(
    (ws) => ws.id === selectedWorkspaceId,
  );
  const userInitials = getUserInitials(session.user?.name, session.user?.email);
  const themeLabel =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";

  return (
    <div className="auth-canvas relative flex h-dvh w-full overflow-y-auto overscroll-y-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6">
      <div className="fixed top-4 right-4 z-20">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={toggleTheme}
          className="rounded-xl"
        >
          {theme === "light" ? (
            <Moon className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      </div>

      <div
        id="oauth-consent-card"
        className="auth-card m-auto max-h-full w-full max-w-[448px] overflow-y-auto overscroll-y-contain rounded-3xl [scrollbar-width:thin]"
      >
        {infoQuery.isLoading ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-black/10">
              <BonsaiMark className="h-7 w-7" />
            </div>
            <div className="mt-5 flex items-center gap-2 text-[14px] font-medium text-foreground">
              <LoaderCircle
                className="h-4 w-4 animate-spin text-primary-text"
                aria-hidden="true"
              />
              <span>Verifying connection request…</span>
            </div>
            <p className="m-0 mt-1.5 text-[12.5px] text-muted-foreground">
              Checking OAuth 2.1 client credentials and permissions.
            </p>
          </div>
        ) : infoQuery.error || !info ? (
          <div className="px-6 py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-destructive-border bg-destructive-bg text-destructive">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-editorial m-0 mt-4 text-[22px] leading-[1.2] font-semibold text-foreground">
              Invalid authorization link
            </h1>
            <p className="m-0 mt-2 text-[13px] leading-[1.55] text-secondary">
              {infoQuery.error instanceof Error
                ? infoQuery.error.message
                : "This OAuth authorization request is missing required parameters or has expired."}
            </p>
            <div className="mt-6">
              <a
                href="/"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-border-strong bg-surface-elevated px-4 text-[13px] font-medium text-foreground no-underline transition-colors hover:border-border-hover hover:bg-surface-hover"
              >
                Return to Bonsai
              </a>
            </div>
          </div>
        ) : (
          <div>
            {/* Header: symmetrical client <-> Bonsai handshake */}
            <div className="px-6 pt-7 pb-5 text-center">
              <div className="mx-auto flex items-center justify-center gap-2.5">
                <div className="auth-badge-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                  {renderClientLogo(
                    info.clientName,
                    redirectMeta?.hostLabel ?? "",
                  )}
                </div>

                <div
                  className="flex items-center gap-1.5"
                  aria-hidden="true"
                >
                  <span className="h-px w-4 border-t border-dashed border-border-strong" />
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-primary-border bg-primary-soft text-primary-text">
                    <ArrowLeftRight className="h-3 w-3" strokeWidth={2.25} />
                  </span>
                  <span className="h-px w-4 border-t border-dashed border-border-strong" />
                </div>

                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f4f7f5] p-1.5 shadow-[0_8px_20px_-6px_rgba(0,0,0,0.35)] ring-1 ring-black/10 [html[data-theme='light']_&]:bg-white">
                  <BonsaiMark className="h-8 w-8" />
                </div>
              </div>

              <h1 className="font-editorial m-0 mt-5 text-[24px] leading-[1.18] font-semibold text-balance text-foreground">
                Connect {info.clientName}
              </h1>
              <p className="m-0 mt-1.5 text-[13px] leading-[1.5] text-secondary">
                Authorize{" "}
                <span className="font-medium text-foreground">
                  {info.clientName}
                </span>{" "}
                to access your Bonsai workspace via MCP.
              </p>

              {/* Signed-in account + verified redirect metadata pills */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                {session.user?.email ? (
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface-sub/80 px-2.5 py-1 text-[11.5px] text-secondary">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[9px] font-semibold text-primary-text">
                      {userInitials}
                    </span>
                    <span className="truncate">{session.user.email}</span>
                  </span>
                ) : null}

                {redirectMeta ? (
                  <span
                    title={`Redirects to ${info.redirectUri}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface-sub/80 px-2.5 py-1 text-[11.5px] text-muted-foreground"
                  >
                    {redirectMeta.isLoopback ? (
                      <Terminal
                        className="h-3 w-3 shrink-0 text-primary-text"
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="h-3 w-3 shrink-0 text-primary-text"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-mono text-[11px]">
                      {redirectMeta.hostLabel}
                    </span>
                  </span>
                ) : null}
              </div>
            </div>

            {/* Workspace section */}
            <div className="border-t border-border px-6 py-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="oauth-workspace-select"
                  className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase"
                >
                  Workspace
                </label>
                {selectedWorkspace ? (
                  <span className="text-[11px] text-muted-foreground">
                    {formatRoleLabel(selectedWorkspace.role)}
                  </span>
                ) : null}
              </div>

              <Select
                id="oauth-workspace-select"
                value={selectedWorkspaceId}
                onValueChange={setSelectedWorkspaceId}
                options={workspaceOptions}
                ariaLabel="Workspace to grant access to"
                className="[&_button]:h-10 [&_button]:rounded-xl [&_button]:bg-surface-sub/90"
              />
            </div>

            {/* Flat divided permissions list (no card-inside-card) */}
            <div className="border-t border-border">
              <div className="flex items-center justify-between gap-2 px-6 pt-4 pb-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Permissions requested
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {info.scopes.length}{" "}
                  {info.scopes.length === 1 ? "scope" : "scopes"}
                </span>
              </div>

              <ul className="m-0 list-none divide-y divide-border/70 p-0">
                {info.scopes.map((scope) => {
                  const meta: ScopeMeta = SCOPE_LABELS[scope] ?? {
                    label: scope,
                    desc: "Access permission",
                    icon: <KeyRound className="h-4 w-4" aria-hidden="true" />,
                  };

                  return (
                    <li
                      key={scope}
                      className="flex items-start gap-3 px-6 py-3"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                          meta.sensitive
                            ? "border-destructive-border bg-destructive-bg text-destructive"
                            : "border-primary-border/50 bg-primary-soft/80 text-primary-text",
                        )}
                      >
                        {meta.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] leading-snug font-medium text-foreground">
                            {meta.label}
                          </span>
                          {meta.sensitive ? (
                            <span className="rounded-md border border-destructive-border bg-destructive-bg px-1.5 py-[1px] text-[10px] font-semibold text-destructive">
                              Destructive
                            </span>
                          ) : null}
                        </div>
                        <p className="m-0 mt-0.5 text-[12px] leading-[1.45] text-muted-foreground">
                          {meta.desc}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {decisionMutation.error ? (
              <div className="border-t border-border px-6 pt-4">
                <div
                  role="alert"
                  className="rounded-xl border border-destructive-border bg-destructive-bg px-3.5 py-2.5 text-[12.5px] text-destructive"
                >
                  {decisionMutation.error instanceof Error
                    ? decisionMutation.error.message
                    : "Authorization failed."}
                </div>
              </div>
            ) : null}

            {/* Action footer */}
            <div className="border-t border-border px-6 py-5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  id="oauth-deny-btn"
                  type="button"
                  disabled={decisionMutation.isPending}
                  onClick={() => decisionMutation.mutate("deny")}
                  className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-border-strong bg-surface-elevated px-4 text-[13px] font-medium text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Deny
                </button>
                <button
                  id="oauth-approve-btn"
                  type="button"
                  disabled={
                    decisionMutation.isPending || !selectedWorkspaceId
                  }
                  onClick={() => decisionMutation.mutate("approve")}
                  className="auth-primary-btn inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {decisionMutation.isPending ? (
                    <>
                      <LoaderCircle
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Authorizing…</span>
                    </>
                  ) : (
                    <>
                      <Check
                        className="h-3.5 w-3.5"
                        strokeWidth={2.5}
                        aria-hidden="true"
                      />
                      <span>Allow access</span>
                    </>
                  )}
                </button>
              </div>

              <p className="m-0 mt-3 text-center text-[11.5px] leading-relaxed text-muted-foreground">
                You can revoke this connection anytime in{" "}
                <span className="text-secondary">Settings → Integrations</span>.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
