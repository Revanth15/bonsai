import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";
import { buildArticleMetadata } from "@/lib/articles";

export const metadata: Metadata = buildArticleMetadata(
  "interleaving-for-stem-exams",
);

const SECTIONS = [
  { id: "the-homework-trap", label: "The 20-problem homework trap" },
  { id: "what-the-research-shows", label: "What Rohrer & Taylor (2007) found" },
  { id: "how-to-interleave", label: "How to interleave your STEM prep" },
  { id: "how-bonsai-helps", label: "How Bonsai handles mixed-topic drills" },
  { id: "try-it-before-your-midterm", label: "Shuffle your next problem set" },
] as const;

const INTERLEAVING_RESULTS = [
  {
    group: "Blocked practice (AAAA BBBB)",
    whatTheyDid:
      "Solved all problems of one type in a row before moving to the next type",
    duringPractice: "89%",
    after1Week: "20%",
    howItFelt: "Felt smooth and easy",
  },
  {
    group: "Interleaved practice (ABCD BADC)",
    whatTheyDid:
      "Solved the exact same problems, but shuffled across all four types",
    duringPractice: "60%",
    after1Week: "63%",
    howItFelt: "Felt clunky — scored 3× higher on the test",
  },
] as const;

export default function InterleavingForStemExamsPage() {
  return (
    <GuidePageShell
      active="interleaving-for-stem-exams"
      eyebrow="Study Guide · Interleaving"
      title="Why doing 20 identical practice problems tricked me on my calc midterm (and how interleaving fixes it)"
      subtitle="Knocking out 20 Section 7.2 homework problems in a row feels awesome because you already know which formula to grab—until the exam mixes Chapters 3 through 6 with zero labels and you freeze on Problem 2."
      tldrPoints={[
        "Blocked practice (doing 20 problems of the same type in a row) trains execution, not strategy selection—because the textbook section heading already gave away which formula to use.",
        "In Rohrer & Taylor (2007), students who practiced shuffled math problems scored lower during practice (60% vs. 89%) but more than tripled the blocked group on a test one week later (63% vs. 20%).",
        "In Bonsai, you can generate shuffled, unlabeled timed quizzes across multiple uploaded lecture PDFs with crisp LaTeX math and run Retry Drills across chapters.",
      ]}
      ctaHeading="Test whether you can actually pick the right formula under exam pressure"
      ctaBody="Upload your lecture PDFs to Bonsai, generate a mixed-topic timed quiz with LaTeX math, and drill your weak problem types before the midterm."
      sections={SECTIONS}
    >
      <section>
        <h2 id="the-homework-trap">
          The 20-problem homework trap that got me in Calc II
        </h2>
        <p>
          If you have ever taken Calculus, Physics, Organic Chemistry, or
          Linear Algebra, you know this exact feeling. The weekend before my
          Calc II midterm, I sat down and ground through the textbook section by
          section: 15 u-substitution problems, then 15 integration-by-parts
          problems, then 15 trig-substitution problems, then 15 partial
          fractions.
        </p>
        <p>
          By Sunday night I felt unstoppable. I was cruising through problems at
          85–90% accuracy without even checking the solutions manual. My scratch
          paper looked like a movie montage.
        </p>
        <p>
          Then I opened the midterm on Monday morning. Problem 2 was a single
          integral with no chapter number, no section header, and no hint. I
          stared at it for four full minutes trying to figure out whether it was
          integration by parts, trig sub, or a sneaky u-sub. I burned half my
          clock just <em>choosing</em> a method—and ended up applying the wrong
          one anyway.
        </p>
        <p>
          Here is what took me way too long to realize: STEM exams actually test{" "}
          <strong>two completely different skills</strong>. First, you have to
          look at a cold problem and <strong>diagnose which strategy applies</strong>.
          Only after that do you <strong>execute the steps</strong>. When you do
          20 problems from Section 7.2 in a row, the chapter title does Step 1
          for you—so you spend three hours practicing Step 2 on autopilot and
          zero minutes practicing the part that actually decides your grade.
        </p>
      </section>

      <section>
        <h2 id="what-the-research-shows">
          What the research actually shows: Rohrer &amp; Taylor (2007)
        </h2>
        <p>
          Cognitive psychologists call doing identical problems in a row{" "}
          <strong>blocked practice</strong>, and mixing different problem types
          together <strong>interleaving</strong>. The landmark demonstration in
          math comes from Doug Rohrer and Kelli Taylor in{" "}
          <em>Instructional Science</em> (2007):{" "}
          <a
            href="https://doi.org/10.1007/s11251-007-9015-8"
            target="_blank"
            rel="noopener noreferrer"
          >
            &ldquo;The shuffling of mathematics problems improves
            learning&rdquo;
          </a>{" "}
          (Vol. 35, No. 6, pp. 481–498).
        </p>
        <p>
          In Experiment 2, college students learned how to find the volumes of
          four unfamiliar geometric solids (wedges, spheroids, spherical cones,
          and half-cones). Every student solved the exact same number of
          practice problems—the only difference was the order. One group solved
          them in blocks by shape (<code>AAAA BBBB CCCC DDDD</code>), while the
          other group got the exact same problems shuffled together (
          <code>ABCD BADC...</code>). One week later, everyone came back for a
          test.
        </p>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">Practice format</th>
                <th className="px-4 py-3 font-semibold">What students did</th>
                <th className="px-4 py-3 font-semibold">During practice</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  1-week exam
                </th>
                <th className="px-4 py-3 font-semibold">How it felt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {INTERLEAVING_RESULTS.map((row) => (
                <tr key={row.group} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.group}
                  </td>
                  <td className="px-4 py-3 text-secondary">
                    {row.whatTheyDid}
                  </td>
                  <td className="px-4 py-3 text-secondary">
                    {row.duringPractice}
                  </td>
                  <td className="px-4 py-3 font-semibold text-foreground">
                    {row.after1Week}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.howItFelt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p>
          Look at that flip—it is almost identical to what happened on my calc
          midterm. During practice, the blocked group crushed it (
          <strong>89%</strong> vs. <strong>60%</strong>) and felt super
          confident. A week later, when the labels disappeared on the test, the
          blocked group collapsed to <strong>20%</strong>. The shuffled group—who
          had struggled through 60% accuracy in practice—held steady at{" "}
          <strong>63%</strong>, more than <strong>3× higher</strong>.
        </p>
        <p>
          And this wasn&apos;t just a one-off lab quirk with weird geometry
          shapes. In a three-month real-classroom follow-up in the{" "}
          <em>Journal of Educational Psychology</em>—
          <a
            href="https://doi.org/10.1037/edu0000001"
            target="_blank"
            rel="noopener noreferrer"
          >
            Rohrer, Dedrick, &amp; Stershic (2015), &ldquo;Interleaved practice
            improves mathematics learning&rdquo;
          </a>
          —students completed regular assignments covering the exact same math
          problems in either blocked or interleaved order. On an unannounced
          test 30 days later, the interleaved classes scored{" "}
          <strong>74%</strong> versus <strong>42%</strong> for the blocked
          classes (a large effect size of <em>d</em> = 0.79).
        </p>
        <p>
          Why does shuffling help so much? Because every time the problem type
          changes, your brain is forced to compare surface features across
          concepts (&ldquo;Wait—why is this one a conservation-of-momentum
          problem instead of a kinematics problem?&rdquo;). That constant
          switching builds <strong>discriminative contrast</strong>—the exact
          pattern-recognition reflex you need when a professor hands you an
          unlabeled exam.
        </p>
      </section>

      <section>
        <h2 id="how-to-interleave">
          How to actually interleave without wrecking your homework
        </h2>
        <p>
          You don&apos;t need to throw away your textbook or start shuffling on
          Day 1 before you even know how a formula works. Here is the realistic
          four-step workflow I switched to for STEM classes:
        </p>
        <ol>
          <li>
            <strong>Do a short blocked warm-up (3–4 problems max):</strong> When
            you first learn a brand-new technique in lecture, do just enough
            identical problems to understand the mechanics without checking the
            example every line.
          </li>
          <li>
            <strong>Stop before problem #10 and mix in older chapters:</strong>{" "}
            Once you&apos;ve got the basic steps down, stop grinding that single
            section. Pull 2 problems from today&apos;s lecture, 2 from last
            week, and 2 from two weeks ago so you never solve two identical
            problem types back to back.
          </li>
          <li>
            <strong>Run a 30-second diagnosis before you calculate:</strong> For
            each shuffled problem, force yourself to write down{" "}
            <em>which theorem, test, or reaction mechanism</em> applies and{" "}
            <em>which clue in the prompt</em> gave it away—before you touch the
            algebra.
          </li>
          <li>
            <strong>Never leave chapter labels on your practice exams:</strong>{" "}
            If your practice set says &ldquo;Chapter 5 Review: Taylor
            Series&rdquo; at the top of the page, you are still giving yourself
            a crutch you won&apos;t have on exam day.
          </li>
        </ol>
      </section>

      <section>
        <h2 id="how-bonsai-helps">
          How Bonsai makes mixed-topic STEM prep effortless
        </h2>
        <p>
          The annoying part of interleaving by hand is logistics: flipping back
          and forth between four textbook chapters, hiding section headers, and
          keeping track of which problem types you keep misidentifying. Bonsai
          takes care of that in one quiet workspace:
        </p>
        <ul>
          <li>
            <strong>
              Generate shuffled, unlabeled quizzes across multiple lecture PDFs:
            </strong>{" "}
            Upload Lectures 1 through 6 into a single class folder, connect your
            existing Claude or ChatGPT account via{" "}
            <Link href="/mcp-study-guide">Bonsai MCP</Link> (or use One-Click
            Copy Study Pack), and ask it to build a 20-question cumulative
            midterm that mixes every chapter in random order with zero section
            labels.
          </li>
          <li>
            <strong>Clean LaTeX / KaTeX math rendering everywhere:</strong>{" "}
            Integrals, partial derivatives, matrices, and chemical equations
            render cleanly inside your quizzes, flashcards, and notes—so you
            aren&apos;t squinting at broken plain-text math notation.
          </li>
          <li>
            <strong>
              Confidence tags + Mistake Bank + cross-chapter Retry Drills:
            </strong>{" "}
            Take your mixed quiz under a real countdown timer on the Free plan
            and tag your confidence on every question. Bonsai logs every missed
            problem into your Mistake Bank and spins up focused{" "}
            <strong>Retry Drills</strong> across chapters—and on Bloom, your
            connected AI can read your mistake history via MCP to generate fresh
            look-alike problems targeting the exact concepts you keep confusing.
          </li>
          <li>
            <strong>Plan your cumulative reviews before finals hit:</strong>{" "}
            Drop your exam dates into Bonsai&apos;s free{" "}
            <Link href="/tools/exam-planner">Exam Study Planner</Link> to
            schedule mixed-review blocks ahead of time, or use the free{" "}
            <Link href="/tools/grade-calculator">
              Weighted Exam &amp; Final Grade Calculator
            </Link>{" "}
            to see which STEM final deserves the most hours this week.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="try-it-before-your-midterm">
          Shuffle your very next problem set (even though it feels awkward)
        </h2>
        <p>
          Just like{" "}
          <Link href="/active-recall-for-exams">active recall</Link> and{" "}
          <Link href="/spaced-repetition-for-exams">spaced repetition</Link>,
          interleaving feels worse in the moment than the bad habit it replaces.
          Your practice accuracy will dip from 90% to 65%, and your brain will
          try to convince you that you&apos;re &ldquo;forgetting
          everything.&rdquo;
        </p>
        <p>
          That friction isn&apos;t failure—it&apos;s your brain finally
          practicing the exact skill your professor is about to grade. Upload
          your last three lecture PDFs to Bonsai, generate one 15-question
          shuffled timed quiz, and find out which problem types you actually
          recognize <em>before</em> you walk into the exam room.
        </p>
      </section>
    </GuidePageShell>
  );
}
