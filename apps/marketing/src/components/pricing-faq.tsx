"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Sparkles } from "lucide-react";
import {
  APP_URLS,
  BLOOM_CYCLE_OPTIONS,
  BLOOM_HIGHLIGHTS,
  FAQ_ITEMS,
  FREE_HIGHLIGHTS,
  type BillingCycleId,
} from "@/lib/constants";
import { WashiForestParallax } from "./bonsai-forest-parallax";
import { BONSAI_EASE, BotanicalDivider, Reveal } from "./motion-primitives";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function RollingPrice({ value }: { value: string }) {
  let digitOrder = 0;
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-baseline tabular-nums"
    >
      {Array.from(value).map((char, index) => {
        const isDigit = char >= "0" && char <= "9";
        if (!isDigit) {
          return (
            <span key={`static-${index}`} className="leading-[1.12em]">
              {char}
            </span>
          );
        }
        const digit = Number(char);
        const delayMs = digitOrder * 26;
        digitOrder += 1;
        return (
          <span
            key={`digit-${index}`}
            aria-hidden="true"
            className="numeric-digit-window"
          >
            <span
              className="numeric-digit-reel"
              style={{
                transform: `translate3d(0, ${-digit * 1.12}em, 0)`,
                transitionDelay: `${delayMs}ms`,
              }}
            >
              {DIGITS.map((d) => (
                <span key={d} className="numeric-digit-cell">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function PricingAndFaq() {
  const [selectedCycle, setSelectedCycle] =
    useState<BillingCycleId>("bloom_annual");

  const activeOption =
    BLOOM_CYCLE_OPTIONS.find((o) => o.id === selectedCycle) ??
    BLOOM_CYCLE_OPTIONS[0];

  return (
    <>
      {/* Pricing Section (BON-17) */}
      <section
        id="pricing"
        className="relative isolate overflow-hidden py-24 sm:py-32"
      >
        <WashiForestParallax />

        <div className="relative z-10 mx-auto max-w-[1020px] px-5">
          <Reveal className="text-center">
          <p className="font-mono text-[12px] tracking-[0.14em] text-accent-text uppercase">
            Simple, honest pricing
          </p>
          <h2 className="mt-3 text-[clamp(32px,4.6vw,50px)] leading-[1.05] text-foreground">
            <span className="editorial-sans">Start free,</span>{" "}
            <span className="editorial-serif text-accent-text">
              grow when you&apos;re ready.
            </span>
          </h2>
          <p className="mx-auto mt-4 max-w-[520px] text-[16px] leading-relaxed text-secondary">
            Start free with no card required. Upgrade when exams heat up, or
            grab a one-time 4-Month Semester Pass that never auto-renews.
          </p>

          {/* Animated Billing Cycle Switcher */}
          <div className="mt-9 inline-flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-border bg-surface-sub p-1.5">
            {BLOOM_CYCLE_OPTIONS.map((opt) => {
              const active = selectedCycle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedCycle(opt.id)}
                  className={`relative inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? "text-foreground"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="pricing-cycle-pill"
                      transition={{ duration: 0.32, ease: BONSAI_EASE }}
                      className="absolute inset-0 rounded-xl bg-surface shadow-xs ring-1 ring-border"
                    />
                  ) : null}
                  <span className="relative z-10">{opt.label}</span>
                  {opt.pill ? (
                    <span
                      className={`relative z-10 rounded-full px-2 py-0.5 text-[10.5px] leading-none font-semibold ${
                        opt.id === "bloom_annual"
                          ? "bg-accent-soft text-accent-text"
                          : "bg-surface-sub text-secondary"
                      }`}
                    >
                      {opt.pill}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </Reveal>

        {/* Free vs. Bloom Cards */}
        <div className="mt-10 grid grid-cols-1 items-stretch gap-5 md:grid-cols-2">
          {/* Free Plan */}
          <Reveal
            delay={0.05}
            className="flex flex-col rounded-2xl border border-border bg-surface p-7"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="editorial-sans text-[22px] text-foreground">
                Free
              </h3>
              <span className="rounded-full border border-border bg-surface-sub px-3 py-1 text-[11px] font-medium text-secondary">
                Forever free
              </span>
            </div>
            <p className="mt-2 text-[14px] leading-relaxed text-secondary">
              Quizzes, timed exams, flashcards, and AI connection to get
              started.
            </p>

            <div className="mt-6 mb-6">
              <div className="flex items-baseline gap-1.5">
                <span className="editorial-sans text-[42px] leading-none text-foreground tabular-nums">
                  $0
                </span>
                <span className="text-[14px] font-medium text-muted">
                  / forever
                </span>
              </div>
              <p className="mt-2 text-[12.5px] text-muted">
                No credit card required
              </p>
            </div>

            <a
              href={APP_URLS.signup}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-border-strong bg-surface-sub text-[14px] font-semibold text-foreground transition-colors hover:border-accent hover:text-accent-text"
            >
              Start studying free
            </a>

            <div className="mt-7 border-t border-border pt-6">
              <div className="mb-3.5 font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
                Includes
              </div>
              <ul className="space-y-3">
                {FREE_HIGHLIGHTS.map((item) => (
                  <li
                    key={item.title}
                    className="flex items-start gap-2.5 text-[13.5px] leading-snug"
                  >
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted"
                      strokeWidth={2.2}
                    />
                    <span>
                      <strong className="font-medium text-foreground">
                        {item.title}
                      </strong>{" "}
                      <span className="text-muted">· {item.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          {/* Bloom Plan */}
          <Reveal
            delay={0.1}
            className="relative flex flex-col rounded-2xl border border-accent/55 bg-surface p-7 shadow-[0_24px_60px_-28px_rgba(31,138,88,0.3)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-accent" />
                <h3 className="editorial-sans text-[22px] text-foreground">
                  Bloom
                </h3>
              </div>
              <span className="rounded-full bg-accent-soft px-3 py-1 text-[11px] font-semibold text-accent-text">
                {activeOption.cardBadge}
              </span>
            </div>
            <p className="mt-2 text-[14px] leading-relaxed text-secondary">
              Built for busy semesters, unlimited mistake drills, and room for
              every class.
            </p>

            <div className="mt-6 mb-6">
              <div className="flex items-baseline gap-1.5">
                <span className="sr-only">
                  {activeOption.heroUnit.startsWith("/")
                    ? `${activeOption.heroPrice}${activeOption.heroUnit.replace(/\s+/g, "")}`
                    : `${activeOption.heroPrice} ${activeOption.heroUnit}`}
                </span>
                <span className="editorial-sans text-[42px] leading-none text-foreground">
                  <RollingPrice value={activeOption.heroPrice} />
                </span>
                <span
                  aria-hidden="true"
                  className="text-[14px] font-medium text-secondary"
                >
                  {activeOption.heroUnit}
                </span>
                {activeOption.strikePrice ? (
                  <span className="ml-1 text-[15px] text-muted line-through tabular-nums">
                    {activeOption.strikePrice}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[12.5px] text-secondary">
                {activeOption.billingCaption}
              </p>
            </div>

            <a
              href={`${APP_URLS.signup}?plan=${activeOption.id}`}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-accent text-[14px] font-semibold text-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-accent-hover"
            >
              {activeOption.ctaLabel}
            </a>

            <div className="mt-7 border-t border-border pt-6">
              <div className="mb-3.5 font-mono text-[11px] font-semibold tracking-wider text-accent-text uppercase">
                Everything in Free, plus
              </div>
              <ul className="space-y-3">
                {BLOOM_HIGHLIGHTS.map((item) => (
                  <li
                    key={item.title}
                    className="flex items-start gap-2.5 text-[13.5px] leading-snug"
                  >
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                      strokeWidth={2.4}
                    />
                    <span>
                      <strong className="font-medium text-foreground">
                        {item.title}
                      </strong>{" "}
                      <span className="text-secondary">· {item.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>

        {/* Free vs. Bloom AI boundary + concise founder note */}
        <Reveal delay={0.14} className="mt-6 space-y-4">
          <p className="rounded-xl border border-border bg-surface px-4 py-3 text-center text-[13.5px] leading-relaxed text-secondary">
            <strong className="font-semibold text-foreground">
              Free vs. Bloom AI:
            </strong>{" "}
            Free connects Claude or ChatGPT via MCP to read your notes and
            create quizzes; Bloom unlocks your mistake history, weak topics, and
            study progress so your AI drills what you actually miss.
          </p>

          <div className="rounded-2xl border border-border bg-surface-sub/70 px-6 py-5 text-[14px] leading-relaxed text-secondary">
            <p className="font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
              A quick note from the builder
            </p>
            <p className="mt-2">
              I built Bonsai because I kept bouncing between messy PDF folders,
              half-finished flashcard decks, and AI chats that forgot what I got
              wrong yesterday. Free is meant to be genuinely useful all semester,
              and the $9.99 Semester Pass exists so you never get stuck paying
              for a subscription over summer break.
            </p>
          </div>
        </Reveal>
        </div>
      </section>

      <BotanicalDivider kanji="質問" />

      {/* FAQ Section */}
      <section
        id="faq"
        className="mx-auto max-w-[1020px] px-5 py-24 sm:py-28"
      >
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[0.38fr_0.62fr] md:gap-14">
          <Reveal className="md:sticky md:top-10 md:self-start">
            <p className="font-mono text-[12px] tracking-[0.14em] text-accent-text uppercase">
              Questions
            </p>
            <h2 className="editorial-sans mt-2.5 text-[clamp(30px,4vw,42px)] leading-[1.08] text-foreground">
              Good to know.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-secondary">
              Something else on your mind?{" "}
              <a
                href={APP_URLS.support}
                className="font-medium text-accent-text underline decoration-accent/40 underline-offset-4 hover:decoration-accent"
              >
                Email support
              </a>
              .
            </p>
          </Reveal>

          <Reveal delay={0.08}>
            <dl className="divide-y divide-border border-t border-b border-border">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="py-5">
                  <dt className="text-[15.5px] font-semibold text-foreground">
                    {item.q}
                  </dt>
                  <dd className="mt-2 text-[14.5px] leading-relaxed text-secondary">
                    {item.a}
                  </dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>
    </>
  );
}
