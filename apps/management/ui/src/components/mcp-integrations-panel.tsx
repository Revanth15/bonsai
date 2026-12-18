import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Plug,
  Plus,
  Terminal,
  Trash,
} from "kubai-icons-react/line";
import { toast } from "sonner";
import type { CreatedApiKey } from "../../../../../packages/contracts/src/index";
import {
  SettingsCardList,
  SettingsCardSection,
} from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  AI_PROVIDERS,
  usePreferredAiProvider,
  type AiProviderConfig,
} from "@/lib/ai-providers";
import { cn, formatDate } from "@/lib/utils";

export interface ConnectedOAuthToken {
  id: string;
  clientName: string;
  scopes: string[];
  createdAt: string;
}

export interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
}

interface McpIntegrationsPanelProps {
  tokens: ConnectedOAuthToken[];
  isLoadingTokens: boolean;
  isRevokingToken: boolean;
  onRevokeToken: (tokenId: string) => void;
  apiKeys: ApiKeyItem[];
  isLoadingApiKeys: boolean;
  isCreatingApiKey: boolean;
  isRevokingApiKey: boolean;
  newKeyName: string;
  onNewKeyNameChange: (value: string) => void;
  onCreateKey: (event: FormEvent<HTMLFormElement>) => void;
  onRevokeKey: (keyId: string) => void;
  revealedKey: CreatedApiKey | null;
  copiedKey: boolean;
  onCopyRevealedKey: () => void;
  onDismissRevealedKey: () => void;
  activeWorkspaceName: string;
}

const tokenDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatTokenDate(value: string): string {
  return tokenDateFormatter
    .format(new Date(value))
    .replace(/,/g, "")
    .toUpperCase();
}

function formatMaskedKeyPrefix(prefix: string): string {
  if (prefix.startsWith("hd_live_") && prefix.length > 12) {
    return `hd_live_...${prefix.slice(-4)}`;
  }
  return `${prefix}...`;
}

type AgentTabId =
  | "claude-code"
  | "claude-web"
  | "claude-desktop"
  | "chatgpt"
  | "codex"
  | "gemini-web"
  | "gemini-cli"
  | "cursor"
  | "other";

interface AgentTabConfig {
  id: AgentTabId;
  label: string;
  icon: ReactNode;
  windowTitle: string;
  windowIcon: ReactNode;
  commandOrBox?:
    | { kind: "command"; value: string }
    | { kind: "other"; url: string; transport: string };
  steps: ReactNode[];
  primaryButton:
    | { kind: "copy"; label: string; copyValue: string; toastText: string }
    | { kind: "deeplink"; label: string; href: string; toastText: string }
    | {
        kind: "external";
        label: string;
        href: string;
        copyValue: string;
        toastText: string;
      };
  secondaryCopy?: {
    label: string;
    copyValue: string;
    toastText: string;
  };
  matchPatterns: string[];
}

function encodeBase64(value: string): string {
  try {
    return btoa(unescape(encodeURIComponent(value)));
  } catch {
    return btoa(value);
  }
}

function DottedMatrixIcon() {
  return (
    <svg
      width="28"
      height="18"
      viewBox="0 0 28 18"
      fill="currentColor"
      className="text-muted-foreground/35"
      aria-hidden="true"
    >
      {[2, 7, 12, 17, 22, 26].map((cx) =>
        [3, 9, 15].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.35" />),
      )}
    </svg>
  );
}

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

function PreviewWindow({
  tabId,
  mcpUrl,
  jsonConfig,
}: {
  tabId: AgentTabId;
  mcpUrl: string;
  jsonConfig: string;
}) {
  if (tabId === "claude-code") {
    return (
      <div className="flex h-[272px] flex-col justify-between px-5 py-4 font-mono text-[11.5px] leading-[1.55] text-neutral-800">
        <div className="mcp-stagger-rows">
          <div className="mb-3 flex items-center gap-3">
            <ClaudeMascotIcon className="h-8 w-8 shrink-0 text-[#c96442]" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-sans text-[12.5px] font-semibold text-neutral-900">
                  Claude Code
                </span>
                <span className="text-[11px] text-neutral-400">v2.1.332</span>
              </div>
              <div className="text-[11px] text-neutral-500">
                Opus 5.5 with high effort · Claude Max
              </div>
              <div className="text-[11px] text-neutral-400">~/Study/Organic-Chem</div>
            </div>
          </div>

          <div className="mb-2.5 rounded bg-neutral-100 px-2.5 py-1.5 text-neutral-800">
            <span className="mr-1.5 text-neutral-400">&gt;</span>
            What should I review from Organic Chem today?
          </div>

          <div className="mb-2 pl-2.5 text-neutral-500">
            Called <span className="font-semibold text-neutral-800">bonsai</span> 2 times
          </div>

          <div className="flex items-start gap-2 pl-1 text-neutral-800">
            <span className="mt-[2px] text-[10px] text-neutral-900">●</span>
            <span>
              Carbocation rearrangements have your lowest accuracy (42%). I created a
              10-question drill in Organic Chem and queued 8 due flashcards.
            </span>
          </div>
        </div>

        <div className="mcp-stagger-rows">
          <div className="border-y border-neutral-200 py-1.5 text-neutral-800">
            <span className="mr-1.5 text-neutral-400">&gt;</span>
            <span className="inline-block h-3.5 w-2 translate-y-[2px] bg-neutral-900" />
          </div>
          <div className="mt-1.5 text-[10.5px] text-neutral-500">
            ▸▸ auto mode on <span className="text-neutral-400">(shift+tab to cycle)</span>
          </div>
        </div>
      </div>
    );
  }

  if (tabId === "cursor") {
    return (
      <div className="flex h-[272px] flex-col justify-between px-5 py-4 font-mono text-[11.5px] leading-[1.55] text-neutral-800">
        <div className="mcp-stagger-rows">
          <div className="mb-2.5 flex items-center justify-between text-[11px] text-neutral-400">
            <span>main ~/Study/Organic-Chem</span>
            <span>18k / 300k</span>
          </div>

          <div className="mb-3 flex items-center justify-between rounded bg-neutral-100 px-2.5 py-1.5 text-neutral-800">
            <span>
              <span className="mr-1.5 text-neutral-400">&gt;</span>
              What should I review from Organic Chem today?
            </span>
            <span className="text-[10.5px] text-neutral-400">4:18 PM</span>
          </div>

          <div className="mb-2 flex items-center gap-1.5 pl-1 text-neutral-500">
            <span className="text-[10px] text-neutral-400">◆</span>
            <span className="font-semibold text-neutral-700">Called</span> 2 tools
          </div>

          <div className="border-l-2 border-neutral-200 pl-3 text-neutral-800">
            Carbocation rearrangements have your lowest accuracy (42%). I created a
            10-question drill in Organic Chem and queued 8 due flashcards.
          </div>
        </div>

        <div className="mcp-stagger-rows">
          <div className="relative rounded-md border border-neutral-300 px-2.5 py-2">
            <span className="mr-1.5 text-neutral-400">&gt;</span>
            <span className="inline-block h-3.5 w-2 translate-y-[2px] bg-neutral-900" />
            <span className="absolute right-2.5 -bottom-2 bg-white px-1.5 text-[10.5px] text-neutral-400">
              Opus 5.5 · always-approve
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[10.5px] text-neutral-400">
            <span>
              <strong className="font-semibold text-neutral-600">Shift+Tab</strong>:mode{" "}
              <strong className="ml-2 font-semibold text-neutral-600">Ctrl+.</strong>:shortcuts
            </span>
            <span>[unified]</span>
          </div>
        </div>
      </div>
    );
  }

  if (tabId === "codex" || tabId === "gemini-cli") {
    const isCodex = tabId === "codex";
    return (
      <div className="flex h-[272px] flex-col justify-between px-5 py-4 font-mono text-[11.5px] leading-[1.55] text-neutral-800">
        <div className="mcp-stagger-rows">
          <div className="mb-3 flex items-start justify-between">
            <div>
              <div className="text-neutral-900">
                <span className="mr-1.5 text-neutral-400">&gt;_</span>
                <span className="font-semibold">
                  {isCodex ? "OpenAI Codex" : "Gemini CLI"}
                </span>{" "}
                <span className="text-neutral-400">
                  {isCodex ? "(v0.172.0)" : "(v0.28.4)"}
                </span>
              </div>
              <div className="pl-5 text-[11px] text-neutral-400">~/Study/Organic-Chem</div>
            </div>
            <span className="text-[11px] text-neutral-400">
              {isCodex ? "Sol 6.1 · high" : "Gemini 3.1 Pro"}
            </span>
          </div>

          <div className="mb-2.5 rounded bg-neutral-100 px-2.5 py-1.5 text-neutral-800">
            <span className="mr-1.5 text-neutral-400">&gt;</span>
            What should I review from Organic Chem today?
          </div>

          <div className="mb-2.5 pl-1">
            <div className="text-neutral-800">
              <span className="mr-1.5 text-neutral-900">•</span>
              <span className="font-semibold">Called</span>{" "}
              bonsai.get_missed_questions(&#123;"subject":"Organic Chem"&#125;)
            </div>
            <div className="truncate pl-3.5 text-[10.5px] text-neutral-400">
              └ &#123;"weakTopics":["Hydride shifts (42%)","E1 vs SN1 (58%)"]&#125;
            </div>
          </div>

          <div className="flex items-start gap-2 pl-1 text-neutral-800">
            <span className="text-neutral-400">•</span>
            <span>
              Carbocation rearrangements have your lowest accuracy (42%). I created a
              10-question drill in Organic Chem and queued 8 due flashcards.
            </span>
          </div>
        </div>

        <div className="mcp-stagger-rows">
          <div className="text-neutral-800">
            <span className="mr-1.5 text-neutral-400">&gt;</span>
            <span className="inline-block h-3.5 w-2 translate-y-[2px] bg-neutral-900" />
            <span className="ml-1 text-neutral-400">
              {isCodex ? "Ask Codex to do anything" : "Type a message or @file"}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between pl-3.5 text-[10.5px] text-neutral-400">
            <span>? for shortcuts</span>
            <span>100% context left</span>
          </div>
        </div>
      </div>
    );
  }

  if (
    tabId === "claude-web" ||
    tabId === "claude-desktop" ||
    tabId === "chatgpt" ||
    tabId === "gemini-web"
  ) {
    const modelLabel =
      tabId === "chatgpt"
        ? "ChatGPT Sol 6.1"
        : tabId === "gemini-web"
          ? "Gemini 3.1 Pro"
          : "Claude Opus 5.5";
    return (
      <div className="flex h-[272px] flex-col justify-between px-5 py-4 text-[12px] leading-[1.55] text-neutral-800">
        <div className="mcp-stagger-rows">
          <div className="mb-2.5 flex justify-end">
            <span className="rounded-xl bg-neutral-100 px-3 py-1.5 text-[11.5px] text-neutral-900">
              What should I review from Organic Chem today?
            </span>
          </div>

          <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] text-neutral-500">
            <span className="text-emerald-600">✓</span>
            <span>
              Ran <strong className="font-medium text-neutral-800">get_missed_questions</strong>{" "}
              <span className="text-neutral-400">– bonsai (MCP Server)</span>
            </span>
          </div>

          <div className="mb-2 flex items-center gap-1.5 text-[11.5px] text-neutral-500">
            <span className="text-emerald-600">✓</span>
            <span>
              Ran <strong className="font-medium text-neutral-800">create_quiz</strong>{" "}
              <span className="text-neutral-400">– Organic Chem · 10 Qs</span>
            </span>
          </div>

          <p className="mb-2 text-[12px] text-neutral-800">
            Carbocation rearrangements have your lowest accuracy (42%), followed
            by E1 vs SN1 (58%). I built a 10-question timed drill and queued 8
            due flashcards from Lecture 09.
          </p>

          <div className="text-[11.5px] text-neutral-500">
            Open drill:{" "}
            <span className="font-medium text-emerald-700 underline underline-offset-2">
              app.mybonsai.space/spaces/organic-chem
            </span>
          </div>
        </div>

        <div className="mcp-row-enter rounded-lg border border-neutral-200 px-3 py-2" style={{ animationDelay: "140ms" }}>
          <div className="text-[11.5px] text-neutral-400">
            Ask a follow-up or create a quiz…
          </div>
          <div className="mt-2 flex items-center justify-between text-[10.5px] text-neutral-500">
            <span>{modelLabel} · Bonsai MCP</span>
            <span>➤</span>
          </div>
        </div>
      </div>
    );
  }

  // "other" — clean mcp.json preview
  const lines = jsonConfig.split("\n");
  return (
    <div className="flex h-[272px] flex-col justify-between px-5 py-4 font-mono text-[11.5px] leading-[1.6] text-neutral-700">
      <div className="mcp-stagger-rows">
        {lines.map((line, idx) => (
          <div key={idx} className="flex gap-4">
            <span className="w-4 shrink-0 select-none text-right text-neutral-300">
              {idx + 1}
            </span>
            <span className="whitespace-pre text-neutral-800">
              {line.replace(mcpUrl, mcpUrl)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-neutral-100 pt-2 text-[10.5px] text-neutral-400">
        <span>JSON · UTF-8</span>
        <span>Streamable HTTP · OAuth 2.1 PKCE</span>
      </div>
    </div>
  );
}

export function McpIntegrationsPanel({
  tokens,
  isLoadingTokens,
  isRevokingToken,
  onRevokeToken,
  apiKeys,
  isLoadingApiKeys,
  isCreatingApiKey,
  isRevokingApiKey,
  newKeyName,
  onNewKeyNameChange,
  onCreateKey,
  onRevokeKey,
  revealedKey,
  copiedKey: copiedRevealedKey,
  onCopyRevealedKey,
  onDismissRevealedKey,
  activeWorkspaceName,
}: McpIntegrationsPanelProps) {
  const [preferredProvider, setPreferredProvider] = usePreferredAiProvider();
  const [selectedTab, setSelectedTab] = useState<AgentTabId>("claude-code");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showNewTokenModal, setShowNewTokenModal] = useState(false);
  const redirectTimersRef = useRef<{ interval?: number; timeout?: number }>({});
  const mcpUrl = "https://app.mybonsai.space/mcp";
  void activeWorkspaceName;

  const activeApiKeyCount = useMemo(
    () => apiKeys.filter((k) => !k.revokedAt).length,
    [apiKeys],
  );

  const isTokenModalOpen = showNewTokenModal || Boolean(revealedKey);

  const handleCloseTokenModal = () => {
    setShowNewTokenModal(false);
    if (revealedKey) {
      onDismissRevealedKey();
    } else {
      onNewKeyNameChange("");
    }
  };

  const clearRedirectTimers = () => {
    if (redirectTimersRef.current.interval !== undefined) {
      window.clearInterval(redirectTimersRef.current.interval);
      redirectTimersRef.current.interval = undefined;
    }
    if (redirectTimersRef.current.timeout !== undefined) {
      window.clearTimeout(redirectTimersRef.current.timeout);
      redirectTimersRef.current.timeout = undefined;
    }
  };

  useEffect(() => clearRedirectTimers, []);

  const prettyJsonConfig = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            bonsai: {
              type: "http",
              url: mcpUrl,
            },
          },
        },
        null,
        2,
      ),
    [mcpUrl],
  );

  const tabs = useMemo<AgentTabConfig[]>(() => {
    const cursorConfig = JSON.stringify({ url: mcpUrl });
    const cursorDeepLink = `cursor://anysphere.cursor-deeplink/mcp/install?name=bonsai&config=${encodeURIComponent(encodeBase64(cursorConfig))}`;

    const claudeCmd = `claude mcp add --transport http --scope user bonsai ${mcpUrl}`;
    const codexCmd = `codex mcp add bonsai --url ${mcpUrl}`;
    const geminiCmd = `gemini mcp add --transport http bonsai ${mcpUrl}`;

    return [
      {
        id: "claude-code",
        label: "Claude Code",
        icon: <ClaudeMascotIcon className="h-3.5 w-3.5" />,
        windowTitle: "bonsai — claude",
        windowIcon: <ClaudeMascotIcon className="h-3.5 w-3.5 text-neutral-500" />,
        commandOrBox: { kind: "command", value: claudeCmd },
        steps: [
          <>Copy and run the command above in your terminal.</>,
          <>
            Open Claude Code, run <code className="font-mono text-foreground">/mcp</code>, and select{" "}
            <strong className="font-medium text-foreground">bonsai</strong> to sign in.
          </>,
          <>Start asking about your notes, weak topics, flashcards, or quizzes.</>,
        ],
        primaryButton: {
          kind: "copy",
          label: "Copy command",
          copyValue: claudeCmd,
          toastText: "Claude Code command copied.",
        },
        matchPatterns: ["claude code", "claude-code"],
      },
      {
        id: "claude-web",
        label: "Claude.ai",
        icon: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        windowTitle: "bonsai — claude.ai",
        windowIcon: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        commandOrBox: { kind: "command", value: mcpUrl },
        steps: [
          <>
            Copy the MCP URL above, or click{" "}
            <strong className="font-medium text-foreground">Add to Claude.ai</strong> to copy and open Connectors.
          </>,
          <>
            In Claude.ai, go to{" "}
            <strong className="font-medium text-foreground">Settings → Connectors</strong> and click{" "}
            <strong className="font-medium text-foreground">Add custom connector</strong>.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong>, paste the URL, add it, then click{" "}
            <strong className="font-medium text-foreground">Connect</strong> to sign in.
          </>,
        ],
        primaryButton: {
          kind: "external",
          label: "Add to Claude.ai",
          href: "https://claude.ai/settings/connectors",
          copyValue: mcpUrl,
          toastText: "MCP URL copied — paste it in Claude Connectors.",
        },
        matchPatterns: ["claude.ai", "claude"],
      },
      {
        id: "claude-desktop",
        label: "Claude Desktop",
        icon: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        windowTitle: "bonsai — claude desktop",
        windowIcon: (
          <img
            src="/logos/claude.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        commandOrBox: {
          kind: "command",
          value: `{ "mcpServers": { "bonsai": { "type": "http", "url": "${mcpUrl}" } } }`,
        },
        steps: [
          <>
            Click <strong className="font-medium text-foreground">Copy config</strong> and open your{" "}
            <code className="font-mono text-foreground">claude_desktop_config.json</code> file.
          </>,
          <>
            Paste the <code className="font-mono text-foreground">bonsai</code> entry under{" "}
            <code className="font-mono text-foreground">mcpServers</code> and save.
          </>,
          <>Restart Claude Desktop, then authorize Bonsai when prompted.</>,
        ],
        primaryButton: {
          kind: "copy",
          label: "Copy config",
          copyValue: prettyJsonConfig,
          toastText: "Claude Desktop JSON config copied.",
        },
        matchPatterns: ["claude desktop", "claude-desktop"],
      },
      {
        id: "chatgpt",
        label: "ChatGPT",
        icon: (
          <img
            src="/logos/openai.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain dark:invert"
          />
        ),
        windowTitle: "bonsai — chatgpt",
        windowIcon: (
          <img
            src="/logos/openai.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        commandOrBox: { kind: "command", value: mcpUrl },
        steps: [
          <>
            Copy the MCP URL above, or click{" "}
            <strong className="font-medium text-foreground">Add to ChatGPT</strong> to copy and open Connectors.
          </>,
          <>
            In ChatGPT, open{" "}
            <strong className="font-medium text-foreground">Settings → Apps &amp; Connectors</strong> (enable{" "}
            <strong className="font-medium text-foreground">Developer mode</strong> under Advanced if needed) and click{" "}
            <strong className="font-medium text-foreground">Create</strong>.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong>, paste the MCP URL, select{" "}
            <strong className="font-medium text-foreground">OAuth</strong>, and click{" "}
            <strong className="font-medium text-foreground">Create</strong> to sign in.
          </>,
        ],
        primaryButton: {
          kind: "external",
          label: "Add to ChatGPT",
          href: "https://chatgpt.com/#settings/Connectors",
          copyValue: mcpUrl,
          toastText: "MCP URL copied — paste it in ChatGPT Connectors.",
        },
        matchPatterns: ["chatgpt", "openai"],
      },
      {
        id: "codex",
        label: "Codex",
        icon: (
          <img
            src="/logos/codex.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-[3px] object-cover"
          />
        ),
        windowTitle: "bonsai — codex",
        windowIcon: (
          <img
            src="/logos/codex.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-[3px] object-cover"
          />
        ),
        commandOrBox: { kind: "command", value: codexCmd },
        steps: [
          <>Copy and run the command above in your terminal.</>,
          <>Codex opens your browser — sign in to Bonsai and approve access.</>,
          <>Ask Codex to inspect your notes, missed questions, or build drills.</>,
        ],
        primaryButton: {
          kind: "copy",
          label: "Copy command",
          copyValue: codexCmd,
          toastText: "Codex command copied.",
        },
        matchPatterns: ["codex"],
      },
      {
        id: "gemini-web",
        label: "Gemini",
        icon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        windowTitle: "bonsai — gemini.google.com",
        windowIcon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        commandOrBox: { kind: "command", value: mcpUrl },
        steps: [
          <>
            Copy the MCP URL above, or click{" "}
            <strong className="font-medium text-foreground">Add to Gemini</strong> to copy and open Apps.
          </>,
          <>
            In Gemini, open{" "}
            <strong className="font-medium text-foreground">Settings → Apps / Extensions</strong> and choose{" "}
            <strong className="font-medium text-foreground">Add custom MCP</strong>.
          </>,
          <>
            Name it <strong className="font-medium text-foreground">Bonsai</strong>, paste the URL, and complete the OAuth sign-in prompt.
          </>,
        ],
        primaryButton: {
          kind: "external",
          label: "Add to Gemini",
          href: "https://gemini.google.com/apps",
          copyValue: mcpUrl,
          toastText: "MCP URL copied — paste it in Gemini Connectors.",
        },
        matchPatterns: ["gemini", "google"],
      },
      {
        id: "gemini-cli",
        label: "Gemini CLI",
        icon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        windowTitle: "bonsai — gemini cli",
        windowIcon: (
          <img
            src="/logos/gemini.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        commandOrBox: { kind: "command", value: geminiCmd },
        steps: [
          <>Copy and run the command above in your terminal.</>,
          <>Authorize Bonsai via OAuth when your browser opens.</>,
          <>Use Gemini CLI to query your notes, quizzes, and flashcard decks.</>,
        ],
        primaryButton: {
          kind: "copy",
          label: "Copy command",
          copyValue: geminiCmd,
          toastText: "Gemini CLI command copied.",
        },
        matchPatterns: ["gemini", "google"],
      },
      {
        id: "cursor",
        label: "Cursor",
        icon: (
          <img
            src="/logos/cursor.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain dark:invert"
          />
        ),
        windowTitle: "bonsai — cursor",
        windowIcon: (
          <img
            src="/logos/cursor.svg"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 object-contain"
          />
        ),
        steps: [
          <>
            Click <strong className="font-medium text-foreground">Add to Cursor</strong> to open Cursor with Bonsai pre-filled.
          </>,
          <>
            Select <strong className="font-medium text-foreground">Install</strong> in the Cursor MCP prompt.
          </>,
          <>Complete the Bonsai OAuth sign-in in your browser.</>,
        ],
        primaryButton: {
          kind: "deeplink",
          label: "Add to Cursor",
          href: cursorDeepLink,
          toastText: "Opening Cursor to add Bonsai MCP…",
        },
        matchPatterns: ["cursor"],
      },
      {
        id: "other",
        label: "Other",
        icon: <Plug className="h-3.5 w-3.5" aria-hidden="true" />,
        windowTitle: "mcp.json",
        windowIcon: <Plug className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />,
        commandOrBox: {
          kind: "other",
          url: mcpUrl,
          transport: "Streamable HTTP",
        },
        steps: [
          <>
            Open your MCP client&apos;s custom connector settings or{" "}
            <code className="font-mono text-foreground">mcp.json</code>.
          </>,
          <>
            Add Bonsai using <strong className="font-medium text-foreground">Streamable HTTP</strong> and the Server URL above (or click{" "}
            <strong className="font-medium text-foreground">Copy JSON</strong>).
          </>,
          <>Complete OAuth 2.1 PKCE sign-in when your client connects.</>,
        ],
        primaryButton: {
          kind: "copy",
          label: "Copy URL",
          copyValue: mcpUrl,
          toastText: "MCP server URL copied.",
        },
        secondaryCopy: {
          label: "Copy JSON",
          copyValue: prettyJsonConfig,
          toastText: "MCP JSON config copied.",
        },
        matchPatterns: [],
      },
    ];
  }, [mcpUrl, prettyJsonConfig]);

  const activeTab = tabs.find((t) => t.id === selectedTab) ?? tabs[0];
  const cliSkillSnippet = `python3 skills/html-daemon/scripts/html_daemon.py login --api-key hd_live_...\npython3 skills/html-daemon/scripts/html_daemon.py upload-quiz ./quiz.json`;

  const copyText = async (key: string, text: string, message?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(message ?? "Copied to clipboard.");
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  };

  const handlePrimaryAction = async (tab: AgentTabConfig) => {
    const action = tab.primaryButton;
    if (action.kind === "deeplink") {
      window.location.href = action.href;
      toast.success(action.toastText);
      return;
    }

    if (action.kind === "external") {
      clearRedirectTimers();
      try {
        await navigator.clipboard.writeText(action.copyValue);
        setCopiedKey(`primary-${tab.id}`);
        window.setTimeout(() => {
          setCopiedKey((current) =>
            current === `primary-${tab.id}` ? null : current,
          );
        }, 2200);
      } catch {
        toast.error("Unable to copy MCP URL.");
      }

      const toastId = `mcp-redirect-${tab.id}`;
      let remaining = 2;
      const renderMessage = (secs: number) =>
        `MCP URL copied — paste it in ${tab.label} Connectors. Redirecting in ${secs}s…`;

      toast.success(renderMessage(remaining), {
        id: toastId,
        duration: 2600,
      });

      redirectTimersRef.current.interval = window.setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          toast.success(renderMessage(remaining), {
            id: toastId,
            duration: 2000,
          });
        }
      }, 1000);

      redirectTimersRef.current.timeout = window.setTimeout(() => {
        clearRedirectTimers();
        toast.success(`Opening ${tab.label} Connectors…`, {
          id: toastId,
          duration: 1500,
        });
        window.open(action.href, "_blank", "noopener,noreferrer");
      }, 2000);
      return;
    }

    await copyText(`primary-${tab.id}`, action.copyValue, action.toastText);
  };

  const connectedToken = useMemo(() => {
    if (activeTab.matchPatterns.length === 0) {
      return tokens.length > 0 ? tokens[0] : undefined;
    }
    return tokens.find((tok) => {
      const normalized = tok.clientName.toLowerCase();
      return activeTab.matchPatterns.some((pattern) =>
        normalized.includes(pattern),
      );
    });
  }, [activeTab, tokens]);

  const handleSelectProvider = (provider: AiProviderConfig) => {
    if (provider.id === preferredProvider) return;
    setPreferredProvider(provider.id, {
      onSuccess: () => {
        toast.success(`Default AI provider set to ${provider.name}.`);
      },
    });
  };

  const handleProviderKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % AI_PROVIDERS.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + AI_PROVIDERS.length) % AI_PROVIDERS.length;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextProvider = AI_PROVIDERS[nextIndex];
    handleSelectProvider(nextProvider);
    const group = event.currentTarget.closest('[role="radiogroup"]');
    const nextButton = group?.querySelector<HTMLButtonElement>(
      `[data-testid="provider-option-${nextProvider.id}"]`,
    );
    nextButton?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <SettingsCardSection
        id="preferred-ai-provider-section"
        title="Default AI provider"
        caption="Shown as the primary Review & Grade button after quizzes. Other providers remain available from the menu beside it."
      >
        <div
          role="radiogroup"
          aria-label="Default AI provider"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
        >
          {AI_PROVIDERS.map((provider, index) => {
            const selected = preferredProvider === provider.id;
            return (
              <button
                key={provider.id}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                data-testid={`provider-option-${provider.id}`}
                onClick={() => handleSelectProvider(provider)}
                onKeyDown={(e) => handleProviderKeyDown(e, index)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors",
                  selected
                    ? provider.selectedCardClass
                    : "border-border bg-background hover:bg-surface-hover",
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-surface">
                    <img
                      src={provider.logo}
                      alt=""
                      aria-hidden="true"
                      className={cn(
                        "h-4 w-4 object-contain",
                        provider.surfaceLogoClass,
                      )}
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-foreground">
                      {provider.name}
                    </div>
                    <div className="truncate text-[11.5px] text-muted-foreground">
                      {provider.vendor}
                    </div>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                    selected
                      ? cn("border-transparent", provider.selectedBadgeClass)
                      : "border-border-strong bg-surface",
                  )}
                >
                  {selected ? (
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </SettingsCardSection>

      <div className="flex flex-col gap-3">
        {/* Top bar above the MCP card */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="m-0 text-[15px] font-semibold tracking-tight text-foreground">
            Connect an AI tool
          </h2>
          <button
            type="button"
            onClick={() => copyText("top-mcp-url", mcpUrl, "MCP server URL copied.")}
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1 font-mono text-[12.5px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
            title="Copy Streamable HTTP MCP URL"
          >
            <span className="truncate">{mcpUrl}</span>
            {copiedKey === "top-mcp-url" ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-primary-text" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="overflow-hidden rounded-3xl border border-border bg-surface-sub">
        {/* Top live macOS window preview stage */}
        <div className="border-b border-border bg-background/80 px-3 pt-3">
          <div className="overflow-hidden rounded-t-xl border border-b-0 border-border/60 bg-white shadow-lg">
            <div className="relative flex items-center justify-center border-b border-neutral-100 px-3.5 py-2.5">
              <div className="absolute left-3.5 flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-neutral-200" />
                <span className="h-2.5 w-2.5 rounded-full bg-neutral-200" />
                <span className="h-2.5 w-2.5 rounded-full bg-neutral-200" />
              </div>
              <div
                key={activeTab.id}
                className="mcp-row-enter flex items-center gap-1.5 font-mono text-[11.5px] font-medium text-neutral-600"
              >
                {activeTab.windowIcon}
                <span>{activeTab.windowTitle}</span>
              </div>
            </div>
            <PreviewWindow
              key={activeTab.id}
              tabId={activeTab.id}
              mcpUrl={mcpUrl}
              jsonConfig={prettyJsonConfig}
            />
          </div>
        </div>

        {/* Bottom interactive setup card */}
        <div className="p-4 sm:p-4">
          <h2 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
            Connect your AI agent
          </h2>
          <p className="mt-1 mb-4 max-w-xl text-[13px] leading-[1.55] text-muted-foreground">
            Your agent can read your notes, inspect missed quiz questions, and
            create flashcards or timed drills directly in Bonsai.
          </p>

          {/* Segmented agent tabs */}
          <div
            role="tablist"
            aria-label="Choose AI agent"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-border bg-background p-1"
          >
            {tabs.map((tab) => {
              const isSelected = tab.id === activeTab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedTab(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors",
                    isSelected
                      ? "bg-surface-active text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Command / endpoint + step-by-step setup */}
          <div
            key={activeTab.id}
            className="mcp-stagger-rows mt-4 flex min-h-[144px] flex-col gap-3.5"
          >
            {activeTab.commandOrBox?.kind === "command" ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2.5">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[12.5px] text-foreground">
                  {activeTab.commandOrBox.value}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      `inline-${activeTab.id}`,
                      activeTab.commandOrBox!.kind === "command"
                        ? activeTab.commandOrBox!.value
                        : mcpUrl,
                      `${activeTab.label} snippet copied.`,
                    )
                  }
                  aria-label={`Copy ${activeTab.label} snippet`}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  {copiedKey === `inline-${activeTab.id}` ? (
                    <Check className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            ) : activeTab.commandOrBox?.kind === "other" ? (
              <div className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg border border-border bg-background px-4 py-2.5 text-[12.5px]">
                <span className="text-muted-foreground">Server URL</span>
                <code className="truncate font-mono text-foreground">
                  {activeTab.commandOrBox.url}
                </code>
                <span className="text-muted-foreground">Transport</span>
                <code className="font-mono text-foreground">
                  {activeTab.commandOrBox.transport}
                </code>
              </div>
            ) : (
              <div className="grid grid-cols-[auto_1fr] gap-x-6 rounded-lg border border-border bg-background px-4 py-2.5 text-[12.5px]">
                <span className="text-muted-foreground">Server URL</span>
                <code className="truncate font-mono text-foreground">{mcpUrl}</code>
              </div>
            )}

            <ol className="m-0 flex list-none flex-col gap-2 p-0 text-[12.5px] leading-[1.5] text-muted-foreground">
              {activeTab.steps.map((step, index) => (
                <li key={index} className="flex items-start gap-2.5">
                  <span className="mt-[2px] inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-border bg-background font-mono text-[10px] font-medium text-secondary">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Footer CTA + connection indicator */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrimaryAction(activeTab)}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-foreground px-4 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {copiedKey === `primary-${activeTab.id}` ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <span>{activeTab.primaryButton.label}</span>
                    {activeTab.primaryButton.kind === "deeplink" ||
                    activeTab.primaryButton.kind === "external" ? (
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : null}
                  </>
                )}
              </button>

              {activeTab.secondaryCopy ? (
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      `secondary-${activeTab.id}`,
                      activeTab.secondaryCopy!.copyValue,
                      activeTab.secondaryCopy!.toastText,
                    )
                  }
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  {copiedKey === `secondary-${activeTab.id}` ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <span>{activeTab.secondaryCopy.label}</span>
                  )}
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 text-[12px]">
              {connectedToken ? (
                <>
                  <span
                    className="h-2 w-2 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span className="text-secondary">
                    Connected · {formatDate(connectedToken.createdAt)}
                  </span>
                </>
              ) : (
                <>
                  <span
                    className="h-2 w-2 rounded-full bg-muted-foreground/50"
                    aria-hidden="true"
                  />
                  <span className="text-muted-foreground">Not connected yet</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Connected apps */}
      <SettingsCardSection
        title="Connected apps"
        noPadding
        action={
          tokens.length > 0 ? (
            <span className="inline-flex items-center rounded-full border border-border bg-surface-sub px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {tokens.length} connected
            </span>
          ) : null
        }
      >
        {isLoadingTokens ? (
          <div className="flex flex-col gap-2 p-4">
            <div className="skeleton-block h-16 rounded-lg" />
          </div>
        ) : tokens.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-7 text-center">
            <DottedMatrixIcon />
            <div className="mt-1 font-mono text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              No apps connected
            </div>
            <p className="m-0 text-[12.5px] text-muted-foreground">
              Connect an AI tool above and it appears here.
            </p>
          </div>
        ) : (
          <SettingsCardList>
            {tokens.map((tok) => (
              <div key={tok.id} className="px-4 py-4 sm:px-5">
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
          </SettingsCardList>
        )}
      </SettingsCardSection>

      {/* API tokens */}
      <SettingsCardSection
        title="API tokens"
        noPadding
        action={
          <div className="flex items-center gap-3">
            {apiKeys.length > 0 ? (
              <span className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                {String(activeApiKeyCount).padStart(2, "0")} active
              </span>
            ) : null}
            <button
              id="open-new-token-btn"
              type="button"
              onClick={() => {
                if (revealedKey) onDismissRevealedKey();
                setShowNewTokenModal(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New token</span>
            </button>
          </div>
        }
        caption="Tokens are for scripts and agents that run with no one to sign in. A token reaches the whole workspace until you revoke it."
      >
        {isLoadingApiKeys ? (
          <div className="flex flex-col gap-2 p-4">
            <div className="skeleton-block h-16 rounded-lg" />
            <div className="skeleton-block h-16 rounded-lg" />
          </div>
        ) : apiKeys.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-7 text-center">
            <DottedMatrixIcon />
            <div className="mt-1 font-mono text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              No tokens
            </div>
            <p className="m-0 text-[12.5px] text-muted-foreground">
              Create a token to authenticate with the Bonsai API.
            </p>
          </div>
        ) : (
          <SettingsCardList>
            {apiKeys.map((key) => {
              const isRevoked = Boolean(key.revokedAt);
              return (
                <div
                  key={key.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5"
                >
                  <div className="min-w-0">
                    <div
                      className={cn(
                        "truncate text-[13.5px] font-medium",
                        isRevoked ? "text-muted-foreground" : "text-foreground",
                      )}
                    >
                      {key.name}
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] tracking-[0.1em] text-muted-foreground uppercase">
                      {key.lastUsedAt
                        ? `Last used ${formatTokenDate(key.lastUsedAt)}`
                        : `Created ${formatTokenDate(key.createdAt)}`}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span
                        className={cn(
                          "truncate font-mono text-[12px]",
                          isRevoked
                            ? "text-muted-foreground/65"
                            : "text-secondary",
                        )}
                      >
                        {key.id}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `token-id-${key.id}`,
                            key.id,
                            "Token ID copied.",
                          )
                        }
                        aria-label={`Copy token ID for ${key.name}`}
                        title="Copy token ID"
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        {copiedKey === `token-id-${key.id}` ? (
                          <Check
                            className="h-3.5 w-3.5 text-primary-text"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <code
                      className={cn(
                        "rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[12px]",
                        isRevoked
                          ? "text-muted-foreground/55"
                          : "text-secondary",
                      )}
                    >
                      {formatMaskedKeyPrefix(key.keyPrefix)}
                    </code>

                    {!isRevoked ? (
                      <button
                        type="button"
                        aria-label={`Revoke ${key.name}`}
                        disabled={isRevokingApiKey}
                        onClick={() => onRevokeKey(key.id)}
                        className="inline-flex h-8 items-center justify-center rounded-md border border-border-strong bg-transparent px-3 font-mono text-[11px] font-medium tracking-[0.12em] text-secondary uppercase transition-colors hover:border-destructive-border hover:bg-destructive-bg hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    ) : (
                      <span className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-transparent px-3 font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground/60 uppercase select-none">
                        Revoked
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </SettingsCardList>
        )}
      </SettingsCardSection>

      {/* Two-step API token creation modal */}
      <Dialog
        id="api-token-modal"
        open={isTokenModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseTokenModal();
        }}
        className="max-w-[460px] overflow-hidden rounded-3xl border border-border-strong bg-surface-elevated p-0"
      >
        {revealedKey ? (
          <div id="revealed-api-key">
            <div className="px-6 pt-6 pb-5">
              <h3 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
                Token created
              </h3>
              <p className="mt-1 mb-0 text-[13px] leading-[1.5] text-muted-foreground">
                Copy your token now. It won&apos;t be shown again.
              </p>

              <div className="mt-5 rounded-lg border border-border bg-surface-hover/55 px-3.5 py-3">
                <code className="block overflow-x-auto whitespace-nowrap font-mono text-[13px] text-foreground select-all">
                  {revealedKey.key}
                </code>
              </div>

              <div className="mt-3.5 flex items-center gap-2 text-[12.5px]">
                <span className="shrink-0 text-muted-foreground">Token ID</span>
                <span className="min-w-0 truncate font-mono text-secondary">
                  {revealedKey.id}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      `revealed-token-id-${revealedKey.id}`,
                      revealedKey.id,
                      "Token ID copied.",
                    )
                  }
                  aria-label="Copy token ID"
                  title="Copy token ID"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                >
                  {copiedKey === `revealed-token-id-${revealedKey.id}` ? (
                    <Check
                      className="h-3.5 w-3.5 text-primary-text"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4">
              <button
                type="button"
                onClick={handleCloseTokenModal}
                className="inline-flex h-9 items-center justify-center rounded-full border border-border-strong bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                Done
              </button>
              <button
                type="button"
                onClick={onCopyRevealedKey}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 font-mono text-[11.5px] font-semibold tracking-[0.12em] text-background uppercase transition-opacity hover:opacity-90"
              >
                {copiedRevealedKey ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <span>Copy token</span>
                )}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={onCreateKey}>
            <div className="px-6 pt-6 pb-5">
              <h3 className="m-0 text-[16px] font-semibold tracking-tight text-foreground">
                Create API token
              </h3>
              <p className="mt-1 mb-0 text-[13px] leading-[1.5] text-muted-foreground">
                Give your token a name to identify it later.
              </p>

              <input
                id="new-api-key-name"
                type="text"
                data-autofocus
                autoComplete="off"
                placeholder="e.g. Production, CI/CD, Local dev"
                value={newKeyName}
                onChange={(e) => onNewKeyNameChange(e.target.value)}
                disabled={isCreatingApiKey}
                className="mt-5 w-full rounded-lg border border-border bg-surface-hover/55 px-3.5 py-2.5 text-[13.5px] text-foreground placeholder:text-muted-foreground transition-colors focus:border-border-focus focus:outline-none disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4">
              <button
                type="button"
                onClick={handleCloseTokenModal}
                disabled={isCreatingApiKey}
                className="inline-flex h-9 items-center justify-center rounded-full border border-border-strong bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                id="create-api-key-submit"
                type="submit"
                disabled={isCreatingApiKey || !newKeyName.trim()}
                className="inline-flex h-9 items-center justify-center rounded-full bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isCreatingApiKey ? "Creating…" : "Create token"}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Public CLI & Agent Skill */}
      <SettingsCardSection
        title={
          <>
            <Terminal
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Public CLI &amp; Agent Skill</span>
          </>
        }
        action={
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() =>
              copyText("cli-skill", cliSkillSnippet, "CLI commands copied.")
            }
            className="h-8 shrink-0 gap-1.5 px-2.5 text-[12px]"
          >
            {copiedKey === "cli-skill" ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-primary-text"
                  aria-hidden="true"
                />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy
                  className="h-3.5 w-3.5"
                  trigger="parent"
                  aria-hidden="true"
                />
                <span>Copy</span>
              </>
            )}
          </Button>
        }
        caption="Create an API token above, then run these commands."
      >
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <div className="relative flex items-center justify-between border-b border-border bg-surface/60 px-3.5 py-2">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
              <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
            </div>
            <span className="font-mono text-[11px] font-medium text-muted-foreground">
              zsh — html-daemon
            </span>
            <span className="font-mono text-[10.5px] text-muted-foreground/70">
              CLI
            </span>
          </div>
          <div className="overflow-x-auto px-4 py-3 font-mono text-[11.5px] leading-[1.7] text-foreground">
            {cliSkillSnippet.split("\n").map((line) => (
              <div key={line} className="whitespace-nowrap">
                <span
                  className="mr-2.5 select-none text-primary-text"
                  aria-hidden="true"
                >
                  $
                </span>
                <span>{line}</span>
              </div>
            ))}
          </div>
        </div>
      </SettingsCardSection>
    </div>
  );
}
