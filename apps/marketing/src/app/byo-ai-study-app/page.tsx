import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "BYO-AI Study App: Use Your Own ChatGPT, Claude & Gemini via MCP",
  description:
    "Stop paying $20/mo twice for another AI study wrapper. Connect your existing ChatGPT, Claude, or Gemini subscription to Bonsai via MCP to turn lecture PDFs into quizzes and flashcards.",
  alternates: {
    canonical: "https://mybonsai.space/byo-ai-study-app",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/byo-ai-study-app",
    title: "BYO-AI Study App: Use Your Own ChatGPT, Claude & Gemini via MCP",
    description:
      "Stop paying $20/mo twice for another AI study wrapper. Connect your existing ChatGPT, Claude, or Gemini subscription to Bonsai via MCP to turn lecture PDFs into quizzes and flashcards.",
    images: ["/og-image.png"],
  },
};

const BYO_AI_COMPARISON = [
  {
    feature: "AI cost",
    wrapper: "$15–$20/mo extra for a bundled, rate-limited AI wrapper",
    bonsai: "Use the ChatGPT, Claude, or Gemini subscription you already pay for",
  },
  {
    feature: "Model choice",
    wrapper: "Stuck with whichever cheap model the app routes you to",
    bonsai: "Use frontier models directly in Claude, ChatGPT, or Gemini",
  },
  {
    feature: "Lecture PDF workflow",
    wrapper: "Re-upload PDFs into disposable chats every study session",
    bonsai: "Upload once to Bonsai; your AI reads class folders via MCP",
  },
  {
    feature: "Study output format",
    wrapper: "Walls of chat text you have to scroll through and lose",
    bonsai: "Saves interactive timed exams, SM-2 flashcards & study guides",
  },
  {
    feature: "Mistake memory",
    wrapper: "Forgets what you got wrong in yesterday's chat",
    bonsai: "Bloom feeds your Mistake Bank & weak topics back to your AI",
  },
] as const;

export default function ByoAiStudyAppPage() {
  return (
    <GuidePageShell
      active="byo-ai-study-app"
      eyebrow="Bring Your Own AI · MCP"
      title="The BYO-AI study app: stop paying twice for AI"
      subtitle="You already pay for ChatGPT, Claude, or Gemini. Instead of locking you into another $20/month AI wrapper, Bonsai plugs straight into your existing AI via Model Context Protocol (MCP)."
      tldrPoints={[
        "Connect your existing Claude, ChatGPT, or MCP-compatible Gemini setup to Bonsai over OAuth 2.1—included on the Free plan.",
        "Your AI reads your uploaded lecture PDFs and class folders directly, then saves interactive quizzes, timed exams, and SM-2 flashcards straight back into Bonsai.",
        "No MCP? Use one-click Copy Study Pack to paste clean Markdown context into any AI chat in seconds.",
      ]}
      ctaHeading="Turn your existing AI into a real exam prep workspace"
      ctaBody="Connect Claude or ChatGPT to Bonsai on the Free plan in under two minutes—no extra AI subscription required."
    >
      <section>
        <h2>Why students are tired of &ldquo;AI study wrappers&rdquo;</h2>
        <p>
          If you&apos;re already paying $20/month for ChatGPT Plus, Claude Pro,
          or Gemini, it makes zero sense to pay <em>another</em> $19.99/month to
          an AI flashcard app that wraps a cheaper model around a PDF uploader.
        </p>
        <p>
          On the flip side, studying directly inside raw ChatGPT or Claude tabs
          falls apart during midterms: you re-upload the same 90-slide PDF into
          a new thread every night, answer practice questions in a clunky wall
          of text, and have no spaced repetition, no timer, and no Mistake Bank.
        </p>
      </section>

      <section>
        <h2>How Bonsai&apos;s BYO-AI MCP workflow solves both</h2>
        <p>
          Bonsai is built around <strong>Model Context Protocol (MCP)</strong>—an
          open standard supported by Claude, ChatGPT, and modern AI clients. You
          keep the AI subscription you already love, and Bonsai becomes the
          persistent study workspace it reads from and writes to:
        </p>
        <ol>
          <li>
            <strong>Organize your classes once:</strong> Drop lecture PDFs,
            syllabi, and notes into course folders in Bonsai. Text is extracted
            automatically.
          </li>
          <li>
            <strong>Connect via OAuth 2.1:</strong> Authorize Claude or ChatGPT
            in a couple of clicks from <strong>Settings &rarr; Integrations</strong>.
            Revoke access anytime.
          </li>
          <li>
            <strong>Generate real study tools, not chat walls:</strong> Ask your
            AI to read Weeks 1–5 of your course folder and save a 25-question
            timed exam or an atomic SM-2 flashcard deck straight into Bonsai.
          </li>
          <li>
            <strong>Drill what you actually miss (Bloom):</strong> On Bloom,
            your AI can see your Mistake Bank and weak topics so every new retry
            drill targets the exact concepts tripping you up.
          </li>
        </ol>
      </section>

      <section>
        <h2>AI study wrappers vs. Bonsai BYO-AI</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">What matters</th>
                <th className="px-4 py-3 font-semibold">AI study wrappers</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  Bonsai (BYO-AI)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {BYO_AI_COMPARISON.map((row) => (
                <tr key={row.feature} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.feature}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.wrapper}</td>
                  <td className="px-4 py-3 text-foreground">{row.bonsai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Using Gemini or an AI client without MCP?</h2>
        <p>
          Even if you&apos;re using Gemini on the web, a campus AI portal, or a
          local model without MCP support, Bonsai includes{" "}
          <strong>one-click Copy Study Pack</strong>. Copy a structured Markdown
          bundle of your lecture notes or missed questions, paste it into any AI
          chat, and import the resulting quiz or flashcards straight back into
          Bonsai.
        </p>
        <p>
          Ready to set it up? Follow our{" "}
          <Link href="/mcp-study-guide">2-minute MCP Study Guide</Link>, or see
          how we protect your notes on our{" "}
          <Link href="/private-study-workspace">Private Study Workspace</Link>{" "}
          page.
        </p>
      </section>
    </GuidePageShell>
  );
}
