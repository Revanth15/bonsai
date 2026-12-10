import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "MCP Study Guide: Connect Claude & ChatGPT to Your Lecture PDFs",
  description:
    "Stop re-uploading lecture PDFs into a new chat every night. Learn how to connect Claude or ChatGPT to your Bonsai study library via MCP in 2 minutes.",
  alternates: {
    canonical: "https://mybonsai.space/mcp-study-guide",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/mcp-study-guide",
    title: "MCP Study Guide: Connect Claude & ChatGPT to Your Lecture PDFs",
    description:
      "Stop re-uploading lecture PDFs into a new chat every night. Learn how to connect Claude or ChatGPT to your Bonsai study library via MCP in 2 minutes.",
    images: ["/og-image.png"],
  },
};

export default function McpStudyGuidePage() {
  return (
    <GuidePageShell
      active="mcp-study-guide"
      eyebrow="Tutorial · MCP Study Workflow"
      title="How to connect Claude or ChatGPT to your lecture PDFs with MCP"
      subtitle="Stop re-uploading the same 80-slide PDF into a fresh chat every time you study. Here is the 2-minute setup so your AI actually knows your classes."
      tldrPoints={[
        "MCP (Model Context Protocol) lets Claude or ChatGPT securely read your Bonsai folders, lecture PDFs, and notes—and save new quizzes or flashcards straight back into your workspace.",
        "Works on the Free plan using the Claude or ChatGPT account you already have.",
        "You stay in control: authorize in a couple of clicks, revoke access anytime in Settings.",
      ]}
      ctaHeading="Ready to hook up your AI?"
      ctaBody="Create a free Bonsai workspace, upload one lecture PDF, and connect Claude or ChatGPT in under two minutes."
    >
      <section>
        <h2>Why normal AI chat tabs break down during midterm week</h2>
        <p>
          If you use ChatGPT or Claude to study, you probably know the routine:
          open a new chat, drag in <code>Lecture_07_Thermodynamics.pdf</code>,
          ask for 10 practice questions, read them in a giant wall of text, and
          then lose the whole thread two days later. Next week, you upload the
          same PDF again and start from scratch.
        </p>
        <p>
          <strong>MCP (Model Context Protocol)</strong> fixes that. Instead of
          pasting files into a disposable chat, you connect Claude or ChatGPT
          directly to your Bonsai workspace. Your AI can browse your class
          folders, read your uploaded lecture PDFs, and save interactive timed
          quizzes and spaced-repetition flashcards straight into Bonsai.
        </p>
      </section>

      <section>
        <h2>Step-by-step setup (takes ~2 minutes)</h2>
        <ol>
          <li>
            <strong>Upload your class material to Bonsai:</strong> Create a
            folder for your course (e.g., <code>ECON 201</code> or{" "}
            <code>Orgo II</code>) and drop in your lecture PDFs, syllabus, or
            notes. Bonsai extracts the text automatically so it&apos;s ready to
            search and reference.
          </li>
          <li>
            <strong>Open Settings &rarr; Integrations in Bonsai:</strong> Copy
            your Bonsai MCP server URL (or click the one-click connect link for
            Claude / ChatGPT).
          </li>
          <li>
            <strong>Authorize via OAuth 2.1:</strong> Sign in once to grant your
            AI client access to your Bonsai workspace. You never have to paste
            passwords, and you can revoke any connected app in one click.
          </li>
          <li>
            <strong>Ask your AI to build study material from your folder:</strong>{" "}
            Open Claude or ChatGPT and prompt it directly against your class.
          </li>
        </ol>
      </section>

      <section>
        <h2>Prompts that actually work for university exams</h2>
        <p>
          Once connected, skip vague prompts like &ldquo;summarize this&rdquo;.
          Try prompts that force active recall and save straight into your
          workspace:
        </p>
        <ul>
          <li>
            <strong>Pre-midterm practice exam:</strong>{" "}
            <code>
              Read Weeks 1–4 in my BIO 204 folder and create a 20-question
              multiple-choice quiz in Bonsai focused on mechanism and
              application questions, not just vocab.
            </code>
          </li>
          <li>
            <strong>Spaced-repetition flashcards:</strong>{" "}
            <code>
              Turn the highlighted sections of Lecture_09.pdf into a 15-card
              flashcard deck in my Orgo II folder. Keep each card atomic (one
              reaction or concept per card).
            </code>
          </li>
          <li>
            <strong>Targeted weak-spot drill (Bloom):</strong>{" "}
            <code>
              Check my recent quiz mistakes in Calc III and build a 10-question
              retry drill targeting the exact integration techniques I keep
              missing.
            </code>
          </li>
        </ul>
      </section>

      <section>
        <h2>Free vs. Bloom: what your AI can see</h2>
        <p>
          On the <strong>Free plan</strong>, connecting Claude or ChatGPT via
          MCP lets your AI read your uploaded notes/PDFs and create interactive
          quizzes and flashcards right in your workspace. On{" "}
          <strong>Bloom</strong>, your AI also gets context on your quiz
          mistakes, weak topics, and study progress so it stops wasting your
          time on material you already know cold.
        </p>
      </section>

      <section>
        <h2>Privacy &amp; academic integrity</h2>
        <p>
          Your Bonsai workspace is private by default. Bonsai never trains AI
          models on your notes, and your AI client only sees what you authorize
          it to access. If you&apos;re curious how Bonsai compares to
          traditional flashcard tools, check out{" "}
          <Link href="/vs-anki">Bonsai vs Anki</Link> or{" "}
          <Link href="/vs-quizlet">Bonsai vs Quizlet</Link>.
        </p>
      </section>
    </GuidePageShell>
  );
}
