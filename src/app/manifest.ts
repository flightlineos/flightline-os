import type { MetadataRoute } from "next";

/** Makes Flightline installable ("Add to Home Screen"): its own icon, full screen, no browser bar. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Flightline OS",
    short_name: "Flightline",
    description: "Flight school scheduling, billing and maintenance.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0B111A",
    theme_color: "#0B111A",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
