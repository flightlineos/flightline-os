/** @type {import('next').NextConfig} */
const nextConfig = {
  // Squawk photos are downsized in the browser (~0.3-0.8 MB) and sent one per request; allow headroom up to the 5 MB cap.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // The old "we'll set it up for you" page was retired; keep old links and search results working.
  async redirects() {
    return [{ source: "/setup-help", destination: "/trial", permanent: true }];
  },
  async headers() {
    return [
      {
        // The service worker must never be served stale, or notification fixes wouldn't reach phones.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          // Nothing may embed FlightLine in a frame (clickjacking protection).
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
