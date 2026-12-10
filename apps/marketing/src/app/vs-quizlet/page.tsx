import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "Bonsai vs Quizlet: A Student-Friendly Alternative Without the Paywall (2026)",
  description:
    "Tired of Quizlet locking Learn and Test mode behind a $36/yr subscription? Compare Bonsai vs Quizlet for free timed quizzes, flashcards, PDF notes, and AI.",
  alternates: {
    canonical: "https://mybonsai.space/vs-quizlet",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/vs-quizlet",
    title: "Bonsai vs Quizlet: A Student-Friendly Alternative Without the Paywall (2026)",
    description:
      "Tired of Quizlet locking Learn and Test mode behind a $36/yr subscription? Compare Bonsai vs Quizlet for free timed quizzes, flashcards, PDF notes, and AI.",
    images: ["/og-image.png"],
  },
};

const COMPARISON_ROWS = [
  {
    feature: "Practice & Test mode on Free",
    quizlet: "Heavily paywalled after a handful of free rounds",
    bonsai: "Unlimited practice quizzes & timed exams included on Free",
  },
  {
    feature: "Ads & distractions",
    quizlet: "Banner ads and constant upgrade popups on Free",
    bonsai: "Zero ads, ever — even on the Free plan",
  },
  {
    feature: "Spaced repetition",
    quizlet: "Basic Learn mode (requires Quizlet Plus)",
    bonsai: "Built-in SM-2 spaced repetition flashcards included",
  },
  {
    feature: "Lecture PDFs & math (LaTeX)",
    quizlet: "Clunky for formulas, diagrams, and multi-page lecture slides",
    bonsai: "Side-by-side PDF reader + crisp KaTeX/LaTeX math rendering",
  },
  {
    feature: "AI study help",
    quizlet: "Locked to Quizlet's built-in Q-Chat / Magic Notes paywall",
    bonsai: "Connect your own Claude or ChatGPT via MCP (works on Free)",
  },
  {
    feature: "Paid pricing",
    quizlet: "~$35.99/yr auto-renewing (or $7.99/mo)",
    bonsai: "$9.99 4-Month Semester Pass (no auto-renew) or $29/yr",
  },
] as const;

export default function VsQuizletPage() {
  return (
    <GuidePageShell
      active="vs-quizlet"
      eyebrow="Comparison · Bonsai vs Quizlet"
      title="Bonsai vs Quizlet: why students are moving on"
      subtitle="Quizlet used to be the default for every college class—until Learn and Test mode got locked behind a paywall right before finals week."
      tldrPoints={[
        "Bonsai gives you unlimited practice quizzes, timed exams, and SM-2 flashcards on the Free plan—with zero ads.",
        "Instead of paying for another AI wrapper, connect the Claude or ChatGPT account you already use via MCP.",
        "If you ever upgrade to Bloom, you can grab a $9.99 4-Month Semester Pass that never auto-renews over summer break.",
      ]}
      ctaHeading="Study for finals without hitting a paywall mid-quiz"
      ctaBody="Free forever with unlimited quiz tries, timed exams, flashcards, and zero ads."
    >
      <section>
        <h2>What happened to Quizlet?</h2>
        <p>
          If you&apos;ve been on any university subreddit in the last two years,
          you&apos;ve seen the exact same thread pop up every October and April:
          &ldquo;Wait, Quizlet only lets you do 5 Learn questions for free now?
          What is everyone using instead?&rdquo;
        </p>
        <p>
          Nothing kills study momentum faster than getting halfway through a
          review set at 11 PM and hitting a modal asking for $7.99/month just to
          keep quizzing yourself. And even if you pay, Quizlet is still mostly
          term-and-definition flashcards—which falls apart the second your class
          involves multi-step math, code snippets, or 80-slide lecture PDFs.
        </p>
      </section>

      <section>
        <h2>Side-by-side: Bonsai vs Quizlet</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">What matters</th>
                <th className="px-4 py-3 font-semibold">Quizlet</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  Bonsai
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.feature}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.quizlet}</td>
                  <td className="px-4 py-3 text-foreground">{row.bonsai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>When Quizlet is still useful</h2>
        <p>
          To be fair: Quizlet&apos;s giant library of public, student-uploaded
          sets is still handy if you just want to search &ldquo;BIO 101 Chapter
          4&rdquo; and skim someone else&apos;s vocab list five minutes before a
          pop quiz.
        </p>
      </section>

      <section>
        <h2>Why Bonsai works better for actual university exams</h2>
        <ul>
          <li>
            <strong>Unlimited quiz tries on Free:</strong> Take practice quizzes
            and timed exams as many times as you want without getting cut off
            mid-session.
          </li>
          <li>
            <strong>Built for real course material:</strong> Upload your actual
            professor&apos;s lecture PDFs, read and highlight them side-by-side
            with your notes, and render clean LaTeX equations without ugly
            screenshots.
          </li>
          <li>
            <strong>Bring your own AI (no double-paying):</strong> Already using
            Claude or ChatGPT? Connect it to Bonsai via{" "}
            <Link href="/mcp-study-guide">MCP</Link> so it can read your slides
            and drop custom practice exams straight into your class folder.
          </li>
          <li>
            <strong>Semester-friendly pricing:</strong> Need more space for a
            heavy term? The $9.99 4-Month Semester Pass covers a full semester
            and never auto-renews when finals are over.
          </li>
        </ul>
      </section>
    </GuidePageShell>
  );
}
