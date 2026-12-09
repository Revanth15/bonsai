import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Terminal, Trash } from "kubai-icons-react/line";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn, formatDate } from "@/lib/utils";

export interface ConnectedOAuthToken {
  id: string;
  clientName: string;
  scopes: string[];
  createdAt: string;
}

interface McpIntegrationsPanelProps {
  tokens: ConnectedOAuthToken[];
  isLoadingTokens: boolean;
  isRevokingToken: boolean;
  onRevokeToken: (tokenId: string) => void;
}

type ToolActionKind = "deeplink" | "external" | "copy";

interface McpAgentPreset {
  id: string;
  name: string;
  iconSrc?: string;
  iconInvertInDark?: boolean;
  iconBg?: string;
  iconFullBleed?: boolean;
  iconKind?: "other";
  snippet: string;
  actionKind: ToolActionKind;
  actionUrl?: string;
  actionHint?: string;
  matchPatterns: string[];
}

function encodeBase64(value: string): string {
  try {
    return btoa(unescape(encodeURIComponent(value)));
  } catch {
    return btoa(value);
  }
}

function AgentIcon({ preset }: { preset: McpAgentPreset }) {
  if (preset.iconSrc) {
    return (
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/80",
          preset.iconBg ?? "bg-surface",
        )}
      >
        <img
          src={preset.iconSrc}
          alt=""
          aria-hidden="true"
          className={cn(
            preset.iconFullBleed ? "h-full w-full object-cover" : "h-4 w-4 object-contain",
            preset.iconInvertInDark && "dark:invert",
          )}
        />
      </span>
    );
  }

  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/80 bg-surface text-muted-foreground">
      <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
    </span>
  );
}

export function McpIntegrationsPanel({
  tokens,
  isLoadingTokens,
  isRevokingToken,
  onRevokeToken,
}: McpIntegrationsPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const mcpUrl = "https://app.mybonsai.space/mcp";
  const cliSkillSnippet = `python3 skills/html-daemon/scripts/html_daemon.py login --api-key hd_live_...\npython3 skills/html-daemon/scripts/html_daemon.py upload-quiz ./quiz.json`;

  const presets = useMemo<McpAgentPreset[]>(() => {
    const cursorConfig = JSON.stringify({ url: mcpUrl });
    const cursorDeepLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=bonsai&config=${encodeURIComponent(encodeBase64(cursorConfig))}`;

    return [
      {
        id: "claude-code",
        name: "Claude Code",
        iconSrc: "/logos/claude.svg",
        iconBg: "bg-[#f4ece6] dark:bg-[#2a211c]",
        snippet: `claude mcp add --transport http bonsai ${mcpUrl}`,
        actionKind: "copy",
        actionHint: "Paste this command in your terminal to add Bonsai to Claude Code.",
        matchPatterns: ["claude code", "claude-code"],
      },
      {
        id: "claude-web",
        name: "Claude.ai",
        iconSrc: "/logos/claude.svg",
        iconBg: "bg-[#f4ece6] dark:bg-[#2a211c]",
        snippet: mcpUrl,
        actionKind: "external",
        actionUrl: "https://claude.ai/settings/connectors",
        actionHint: "MCP URL copied — paste it in Claude Connectors.",
        matchPatterns: ["claude.ai", "claude"],
      },
      {
        id: "claude-desktop",
        name: "Claude Desktop",
        iconSrc: "/logos/claude.svg",
        iconBg: "bg-[#f4ece6] dark:bg-[#2a211c]",
        snippet: `{ "mcpServers": { "bonsai": { "type": "http", "url": "${mcpUrl}" } } }`,
        actionKind: "copy",
        actionHint: "Claude Desktop MCP config copied.",
        matchPatterns: ["claude desktop", "claude-desktop"],
      },
      {
        id: "chatgpt",
        name: "ChatGPT",
        iconSrc: "/logos/openai.svg",
        iconBg: "bg-white",
        snippet: mcpUrl,
        actionKind: "external",
        actionUrl: "https://chatgpt.com/#settings/Connectors",
        actionHint: "MCP URL copied — paste it in ChatGPT Connectors.",
        matchPatterns: ["chatgpt", "openai"],
      },
      {
        id: "codex",
        name: "Codex",
        iconSrc: "/logos/codex.svg",
        iconBg: "bg-white",
        iconFullBleed: true,
        snippet: `codex mcp add bonsai --url ${mcpUrl}`,
        actionKind: "copy",
        actionHint: "Paste this command in your terminal to add Bonsai to Codex.",
        matchPatterns: ["codex"],
      },
      {
        id: "gemini-cli",
        name: "Gemini CLI",
        iconSrc: "/logos/gemini.svg",
        iconBg: "bg-surface",
        snippet: `gemini mcp add --transport http bonsai ${mcpUrl}`,
        actionKind: "copy",
        actionHint: "Paste this command in your terminal to add Bonsai to Gemini CLI.",
        matchPatterns: ["gemini"],
      },
      {
        id: "cursor",
        name: "Cursor",
        iconSrc: "/logos/cursor.svg",
        iconBg: "bg-surface",
        snippet: `{ "mcpServers": { "bonsai": { "url": "${mcpUrl}" } } }`,
        actionKind: "deeplink",
        actionUrl: cursorDeepLink,
        actionHint: "Opening Cursor to add Bonsai MCP…",
        matchPatterns: ["cursor"],
      },
      {
        id: "other-apps",
        name: "Other apps",
        iconKind: "other",
        snippet: `{ "mcpServers": { "bonsai": { "url": "${mcpUrl}" } } }`,
        actionKind: "copy",
        actionHint: "MCP JSON config copied.",
        matchPatterns: [],
      },
    ];
  }, [mcpUrl]);

  const copyText = async (id: string, text: string, message?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success(message ?? "Copied to clipboard.");
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  };

  const handlePrimaryAction = async (preset: McpAgentPreset) => {
    if (preset.actionKind === "deeplink" && preset.actionUrl) {
      window.location.href = preset.actionUrl;
      toast.success(preset.actionHint ?? `Opening ${preset.name}…`);
      return;
    }

    if (preset.actionKind === "external" && preset.actionUrl) {
      await copyText(preset.id, preset.snippet, preset.actionHint);
      window.open(preset.actionUrl, "_blank", "noopener,noreferrer");
      return;
    }

    await copyText(preset.id, preset.snippet, preset.actionHint);
  };

  const findConnectedToken = (preset: McpAgentPreset): ConnectedOAuthToken | undefined => {
    if (preset.matchPatterns.length === 0) return undefined;
    return tokens.find((tok) => {
      const normalized = tok.clientName.toLowerCase();
      return preset.matchPatterns.some((pattern) => normalized.includes(pattern));
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-xl border border-border bg-surface-sub p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-[15px] font-semibold text-foreground">
              MCP for your AI agents
            </h2>
            <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-muted-foreground">
              One-click setup for Streamable HTTP MCP with automatic OAuth 2.1
              PKCE discovery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText("mcp-endpoint", mcpUrl, "MCP server URL copied.")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-[11.5px] text-secondary transition-colors hover:border-border-hover hover:text-foreground"
            title="Copy Streamable HTTP MCP URL"
          >
            <span className="max-w-[220px] truncate">{mcpUrl}</span>
            {copiedId === "mcp-endpoint" ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-primary-text" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          {presets.map((preset) => {
            const connectedToken = findConnectedToken(preset);
            const isCopied = copiedId === preset.id;

            return (
              <div
                key={preset.id}
                className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="flex w-40 shrink-0 items-center gap-2.5">
                  <AgentIcon preset={preset} />
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {preset.name}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 transition-colors hover:border-border-hover">
                  <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-secondary">
                    {preset.snippet}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        preset.id,
                        preset.snippet,
                        `${preset.name} snippet copied.`,
                      )
                    }
                    aria-label={`Copy ${preset.name} configuration`}
                    title={`Copy ${preset.name} configuration`}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    {isCopied ? (
                      <Check
                        className="h-3.5 w-3.5 text-primary-text"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2 sm:w-[152px]">
                  {connectedToken ? (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-md border border-primary-border bg-primary-soft px-2 py-1 text-[11.5px] font-medium text-primary-text">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Added
                      </span>
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={isRevokingToken}
                        onClick={() => onRevokeToken(connectedToken.id)}
                        className="h-8 px-2.5 text-[12px]"
                      >
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => handlePrimaryAction(preset)}
                      className="h-8 min-w-[72px] gap-1.5 px-3 text-[12px]"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : preset.actionKind === "external" ? (
                        <>
                          <span>Add</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </>
                      ) : (
                        <span>Add</span>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface-sub">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="m-0 text-[14px] font-semibold text-foreground">
            Connected OAuth 2.1 Clients
          </h2>
          {tokens.length > 0 ? (
            <span className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {tokens.length} connected
            </span>
          ) : null}
        </div>
        <div className="p-4">
          {isLoadingTokens ? (
            <div className="flex flex-col gap-2">
              <div className="skeleton-block h-16 rounded-lg" />
            </div>
          ) : tokens.length === 0 ? (
            <p className="m-0 py-5 text-center text-[12.5px] text-muted-foreground">
              No active OAuth 2.1 MCP connections yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {tokens.map((tok) => (
                <div
                  key={tok.id}
                  className="rounded-lg border border-border bg-background px-4 py-3.5 transition-colors hover:border-border-hover"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13.5px] font-semibold text-foreground">
                        {tok.clientName}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-[11.5px] text-muted-foreground">
                        Connected {formatDate(tok.createdAt)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Revoke ${tok.clientName}`}
                        title="Revoke OAuth connection"
                        disabled={isRevokingToken}
                        onClick={() => onRevokeToken(tok.id)}
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash
                          className="h-3.5 w-3.5"
                          trigger="parent"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  </div>
                  {tok.scopes.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {tok.scopes.map((scope) => (
                        <span
                          key={scope}
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium",
                            scope.endsWith(":delete")
                              ? "border-destructive-border bg-destructive-bg text-destructive"
                              : "border-border bg-surface text-secondary",
                          )}
                        >
                          {scope}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface-sub p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-[14.5px] font-semibold text-foreground">
              Public CLI &amp; Agent Skill
            </h2>
            <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-muted-foreground">
              Create an API key in the{" "}
              <strong className="font-medium text-foreground">API keys</strong>{" "}
              section, then run:
            </p>
          </div>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() =>
              copyText("cli-skill", cliSkillSnippet, "CLI commands copied.")
            }
            className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px]"
          >
            {copiedId === "cli-skill" ? (
              <>
                <Check className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" trigger="parent" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </Button>
        </div>
        <pre className="m-0 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[11.5px] leading-[1.6] text-foreground">
          {cliSkillSnippet}
        </pre>
      </div>
    </div>
  );
}
