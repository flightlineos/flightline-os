import type { MetadataRoute } from "next";

const BASE = (process.env.APP_URL || "https://flightlineos.com").replace(/\/+$/, "");

/** The public pages, for search engines. Add new public pages here. */
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: "weekly" | "monthly" | "yearly") =>
    ({ url: `${BASE}${path}`, changeFrequency, priority });
  return [
    page("/", 1, "weekly"),
    page("/demo", 0.9, "monthly"),
    page("/trial", 0.9, "monthly"),
    page("/setup-help", 0.5, "monthly"),
    page("/privacy", 0.2, "yearly"),
    page("/terms", 0.2, "yearly"),
  ];
}
