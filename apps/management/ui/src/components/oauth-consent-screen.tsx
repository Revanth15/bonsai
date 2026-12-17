import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "kubai-icons-react";
import { Check, X } from "kubai-icons-react/line";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";
import { getOAuthAuthorizeInfo, submitOAuthAuthorizeDecision } from "@/lib/api";

const SCOPE_LABELS: Record<
  string,
  { label: string; desc: string; sensitive?: boolean }
> = {
  "documents:read": {
    label: "Read documents & quizzes",
    desc: "List, search, and read HTML documents and structured quizzes in the chosen workspace.",
  },
  "documents:write": {
    label: "Create & edit documents & quizzes",
    desc: "Create new quizzes, patch questions, upload HTML files, and rename documents.",
  },
  "documents:delete": {
    label: "Delete documents & quizzes",
    desc: "Permanently delete documents and their stored versions.",
    sensitive: true,
  },
  "attempts:read": {
    label: "Read quiz attempts & study analytics",
    desc: "Inspect your attempt history, Mistake Bank, and topic mastery trends.",
  },
  "attempts:write": {
    label: "Save AI grading & coaching feedback",
    desc: "Grade your own self-study open-ended answers and save coaching notes (never teacher-assigned exams).",
  },
};

export function OAuthConsentScreen({ session }: { session: SessionResponse }) {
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
  const redirectHost = (() => {
    if (!info) return "";
    try {
      return new URL(info.redirectUri).origin;
    } catch {
      return info.redirectUri;
    }
  })();

  return (
    <div className="auth-canvas flex h-dvh w-full overflow-y-auto overscroll-y-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
      <div
        id="oauth-consent-card"
        className="library-scroll m-auto max-h-full w-full max-w-[460px] overflow-y-auto overscroll-y-contain rounded-2xl border border-border-strong bg-surface-elevated p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/95 p-1 ring-1 ring-black/10">
            <BonsaiMark className="h-6 w-6" />
          </span>
          <div>
            <h1 className="m-0 text-[16px] font-semibold text-foreground">
              Authorize MCP Access
            </h1>
            <p className="m-0 text-[11.5px] text-muted-foreground">
              Signed in as {session.user?.email}
            </p>
          </div>
        </div>

        {infoQuery.isLoading ? (
          <p className="py-8 text-center text-[13px] text-muted-foreground">
            Validating OAuth 2.1 authorization request…
          </p>
        ) : infoQuery.error || !info ? (
          <div className="rounded-lg border border-destructive-border bg-destructive-bg p-4 text-[12.5px] text-destructive">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <ShieldAlert className="h-4 w-4" badgeColor="semantic" aria-hidden="true" />
              <span>Invalid authorization request</span>
            </div>
            <p className="m-0">
              {infoQuery.error instanceof Error
                ? infoQuery.error.message
                : "Missing or invalid OAuth parameters."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-background p-3.5 text-[12.5px]">
              <div className="font-semibold text-foreground">
                {info.clientName}
              </div>
              <div className="mt-0.5 text-[11.5px] text-secondary">
                wants to connect to your Bonsai Remote MCP server (
                <code className="font-mono text-[11px] break-all">
                  {info.resource}
                </code>
                )
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                Redirect target:{" "}
                <code className="font-mono break-all">{redirectHost}</code>
              </div>
            </div>

            <div>
              <label
                htmlFor="oauth-workspace-select"
                className="mb-1.5 block text-[11.5px] font-semibold text-secondary"
              >
                Workspace to grant access to
              </label>
              <select
                id="oauth-workspace-select"
                value={selectedWorkspaceId}
                onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                className="w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-[13px] text-foreground"
              >
                {info.workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({ws.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1.5 text-[11.5px] font-semibold text-secondary">
                Requested permissions
              </div>
              <ul className="m-0 list-none space-y-1.5 p-0">
                {info.scopes.map((scope) => {
                  const meta = SCOPE_LABELS[scope] ?? {
                    label: scope,
                    desc: "Access permission",
                  };
                  return (
                    <li
                      key={scope}
                      className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-[12px]"
                    >
                      <ShieldCheck
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          meta.sensitive
                            ? "text-destructive"
                            : "text-primary-text"
                        }`}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="font-medium text-foreground">
                          {meta.label}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {meta.desc}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {decisionMutation.error ? (
              <div className="rounded-lg border border-destructive-border bg-destructive-bg px-3 py-2 text-[12px] text-destructive">
                {decisionMutation.error instanceof Error
                  ? decisionMutation.error.message
                  : "Authorization failed."}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                id="oauth-deny-btn"
                type="button"
                variant="default"
                disabled={decisionMutation.isPending}
                onClick={() => decisionMutation.mutate("deny")}
              >
                <X className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                <span>Deny</span>
              </Button>
              <Button
                id="oauth-approve-btn"
                type="button"
                variant="primary"
                disabled={decisionMutation.isPending || !selectedWorkspaceId}
                onClick={() => decisionMutation.mutate("approve")}
              >
                <Check className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                <span>
                  {decisionMutation.isPending ? "Authorizing…" : "Approve"}
                </span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
