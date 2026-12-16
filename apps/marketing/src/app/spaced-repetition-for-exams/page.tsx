import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";
import { buildArticleMetadata } from "@/lib/articles";

export const metadata: Metadata = buildArticleMetadata(
  "spaced-repetition-for-exams",
);

const SECTIONS = [
  { id: "why-cramming-breaks", label: "Why the 2 AM cram stops working" },
  { id: "what-the-research-says", label: "The temporal ridgeline (Cepeda, 2008)" },
  { id: "a-realistic-schedule", label: "A spacing schedule for normal classes" },
  { id: "how-bonsai-helps", label: "How Bonsai handles spacing for you" },
  { id: "bottom-line", label: "Put it together before finals" },
] as const;

const SPACING_GUIDE = [
  {
    horizon: "Quiz in 1 week",
    gap: "1–2 days between reviews",
    why: "Roughly 20%–40% of the delay—long enough to start forgetting a little, short enough to rescue the memory.",
  },
  {
    horizon: "Midterm in 3–4 weeks",
    gap: "3–6 days between reviews",
    why: "Spreading the same 4 hours across 4 short sessions beats a single 4-hour Sunday marathon every time.",
  },
  {
    horizon: "Cumulative final in 2–3 months",
    gap: "1–2 weeks between reviews",
    why: "Expanding intervals flatten the forgetting curve so Week 2 material is still there during Finals Week.",
  },
  {
    horizon: "Exam is in 48 hours (emergency)",
    gap: "Switch to Cram Mode + Mistake Bank",
    why: "Real life happens. When time is out, focus 100% on weak cards and missed quiz questions instead of starting from scratch.",
  },
] as const;

export default function SpacedRepetitionForExamsPage() {
  return (
    <GuidePageShell
      active="spaced-repetition-for-exams"
      eyebrow="Study Guide · Spaced Repetition"
      title="How I stopped cramming at 2 AM using spaced repetition (and the research behind it)"
      subtitle="Pulling a 6-hour Sunday marathon gets you through Monday's quiz—and then wipes your brain clean right before the cumulative final. Here is how spacing fixes that without turning your life into an Anki spreadsheet."
      tldrPoints={[
        "Cramming (massed practice) can get you through tomorrow morning, but the memory decays almost immediately—which wrecks you on cumulative midterms and finals.",
        "In Cepeda et al. (2008), a study of over 1,350 learners mapped the 'temporal ridgeline' of spacing: the ideal gap between study sessions scales with how far away your exam is.",
        "Bonsai builds SM-2 spaced repetition flashcards right next to your lecture PDFs and quizzes, gives you an Exam-Week Cram Mode when finals are 48 hours away, and includes a free Exam Study Planner.",
      ]}
      ctaHeading="Study 15 minutes a day instead of panicking at 2 AM"
      ctaBody="Start free with built-in SM-2 spaced repetition flashcards, Exam-Week Cram Mode, and Claude/ChatGPT MCP connected to your lecture PDFs."
      sections={SECTIONS}
    >
      <section>
        <h2 id="why-cramming-breaks">
          Why the 2 AM cram stops working the second finals hit
        </h2>
        <p>
          Every college student has pulled off at least one heroic all-nighter.
          You ignore a class for two weeks, panic on Sunday afternoon, chug
          caffeine for six straight hours, and somehow scrape an 84% on
          Monday&apos;s quiz. That one lucky win convinces your brain that
          cramming is a viable lifestyle.
        </p>
        <p>
          Then the cumulative final shows up six weeks later. You open Week 3
          notes and it looks like a foreign language—even though you{" "}
          <em>definitely</em> knew it for that Monday quiz. Now you&apos;re
          re-learning half the semester from zero while juggling three other
          finals, a lab report, and four hours of sleep.
        </p>
        <p>
          The fix isn&apos;t studying <em>more</em> total hours. It&apos;s
          splitting the exact same hours across multiple days—what cognitive
          psychologists call <strong>distributed practice</strong> (or spaced
          repetition).
        </p>
      </section>

      <section>
        <h2 id="what-the-research-says">
          What the research says: Cepeda et al. (2008) &amp; the temporal
          ridgeline
        </h2>
        <p>
          Spaced repetition isn&apos;t a TikTok study hack—it&apos;s one of the
          most replicated findings in memory science. In 2008, Nicholas Cepeda,
          Edward Vul, Doug Rohrer, John Wixted, and Harold Pashler published a
          massive experiment in <em>Psychological Science</em>:{" "}
          <a
            href="https://doi.org/10.1111/j.1467-9280.2008.02209.x"
            target="_blank"
            rel="noopener noreferrer"
          >
            &ldquo;Spacing Effects in Learning: A Temporal Ridgeline of Optimal
            Retention&rdquo;
          </a>{" "}
          (also indexed on{" "}
          <a
            href="https://pubmed.ncbi.nlm.nih.gov/19076480/"
            target="_blank"
            rel="noopener noreferrer"
          >
            PubMed
          </a>
          ).
        </p>
        <p>
          They tested <strong>over 1,350 participants</strong> across different
          gaps between study sessions (from minutes up to 3.5 months) and
          different exam delays (from 7 days up to 1 full year). What they found
          explains why cramming feels like it works and why spacing crushes it
          over a semester:
        </p>
        <ul>
          <li>
            <strong>There is a sweet spot (&ldquo;ridgeline&rdquo;):</strong>{" "}
            Reviewing something immediately after learning it feels easy, so
            your brain barely has to work and the memory stays shallow. Waiting
            a little until you&apos;re <em>just</em> starting to forget forces
            harder retrieval and dramatically boosts final exam scores—as long
            as you don&apos;t wait so long that you forget it completely.
          </li>
          <li>
            <strong>Your ideal gap depends on your exam date:</strong> For a
            test 1 week away, the optimal gap between sessions was roughly{" "}
            <strong>20% to 40%</strong> of the delay (about 1–2 days). For
            material you need to hold for months or a full year, the gap expands
            to weeks (around 5%–10% of a 1-year delay).
          </li>
          <li>
            <strong>Same study time, way higher retention:</strong> Massed
            cramming gives you a quick short-term spike followed by a cliff.
            Distributed sessions produce a much flatter forgetting curve—which
            is why{" "}
            <a
              href="https://doi.org/10.1177/1529100612453266"
              target="_blank"
              rel="noopener noreferrer"
            >
              Dunlosky et al. (2013)
            </a>{" "}
            rated <strong>Distributed Practice</strong> alongside{" "}
            <Link href="/active-recall-for-exams">Practice Testing</Link> as the
            only two <strong>High Utility</strong> study methods out of ten
            tested.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="a-realistic-schedule">
          A spacing schedule that actually fits a 5-class semester
        </h2>
        <p>
          Most students hear &ldquo;spaced repetition&rdquo; and immediately
          picture med students grinding 800 flashcards a day in Anki. If
          you&apos;re taking five normal classes, you don&apos;t need to become
          a flashcard monk—you just need a rhythm that matches your exam dates:
        </p>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">Exam timeline</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  Target review gap
                </th>
                <th className="px-4 py-3 font-semibold">Why it works</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {SPACING_GUIDE.map((row) => (
                <tr key={row.horizon} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.horizon}
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.gap}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p>
          In practice, this means spending <strong>15 minutes right after
          lecture</strong> turning the core concepts into 10–15 clean cards or a
          short quiz, reviewing them 2 days later, again a week later, and once
          more the weekend before the midterm. By the time exam week arrives,
          you aren&apos;t learning anything new—you&apos;re just polishing the
          15% that still trips you up.
        </p>
      </section>

      <section>
        <h2 id="how-bonsai-helps">
          How Bonsai makes spaced repetition painless
        </h2>
        <p>
          I quit spaced repetition twice before it finally stuck—once because
          building cards by hand took hours, and once because I missed three
          days during midterm week and got buried under a 400-card backlog.
          Bonsai solves the annoying parts so you actually keep showing up:
        </p>
        <ul>
          <li>
            <strong>Built-in SM-2 flashcards with zero setup:</strong> Every
            deck in Bonsai uses the SM-2 spaced repetition algorithm out of the
            box—no add-ons, no tweaking interval multipliers, and no $25 iOS app
            fee just to review on your phone between classes (see our honest{" "}
            <Link href="/vs-anki">Bonsai vs Anki breakdown</Link>).
          </li>
          <li>
            <strong>Turn lecture PDFs into decks in 60 seconds via MCP:</strong>{" "}
            Upload your week&apos;s slides to Bonsai, ask your connected Claude
            or ChatGPT via{" "}
            <Link href="/mcp-study-guide">Bonsai MCP</Link> to extract the
            high-yield definitions, formulas, and mechanisms into a flashcard
            deck, and save it straight to your class folder. Zero copy-pasting.
          </li>
          <li>
            <strong>Exam-Week Cram Mode when reality hits:</strong> Standard
            spaced repetition apps refuse to show you cards that aren&apos;t
            &ldquo;due&rdquo; yet—even when your final is tomorrow morning.
            Bonsai has a dedicated <strong>Exam-Week Cram Mode</strong> toggle
            so you can sweep through an entire deck on demand without wrecking
            your normal schedule.
          </li>
          <li>
            <strong>Map your exam dates with the free Exam Planner:</strong> Not
            sure when to start reviewing each chapter? Use Bonsai&apos;s free{" "}
            <Link href="/tools/exam-planner">Exam Study Planner</Link> to plug
            in your exam dates and break your syllabus into realistic spaced
            blocks before finals week ambushes you.
          </li>
          <li>
            <strong>Pair flashcards with timed quizzes in one workspace:</strong>{" "}
            Use SM-2 flashcards for quick 10-minute daily spacing, and timed
            practice quizzes on weekends to test multi-step problem solving.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="bottom-line">
          Combine spacing + active recall and finals feel completely different
        </h2>
        <p>
          You don&apos;t need to overhaul all five of your classes tonight. Pick
          the one exam that scares you most this semester, drop its lecture PDFs
          into Bonsai, and do 10–15 minutes of spaced{" "}
          <Link href="/active-recall-for-exams">active recall</Link> every couple
          of days instead of waiting until Sunday night. Your future self—the
          one getting a full 8 hours of sleep before the final—will be very glad
          you did.
        </p>
      </section>
    </GuidePageShell>
  );
}
