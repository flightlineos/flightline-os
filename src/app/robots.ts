import type { MetadataRoute } from "next";

const BASE = (process.env.APP_URL || "https://flightlineos.com").replace(/\/+$/, "");

/** Search engines: index the public pages, skip the signed-in app, APIs and the founder dashboard. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/", "/hq", "/dashboard", "/dispatch", "/flight-line", "/maintenance", "/my-flights", "/pay", "/receipt", "/squawks",
        "/student", "/team", "/training", "/account", "/admin", "/billing", "/whoami", "/connect", "/forgot", "/reset",
      ],
    },
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
