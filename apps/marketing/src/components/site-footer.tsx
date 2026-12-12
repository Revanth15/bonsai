"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";

interface FooterLinkItem {
  label: string;
  href: string;
  badge?: string;
}

interface FooterColumn {
  heading: string;
  links: ReadonlyArray<FooterLinkItem>;
}

const FOOTER_COLUMNS: ReadonlyArray<FooterColumn> = [
  {
    heading: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "AI Tutor", href: "/#mcp" },
      { label: "Pricing", href: "/#pricing" },
      { label: "Grade Calculator", href: "/tools/grade-calculator", badge: "New" },
      { label: "Anki Viewer", href: "/tools/anki-viewer", badge: "Free" },
      { label: "Tools", href: "/tools" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    heading: "Compare",
    links: [
      { label: "vs Anki", href: "/vs-anki" },
      { label: "vs Quizlet", href: "/vs-quizlet" },
      { label: "Semester Pass", href: "/quizlet-alternative-no-subscription" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "Blog", href: "/blog" },
      { label: "MCP Guide", href: "/mcp-study-guide" },
      { label: "BYO-AI", href: "/byo-ai-study-app" },
      { label: "Privacy First", href: "/private-study-workspace" },
      { label: "Support", href: "/support" },
    ],
  },
];

const LEGAL_LINKS: ReadonlyArray<FooterLinkItem> = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Refunds", href: "/refunds" },
];

export function FooterRevealShell({ children }: { children: ReactNode }) {
  const curtainRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: curtainRef,
    offset: ["end end", "end start"],
  });

  return (
    <div className="relative bg-[#0a1610]">
      <main ref={curtainRef} className="footer-reveal-curtain">
        {children}
      </main>

      <SiteFooter revealProgress={scrollYProgress} />
    </div>
  );
}

export function SiteFooter({
  revealProgress,
}: {
  revealProgress?: MotionValue<number>;
}) {
  const prefersReduced = useReducedMotion();
  const fallbackRef = useRef<HTMLElement>(null);
  const { scrollYProgress: fallbackProgress } = useScroll({
    target: fallbackRef,
    offset: ["start end", "end end"],
  });

  const progress = revealProgress ?? fallbackProgress;

  const contentY = useTransform(
    progress,
    [0, 0.48],
    prefersReduced ? [0, 0] : [20, 0],
  );
  const contentOpacity = useTransform(
    progress,
    [0, 0.45],
    prefersReduced ? [1, 1] : [0.55, 1],
  );
  const wordmarkY = useTransform(
    progress,
    [0, 0.5],
    prefersReduced ? [0, 0] : [22, 0],
  );
  const wordmarkScale = useTransform(
    progress,
    [0, 0.5],
    prefersReduced ? [1, 1] : [0.97, 1],
  );
  const wordmarkOpacity = useTransform(
    progress,
    [0, 0.48],
    prefersReduced ? [0.34, 0.34] : [0.24, 0.36],
  );

  return (
    <footer
      ref={fallbackRef}
      className="footer-reveal-sticky overflow-hidden bg-[#0a1610] text-[#f3f1eb]"
    >
      {/* Soft ambient forest mist glow behind navigation */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72"
        style={{
          background:
            "radial-gradient(60% 80% at 50% 0%, rgba(143, 212, 176, 0.06) 0%, transparent 72%)",
        }}
      />

      <motion.div
        style={{ y: contentY, opacity: contentOpacity }}
        className="relative z-10 mx-auto max-w-[1200px] px-6 pt-12 sm:px-10 sm:pt-14"
      >
        {/* Top Row: Brand mark + Categorized link columns */}
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.15fr_1.85fr] md:gap-10">
          <div className="flex flex-col items-start">
            <Link
              href="/"
              className="group inline-flex items-center gap-2.5 text-white no-underline transition-opacity hover:opacity-90"
            >
              <img
                src="/icon-192.png"
                alt=""
                width={28}
                height={28}
                className="rounded-lg bg-[#f6f3ec] p-0.5 shadow-xs transition-transform duration-300 group-hover:scale-105"
              />
              <span className="editorial-sans text-[20px] tracking-tight text-white">
                Bonsai
              </span>
            </Link>
            <p className="mt-3 max-w-[240px] text-[13.5px] leading-relaxed text-white/45">
              A quiet, private AI study workspace for university students.
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3"
          >
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.heading}>
                <h3 className="m-0 text-[13px] font-medium text-white/45">
                  {col.heading}
                </h3>
                <ul className="mt-3.5 list-none space-y-2 p-0">
                  {col.links.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="inline-flex items-center gap-2 text-[14px] text-white/85 no-underline transition-colors duration-150 hover:text-white"
                      >
                        <span>{item.label}</span>
                        {item.badge ? (
                          <span className="rounded-full bg-[#8fd4b0]/14 px-1.5 py-0.5 text-[10.5px] leading-none font-medium text-[#8fd4b0]">
                            {item.badge}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {/* Meta Row: Copyright + Legal links */}
        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-white/[0.08] pt-5 pb-5 text-[13px] text-white/45 sm:mt-12 sm:flex-row sm:items-center sm:pb-6">
          <span>© 2026 Bonsai.</span>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {LEGAL_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-white/50 no-underline transition-colors duration-150 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Monumental Bonsai-Tree Canopy Wordmark (flush to bottom edge) */}
      <motion.div
        style={{ y: wordmarkY, scale: wordmarkScale, opacity: wordmarkOpacity }}
        className="relative z-10 mx-auto w-full max-w-[1440px] origin-bottom px-2 pb-0 select-none sm:px-5"
        aria-hidden="true"
      >
        <img
          src="/images/bonsai-footer-wordmark.jpg"
          alt="Bonsai"
          width={1344}
          height={304}
          loading="lazy"
          decoding="async"
          className="mx-auto block max-h-[30svh] w-auto max-w-full object-contain blur-[1.5px] saturate-[0.8] mix-blend-lighten"
          style={{
            maskImage:
              "linear-gradient(180deg, transparent 0%, black 10%, black 100%), linear-gradient(90deg, transparent 0%, black 3%, black 97%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(180deg, transparent 0%, black 10%, black 100%), linear-gradient(90deg, transparent 0%, black 3%, black 97%, transparent 100%)",
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in",
          }}
        />
      </motion.div>
    </footer>
  );
}
