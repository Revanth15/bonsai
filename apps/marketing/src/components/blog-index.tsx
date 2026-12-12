"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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
        className="flex flex-wrap items-center gap-2 pb-6"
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
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition-all ${
                isActive
                  ? "border border-accent/40 bg-accent text-white shadow-xs"
                  : "border border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
              }`}
            >
              <span>{category}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none ${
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

      {/* Horizontal Feed List */}
      <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
        <ul className="m-0 list-none divide-y divide-border p-0">
          {filteredArticles.map((article) => (
            <li key={article.slug}>
              <Link
                href={article.href}
                className="group flex flex-col justify-between gap-4 px-5 py-5 no-underline transition-colors duration-150 hover:bg-surface-sub/60 sm:flex-row sm:items-center sm:gap-6 sm:px-7 sm:py-6"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-muted">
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

                  <h2 className="editorial-sans mt-1.5 mb-0 text-[19px] leading-[1.24] text-foreground transition-colors group-hover:text-accent-text sm:text-[21px]">
                    {article.cardTitle}
                  </h2>

                  <p className="mt-1.5 mb-0 line-clamp-2 text-[14px] leading-relaxed text-secondary">
                    {article.description}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-muted transition-colors group-hover:text-accent-text sm:pl-2">
                  <span className="sm:hidden">Read article</span>
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/60 transition-all duration-150 group-hover:border-accent/35 group-hover:bg-accent-soft group-hover:text-accent-text">
                    <ArrowUpRight
                      className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
