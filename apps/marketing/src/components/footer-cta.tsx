"use client";

import { ArrowRight } from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import { BotanicalDivider, Reveal } from "./motion-primitives";

export function FooterCta() {
  return (
    <section className="relative overflow-hidden pt-4 pb-28 sm:pt-8 sm:pb-36">
      <BotanicalDivider kanji="始" />

      <div className="relative z-10 mx-auto max-w-[780px] px-5 pt-20 text-center sm:pt-28">
        <Reveal>
          <img
            src="/icon-192.png"
            alt="Bonsai"
            width={56}
            height={56}
            className="mx-auto mb-6 rounded-2xl bg-[#f6f3ec] p-1.5 shadow-sm ring-1 ring-border"
          />
          <h2 className="leading-[0.98] text-foreground">
            <span className="editorial-sans text-[clamp(36px,5.6vw,60px)]">
              Give your study
            </span>{" "}
            <span className="editorial-serif text-[clamp(40px,6.2vw,66px)] text-accent-text">
              a quiet home.
            </span>
          </h2>
          <p className="mx-auto mt-5 max-w-[480px] text-[16px] leading-relaxed text-secondary">
            Free to start, easy to stick with, and ready for your next exam. Set
            up your first class in under a minute.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <a
              href={APP_URLS.signup}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-foreground px-7 text-[15px] font-semibold text-background shadow-[0_14px_34px_-14px_rgba(16,32,24,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:opacity-92"
            >
              <span>Start studying free</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
            <a
              href={APP_URLS.login}
              className="inline-flex h-12 items-center rounded-full border border-border-strong bg-surface px-6 text-[15px] font-medium text-foreground transition-colors hover:bg-surface-sub"
            >
              Sign in
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
