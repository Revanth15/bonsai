"use client";

import { ArrowRight } from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import { DarkBandForestParallax } from "./bonsai-forest-parallax";
import { Reveal } from "./motion-primitives";

export function FooterCta() {
  return (
    <section className="forest-band relative overflow-hidden pt-24 pb-12 sm:pt-32">
      {/* Multi-layer parallax misty bonsai forest backdrop */}
      <DarkBandForestParallax variant="footer" />

      <div className="relative z-10 mx-auto max-w-[920px] px-5 text-center">
        <Reveal>
          <img
            src="/icon-192.png"
            alt="Bonsai"
            width={64}
            height={64}
            className="mx-auto mb-6 rounded-2xl bg-[#f6f3ec] p-1.5 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.6)]"
          />
          <h2 className="leading-[0.98] text-white">
            <span className="editorial-sans text-[clamp(38px,6vw,64px)]">
              Give your study
            </span>{" "}
            <span className="editorial-serif text-[clamp(42px,6.5vw,70px)] text-[#8fd4b0]">
              a quiet home.
            </span>
          </h2>
          <p className="mx-auto mt-5 max-w-[500px] text-[16.5px] leading-relaxed text-white/75">
            Free to start, easy to stick with, and ready for your next exam. Set
            up your first class in under a minute.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <a
              href={APP_URLS.signup}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-[15px] font-semibold text-[#102018] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)] transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
            >
              <span>Start studying free</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
            <a
              href={APP_URLS.login}
              className="inline-flex h-12 items-center rounded-full border border-white/25 px-6 text-[15px] font-medium text-white transition-colors hover:border-white/45 hover:bg-white/[0.08]"
            >
              Sign in
            </a>
          </div>
        </Reveal>

        {/* Legal Footer (BON-18) */}
        <footer className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-white/12 pt-8 text-[13px] text-white/60 sm:flex-row">
          <div className="flex items-center gap-2">
            <img
              src="/icon-192.png"
              alt=""
              width={18}
              height={18}
              className="rounded bg-[#f6f3ec] p-0.5"
            />
            <span>Bonsai</span>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
          >
            <a href="/tools" className="transition-colors hover:text-white">
              Tools
            </a>
            <a href="/vs-anki" className="transition-colors hover:text-white">
              vs Anki
            </a>
            <a
              href="/vs-quizlet"
              className="transition-colors hover:text-white"
            >
              vs Quizlet
            </a>
            <a
              href="/mcp-study-guide"
              className="transition-colors hover:text-white"
            >
              MCP Guide
            </a>
            <a
              href="/quizlet-alternative-no-subscription"
              className="transition-colors hover:text-white"
            >
              Semester Pass
            </a>
            <a
              href="/byo-ai-study-app"
              className="transition-colors hover:text-white"
            >
              BYO-AI
            </a>
            <a
              href="/private-study-workspace"
              className="transition-colors hover:text-white"
            >
              Privacy First
            </a>
            <a
              href={APP_URLS.privacy}
              className="transition-colors hover:text-white"
            >
              Privacy Policy
            </a>
            <a
              href={APP_URLS.terms}
              className="transition-colors hover:text-white"
            >
              Terms of Service
            </a>
            <a
              href={APP_URLS.refunds}
              className="transition-colors hover:text-white"
            >
              Refund Policy
            </a>
            <a
              href={APP_URLS.support}
              className="transition-colors hover:text-white"
            >
              Support
            </a>
          </nav>
        </footer>
      </div>
    </section>
  );
}
