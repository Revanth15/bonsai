import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, Calendar, Clock, Sparkles } from "lucide-react";
import { APP_URLS } from "@/lib/constants";
import {
  SITE_URL,
  formatArticleDate,
  getArticleBySlug,
  getRelatedArticles,
  type ArticleSlug,
} from "@/lib/articles";
import { ThemeToggle } from "@/components/motion-primitives";
import { FooterRevealShell } from "@/components/site-footer";

export type GuideSlug = ArticleSlug;

export interface ArticleSectionLink {
  id: string;
  label: string;
}

interface GuidePageShellProps {
  active: GuideSlug;
  eyebrow: string;
  title: string;
  subtitle: string;
  tldrPoints: ReadonlyArray<string>;
  ctaHeading: string;
  ctaBody: string;
  sections?: ReadonlyArray<ArticleSectionLink>;
  children: ReactNode;
}

export function GuidePageShell({
  active,
  eyebrow,
  title,
  subtitle,
  tldrPoints,
  ctaHeading,
  ctaBody,
  sections,
  children,
}: GuidePageShellProps) {
  const article = getArticleBySlug(active);
  const relatedArticles = getRelatedArticles(active);
  const canonicalUrl = `${SITE_URL}${article.href}`;
  const coverImageUrl = `${SITE_URL}${article.coverImage.src}`;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    alternativeHeadline: article.seoTitle,
    description: article.description,
    image: [coverImageUrl],
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    inLanguage: "en-US",
    articleSection: article.category,
    keywords: article.tags.join(", "),
    author: {
      "@type": "Organization",
      name: article.author.name,
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "Bonsai",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon-512.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
  };

  const breadcrumbJsonLd = {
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
      {
        "@type": "ListItem",
        position: 3,
        name: article.cardTitle,
        item: canonicalUrl,
      },
    ],
  };

  return (
    <FooterRevealShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <div className="min-h-screen bg-background">
        {/* Sticky Editorial Header */}
        <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-3">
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
              <Link
                href="/blog"
                className="text-[13.5px] font-medium text-secondary no-underline transition-colors hover:text-foreground"
              >
                Blog
              </Link>
            </div>

            <nav
              aria-label="Blog navigation"
              className="flex flex-wrap items-center gap-1.5 sm:gap-2"
            >
              <Link
                href="/blog"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-transparent px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All articles</span>
              </Link>
              <Link
                href="/tools"
                className="hidden h-8 items-center rounded-full border border-transparent px-3 text-[12.5px] font-medium text-secondary no-underline transition-colors hover:bg-surface-sub hover:text-foreground sm:inline-flex"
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

        <div className="mx-auto max-w-[1120px] px-5 pt-8 pb-20 sm:pt-12">
          {/* Visible Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="mb-6 flex flex-wrap items-center gap-2 text-[12.5px] text-muted"
          >
            <Link
              href="/"
              className="text-muted no-underline transition-colors hover:text-foreground"
            >
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href="/blog"
              className="text-muted no-underline transition-colors hover:text-foreground"
            >
              Blog
            </Link>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-accent-text">
              {article.category}
            </span>
          </nav>

          {/* Editorial Article Header */}
          <header className="max-w-[820px]">
            <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
              <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-soft px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.08em] text-accent-text uppercase">
                {article.category}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-muted">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {article.readTime}
              </span>
              <span className="text-border-strong" aria-hidden="true">
                ·
              </span>
              <time
                dateTime={article.updatedAt}
                className="inline-flex items-center gap-1.5 font-mono text-muted"
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Updated {formatArticleDate(article.updatedAt)}
              </time>
            </div>

            <h1 className="editorial-sans mt-4 mb-0 text-[clamp(30px,4.8vw,46px)] leading-[1.06] text-foreground">
              {title}
            </h1>

            <p className="mt-4 mb-0 text-[16.5px] leading-[1.65] text-secondary sm:text-[17.5px]">
              {subtitle}
            </p>

            {/* Author + Eyebrow row */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
              <div className="flex items-center gap-3">
                <img
                  src="/icon-192.png"
                  alt=""
                  width={34}
                  height={34}
                  className="rounded-full bg-[#f6f3ec] p-1 ring-1 ring-border"
                />
                <div className="leading-tight">
                  <div className="text-[13.5px] font-semibold text-foreground">
                    {article.author.name}
                  </div>
                  <div className="text-[12px] text-muted">
                    {article.author.role} · {eyebrow}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {article.tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11.5px] text-muted"
                  >
                    #{tag.toLowerCase().replace(/\s+/g, "-")}
                  </span>
                ))}
              </div>
            </div>
          </header>

          {/* Editorial Cover Artwork */}
          <figure className="mt-8 mb-10 overflow-hidden rounded-3xl border border-border bg-surface p-2 shadow-sm">
            <div className="relative aspect-[16/9] max-h-[420px] w-full overflow-hidden rounded-2xl">
              <img
                src={article.coverImage.src}
                alt={article.coverImage.alt}
                width={article.coverImage.width}
                height={article.coverImage.height}
                className="h-full w-full object-cover"
                style={{
                  objectPosition:
                    article.coverImage.objectPosition ?? "center center",
                }}
              />
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 ${
                  article.coverImage.tone === "dark"
                    ? "bg-gradient-to-t from-[#0b1510]/60 via-transparent to-transparent"
                    : "bg-gradient-to-t from-[#102018]/18 via-transparent to-transparent"
                }`}
              />
              <div className="absolute bottom-3 left-3.5 flex items-center gap-2">
                <span
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium backdrop-blur-md ${
                    article.coverImage.tone === "dark"
                      ? "border border-white/15 bg-black/35 text-white/90"
                      : "border border-[#102018]/12 bg-[#fcfaf5]/85 text-[#102018]"
                  }`}
                >
                  {eyebrow}
                </span>
              </div>
            </div>
          </figure>

          {/* Main Content + Optional Sticky Table of Contents */}
          <div
            className={
              sections && sections.length > 0
                ? "grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start"
                : "max-w-[820px]"
            }
          >
            <article className="min-w-0 rounded-3xl border border-border bg-surface p-6 shadow-xs sm:p-10">
              {/* Key Takeaways / TL;DR */}
              <div
                role="note"
                aria-label="TL;DR"
                className="mb-8 rounded-2xl border border-accent/30 bg-accent-soft p-5"
              >
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Key takeaways</span>
                </div>
                <ul className="m-0 flex list-disc flex-col gap-2 pl-4 text-[14px] leading-relaxed text-foreground">
                  {tldrPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>

              {/* Prose Body */}
              <div className="space-y-9 text-[15.5px] leading-[1.78] text-secondary [&_a]:font-medium [&_a]:text-accent-text [&_a]:underline [&_a]:decoration-accent/40 [&_a]:underline-offset-3 hover:[&_a]:decoration-accent [&_code]:rounded-md [&_code]:border [&_code]:border-border [&_code]:bg-surface-sub [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground [&_h2]:m-0 [&_h2]:mb-3.5 [&_h2]:scroll-mt-24 [&_h2]:font-display [&_h2]:text-[22px] [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h3]:m-0 [&_h3]:mb-2 [&_h3]:text-[16px] [&_h3]:font-semibold [&_h3]:text-foreground [&_ol]:m-0 [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:space-y-2.5 [&_ol]:pl-5 [&_p]:m-0 [&_p]:mb-4 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:m-0 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:space-y-2.5 [&_ul]:pl-5">
                {children}
              </div>

              {/* In-Article Conversion CTA */}
              <div className="mt-12 overflow-hidden rounded-2xl border border-accent/30 bg-[#122019] p-6 text-[#f3f1eb] sm:p-7">
                <div className="sm:flex sm:items-center sm:justify-between sm:gap-6">
                  <div>
                    <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-[#8fd4b0] uppercase">
                      Try Bonsai free
                    </p>
                    <h2 className="editorial-sans mt-1.5 mb-0 text-[22px] leading-snug text-white">
                      {ctaHeading}
                    </h2>
                    <p className="mt-2 mb-0 text-[14px] leading-relaxed text-white/75">
                      {ctaBody}
                    </p>
                  </div>
                  <a
                    href={APP_URLS.signup}
                    className="mt-5 inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#102018] no-underline transition-transform duration-200 hover:-translate-y-0.5 hover:bg-[#f6f3ec] sm:mt-0"
                  >
                    <span>Start studying free</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </article>

            {/* Sticky Table of Contents Sidebar */}
            {sections && sections.length > 0 ? (
              <aside
                aria-label="On this page"
                className="hidden lg:sticky lg:top-20 lg:block"
              >
                <div className="rounded-2xl border border-border bg-surface p-5">
                  <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
                    On this page
                  </p>
                  <ul className="mt-3.5 list-none space-y-2 p-0 text-[13px] leading-snug">
                    {sections.map((section) => (
                      <li key={section.id}>
                        <a
                          href={`#${section.id}`}
                          className="block text-secondary no-underline transition-colors hover:text-accent-text"
                        >
                          {section.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-4 rounded-2xl border border-border bg-surface-sub/80 p-5">
                  <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
                    Free forever tier
                  </p>
                  <p className="mt-2 mb-0 text-[13px] leading-relaxed text-secondary">
                    Unlimited practice quiz tries, SM-2 flashcards, PDF notes,
                    and Claude/ChatGPT MCP connected.
                  </p>
                  <a
                    href={APP_URLS.signup}
                    className="mt-3.5 inline-flex h-8 w-full items-center justify-center rounded-full bg-accent px-3.5 text-[12.5px] font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
                  >
                    Create free workspace
                  </a>
                </div>
              </aside>
            ) : null}
          </div>

          {/* Related Articles ("Keep reading") */}
          {relatedArticles.length > 0 ? (
            <section
              aria-labelledby="keep-reading-heading"
              className="mt-16 border-t border-border pt-12"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">
                    Keep reading
                  </p>
                  <h2
                    id="keep-reading-heading"
                    className="editorial-sans mt-1.5 mb-0 text-[24px] text-foreground sm:text-[28px]"
                  >
                    More from the Bonsai blog
                  </h2>
                </div>
                <Link
                  href="/blog"
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-accent-text no-underline transition-opacity hover:opacity-80"
                >
                  <span>View all articles</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
                {relatedArticles.map((related) => (
                  <Link
                    key={related.slug}
                    href={related.href}
                    className="group flex flex-col overflow-hidden rounded-3xl border border-border bg-surface p-3 no-underline transition-all duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-sub">
                      <img
                        src={related.coverImage.src}
                        alt={related.coverImage.alt}
                        width={related.coverImage.width}
                        height={related.coverImage.height}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        style={{
                          objectPosition:
                            related.coverImage.objectPosition ?? "center center",
                        }}
                      />
                    </div>
                    <div className="flex flex-1 flex-col px-2 pt-4 pb-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-muted">
                        <span className="font-semibold text-accent-text">
                          {related.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{related.readTime}</span>
                      </div>
                      <h3 className="editorial-sans mt-2 mb-0 text-[17px] leading-snug text-foreground transition-colors group-hover:text-accent-text">
                        {related.cardTitle}
                      </h3>
                      <p className="mt-2 mb-0 line-clamp-2 text-[13.5px] leading-relaxed text-secondary">
                        {related.description}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </FooterRevealShell>
  );
}
