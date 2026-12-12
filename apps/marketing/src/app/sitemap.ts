import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-10");
  return [
    {
      url: "https://mybonsai.space",
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://mybonsai.space/vs-anki",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/vs-quizlet",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/mcp-study-guide",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/quizlet-alternative-no-subscription",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/byo-ai-study-app",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/private-study-workspace",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/tools",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: "https://mybonsai.space/tools/sprite-animator",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: "https://mybonsai.space/privacy",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: "https://mybonsai.space/terms",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: "https://mybonsai.space/refunds",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: "https://mybonsai.space/support",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
    },
  ];
}
