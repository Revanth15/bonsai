"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Clock } from "lucide-react";
import {
  ARTICLE_CATEGORIES,
  formatArticleDate,
  type ArticleCategory,
  type ArticleMeta,
} from "@/lib/articles";

interface BlogIndexProps {
  articles: ReadonlyArray<ArticleMeta>;
}

type FilterOption = "All" | ArticleCategory;

export function BlogIndex({ articles }: BlogIndexProps) {
  const [activeCategory, setActiveCategory] = useState<FilterOption>("All");

  const filteredArticles =
    activeCategory === "All"
      ? articles
      : articles.filter((a) => a.category === activeCategory);

  const featuredArticle =
    activeCategory === "All"
      ? filteredArticles.find((a) => a.featured) ?? filteredArticles[0]
      : undefined;

  const gridArticles = featuredArticle
    ? filteredArticles.filter((a) => a.slug !== featuredArticle.slug)
    : filteredArticles;

  const counts: Record<FilterOption, number> = {
    All: articles.length,
    Comparison: articles.filter((a) => a.category === "Comparison").length,
    "AI Workflow": articles.filter((a) => a.category === "AI Workflow").length,
    "Study Guide": articles.filter((a) => a.category === "Study Guide").length,
  };

  const filters: ReadonlyArray<FilterOption> = ["All", ...ARTICLE_CATEGORIES];

  return (
    <div>
      {/* Category Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter articles by category"
        className="flex flex-wrap items-center gap-2"
      >
        {filters.map((category) => {
          const isActive = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveCategory(category)}
              className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-all ${
                isActive
                  ? "border border-accent/40 bg-accent text-white shadow-xs"
                  : "border border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
              }`}
            >
              <span>{category}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-surface-sub text-muted"
                }`}
              >
                {counts[category]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Featured Article Spotlight (shown on "All") */}
      {featuredArticle ? (
        <section aria-label="Featured article" className="mt-8">
          <Link
            href={featuredArticle.href}
            className="group grid grid-cols-1 overflow-hidden rounded-3xl border border-border bg-surface p-3 shadow-xs no-underline transition-all duration-300 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md md:grid-cols-[1.15fr_1fr] md:gap-6 md:p-4"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-sub md:aspect-auto md:min-h-[300px] md:rounded-lg">
              <img
                src={featuredArticle.coverImage.src}
                alt={featuredArticle.coverImage.alt}
                width={featuredArticle.coverImage.width}
                height={featuredArticle.coverImage.height}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                style={{
                  objectPosition:
                    featuredArticle.coverImage.objectPosition ??
                    "center center",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1510]/55 via-transparent to-transparent"
              />
              <span className="absolute top-3 left-3 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[10.5px] font-semibold tracking-[0.08em] text-[#8fd4b0] uppercase backdrop-blur-md">
                Featured
              </span>
            </div>

            <div className="flex flex-col justify-between px-2 py-4 md:py-3 md:pr-4 md:pl-0">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-muted">
                  <span className="font-semibold text-accent-text">
                    {featuredArticle.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {featuredArticle.readTime}
                  </span>
                  <span aria-hidden="true">·</span>
                  <time
                    dateTime={featuredArticle.updatedAt}
                    className="inline-flex items-center gap-1"
                  >
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    {formatArticleDate(featuredArticle.updatedAt)}
                  </time>
                </div>

                <h2 className="editorial-sans mt-3 mb-0 text-[clamp(24px,3vw,32px)] leading-[1.12] text-foreground transition-colors group-hover:text-accent-text">
                  {featuredArticle.cardTitle}
                </h2>

                <p className="mt-3 mb-0 text-[15px] leading-relaxed text-secondary">
                  {featuredArticle.description}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {featuredArticle.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-border bg-surface-sub px-2.5 py-0.5 text-[11.5px] text-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-accent-text">
                <span>Read article</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </div>
            </div>
          </Link>
        </section>
      ) : null}

      {/* Articles Grid */}
      <section aria-label="Articles" className="mt-8">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {gridArticles.map((article) => (
            <Link
              key={article.slug}
              href={article.href}
              className="group flex flex-col overflow-hidden rounded-3xl border border-border bg-surface p-3 shadow-xs no-underline transition-all duration-300 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-sub">
                <img
                  src={article.coverImage.src}
                  alt={article.coverImage.alt}
                  width={article.coverImage.width}
                  height={article.coverImage.height}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  style={{
                    objectPosition:
                      article.coverImage.objectPosition ?? "center center",
                  }}
                />
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 ${
                    article.coverImage.tone === "dark"
                      ? "bg-gradient-to-t from-[#0b1510]/45 via-transparent to-transparent"
                      : "bg-gradient-to-t from-[#102018]/12 via-transparent to-transparent"
                  }`}
                />
              </div>

              <div className="flex flex-1 flex-col justify-between px-2 pt-4 pb-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
                    <span className="font-semibold text-accent-text">
                      {article.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{article.readTime}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={article.updatedAt}>
                      {formatArticleDate(article.updatedAt)}
                    </time>
                  </div>

                  <h3 className="editorial-sans mt-2.5 mb-0 text-[19px] leading-[1.2] text-foreground transition-colors group-hover:text-accent-text">
                    {article.cardTitle}
                  </h3>

                  <p className="mt-2.5 mb-0 line-clamp-3 text-[13.5px] leading-relaxed text-secondary">
                    {article.description}
                  </p>
                </div>

                <div className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent-text">
                  <span>Read article</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
