"use client";

import { useState } from "react";
import { Check, Copy, FileUp, Link2 } from "lucide-react";
import {
  FlashcardsEmblem,
  QuizEmblem,
  ShareCloneEmblem,
  StudyDriveEmblem,
} from "./card-emblems";
import { WashiForestParallax } from "./bonsai-forest-parallax";
import { McpShowcase } from "./mcp-showcase";
import { BotanicalDivider, Reveal } from "./motion-primitives";

export function FeatureSections() {
  const [copiedShare, setCopiedShare] = useState(false);
  const [growthVideoFailed, setGrowthVideoFailed] = useState(false);

  const handleCopyShare = () => {
    navigator.clipboard
      ?.writeText("https://mybonsai.space/q/organic-chem-sn1")
      .catch(() => {});
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
  };

  return (
    <div id="features">
      {/* Editorial Philosophy Band featuring bespoke Bonsai watercolor artwork */}
      <section className="mx-auto max-w-[1120px] px-5 pt-24 pb-20 sm:pt-32 sm:pb-28">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          <Reveal className="relative mx-auto w-full max-w-[420px]">
            <div className="relative overflow-hidden rounded-[26px] border border-border bg-[#f6f3ec] p-5 shadow-xs">
              {!growthVideoFailed ? (
                <video
                  src="/videos/bonsai-growth.mp4"
                  poster="/images/bonsai-tree.jpg"
                  autoPlay
                  muted
                  loop
                  playsInline
                  onError={() => setGrowthVideoFailed(true)}
                  className="mx-auto aspect-square w-full rounded-[18px] object-cover"
                />
              ) : (
                <img
                  src="/images/bonsai-tree.jpg"
                  alt="Minimalist Japanese black pine bonsai watercolor illustration"
                  className="mx-auto aspect-square w-full object-contain"
                />
              )}
              <div
                aria-hidden="true"
                className="hanko-seal absolute right-5 bottom-5 bg-[#f6f3ec]/85 px-2 py-1 text-[12px] tracking-widest backdrop-blur-xs"
              >
                盆栽
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <p className="font-mono text-[12px] tracking-[0.14em] text-accent-text uppercase">
              The Bonsai Method · 盆栽の学び
            </p>
            <h2 className="mt-3 text-[clamp(32px,4.5vw,48px)] leading-[1.06] text-foreground">
              <span className="editorial-sans">Less tab chaos,</span>{" "}
              <span className="editorial-serif text-accent-text">
                deeper roots.
              </span>
            </h2>
            <p className="mt-4 max-w-[520px] text-[16px] leading-relaxed text-secondary">
              Like taking care of a bonsai, studying works way better in small
              daily sessions instead of pulling an all-nighter across twelve
              browser tabs.
            </p>

            <dl className="mt-8 divide-y divide-border border-t border-b border-border">
              {[
                {
                  num: "一",
                  title: "One folder for every class",
                  body: "Keep your lecture PDFs, handwritten notes, quizzes, and flashcards together so you aren't hunting for files at 2 a.m.",
                },
                {
                  num: "二",
                  title: "Drill the stuff you actually miss",
                  body: "Every question you get wrong gets saved automatically, so you can focus on weak spots instead of re-reading what you already know.",
                },
                {
                  num: "三",
                  title: "An AI tutor that knows your class",
                  body: "Hook up Claude or ChatGPT so it can read your real notes and quiz you on the topics you keep slipping up on.",
                },
              ].map((item) => (
                <div
                  key={item.num}
                  className="grid grid-cols-[36px_1fr] gap-3 py-4"
                >
                  <dt className="font-serif text-[20px] leading-none text-accent-text">
                    {item.num}
                  </dt>
                  <dd>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-secondary">
                      {item.body}
                    </p>
                  </dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>

      <BotanicalDivider kanji="学習" />

      {/* Core Differentiators Bento + Editorial Grid */}
      <section className="relative isolate overflow-hidden py-20 sm:py-28">
        <WashiForestParallax />

        <div className="relative z-10 mx-auto max-w-[1120px] px-5">
          <Reveal className="max-w-[640px]">
          <p className="font-mono text-[12px] tracking-[0.14em] text-accent-text uppercase">
            Core study tools
          </p>
          <h2 className="mt-3 text-[clamp(32px,4.6vw,50px)] leading-[1.05] text-foreground">
            <span className="editorial-sans">Built for exams,</span>{" "}
            <span className="editorial-serif text-accent-text">
              not busywork.
            </span>
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-secondary">
            Clean equations, real timed practice, and flashcards that show up
            right before you forget them.
          </p>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* 1. Quizzes & Exam Mode */}
          <Reveal
            delay={0.04}
            className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between">
                <QuizEmblem />
                <span className="font-mono text-[11px] text-muted">
                  Math · Timed · Mistake Bank
                </span>
              </div>
              <h3 className="editorial-sans mt-5 text-[23px] text-foreground">
                Quizzes &amp; Exam Mode
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
                Practice with crisp equations, test yourself under a real exam
                timer, and retry the exact questions you missed in one click.
              </p>
            </div>

            <div className="mt-6 rounded-xl border border-border bg-surface-sub/70 p-4">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-mono text-accent-text">
                  ∫₀^∞ e⁻ˣ² dx = √π / 2
                </span>
                <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-accent-text">
                  Retry Drill · 4 left
                </span>
              </div>
              <div className="mt-3 flex gap-1.5">
                {[1, 1, 1, 0, 1, 1, 0, 1].map((ok, i) => (
                  <span
                    key={i}
                    className={`h-1.5 flex-1 rounded-full ${
                      ok ? "bg-accent" : "bg-[#d45d4a]/75"
                    }`}
                  />
                ))}
              </div>
            </div>
          </Reveal>

          {/* 2. Flashcards & SM-2 Spaced Repetition */}
          <Reveal
            delay={0.1}
            className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between">
                <FlashcardsEmblem />
                <span className="font-mono text-[11px] text-muted">
                  Smart Review · Daily Queue
                </span>
              </div>
              <h3 className="editorial-sans mt-5 text-[23px] text-foreground">
                Smart Flashcards
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
                Your daily deck brings back cards right before you forget them
                and spots the concepts that keep tripping you up.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-4 gap-2 text-center">
              {[
                { label: "Again", time: "1m", accent: false },
                { label: "Hard", time: "6h", accent: false },
                { label: "Good", time: "4d", accent: true },
                { label: "Easy", time: "12d", accent: false },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`rounded-xl border px-2 py-2.5 ${
                    step.accent
                      ? "border-accent bg-accent-soft"
                      : "border-border bg-surface-sub/70"
                  }`}
                >
                  <div className="text-[12px] font-semibold text-foreground">
                    {step.label}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted">
                    {step.time}
                  </div>
                </div>
              ))}
            </div>
          </Reveal>

          {/* 3. Study Drive & Active Reading */}
          <Reveal
            delay={0.06}
            className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between">
                <StudyDriveEmblem />
                <span className="font-mono text-[11px] text-muted">
                  PDFs · Photos · Split View
                </span>
              </div>
              <h3 className="editorial-sans mt-5 text-[23px] text-foreground">
                Study Drive &amp; Active Reading
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
                Highlight lecture slides, snap photos of handwritten work, and
                keep your notes open right beside your quiz.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2 text-[12px] text-secondary">
              {[
                "PDF highlights",
                "Handwritten notes",
                "Side-by-side view",
                "Exam rubrics",
                "Printable worksheets",
              ].map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-sub px-3 py-1"
                >
                  <FileUp className="h-3 w-3 text-accent" />
                  {pill}
                </span>
              ))}
            </div>
          </Reveal>

          {/* 5. One-Click Share & Clone */}
          <Reveal
            delay={0.12}
            className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between">
                <ShareCloneEmblem />
                <span className="font-mono text-[11px] text-muted">
                  Study Groups
                </span>
              </div>
              <h3 className="editorial-sans mt-5 text-[23px] text-foreground">
                Share with classmates
              </h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-secondary">
                Send a link to any quiz, study guide, or flashcard deck.
                Classmates can jump straight in or save a copy to their own
                workspace in one click.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-sub/80 px-3.5 py-2.5">
              <span className="flex min-w-0 items-center gap-2 truncate font-mono text-[12px] text-foreground">
                <Link2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">
                  mybonsai.space/q/organic-chem-sn1
                </span>
              </span>
              <button
                type="button"
                onClick={handleCopyShare}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:border-accent hover:text-accent-text"
              >
                {copiedShare ? (
                  <>
                    <Check className="h-3 w-3 text-accent" />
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
          </Reveal>
        </div>
        </div>
      </section>

      {/* 4. Dedicated Dark Forest Band: Looping MCP Tutor + No Second Subscription */}
      <McpShowcase />
    </div>
  );
}
