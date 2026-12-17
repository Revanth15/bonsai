import type { Metadata } from "next";
import Link from "next/link";
import { GuidePageShell } from "@/components/guide-page-shell";
import { buildArticleMetadata } from "@/lib/articles";

export const metadata: Metadata = buildArticleMetadata(
  "active-recall-for-exams",
);

const SECTIONS = [
  { id: "the-highlighter-trap", label: "The highlighter trap" },
  { id: "what-the-research-shows", label: "What the research actually shows" },
  { id: "how-to-do-active-recall", label: "How I actually do active recall" },
  { id: "how-bonsai-helps", label: "How Bonsai makes it stick" },
  { id: "start-small", label: "Try it on your next lecture" },
] as const;

const EXPERIMENT_RESULTS = [
  {
    group: "SSSS (Study 4×)",
    whatTheyDid: "Read the passage four times in a row — zero self-testing",
    after5Min: "83%",
    after1Week: "40%",
    howItFelt: "Felt super confident",
  },
  {
    group: "SSST (Study 3×, Test 1×)",
    whatTheyDid: "Read three times, then wrote down everything they remembered",
    after5Min: "78%",
    after1Week: "56%",
    howItFelt: "Moderately confident",
  },
  {
    group: "STTT (Study 1×, Test 3×)",
    whatTheyDid: "Read once, then tested themselves three times without looking",
    after5Min: "71%",
    after1Week: "61%",
    howItFelt: "Felt hardest — remembered the most",
  },
] as const;

export default function ActiveRecallForExamsPage() {
  return (
    <GuidePageShell
      active="active-recall-for-exams"
      eyebrow="Study Guide · Active Recall"
      title="Why rereading my notes kept wrecking my midterms (and what active recall actually looks like)"
      subtitle="I used to spend six hours highlighting lecture slides, walk into the exam hall feeling completely ready, and then blank out on Question 1. Turns out there is a very specific reason why."
      tldrPoints={[
        "Rereading and highlighting feel productive because the words look familiar—but familiarity is not the same as being able to pull an answer out of your head on a blank exam page.",
        "In Roediger & Karpicke (2006), students who read a passage once and tested themselves three times remembered 61% a week later, while students who reread it four times dropped to 40%.",
        "In Bonsai, you can turn your lecture PDFs into timed practice quizzes, tag your confidence on every question, and run Retry Drills on the exact problems you missed.",
      ]}
      ctaHeading="Stop rereading slides and test yourself before the professor does"
      ctaBody="Upload a lecture PDF, take unlimited free practice quizzes with confidence tags, and drill your mistakes in Bonsai."
      sections={SECTIONS}
    >
      <section>
        <h2 id="the-highlighter-trap">
          The highlighter trap every student falls into
        </h2>
        <p>
          For my first two semesters of college, my exam prep looked pretty
          impressive from the outside. I&apos;d camp out at the library with an
          iced coffee, open a 65-slide lecture deck, highlight every third
          sentence in pastel yellow, and rewrite my notes so they looked clean.
          By midnight I&apos;d read through the whole chapter three times. Every
          paragraph looked familiar. I&apos;d close my laptop thinking,{" "}
          <em>Okay, I actually know this.</em>
        </p>
        <p>
          Then the midterm landed on my desk. Question 1 asked me to explain a
          mechanism from Lecture 4—one I had literally highlighted twice the
          night before—and my brain returned pure static. I recognized the words
          in the prompt, I remembered <em>seeing</em> the diagram on a blue
          slide, and I had zero clue how to actually reconstruct the steps from
          scratch.
        </p>
        <p>
          If that has ever happened to you, it&apos;s not because you didn&apos;t
          put in the hours. It&apos;s because rereading trains{" "}
          <strong>recognition</strong> (spotting an answer when it&apos;s right
          in front of you), whereas exams test <strong>retrieval</strong>{" "}
          (pulling an answer out of thin air under a clock).
        </p>
      </section>

      <section>
        <h2 id="what-the-research-shows">
          What the research actually shows: the testing effect
        </h2>
        <p>
          Cognitive psychologists have a name for what was happening to me: the{" "}
          <strong>illusion of competence</strong>. The classic proof comes from
          a landmark 2006 paper by Henry Roediger and Jeffrey Karpicke in{" "}
          <em>Psychological Science</em>:{" "}
          <a
            href="https://doi.org/10.1111/j.1467-9280.2006.01693.x"
            target="_blank"
            rel="noopener noreferrer"
          >
            &ldquo;Test-Enhanced Learning: Taking Memory Tests Improves
            Long-Term Retention&rdquo;
          </a>{" "}
          (also indexed on{" "}
          <a
            href="https://pubmed.ncbi.nlm.nih.gov/16507066/"
            target="_blank"
            rel="noopener noreferrer"
          >
            PubMed
          </a>
          ).
        </p>
        <p>
          In Experiment 2, college students read short prose passages under
          three different schedules—studying four times in a row (
          <code>SSSS</code>), studying three times with one recall test (
          <code>SSST</code>), or studying just <em>once</em> and taking three
          free-recall tests without looking back at the text (<code>STTT</code>
          ). Then they took a final exam either 5 minutes later or 1 week later.
        </p>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-border bg-surface-sub text-foreground">
                <th className="px-4 py-3 font-semibold">Study condition</th>
                <th className="px-4 py-3 font-semibold">What students did</th>
                <th className="px-4 py-3 font-semibold">5-min test</th>
                <th className="px-4 py-3 font-semibold text-accent-text">
                  1-week test
                </th>
                <th className="px-4 py-3 font-semibold">Student gut feeling</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {EXPERIMENT_RESULTS.map((row) => (
                <tr key={row.group} className="align-top">
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.group}
                  </td>
                  <td className="px-4 py-3 text-secondary">
                    {row.whatTheyDid}
                  </td>
                  <td className="px-4 py-3 text-secondary">{row.after5Min}</td>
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
          Look at those two columns side by side—that&apos;s the whole trap.
          Five minutes after studying, the rereading group (<code>SSSS</code>)
          looked like winners (83% vs. 71%) and rated themselves{" "}
          <em>most confident</em> that they&apos;d remember the material a week
          later. A week later, they lost more than half of what they&apos;d
          studied and crashed to <strong>40%</strong>. The group that only read
          the passage once and forced themselves to retrieve it three times held
          onto <strong>61%</strong>—even without getting feedback between tests.
        </p>
        <p>
          Seven years later, a massive meta-review by John Dunlosky and
          colleagues in{" "}
          <em>Psychological Science in the Public Interest</em>—
          <a
            href="https://doi.org/10.1177/1529100612453266"
            target="_blank"
            rel="noopener noreferrer"
          >
            &ldquo;Improving Students&apos; Learning With Effective Learning
            Techniques&rdquo; (2013)
          </a>
          —evaluated ten popular study habits across hundreds of studies.
          Highlighting and rereading both got rated <strong>Low Utility</strong>
          . Practice testing (active recall) was one of only two methods to earn
          the top rating: <strong>High Utility</strong>.
        </p>
      </section>

      <section>
        <h2 id="how-to-do-active-recall">
          What active recall actually looks like on a normal Tuesday
        </h2>
        <p>
          Active recall sounds intimidating until you realize it just means{" "}
          <strong>closing your notes before you feel ready</strong> and forcing
          your brain to answer a question first. The mental friction you feel
          when you&apos;re struggling to remember a formula or a pathway
          isn&apos;t a sign that you&apos;re bad at the subject—that struggle is
          literally the rep that strengthens the memory trace.
        </p>
        <p>Here is the exact loop I switched to for my classes:</p>
        <ol>
          <li>
            <strong>One focused pass, not four passive ones:</strong> Read the
            lecture PDF or watch the recording once to understand the big
            picture. Don&apos;t waste an hour color-coding every slide.
          </li>
          <li>
            <strong>Turn headings into questions immediately:</strong> Instead
            of writing &ldquo;Mitosis vs. Meiosis&rdquo; in my notes, I turn it
            into a prompt I actually have to answer cold: &ldquo;Walk through
            the three differences between mitosis and meiosis without looking at
            the diagram.&rdquo;
          </li>
          <li>
            <strong>Test under real exam conditions:</strong> Set a timer, hide
            the notes, and answer practice questions—multiple choice, short
            answer, or working through a problem step-by-step on scratch paper.
          </li>
          <li>
            <strong>Grade ruthlessly and re-test only the gaps:</strong> Check
            what you missed, look up why in the lecture PDF, and put those exact
            weak spots back into your next quiz.
          </li>
        </ol>
      </section>

      <section>
        <h2 id="how-bonsai-helps">
          How Bonsai makes active recall way less painful
        </h2>
        <p>
          The honest reason most students fall back into rereading is friction:
          writing 40 good practice questions from scratch takes forever, and
          nobody wants to pay $36/year just to unlock practice tests. That&apos;s
          where Bonsai fits right into the loop:
        </p>
        <ul>
          <li>
            <strong>Generate practice quizzes straight from your PDFs:</strong>{" "}
            Drop your professor&apos;s lecture slides into a class folder, then
            connect your existing Claude or ChatGPT account via{" "}
            <Link href="/mcp-study-guide">Bonsai&apos;s MCP workflow</Link> (or
            use One-Click Copy Study Pack). Ask it to build a 20-question
            exam-style quiz grounded strictly in your uploaded slides—with clean
            LaTeX math for STEM classes—and save it right into Bonsai.
          </li>
          <li>
            <strong>Unlimited free timed exams:</strong> You can take the same
            practice quiz as many times as you need under a real countdown timer
            on the Free plan, with zero ads or mid-quiz paywalls.
          </li>
          <li>
            <strong>Confidence tags that catch the illusion of competence:</strong>{" "}
            While taking a quiz in Bonsai, you can tag how sure you feel on each
            question. Seeing the exact questions where you marked{" "}
            <em>Confident</em> and still got them wrong is the fastest reality
            check before an exam.
          </li>
          <li>
            <strong>Mistake Bank &amp; Retry Drills:</strong> Instead of
            re-taking a 50-question exam when you already nailed 38 of them,
            Bonsai tracks what you missed and spins up a focused Retry Drill on
            just your weak spots—and on Bloom, your connected AI can read your
            mistake history via MCP to build fresh questions targeting those
            exact misconceptions.
          </li>
          <li>
            <strong>Side-by-side PDF review after you attempt:</strong> Keep
            your lecture PDF tucked away while testing, then open it right next
            to your quiz review to highlight the exact paragraph you missed.
          </li>
        </ul>
      </section>

      <section>
        <h2 id="start-small">Try it on your next lecture (even if it feels weird)</h2>
        <p>
          The first time you swap rereading for active recall, it is going to
          feel slower and harder. You&apos;ll get questions wrong, and your
          brain will beg you to just open the slides and skim them because
          skimming feels cozy. Remember Roediger &amp; Karpicke&apos;s table:
          feeling cozy at 11 PM is how you score 40% a week later.
        </p>
        <p>
          Start with just one chapter. Upload the PDF to Bonsai, generate a
          15-question quiz, close the slides, and take it cold. Once you pair
          active recall with{" "}
          <Link href="/spaced-repetition-for-exams">spaced repetition</Link>,
          exam week stops feeling like an emergency.
        </p>
      </section>
    </GuidePageShell>
  );
}
