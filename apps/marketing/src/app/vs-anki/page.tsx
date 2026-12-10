import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "Bonsai vs Anki: Honest Student Comparison (2026)",
  description:
    "Anki is unbeaten for 10,000-card med school decks, but brutal to set up for regular classes. Here is an honest student comparison of Bonsai vs Anki.",
  alternates: {
    canonical: "https://mybonsai.space/vs-anki",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/vs-anki",
    title: "Bonsai vs Anki: Honest Student Comparison (2026)",
    description:
      "Anki is unbeaten for 10,000-card med school decks, but brutal to set up for regular classes. Here is an honest student comparison of Bonsai vs Anki.",
    images: ["/og-image.png"],
  },
};

const COMPARISON_ROWS = [
  {
    feature: "Setup time",
    anki: "30–60 min tweaking add-ons, card templates, and FSRS/SM-2 settings",
    bonsai: "Drop in your lecture PDF and start studying in under a minute",
  },
  {
    feature: "Spaced repetition",
    anki: "Best-in-class (FSRS / SM-2) with deep scheduling knobs",
    bonsai: "Built-in SM-2 flashcards with zero config needed",
  },
  {
    feature: "Practice quizzes & timed exams",
    anki: "Not really — Anki is strictly flashcard-first",
    bonsai: "Native timed exams, confidence tags, LaTeX math, and mistake retry drills",
  },
  {
    feature: "Lecture PDFs & active reading",
    anki: "Requires screenshot-cropping or third-party add-ons",
    bonsai: "Read PDFs side-by-side with your notes, highlights, and quizzes",
  },
  {
    feature: "AI workflow (Claude / ChatGPT)",
    anki: "Manual copy-paste or CSV/AnkiConnect scripts",
    bonsai: "Built-in MCP — Claude & ChatGPT read your notes and push quizzes/cards directly",
  },
  {
    feature: "Mobile / sync cost",
    anki: "Free on desktop & Android; $24.99 one-time on iOS",
    bonsai: "Free on web (desktop & mobile); Bloom is $9.99/semester or $29/yr",
  },
] as const;

export default function VsAnkiPage() {
  return (
    <GuidePageShell
      active="vs-anki"
      eyebrow="Comparison · Bonsai vs Anki"
      title="Bonsai vs Anki: when to stick with Anki, and when to switch"
      subtitle="If you are grinding AnKing for Step 1, keep Anki. If you are taking 4–5 regular university classes and keep abandoning your decks after week 3, read this."
      tldrPoints={[
        "Anki is still the king for massive, multi-year memorization (MCAT, Step 1, language vocab).",
        "Bonsai is built for normal semester classes where you need lecture PDFs, timed practice exams, flashcards, and Claude/ChatGPT in one place.",
        "No 2005 UI, no $25 iOS paywall, and no spending Sunday night debugging Anki add-ons instead of studying.",
      ]}
      ctaHeading="Keep your spaced repetition, ditch the add-on rabbit hole"
      ctaBody="Start free with 20 notes & quizzes, timed exams, SM-2 flashcards, and Claude/ChatGPT MCP connected."
    >
      <section>
        <h2>The real reason most students quit Anki by midterms</h2>
        <p>
          Every semester starts the same way. You watch a YouTube video about
          active recall, download Anki, install six add-ons (HeatMap, Image
          Occlusion, Review Hotmouse), and swear this is the term you finally
          stay on top of your classes.
        </p>
        <p>
          Then week 4 hits. You skip two days because of a lab report, open Anki
          to 480 due cards, panic, close the laptop, and never open it again.
          Meanwhile, your actual exam isn&apos;t even pure vocab—it&apos;s
          multi-step organic chem mechanisms, calculus proofs, or timed multiple
          choice where flashcards alone don&apos;t cut it.
        </p>
        <p>
          That&apos;s the gap Bonsai was built for. You still get spaced
          repetition flashcards, but they live right next to your lecture PDFs,
          timed practice quizzes, and AI tutor—not in a separate app you dread
          opening.
        </p>
      </section>

      <section>
        <h2>Side-by-side: Bonsai vs Anki</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">What matters</th>
                <th className="px-4 py-3 font-semibold">Anki</th>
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
                  <td className="px-4 py-3 text-secondary">{row.anki}</td>
                  <td className="px-4 py-3 text-foreground">{row.bonsai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Where Anki genuinely wins</h2>
        <ul>
          <li>
            <strong>Premade mega-decks:</strong> If you&apos;re pre-med or in
            med school using AnKing, MilesDown, or shared 15,000-card decks,
            Anki&apos;s ecosystem is unbeatable.
          </li>
          <li>
            <strong>Total offline control:</strong> Anki runs locally on your
            machine with zero internet required and infinite customization if
            you enjoy tinkering with card CSS and FSRS parameters.
          </li>
        </ul>
      </section>

      <section>
        <h2>Where Bonsai makes way more sense</h2>
        <ul>
          <li>
            <strong>Problem-solving &amp; STEM exams:</strong> Flashcards are
            great for definitions, terrible for timed 40-question midterms.
            Bonsai gives you a real timed exam mode with clean LaTeX math,
            confidence tagging, and instant retry drills on the exact questions
            you missed.
          </li>
          <li>
            <strong>Zero card-making grind:</strong> Instead of spending 3 hours
            copy-pasting lecture slides into Cloze cards, connect Claude or
            ChatGPT via{" "}
            <Link href="/mcp-study-guide">Bonsai&apos;s MCP guide</Link> and let
            it generate quizzes and flashcards directly from your uploaded PDFs.
          </li>
          <li>
            <strong>Everything in one tab:</strong> Split-screen your lecture
            PDF on the left and your notes or quiz on the right, synced across
            laptop and tablet without paying $25 for an iOS app.
          </li>
        </ul>
      </section>

      <section>
        <h2>Bottom line</h2>
        <p>
          If you love Anki and already have a 300-day streak, don&apos;t fix
          what isn&apos;t broken. If you&apos;ve tried Anki twice and bounced
          off both times because you wanted something calmer that actually
          handles lecture PDFs, timed quizzes, and AI together—give Bonsai a
          shot for your next exam.
        </p>
      </section>
    </GuidePageShell>
  );
}
