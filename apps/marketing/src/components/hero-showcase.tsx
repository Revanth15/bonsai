"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Columns2,
  Film,
  Layers,
  Pause,
  Play,
  Sparkles,
} from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import { BONSAI_EASE, ThemeToggle } from "./motion-primitives";

type ClipId = "split" | "quiz" | "flashcards";

interface ShowcaseClip {
  id: ClipId;
  label: string;
  route: string;
  src: string;
  poster?: string;
  caption: string;
  icon: typeof Columns2;
}

const SHOWCASE_CLIPS: ReadonlyArray<ShowcaseClip> = [
  {
    id: "split",
    label: "Split View",
    route: "organic-chem",
    src: "/videos/split-view.mp4",
    caption: "Read lecture PDFs side-by-side with your notes and quizzes.",
    icon: Columns2,
  },
  {
    id: "quiz",
    label: "Quizzes & Exams",
    route: "midterm-drill",
    src: "/videos/quiz-player.mp4",
    caption: "Practice with clean math, timed exams, and instant mistake review.",
    icon: Sparkles,
  },
  {
    id: "flashcards",
    label: "Flashcards",
    route: "review-today",
    src: "/videos/flashcards.mp4",
    caption: "Daily flashcards that show up right before you forget.",
    icon: Layers,
  },
];

export function HeroShowcase() {
  const [activeId, setActiveId] = useState<ClipId>("split");
  const [missingClips, setMissingClips] = useState<Record<string, boolean>>({});
  const [paused, setPaused] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const activeClip =
    SHOWCASE_CLIPS.find((c) => c.id === activeId) ?? SHOWCASE_CLIPS[0];
  const isMissing = Boolean(missingClips[activeClip.id]);

  const handleSelectClip = (id: ClipId) => {
    setActiveId(id);
    setPaused(false);
  };

  const handleWatchDemo = () => {
    setActiveId("quiz");
    const el = document.getElementById("workspace-preview");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const togglePlayback = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  };

  return (
    <section className="relative overflow-x-clip">
      {/* Dark Forest Top Band */}
      <div className="forest-band relative pb-40 sm:pb-52 md:pb-60">
        {/* Bespoke sumi-e pine branch artwork floating into upper right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <img
            src="/images/bonsai-branch-dark.jpg"
            alt=""
            className="animate-leaf-sway absolute -top-6 right-0 h-[440px] w-auto max-w-none object-cover opacity-55 mix-blend-lighten sm:h-[560px] md:h-[640px]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(60% 55% at 22% 18%, rgba(46, 160, 106, 0.13), transparent 70%), linear-gradient(180deg, rgba(18, 32, 25, 0.15) 0%, rgba(18, 32, 25, 0.65) 75%, rgba(18, 32, 25, 1) 100%)",
            }}
          />
        </div>

        {/* Navigation */}
        <header className="relative z-10 mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-5 py-5">
          <a
            href="#"
            className="group flex items-center gap-2.5 text-[18px] font-bold tracking-tight text-white"
          >
            <img
              src="/icon-192.png"
              alt="Bonsai"
              width={30}
              height={30}
              className="rounded-lg bg-[#f6f3ec] p-0.5 shadow-sm transition-transform duration-300 group-hover:scale-105"
            />
            <span className="editorial-sans text-[19px]">Bonsai</span>
            <span
              className="hidden rounded border border-[#d45d4a]/60 px-1.5 py-0.5 font-serif text-[11px] leading-none text-[#e58474] sm:inline-block"
              aria-hidden="true"
            >
              盆栽
            </span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-[14px] text-white/75 md:flex"
          >
            <a
              href="#features"
              className="transition-colors hover:text-white"
            >
              Features
            </a>
            <a href="#mcp" className="transition-colors hover:text-white">
              AI Tutor
            </a>
            <a href="#pricing" className="transition-colors hover:text-white">
              Pricing
            </a>
            <a href="#faq" className="transition-colors hover:text-white">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle onDark />
            <a
              href={APP_URLS.login}
              className="hidden rounded-full px-3.5 py-2 text-[14px] font-medium text-white/80 transition-colors hover:text-white sm:inline-flex"
            >
              Sign in
            </a>
            <a
              href={APP_URLS.signup}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13.5px] font-semibold text-[#102018] shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
            >
              Start free
            </a>
          </div>
        </header>

        {/* Hero Copy */}
        <div className="relative z-10 mx-auto max-w-[820px] px-5 pt-12 text-center sm:pt-16 md:pt-20">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: BONSAI_EASE }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/14 bg-white/[0.06] px-3.5 py-1.5 text-[12.5px] text-white/85 backdrop-blur-xs"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#5cd49b]" />
            <span>Built for students, by students</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.08, ease: BONSAI_EASE }}
            className="leading-[0.95] text-white"
          >
            <span className="editorial-sans block text-[clamp(44px,7.2vw,82px)]">
              Actually remember
            </span>{" "}
            <span className="editorial-serif block text-[clamp(50px,8vw,92px)] text-[#8fd4b0]">
              what you study.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.16, ease: BONSAI_EASE }}
            className="mx-auto mt-6 max-w-[540px] text-[16.5px] leading-relaxed text-white/75 sm:text-[18px]"
          >
            Keep your lecture slides, practice quizzes, flashcards, and AI tutor
            in one clean place so midterm week feels a lot less chaotic.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.24, ease: BONSAI_EASE }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
          >
            <a
              href={APP_URLS.signup}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-[#102018] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)] transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
            >
              <span>Start studying free</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </a>
            <button
              type="button"
              onClick={handleWatchDemo}
              className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-white/25 bg-white/[0.04] px-6 text-[15px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/[0.1]"
            >
              <span>See how it works</span>
            </button>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.7, delay: 0.34, ease: BONSAI_EASE }}
            className="mt-5 text-[13px] text-white/55"
          >
            Free forever · No credit card · Works with Claude &amp; ChatGPT
          </motion.p>
        </div>
      </div>

      {/* Framed Product Video Showcase */}
      <div
        id="workspace-preview"
        className="relative z-20 mx-auto -mt-32 max-w-[1060px] px-4 sm:-mt-44 sm:px-6 md:-mt-52"
      >
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.85, delay: 0.26, ease: BONSAI_EASE }}
          className="overflow-hidden rounded-[20px] border border-border-strong bg-surface shadow-[var(--shadow-window)]"
        >
          {/* Window Chrome + Clip Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-sub px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#e36c64]/85" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#e6b95c]/85" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#4fb879]/85" />
              </div>
              <div className="hidden items-center gap-1.5 font-mono text-[12px] text-muted sm:flex">
                <span>app.mybonsai.space</span>
                <span>/</span>
                <span className="text-foreground">{activeClip.route}</span>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Product walkthrough clips"
              className="flex flex-wrap items-center gap-1 rounded-full border border-border bg-surface p-1"
            >
              {SHOWCASE_CLIPS.map(({ id, label, icon: Icon }) => {
                const active = activeId === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => handleSelectClip(id)}
                    className={`relative inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium transition-colors ${
                      active
                        ? "text-foreground"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="hero-clip-pill"
                        transition={{ duration: 0.32, ease: BONSAI_EASE }}
                        className="absolute inset-0 rounded-full bg-surface-sub shadow-xs ring-1 ring-border"
                      />
                    ) : null}
                    <Icon className="relative z-10 h-3.5 w-3.5 text-accent" />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 16:10 Full-bleed Video Viewport */}
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0f0f0f]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeClip.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: BONSAI_EASE }}
                className="relative h-full w-full"
              >
                {!isMissing ? (
                  <>
                    <video
                      ref={videoRef}
                      key={activeClip.src}
                      src={activeClip.src}
                      autoPlay
                      muted
                      loop
                      playsInline
                      onError={() =>
                        setMissingClips((prev) => ({
                          ...prev,
                          [activeClip.id]: true,
                        }))
                      }
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={togglePlayback}
                      aria-label={paused ? "Play clip" : "Pause clip"}
                      className="absolute right-4 bottom-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/75"
                    >
                      {paused ? (
                        <Play className="h-4 w-4" />
                      ) : (
                        <Pause className="h-4 w-4" />
                      )}
                    </button>
                  </>
                ) : (
                  <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#0f1713] px-6 text-center text-white">
                    <img
                      src="/images/bonsai-branch-dark.jpg"
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 right-0 h-full w-auto opacity-30 mix-blend-lighten"
                    />
                    <div className="relative z-10 flex max-w-[420px] flex-col items-center">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-[#8fd4b0]">
                        <Film className="h-5 w-5" />
                      </span>
                      <p className="mt-4 font-mono text-[11.5px] tracking-wider text-[#8fd4b0] uppercase">
                        {activeClip.label}
                      </p>
                      <code className="mt-3 rounded-lg border border-white/12 bg-black/40 px-3 py-1.5 font-mono text-[12px] text-white/75">
                        apps/marketing/public{activeClip.src}
                      </code>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
