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
    "Honest comparisons (Bonsai vs Anki, Bonsai vs Quizlet), 2-minute Claude/ChatGPT MCP setups, and practical exam-prep guides built for university students.",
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
      "Honest comparisons, 2-minute Claude/ChatGPT MCP setups, and practical exam-prep guides built for university students.",
    images: [
      {
        url: `${SITE_URL}/og-image.png`,
        width: 1200,
        height: 630,
        alt: "Bonsai Blog — Study Guides, Comparisons & AI Workflows",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Blog — Study Guides, Comparisons & AI Workflows | Bonsai",
    description:
      "Honest comparisons, 2-minute Claude/ChatGPT MCP setups, and practical exam-prep guides built for university students.",
    images: [`${SITE_URL}/og-image.png`],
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
        {/* Sticky Clean Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[880px] items-center justify-between gap-4 px-5 py-3">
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
                Blog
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
                href="/tools"
                className="hidden h-8 items-center rounded-full px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
              >
                Tools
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

        {/* Main Feed Container */}
        <div className="mx-auto max-w-[880px] px-5 pt-10 pb-20 sm:pt-14">
          <div className="mb-8 max-w-[640px]">
            <div className="inline-flex items-center gap-2">
              <span
                className="rounded border border-hanko/50 px-1.5 py-0.5 font-serif text-[11px] leading-none text-hanko"
                aria-hidden="true"
              >
                記事
              </span>
              <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
                Bonsai Blog
              </span>
            </div>

            <h1 className="editorial-sans mt-3 mb-0 text-[clamp(30px,4.8vw,44px)] leading-[1.06] text-foreground">
              Real talk on studying, tools &amp;{" "}
              <span className="editorial-serif font-normal text-accent-text">
                surviving finals.
              </span>
            </h1>

            <p className="mt-3 mb-0 text-[15.5px] leading-relaxed text-secondary">
              Honest comparisons of Anki and Quizlet, 2-minute Claude &amp;
              ChatGPT MCP setups, and exam workflows built for actual college
              classes—not productivity influencers.
            </p>
          </div>

          <BlogIndex articles={ARTICLES} />

          {/* Student-Focused Bottom CTA */}
          <section className="mt-12 overflow-hidden rounded-3xl border border-border bg-[#122019] p-6 text-[#f3f1eb] sm:p-8">
            <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
              <div className="max-w-[520px]">
                <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-[#8fd4b0] uppercase">
                  Midterms coming up?
                </p>
                <h2 className="editorial-sans mt-1.5 mb-0 text-[22px] leading-snug text-white sm:text-[25px]">
                  Drop your lecture PDFs in one place and actually remember
                  them.
                </h2>
                <p className="mt-2 mb-0 text-[14px] leading-relaxed text-white/75">
                  Free forever with unlimited quiz tries, SM-2 flashcards, zero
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
