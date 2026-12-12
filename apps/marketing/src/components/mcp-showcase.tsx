"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import { DarkBandForestParallax } from "./bonsai-forest-parallax";
import { BONSAI_EASE, Reveal } from "./motion-primitives";

const MCP_ENDPOINT = "https://app.mybonsai.space/mcp";

interface ToolCall {
  name: string;
  args: string;
  result: string;
}

interface ChatScenario {
  id: string;
  clientId: "claude" | "chatgpt";
  client: string;
  prompt: string;
  tools: ReadonlyArray<ToolCall>;
  reply: string;
  badge: string;
}

const SCENARIOS: ReadonlyArray<ChatScenario> = [
  {
    id: "mistake-drill",
    clientId: "claude",
    client: "Claude",
    prompt:
      "Check my Organic Chem mistake bank and build a 10-question timed quiz on carbocation rearrangements.",
    tools: [
      {
        name: "bonsai.get_missed_questions",
        args: 'subject="Organic Chem"',
        result: "3 weak topics · hydride shifts (42%), E1 vs Sₙ1 (58%)",
      },
      {
        name: "bonsai.list_file_annotations",
        args: 'spaceName="Organic Chem"',
        result: "Loaded 5 highlights & 2 handwritten margin notes",
      },
      {
        name: "bonsai.create_quiz",
        args: 'title="Carbocation Rearrangements Drill", subject="Organic Chem", items=[10]',
        result: "Saved to Organic Chem · ready to practice",
      },
    ],
    reply:
      "Done! I made **Carbocation Rearrangements Drill (10 Qs, 15 min)** in *Organic Chem*, focused on the hydride shifts you missed last week.",
    badge: "Quiz saved",
  },
  {
    id: "sm2-cards",
    clientId: "chatgpt",
    client: "ChatGPT",
    prompt:
      "Turn my Lecture 09 highlights into flashcards and tell me what's due today.",
    tools: [
      {
        name: "bonsai.get_due_cards",
        args: 'subject="Linear Algebra"',
        result: "11 cards due today · 2 tricky concepts",
      },
      {
        name: "bonsai.create_deck",
        args: 'title="Spectral Theorem", subject="Linear Algebra", cards=[8]',
        result: "8 cards added to Linear Algebra",
      },
    ],
    reply:
      "Added **8 flashcards** from Lecture 09. You have **11 cards due today** whenever you're ready to review.",
    badge: "8 cards added",
  },
];

/* Official brand logos stored in public/logos/ */
function ClientGlyph({
  id,
  size = "sm",
}: {
  id: string;
  size?: "xs" | "sm" | "lg";
}) {
  const box =
    size === "lg"
      ? "h-10 w-10 rounded-xl"
      : size === "xs"
        ? "h-5 w-5 rounded-md"
        : "h-7 w-7 rounded-lg";
  const img =
    size === "lg" ? "h-5 w-5" : size === "xs" ? "h-3.5 w-3.5" : "h-4 w-4";

  switch (id) {
    case "claude":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-[#f6ebe1] ${box}`}
        >
          <img src="/logos/claude.svg" alt="Claude" className={img} />
        </span>
      );
    case "chatgpt":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-white ${box}`}
        >
          <img src="/logos/openai.svg" alt="ChatGPT" className={img} />
        </span>
      );
    case "gemini":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-[#14202b] ring-1 ring-white/10 ${box}`}
        >
          <img src="/logos/gemini.svg" alt="Gemini" className={img} />
        </span>
      );
    case "grok":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-[#181c1a] ring-1 ring-white/12 ${box}`}
        >
          <img src="/logos/grok.svg" alt="Grok" className={img} />
        </span>
      );
    case "cursor":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-[#1c2320] ring-1 ring-white/12 ${box}`}
        >
          <img src="/logos/cursor.svg" alt="Cursor" className={img} />
        </span>
      );
    case "opencode":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-white ${box}`}
        >
          <img src="/logos/opencode.svg" alt="OpenCode" className={img} />
        </span>
      );
    default:
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center bg-[#1d3328] text-[#8fd4b0] ${box}`}
        >
          <Sparkles className="h-4 w-4" />
        </span>
      );
  }
}

function FormattedReply({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={idx} className="font-semibold text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("*") && part.endsWith("*")) {
          return (
            <em key={idx} className="italic text-[#8fd4b0]">
              {part.slice(1, -1)}
            </em>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

function ScenarioContentSizer({ scenario }: { scenario: ChatScenario }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none invisible col-start-1 row-start-1 min-w-0 select-none space-y-4"
    >
      <div className="flex items-start gap-2.5 font-mono text-[13.5px] leading-relaxed">
        <span>&gt;</span>
        <p className="min-h-[44px] flex-1">{scenario.prompt}</p>
      </div>

      <div className="space-y-2 pt-1">
        {scenario.tools.map((tool) => (
          <div
            key={tool.name}
            className="rounded-xl border border-transparent px-3.5 py-2.5 font-mono text-[12px]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-3.5 w-3.5 shrink-0" />
              <span className="shrink-0">{tool.name}</span>
              <span className="truncate">({tool.args})</span>
            </div>
            <div className="mt-1 pl-5.5 text-[11.5px]">→ {tool.result}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-transparent px-4 py-3 text-[13.5px] leading-relaxed">
        <FormattedReply text={scenario.reply} />
      </div>
    </div>
  );
}

function LoopingMcpChat() {
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const [typedLen, setTypedLen] = useState(0);
  const [toolStage, setToolStage] = useState(0); // 0 = typing, 1..N = tools running/done, N+1 = reply
  const [showReply, setShowReply] = useState(false);

  const scenario = SCENARIOS[scenarioIndex % SCENARIOS.length];

  useEffect(() => {
    setTypedLen(0);
    setToolStage(0);
    setShowReply(false);

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    // Phase 1: type out user prompt
    const chars = scenario.prompt.length;
    const charDelay = 24;
    for (let i = 1; i <= chars; i++) {
      timers.push(
        setTimeout(() => {
          if (!cancelled) setTypedLen(i);
        }, 380 + i * charDelay),
      );
    }

    const afterTyping = 380 + chars * charDelay + 420;

    // Phase 2: step through each MCP tool call (running -> resolved)
    scenario.tools.forEach((_, idx) => {
      timers.push(
        setTimeout(() => {
          if (!cancelled) setToolStage(idx + 1);
        }, afterTyping + idx * 820),
      );
    });

    // Phase 3: mark all tools complete & stream assistant reply
    const afterTools = afterTyping + scenario.tools.length * 820 + 260;
    timers.push(
      setTimeout(() => {
        if (!cancelled) {
          setToolStage(scenario.tools.length + 1);
          setShowReply(true);
        }
      }, afterTools),
    );

    // Phase 4: hold for reading, then loop to next scenario
    timers.push(
      setTimeout(() => {
        if (!cancelled) {
          setScenarioIndex((prev) => (prev + 1) % SCENARIOS.length);
        }
      }, afterTools + 4400),
    );

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [scenarioIndex, scenario.prompt.length, scenario.tools]);

  const isTyping = typedLen < scenario.prompt.length;

  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-2xl border border-white/12 bg-[#0a130e] p-5 shadow-[0_30px_70px_-24px_rgba(0,0,0,0.65)] sm:p-6">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top live status bar */}
        <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-3 text-[12px]">
          <div className="flex min-w-0 items-center gap-2">
            <ClientGlyph id={scenario.clientId} size="xs" />
            <span className="truncate font-mono text-white/80">
              {scenario.client} · Connected to Bonsai
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {SCENARIOS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Play example ${i + 1}`}
                onClick={() => setScenarioIndex(i)}
                className={`h-1.5 cursor-pointer rounded-full transition-all ${
                  i === scenarioIndex
                    ? "w-5 bg-[#8fd4b0]"
                    : "w-1.5 bg-white/20 hover:bg-white/40"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Fixed-size body: invisible fully-expanded sizers lock height across all scenarios & stages */}
        <div className="mt-4 grid min-w-0 flex-1">
          {SCENARIOS.map((s) => (
            <ScenarioContentSizer key={s.id} scenario={s} />
          ))}

          <div className="col-start-1 row-start-1 min-w-0 space-y-4">
            {/* User prompt line (like the `> |` terminal/chat prompt) */}
            <div className="flex items-start gap-2.5 font-mono text-[13.5px] leading-relaxed text-white/95">
              <span className="select-none text-[#8fd4b0]">&gt;</span>
              <p className="min-h-[44px] flex-1">
                {scenario.prompt.slice(0, typedLen)}
                {isTyping ? (
                  <span className="ml-0.5 inline-block h-[15px] w-[7px] translate-y-[2px] animate-pulse bg-[#8fd4b0]" />
                ) : null}
              </p>
            </div>

            {/* Live MCP tool calls */}
            <div className="space-y-2 pt-1">
              <AnimatePresence initial={false}>
                {scenario.tools.map((tool, idx) => {
                  const visible = toolStage >= idx + 1;
                  const done = toolStage > idx + 1;
                  if (!visible) return null;
                  return (
                    <motion.div
                      key={`${scenario.id}-${tool.name}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, ease: BONSAI_EASE }}
                      className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 font-mono text-[12px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {done ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#5cd49b]" />
                        ) : (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#8fd4b0]" />
                        )}
                        <span className="shrink-0 text-[#8fd4b0]">
                          {tool.name}
                        </span>
                        <span className="truncate text-white/45">
                          ({tool.args})
                        </span>
                      </div>
                      {done ? (
                        <div className="mt-1 pl-5.5 text-[11.5px] text-white/65">
                          → {tool.result}
                        </div>
                      ) : null}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>

            {/* Assistant reply */}
            <AnimatePresence>
              {showReply ? (
                <motion.div
                  key={`${scenario.id}-reply`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: BONSAI_EASE }}
                  className="rounded-xl border border-[#8fd4b0]/25 bg-[#8fd4b0]/[0.07] px-4 py-3 text-[13.5px] leading-relaxed text-white/85"
                >
                  <FormattedReply text={scenario.reply} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Subtle footer hint */}
      <div className="mt-4 flex min-h-7 items-center justify-between pt-2 text-[11.5px] text-white/45">
        <span className="font-mono">Live example</span>
        {showReply ? (
          <span className="rounded-full bg-[#5cd49b]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#8fd4b0]">
            ✓ {scenario.badge}
          </span>
        ) : (
          <span className="py-0.5 font-mono">Checking your notes…</span>
        )}
      </div>
    </div>
  );
}

const AI_CLIENTS = [
  { id: "claude", name: "Claude" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "gemini", name: "Gemini" },
  { id: "grok", name: "Grok" },
  { id: "cursor", name: "Cursor" },
  { id: "opencode", name: "OpenCode" },
] as const;

export function McpShowcase() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(MCP_ENDPOINT).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      id="mcp"
      className="forest-band relative overflow-hidden py-24 sm:py-32"
    >
      <DarkBandForestParallax variant="mcp" />

      <div className="relative z-10 mx-auto max-w-[1120px] px-5">
        {/* Part 1: Or let your AI tutor run it. */}
        <Reveal className="max-w-[680px]">
          <p className="font-mono text-[12px] tracking-[0.14em] text-[#8fd4b0] uppercase">
            AI Study Tutor
          </p>
          <h2 className="mt-3 text-[clamp(34px,4.8vw,54px)] leading-[1.04] text-white">
            <span className="editorial-sans">Let your AI</span>{" "}
            <span className="editorial-serif text-[#8fd4b0]">study with you.</span>
          </h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-white/75">
            Connect the AI you already use. It reads your notes, sees what you
            missed, and saves new quizzes and flashcards straight to your
            classes.
          </p>
        </Reveal>

        <div className="mt-10 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)]">
          {/* Animated looping AI chat + tool-calling card */}
          <Reveal delay={0.05} className="h-full min-w-0">
            <LoopingMcpChat />
          </Reveal>

          {/* Right card: Add it in one click */}
          <Reveal
            delay={0.1}
            className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.03] p-6"
          >
            <div>
              <h3 className="editorial-sans text-[21px] text-white">
                Add it in one click.
              </h3>

              <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3.5">
                {AI_CLIENTS.map((client) => (
                  <div
                    key={client.id}
                    className="flex items-center gap-2.5 text-[14px] text-white/85"
                  >
                    <ClientGlyph id={client.id} />
                    <span>{client.name}</span>
                  </div>
                ))}
              </div>

              <p className="mt-6 text-[13.5px] leading-relaxed text-white/60">
                Link once and you&apos;re set. Ask for a practice test or deck
                and it shows up right in Bonsai.
              </p>

              {/* Copyable Remote MCP endpoint */}
              <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0a130e] px-3 py-2.5">
                <code className="truncate font-mono text-[12px] text-[#8fd4b0]">
                  {MCP_ENDPOINT}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] text-white/85 transition-colors hover:bg-white/12"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#5cd49b]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-6 pt-2">
              <a
                href={APP_URLS.signup}
                className="inline-flex items-center gap-1.5 text-[14px] font-medium text-white underline decoration-white/35 underline-offset-4 transition-colors hover:text-[#8fd4b0] hover:decoration-[#8fd4b0]"
              >
                Connect your AI in Bonsai →
              </a>
            </div>
          </Reveal>
        </div>

        {/* Part 2: No second subscription. */}
        <Reveal delay={0.12} className="mt-20 border-t border-white/10 pt-16">
          <div className="max-w-[600px]">
            <h3 className="editorial-sans text-[clamp(30px,4vw,44px)] leading-[1.06] text-white">
              No second subscription.
            </h3>
            <p className="mt-3 text-[16px] text-white/70">
              Bonsai works with the AI you already pay for. No extra AI fees.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {AI_CLIENTS.map((client) => (
              <div
                key={client.id}
                className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center transition-colors hover:border-white/20 hover:bg-white/[0.05]"
              >
                <ClientGlyph id={client.id} size="lg" />
                <span className="text-[13.5px] font-medium text-white/85">
                  {client.name}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-5">
            <p className="text-[14.5px] font-semibold text-white">
              Your study library stays yours.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 text-[13.5px] text-white/70 md:grid-cols-3">
              {[
                "No extra AI fees or credit packs",
                "Private by default. Only you control access.",
                "Every quiz & deck saves straight to your classes",
              ].map((line) => (
                <div key={line} className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0 text-[#5cd49b]" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
