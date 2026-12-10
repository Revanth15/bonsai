import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";

export const metadata: Metadata = {
  title: "Quizlet Alternative Without a Subscription: Free Tests & $9.99 Semester Pass",
  description:
    "Looking for a Quizlet alternative with no recurring subscription? Bonsai gives you unlimited free practice quizzes and flashcards—plus a $9.99 4-Month Semester Pass that never auto-renews.",
  alternates: {
    canonical: "https://mybonsai.space/quizlet-alternative-no-subscription",
  },
  openGraph: {
    type: "website",
    url: "https://mybonsai.space/quizlet-alternative-no-subscription",
    title:
      "Quizlet Alternative Without a Subscription: Free Tests & $9.99 Semester Pass",
    description:
      "Looking for a Quizlet alternative with no recurring subscription? Bonsai gives you unlimited free practice quizzes and flashcards—plus a $9.99 4-Month Semester Pass that never auto-renews.",
    images: ["/og-image.png"],
  },
};

const PRICING_COMPARISON = [
  {
    feature: "Practice quizzes & timed tests on Free",
    typical: "Capped after a few free rounds, then paywalled",
    bonsai: "Unlimited tries on Free—no card required",
  },
  {
    feature: "One-semester option (no auto-renew)",
    typical: "Monthly or annual auto-renewing subscriptions only",
    bonsai: "$9.99 4-Month Semester Pass (one-time, never auto-renews)",
  },
  {
    feature: "Summer break surprise charges",
    typical: "Easy to forget to cancel and get billed all summer",
    bonsai: "Pass expires automatically when your semester ends",
  },
  {
    feature: "What happens after your pass ends",
    typical: "Decks and study modes locked until you resubscribe",
    bonsai: "Drops back to Free—every note, PDF, and quiz stays intact",
  },
  {
    feature: "Banner ads & upgrade popups",
    typical: "Constant ads on the free tier",
    bonsai: "Zero ads, ever—even on Free",
  },
] as const;

export default function QuizletAlternativeNoSubscriptionPage() {
  return (
    <GuidePageShell
      active="quizlet-alternative-no-subscription"
      eyebrow="No-Subscription Study Tool"
      title="A Quizlet alternative that doesn't trap you in a subscription"
      subtitle="Students study in semesters, not indefinite auto-renewing billing cycles. Start free with unlimited practice tests, or grab a $9.99 4-Month Semester Pass that never bills you over summer break."
      tldrPoints={[
        "Unlimited practice quizzes, timed exams, SM-2 flashcards, and zero ads are included on Bonsai's Forever Free plan.",
        "When a heavy term calls for more storage and unlimited Mistake Bank drills, the $9.99 4-Month Semester Pass is a single one-time payment—it never auto-renews.",
        "When the 4 months end, your account simply returns to Free and all your notes, PDFs, and quizzes stay right where you left them.",
      ]}
      ctaHeading="Study this semester without forgetting to cancel in May"
      ctaBody="Start free with no credit card required, or pick up a one-time $9.99 4-Month Semester Pass when finals heat up."
    >
      <section>
        <h2>Why recurring study subscriptions feel broken for students</h2>
        <p>
          Most study apps are priced like year-round enterprise SaaS: sign up in
          a panic two nights before midterms, enter a credit card for a
          &ldquo;free trial,&rdquo; and then discover three months into summer
          break that you&apos;ve been billed $7.99/month or $35.99/year for an
          app you haven&apos;t opened since finals.
        </p>
        <p>
          Worse, platforms like Quizlet now gate basic active-recall modes
          (Learn and Test) behind a paywall after a handful of questions. You
          shouldn&apos;t need an auto-renewing subscription just to quiz
          yourself on your own class notes.
        </p>
      </section>

      <section>
        <h2>How the $9.99 non-renewing Semester Pass works</h2>
        <p>
          First, <strong>Bonsai Free is genuinely free forever</strong>—no
          credit card, no ads, and unlimited practice quiz and timed exam tries.
          Many students use Free all semester without paying a cent.
        </p>
        <p>
          If you&apos;re taking a heavy course load and want room for 2,000
          notes &amp; quizzes (5 GB storage), unlimited Mistake Bank retry
          drills, unbranded PDF worksheet exports, and smarter AI weak-topic
          context, you don&apos;t have to sign up for a recurring plan. Grab the{" "}
          <strong>$9.99 4-Month Semester Pass</strong>:
        </p>
        <ul>
          <li>
            <strong>One-time $9.99 payment:</strong> Covers a full 4-month
            academic term (~$2.50/month) with zero recurring billing.
          </li>
          <li>
            <strong>Never auto-renews:</strong> You never have to set a calendar
            reminder to cancel before winter or summer break.
          </li>
          <li>
            <strong>Keep everything you built:</strong> When your pass ends,
            your account drops back to Free and all of your notes, lecture PDFs,
            quizzes, and flashcards remain accessible.
          </li>
          <li>
            <strong>14-day refund guarantee:</strong> If Bloom isn&apos;t
            helping you study better, email support within 14 days of your first
            purchase for a full refund.
          </li>
        </ul>
      </section>

      <section>
        <h2>Side-by-side: Subscription study apps vs. Bonsai</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">What matters</th>
                <th className="px-4 py-3 font-semibold">
                  Typical subscription apps
                </th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  Bonsai
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PRICING_COMPARISON.map((row) => (
                <tr key={row.feature} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.feature}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.typical}</td>
                  <td className="px-4 py-3 text-foreground">{row.bonsai}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>More than term-and-definition flashcards</h2>
        <p>
          Even beyond pricing, university exams rarely test simple vocabulary
          pairs. Bonsai gives you one quiet workspace for your whole class:
        </p>
        <ul>
          <li>
            <strong>Timed exams &amp; practice quizzes:</strong> Full KaTeX/LaTeX
            math rendering, instant grading, and confidence tagging.
          </li>
          <li>
            <strong>SM-2 flashcards + Exam-Week Cram Mode:</strong> Daily spaced
            repetition when you have time, plus an intensive cram toggle when
            the exam is 48 hours away.
          </li>
          <li>
            <strong>Side-by-side lecture PDFs:</strong> Upload professor slide
            decks, highlight key sections, and study without juggling five tabs.
          </li>
          <li>
            <strong>Bring your own AI:</strong> Connect your existing Claude or
            ChatGPT account via{" "}
            <Link href="/byo-ai-study-app">MCP</Link> instead of paying extra
            for an AI wrapper.
          </li>
        </ul>
        <p>
          Want a full feature breakdown? Read our{" "}
          <Link href="/vs-quizlet">Bonsai vs Quizlet comparison</Link> or{" "}
          <Link href="/vs-anki">Bonsai vs Anki guide</Link>.
        </p>
      </section>
    </GuidePageShell>
  );
}
