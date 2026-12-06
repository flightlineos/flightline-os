// CSP frame-ancestors: only GHL (and any configured white-label domains) may embed this app.
// NOTE: do NOT also send X-Frame-Options; it would conflict with iframe embedding.
// Keep DEFAULT list in sync with src/lib/ghl/origins.ts.
const DEFAULT_ANCESTORS = ["https://*.gohighlevel.com", "https://*.leadconnectorhq.com"];
const extra = (process.env.GHL_FRAME_ANCESTORS ?? "")
  .split(/\s+/)
  .filter((o) => /^https?:\/\//.test(o));

const frameAncestors = ["'self'", ...DEFAULT_ANCESTORS, ...extra].join(" ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Squawk photos are downsized in the browser (~0.3-0.8 MB) and sent one per request; allow headroom up to the 5 MB cap.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: `frame-ancestors ${frameAncestors}` },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
