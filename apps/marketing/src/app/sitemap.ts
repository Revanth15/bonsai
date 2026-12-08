import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://mybonsai.space",
      lastModified: new Date("2026-12-08"),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
