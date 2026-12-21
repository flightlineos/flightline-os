import { FAQ } from "@/lib/landing/faq";
import { PLANS } from "@/lib/saas/plans";

const BASE = (process.env.APP_URL || "https://flightlineos.com").replace(/\/+$/, "");

/**
 * Structured data for search engines on the home page: what FlightLine is and costs, who makes it,
 * and the FAQ (same text as the page). Only facts already on the page.
 */
export default function HomeStructuredData() {
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "FlightLine",
      url: BASE,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, iOS, Android",
      description: "Scheduling, automatic billing, online payments, maintenance tracking and training records for Part 61 flight schools and flying clubs.",
      offers: [PLANS.starter, PLANS.pro].map((p) => ({
        "@type": "Offer",
        name: p.name,
        price: String(p.priceMonthly),
        priceCurrency: "USD",
        priceSpecification: { "@type": "UnitPriceSpecification", price: String(p.priceMonthly), priceCurrency: "USD", unitText: "MONTH" },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "FlightLine",
      url: BASE,
      logo: `${BASE}/apple-icon.png`,
      email: "support@flightlineos.com",
      founder: { "@type": "Person", name: "Andrew Blexrud" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output with "<" escaped can't close the script tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
