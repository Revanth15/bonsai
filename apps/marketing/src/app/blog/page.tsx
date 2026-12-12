import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ARTICLES, SITE_URL } from "@/lib/articles";
import { APP_URLS } from "@/lib/constants";
import { BlogIndex } from "@/components/blog-index";
import { ThemeToggle } from "@/components/motion-primitives";
import { FooterRevealShell } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Blog — Study Guides, Comparisons & AI Workflows | Bonsai",
  description:
    "Honest comparisons (Bonsai vs Anki, Bonsai vs Quizlet), MCP AI study tutorials, and practical exam-prep guides built for university students.",
  keywords: [
    "Bonsai blog",
    "study guides",
    "Bonsai vs Anki",
    "Bonsai vs Quizlet",
    "MCP study workflow",
    "AI study tips",
    "spaced repetition",
  ],
  alternates: {
    canonical: `${SITE_URL}/blog`,
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/blog`,
    siteName: "Bonsai",
    title: "Blog — Study Guides, Comparisons & AI Workflows | Bonsai",
    description:
      "Honest comparisons, MCP AI study tutorials, and practical exam-prep guides built for university students.",
    images: [
      {
        url: `${SITE_URL}/images/bonsai-forest-hero.jpg`,
        width: 1344,
        height: 756,
        alt: "Bonsai Blog — Study Guides, Comparisons & AI Workflows",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Blog — Study Guides, Comparisons & AI Workflows | Bonsai",
    description:
      "Honest comparisons, MCP AI study tutorials, and practical exam-prep guides built for university students.",
    images: [`${SITE_URL}/images/bonsai-forest-hero.jpg`],
  },
};

const BLOG_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Blog",
  name: "Bonsai Blog",
  url: `${SITE_URL}/blog`,
  description:
    "Honest student tool comparisons, MCP AI study workflows, and exam-prep guides from Bonsai.",
  publisher: {
    "@type": "Organization",
    name: "Bonsai",
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/icon-512.png`,
    },
  },
  blogPost: ARTICLES.map((article) => ({
    "@type": "BlogPosting",
    headline: article.seoTitle,
    description: article.description,
    url: `${SITE_URL}${article.href}`,
    image: `${SITE_URL}${article.coverImage.src}`,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    author: {
      "@type": "Organization",
      name: article.author.name,
    },
  })),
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
      name: "Blog",
      item: `${SITE_URL}/blog`,
    },
  ],
};

export default function BlogPage() {
  return (
    <FooterRevealShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BLOG_JSON_LD) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BREADCRUMB_JSON_LD) }}
      />

      <div className="min-h-screen bg-background">
        {/* Dark Forest Editorial Hero Band */}
        <section className="forest-band relative overflow-hidden">
          <img
            src="/images/bonsai-branch-dark.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45 mix-blend-lighten select-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(105deg, rgba(11, 21, 16, 0.94) 0%, rgba(18, 32, 25, 0.78) 55%, rgba(18, 32, 25, 0.45) 100%)",
            }}
          />

          {/* Top Navigation */}
          <header className="relative z-10 mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-5 py-5">
            <Link
              href="/"
              className="group flex items-center gap-2.5 text-[18px] font-bold tracking-tight text-white no-underline"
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
            </Link>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-7 text-[14px] text-white/75 md:flex"
            >
              <Link
                href="/#features"
                className="text-white/75 no-underline transition-colors hover:text-white"
              >
                Features
              </Link>
              <Link
                href="/#mcp"
                className="text-white/75 no-underline transition-colors hover:text-white"
              >
                AI Tutor
              </Link>
              <Link
                href="/#pricing"
                className="text-white/75 no-underline transition-colors hover:text-white"
              >
                Pricing
              </Link>
              <Link
                href="/blog"
                aria-current="page"
                className="font-medium text-white no-underline"
              >
                Blog
              </Link>
            </nav>

            <div className="flex items-center gap-2.5">
              <ThemeToggle onDark />
              <a
                href={APP_URLS.login}
                className="hidden rounded-full px-3.5 py-2 text-[14px] font-medium text-white/80 no-underline transition-colors hover:text-white sm:inline-flex"
              >
                Sign in
              </a>
              <a
                href={APP_URLS.signup}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13.5px] font-semibold text-[#102018] no-underline shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
              >
                Start free
              </a>
            </div>
          </header>

          {/* Hero Copy */}
          <div className="relative z-10 mx-auto max-w-[1120px] px-5 pt-10 pb-16 sm:pt-14 sm:pb-20">
            <div className="max-w-[680px]">
              <div className="inline-flex items-center gap-2.5">
                <span
                  className="rounded border border-[#d45d4a]/65 px-1.5 py-0.5 font-serif text-[12px] leading-none text-[#e58474]"
                  aria-hidden="true"
                >
                  記事
                </span>
                <span className="font-mono text-[11.5px] font-semibold tracking-[0.12em] text-[#8fd4b0] uppercase">
                  Bonsai Journal &amp; Guides
                </span>
              </div>

              <h1 className="editorial-sans mt-4 mb-0 text-[clamp(34px,5.4vw,56px)] leading-[1.03] text-white">
                Honest comparisons, AI workflows &amp;{" "}
                <span className="editorial-serif font-normal text-[#8fd4b0]">
                  study notes.
                </span>
              </h1>

              <p className="mt-4 mb-0 max-w-[580px] text-[16px] leading-relaxed text-white/75 sm:text-[17px]">
                No fluff, no SEO filler. Deep dives on Anki, Quizlet, MCP study
                setups, and how to actually remember what you read before
                finals.
              </p>
            </div>
          </div>
        </section>

        {/* Main Articles Directory */}
        <div className="mx-auto max-w-[1120px] px-5 py-12 sm:py-16">
          <BlogIndex articles={ARTICLES} />

          {/* Bottom CTA */}
          <section className="mt-16 overflow-hidden rounded-3xl border border-border bg-[#122019] p-7 text-[#f3f1eb] sm:p-10">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-[560px]">
                <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-[#8fd4b0] uppercase">
                  Ready to try it?
                </p>
                <h2 className="editorial-sans mt-2 mb-0 text-[clamp(24px,3.2vw,32px)] leading-tight text-white">
                  One quiet workspace for your PDFs, quizzes, flashcards &amp;
                  AI tutor.
                </h2>
                <p className="mt-2.5 mb-0 text-[14.5px] leading-relaxed text-white/75">
                  Start free with zero ads, unlimited practice quiz tries, SM-2
                  flashcards, and Claude or ChatGPT connected via MCP.
                </p>
              </div>
              <a
                href={APP_URLS.signup}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-[14px] font-semibold text-[#102018] no-underline shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec]"
              >
                <span>Start studying free</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </section>
        </div>
      </div>
    </FooterRevealShell>
  );
}
