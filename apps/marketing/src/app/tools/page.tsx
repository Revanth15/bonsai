import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import { SITE_URL } from "@/lib/articles";
import { ThemeToggle } from "@/components/motion-primitives";
import { FooterRevealShell } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Free Study & Creative Micro-Tools | Bonsai Tools",
  description:
    "Fast, browser-only utilities built by Bonsai, including the Spaced-Repetition Exam Countdown Planner, Weighted Grade Calculator, Anki (.apkg) Viewer, and Sprite Sheet Animator.",
  alternates: {
    canonical: `${SITE_URL}/tools`,
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/tools`,
    siteName: "Bonsai",
    title: "Free Study & Creative Micro-Tools | Bonsai Tools",
    description:
      "Fast, browser-only study utilities with zero signup: Exam Countdown Planner, Weighted Grade Calculator, Anki (.apkg) Viewer, and Sprite Sheet Animator.",
    images: [
      {
        url: `${SITE_URL}/og-image.png`,
        width: 1200,
        height: 630,
        alt: "Bonsai Tools: Free browser-only study utilities",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Free Study & Creative Micro-Tools | Bonsai Tools",
    description:
      "Fast, browser-only study utilities with zero signup: Exam Countdown Planner, Weighted Grade Calculator, Anki (.apkg) Viewer, and Sprite Sheet Animator.",
    images: [`${SITE_URL}/og-image.png`],
  },
};

interface ToolItem {
  href: string;
  category: string;
  isNew?: boolean;
  title: string;
  description: string;
  meta: ReadonlyArray<string>;
  image: string;
  imageAlt: string;
}

const TOOLS: ReadonlyArray<ToolItem> = [
  {
    href: "/tools/exam-planner",
    category: "Study",
    isNew: true,
    title: "Exam Countdown Planner",
    description:
      "Build an expanding SM-2 review schedule from your exam date and topic count, export to Markdown or .ics, or load it into Bonsai in one click.",
    meta: ["SM-2 intervals", "Calendar .ics", "1-click import"],
    image: "/images/tools/exam-planner.jpg",
    imageAlt:
      "Minimalist stationery calendar icon with spaced-repetition checkmarks and vermilion exam day seal",
  },
  {
    href: "/tools/grade-calculator",
    category: "Study",
    title: "Weighted Grade Calculator",
    description:
      "Calculate your current weighted course average and see the exact final exam score required to hit your target grade.",
    meta: ["Weighted math", "Target score", "Instant results"],
    image: "/images/tools/grade-calculator.jpg",
    imageAlt:
      "Minimalist pocket calculator icon with emerald progress bar and tactile keys",
  },
  {
    href: "/tools/anki-viewer",
    category: "Flashcards",
    title: "Anki (.apkg) Viewer & CSV",
    description:
      "Inspect any Anki .apkg deck directly in your browser without installing desktop software, browse cards, and export clean CSV files.",
    meta: ["100% local", "Deck browser", "CSV export"],
    image: "/images/tools/anki-viewer.jpg",
    imageAlt:
      "Minimalist fanned study flashcards icon in warm ivory and moss emerald green",
  },
  {
    href: "/tools/sprite-animator",
    category: "Creative",
    title: "Sprite Sheet Animator",
    description:
      "Drop in any sprite sheet, set custom rows and columns, and preview intro plus continuous loop ranges with live FPS controls.",
    meta: ["Custom grid", "Intro → loop", "Live FPS"],
    image: "/images/tools/sprite-animator.jpg",
    imageAlt:
      "Minimalist 2x2 sprite frame grid icon with emerald active play frame",
  },
];

const TOOLS_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "Bonsai Tools",
  url: `${SITE_URL}/tools`,
  description:
    "Free, browser-only study and creative micro-tools built by Bonsai.",
  mainEntity: {
    "@type": "ItemList",
    itemListElement: TOOLS.map((tool, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: tool.title,
      url: `${SITE_URL}${tool.href}`,
    })),
  },
};

const BREADCRUMB_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    {
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: SITE_URL,
    },
    {
      "@type": "ListItem",
      position: 2,
      name: "Tools",
      item: `${SITE_URL}/tools`,
    },
  ],
};

export default function ToolsPage() {
  return (
    <FooterRevealShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(TOOLS_JSON_LD) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_JSON_LD) }}
      />

      <div className="min-h-screen bg-background">
        {/* Sticky Clean Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-4 px-5 py-3">
            <div className="flex items-center gap-2.5">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-foreground no-underline transition-opacity hover:opacity-80"
              >
                <img
                  src="/icon-192.png"
                  alt=""
                  width={26}
                  height={26}
                  className="rounded-lg bg-[#f6f3ec] p-0.5 ring-1 ring-border"
                />
                <span className="editorial-sans text-[16px]">Bonsai</span>
              </Link>
              <span className="text-border-strong" aria-hidden="true">
                /
              </span>
              <span className="text-[13.5px] font-medium text-secondary">
                Tools
              </span>
            </div>

            <nav
              aria-label="Primary"
              className="flex items-center gap-1.5 sm:gap-2"
            >
              <Link
                href="/#features"
                className="hidden h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
              >
                Features
              </Link>
              <Link
                href="/#pricing"
                className="hidden h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
              >
                Pricing
              </Link>
              <Link
                href="/blog"
                className="hidden h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
              >
                Blog
              </Link>
              <ThemeToggle />
              <a
                href={APP_URLS.signup}
                className="ml-0.5 inline-flex h-8 items-center rounded-full bg-accent px-3.5 text-[12.5px] font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
              >
                Start free
              </a>
            </nav>
          </div>
        </header>

        {/* Main Content */}
        <div className="mx-auto max-w-[1040px] px-5 pt-12 pb-20 sm:pt-16 sm:pb-24">
          {/* Editorial Hero */}
          <section className="max-w-[640px]">
            <div className="inline-flex items-center gap-2">
              <span
                className="rounded border border-hanko/50 px-1.5 py-0.5 font-serif text-[11px] leading-none text-hanko"
                aria-hidden="true"
              >
                道具
              </span>
              <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
                Bonsai Tools
              </span>
            </div>

            <h1 className="editorial-sans mt-3.5 mb-0 text-[clamp(32px,5vw,48px)] leading-[1.05] text-foreground">
              Small tools for{" "}
              <span className="editorial-serif font-normal text-accent-text">
                quieter study weeks.
              </span>
            </h1>

            <p className="mt-3.5 mb-0 text-[15.5px] leading-relaxed text-secondary">
              Fast, browser-only utilities built for students and makers. No
              account, no uploads to our servers, and free forever.
            </p>
          </section>

          {/* Tool Cards Grid (outer rounded-3xl 24px - p-3 12px = inner rounded-xl 12px) */}
          <section
            aria-label="Available tools"
            className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2"
          >
            {TOOLS.map((tool) => (
              <Link
                key={tool.href}
                href={tool.href}
                className="group flex flex-col rounded-3xl border border-border bg-surface p-3 no-underline shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
              >
                {/* Illustrated Icon Stage (concentric radius: 24px - 12px = 12px) */}
                <div className="relative flex h-52 items-center justify-center overflow-hidden rounded-xl border border-black/[0.05] bg-[#f6f3ec] sm:h-56 dark:border-white/[0.08]">
                  <img
                    src={tool.image}
                    alt={tool.imageAlt}
                    width={640}
                    height={640}
                    loading="eager"
                    decoding="async"
                    className="h-44 w-44 object-contain transition-transform duration-300 ease-out group-hover:scale-[1.04] sm:h-48 sm:w-48"
                  />

                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="rounded-full border border-[#102018]/10 bg-[#fcfaf5]/90 px-2.5 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] text-[#3c4d44] backdrop-blur-xs">
                      {tool.category}
                    </span>
                    {tool.isNew ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#1f8a58]/25 bg-[#1f8a58]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#166c44]">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#1f8a58]"
                          aria-hidden="true"
                        />
                        New
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Card Copy */}
                <div className="flex flex-1 flex-col justify-between px-3 pt-4 pb-2">
                  <div>
                    <h2 className="editorial-sans m-0 text-[20px] leading-[1.2] text-foreground transition-colors group-hover:text-accent-text sm:text-[21px]">
                      {tool.title}
                    </h2>
                    <p className="mt-2 mb-0 text-[14px] leading-relaxed text-secondary">
                      {tool.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-3.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-muted">
                      {tool.meta.map((item, idx) => (
                        <span key={item} className="inline-flex items-center gap-2">
                          {idx > 0 ? <span aria-hidden="true">·</span> : null}
                          <span>{item}</span>
                        </span>
                      ))}
                    </div>

                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background/70 text-muted transition-all duration-150 group-hover:border-accent/35 group-hover:bg-accent-soft group-hover:text-accent-text"
                    >
                      <ArrowUpRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </section>

          {/* Bottom Workspace CTA Band */}
          <section className="mt-14 overflow-hidden rounded-3xl border border-border bg-[#122019] p-6 text-[#f3f1eb] sm:p-8">
            <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
              <div className="max-w-[540px]">
                <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-[#8fd4b0] uppercase">
                  One calm workspace
                </p>
                <h2 className="editorial-sans mt-1.5 mb-0 text-[22px] leading-snug text-white sm:text-[26px]">
                  Keep your notes, flashcards &amp; AI tutor in one place.
                </h2>
                <p className="mt-2 mb-0 text-[14px] leading-relaxed text-white/75">
                  Start free with unlimited quiz tries, SM-2 flashcards, zero
                  ads, and your own Claude or ChatGPT connected via MCP.
                </p>
              </div>
              <a
                href={APP_URLS.signup}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#102018] no-underline shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
              >
                <span>Start studying free</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </section>
        </div>
      </div>
    </FooterRevealShell>
  );
}
