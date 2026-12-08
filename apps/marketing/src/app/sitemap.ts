import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-08");
  return [
    {
      url: "https://mybonsai.space",
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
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
  ];
}
