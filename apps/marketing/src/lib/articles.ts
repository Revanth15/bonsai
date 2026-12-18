import type { Metadata } from "next";

export type ArticleCategory = "Comparison" | "AI Workflow" | "Study Guide";

export type ArticleSlug =
  | "interleaving-for-stem-exams"
  | "active-recall-for-exams"
  | "spaced-repetition-for-exams"
  | "vs-anki"
  | "vs-quizlet"
  | "mcp-study-guide"
  | "quizlet-alternative-no-subscription"
  | "byo-ai-study-app"
  | "private-study-workspace";

export interface ArticleImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  tone: "dark" | "light";
  objectPosition?: string;
}

export interface ArticleMeta {
  slug: ArticleSlug;
  href: `/${ArticleSlug}`;
  category: ArticleCategory;
  eyebrow: string;
  seoTitle: string;
  cardTitle: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  readTime: string;
  author: {
    name: string;
    role: string;
  };
  coverImage: ArticleImage;
  tags: ReadonlyArray<string>;
  featured?: boolean;
  relatedSlugs: ReadonlyArray<ArticleSlug>;
}

export const SITE_URL = "https://mybonsai.space";

export const ARTICLE_CATEGORIES: ReadonlyArray<ArticleCategory> = [
  "Comparison",
  "AI Workflow",
  "Study Guide",
];

export const ARTICLES: ReadonlyArray<ArticleMeta> = [
  {
    slug: "interleaving-for-stem-exams",
    href: "/interleaving-for-stem-exams",
    category: "Study Guide",
    eyebrow: "Study Guide · Interleaving",
    seoTitle:
      "Interleaving for STEM Exams: Why Shuffling Practice Problems Beats Blocking",
    cardTitle:
      "Why doing 20 identical practice problems tricked me on my calc midterm (and how interleaving fixes it)",
    description:
      "Doing 20 integration-by-parts problems in a row feels smooth—until the exam mixes four chapters and you freeze. Here is what Rohrer & Taylor (2007) proved about interleaving and how to do it in Bonsai.",
    publishedAt: "2026-12-18",
    updatedAt: "2026-12-18",
    readTime: "6 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-mist.jpg",
      alt: "Pine grove emerging from evening mist with floating leaves on a dark green background",
      width: 1344,
      height: 756,
      tone: "dark",
      objectPosition: "center 55%",
    },
    tags: [
      "interleaving",
      "interleaved practice",
      "STEM exam prep",
      "how to study for math exams",
    ],
    relatedSlugs: [
      "active-recall-for-exams",
      "spaced-repetition-for-exams",
      "mcp-study-guide",
    ],
  },
  {
    slug: "active-recall-for-exams",
    href: "/active-recall-for-exams",
    category: "Study Guide",
    eyebrow: "Study Guide · Active Recall",
    seoTitle:
      "Active Recall for Exams: Why Rereading Fails & How to Actually Remember",
    cardTitle:
      "Why rereading my notes kept wrecking my midterms (and what active recall actually looks like)",
    description:
      "I used to highlight 60 slides and blank out on Question 1. Here is the cognitive science behind active recall (Roediger & Karpicke, 2006) and how I use Bonsai to test myself before exam day.",
    publishedAt: "2026-12-16",
    updatedAt: "2026-12-16",
    readTime: "6 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-fg.jpg",
      alt: "Sumi-e pine grove in the foreground on a quiet forest backdrop",
      width: 1344,
      height: 756,
      tone: "dark",
      objectPosition: "center 60%",
    },
    tags: [
      "active recall",
      "practice testing",
      "testing effect",
      "how to study for exams",
    ],
    relatedSlugs: [
      "spaced-repetition-for-exams",
      "mcp-study-guide",
      "vs-quizlet",
    ],
  },
  {
    slug: "spaced-repetition-for-exams",
    href: "/spaced-repetition-for-exams",
    category: "Study Guide",
    eyebrow: "Study Guide · Spaced Repetition",
    seoTitle:
      "Spaced Repetition for Exams: Stopping the 2 AM Cram With Science",
    cardTitle:
      "How I stopped cramming at 2 AM using spaced repetition (and the research behind it)",
    description:
      "Pulling an all-nighter gets you through a Tuesday quiz and wipes your brain by finals. Here is what Cepeda et al. (2008) proved about spacing—and how Bonsai makes it painless for normal classes.",
    publishedAt: "2026-12-16",
    updatedAt: "2026-12-16",
    readTime: "6 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-washi.jpg",
      alt: "Soft watercolor pine groves painted on warm cream Japanese washi paper",
      width: 1344,
      height: 756,
      tone: "light",
      objectPosition: "center 60%",
    },
    tags: [
      "spaced repetition",
      "distributed practice",
      "stop cramming",
      "exam study schedule",
    ],
    relatedSlugs: [
      "active-recall-for-exams",
      "vs-anki",
      "mcp-study-guide",
    ],
  },
  {
    slug: "vs-anki",
    href: "/vs-anki",
    category: "Comparison",
    eyebrow: "Comparison · Bonsai vs Anki",
    seoTitle: "Bonsai vs Anki: Honest Student Comparison (2026)",
    cardTitle: "Bonsai vs Anki: when to stick with Anki, and when to switch",
    description:
      "Anki is unbeaten for 10,000-card med school decks, but brutal to set up for regular classes. Here is an honest student comparison of Bonsai vs Anki.",
    publishedAt: "2026-11-18",
    updatedAt: "2026-12-10",
    readTime: "5 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-hero.jpg",
      alt: "Watercolor illustration of two pine bonsai groves side by side on a deep forest backdrop",
      width: 1344,
      height: 756,
      tone: "dark",
      objectPosition: "center 60%",
    },
    tags: [
      "Bonsai vs Anki",
      "Anki alternative",
      "SM-2 spaced repetition",
      "student study app",
    ],
    featured: true,
    relatedSlugs: [
      "vs-quizlet",
      "mcp-study-guide",
      "quizlet-alternative-no-subscription",
    ],
  },
  {
    slug: "vs-quizlet",
    href: "/vs-quizlet",
    category: "Comparison",
    eyebrow: "Comparison · Bonsai vs Quizlet",
    seoTitle:
      "Bonsai vs Quizlet: A Student-Friendly Alternative Without the Paywall (2026)",
    cardTitle: "Bonsai vs Quizlet: why students are moving on",
    description:
      "Tired of Quizlet locking Learn and Test mode behind a $36/yr subscription? Compare Bonsai vs Quizlet for free timed quizzes, flashcards, PDF notes, and AI.",
    publishedAt: "2026-11-20",
    updatedAt: "2026-12-10",
    readTime: "5 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-tree.jpg",
      alt: "Minimal watercolor bonsai pine tree in a terracotta pot on warm washi paper",
      width: 1024,
      height: 1024,
      tone: "light",
      objectPosition: "center 45%",
    },
    tags: [
      "Bonsai vs Quizlet",
      "Quizlet alternative",
      "free practice tests",
      "no ads study app",
    ],
    relatedSlugs: [
      "quizlet-alternative-no-subscription",
      "vs-anki",
      "private-study-workspace",
    ],
  },
  {
    slug: "mcp-study-guide",
    href: "/mcp-study-guide",
    category: "AI Workflow",
    eyebrow: "Tutorial · MCP Study Workflow",
    seoTitle:
      "MCP Study Guide: Connect Claude & ChatGPT to Your Lecture PDFs",
    cardTitle:
      "How to connect Claude or ChatGPT to your lecture PDFs with MCP",
    description:
      "Stop re-uploading lecture PDFs into a new chat every night. Learn how to connect Claude or ChatGPT to your Bonsai study library via MCP in 2 minutes.",
    publishedAt: "2026-11-24",
    updatedAt: "2026-12-10",
    readTime: "4 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-branch-dark.jpg",
      alt: "Sumi-e pine branch with drifting needles on a deep forest green canvas",
      width: 1376,
      height: 768,
      tone: "dark",
      objectPosition: "right center",
    },
    tags: [
      "MCP study guide",
      "Claude MCP",
      "ChatGPT MCP",
      "AI exam prep",
    ],
    relatedSlugs: [
      "byo-ai-study-app",
      "vs-anki",
      "private-study-workspace",
    ],
  },
  {
    slug: "quizlet-alternative-no-subscription",
    href: "/quizlet-alternative-no-subscription",
    category: "Comparison",
    eyebrow: "No-Subscription Study Tool",
    seoTitle:
      "Quizlet Alternative Without a Subscription: Free Tests & $9.99 Semester Pass",
    cardTitle:
      "A Quizlet alternative that doesn't trap you in a subscription",
    description:
      "Looking for a Quizlet alternative with no recurring subscription? Bonsai gives you unlimited free practice quizzes and flashcards—plus a $9.99 4-Month Semester Pass that never auto-renews.",
    publishedAt: "2026-11-28",
    updatedAt: "2026-12-10",
    readTime: "4 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-washi.jpg",
      alt: "Soft watercolor pine groves painted on warm cream Japanese washi paper",
      width: 1344,
      height: 756,
      tone: "light",
      objectPosition: "center 65%",
    },
    tags: [
      "no subscription study app",
      "Semester Pass",
      "Quizlet alternative",
      "student pricing",
    ],
    relatedSlugs: [
      "vs-quizlet",
      "vs-anki",
      "byo-ai-study-app",
    ],
  },
  {
    slug: "byo-ai-study-app",
    href: "/byo-ai-study-app",
    category: "AI Workflow",
    eyebrow: "Bring Your Own AI · MCP",
    seoTitle:
      "BYO-AI Study App: Use Your Own ChatGPT, Claude & Gemini via MCP",
    cardTitle: "The BYO-AI study app: stop paying twice for AI",
    description:
      "Stop paying $20/mo twice for another AI study wrapper. Connect your existing ChatGPT, Claude, or Gemini subscription to Bonsai via MCP to turn lecture PDFs into quizzes and flashcards.",
    publishedAt: "2026-12-02",
    updatedAt: "2026-12-10",
    readTime: "5 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-mist.jpg",
      alt: "Pine grove emerging from evening mist with floating leaves on a dark green background",
      width: 1344,
      height: 756,
      tone: "dark",
      objectPosition: "right center",
    },
    tags: [
      "BYO-AI",
      "AI study app",
      "Model Context Protocol",
      "Claude & ChatGPT",
    ],
    relatedSlugs: [
      "mcp-study-guide",
      "private-study-workspace",
      "vs-quizlet",
    ],
  },
  {
    slug: "private-study-workspace",
    href: "/private-study-workspace",
    category: "Study Guide",
    eyebrow: "Privacy-First Study Workspace",
    seoTitle:
      "Private Study Workspace: Zero Ad Trackers & No AI Training on Notes",
    cardTitle:
      "A private study workspace with zero ad trackers and no AI training on your notes",
    description:
      "Keep your lecture PDFs, handwritten notes, and exam scores private. Bonsai has zero ads, zero third-party ad trackers, no AI model training on student notes, and sandboxed document isolation.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-10",
    readTime: "5 min read",
    author: { name: "Bonsai Team", role: "Built for students" },
    coverImage: {
      src: "/images/bonsai-forest-far.jpg",
      alt: "Misty distant pine hills in twilight sumi-e watercolor tones",
      width: 1344,
      height: 756,
      tone: "dark",
      objectPosition: "center 70%",
    },
    tags: [
      "private study workspace",
      "zero ad trackers",
      "student privacy",
      "no AI training",
    ],
    relatedSlugs: [
      "byo-ai-study-app",
      "quizlet-alternative-no-subscription",
      "mcp-study-guide",
    ],
  },
];

export function getArticleBySlug(slug: ArticleSlug): ArticleMeta {
  const found = ARTICLES.find((a) => a.slug === slug);
  if (!found) {
    throw new Error(`Unknown article slug: ${slug}`);
  }
  return found;
}

export function getRelatedArticles(slug: ArticleSlug): ReadonlyArray<ArticleMeta> {
  const article = getArticleBySlug(slug);
  return article.relatedSlugs
    .map((s) => ARTICLES.find((a) => a.slug === s))
    .filter((a): a is ArticleMeta => Boolean(a));
}

export function formatArticleDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function buildArticleMetadata(slug: ArticleSlug): Metadata {
  const article = getArticleBySlug(slug);
  const canonicalUrl = `${SITE_URL}${article.href}`;
  const ogImageUrl = `${SITE_URL}${article.coverImage.src}`;

  return {
    title: `${article.seoTitle} | Bonsai`,
    description: article.description,
    keywords: [...article.tags, "Bonsai", "AI study workspace"],
    authors: [{ name: article.author.name }],
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "article",
      url: canonicalUrl,
      siteName: "Bonsai",
      title: article.seoTitle,
      description: article.description,
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
      authors: [article.author.name],
      tags: [...article.tags],
      images: [
        {
          url: ogImageUrl,
          width: article.coverImage.width,
          height: article.coverImage.height,
          alt: article.coverImage.alt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: article.seoTitle,
      description: article.description,
      images: [ogImageUrl],
    },
  };
}
