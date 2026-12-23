import { ImageResponse } from "next/og";

// The preview picture shown when a Flightline link is shared (Facebook, texts, Slack, LinkedIn…).
export const alt = "Flightline: put your flight school on autopilot";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", background: "linear-gradient(135deg, #0b111a 0%, #0f1c24 60%, #0b2a22 100%)", color: "#ffffff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 26, height: 26, borderRadius: 6, background: "#10b981" }} />
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 8 }}>FLIGHTLINE</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, maxWidth: 1000 }}>Put your flight school on autopilot.</div>
          <div style={{ fontSize: 32, color: "#a7b4c2" }}>Scheduling · Billing · Payments · Maintenance · Training records</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", background: "#10b981", color: "#0b111a", fontSize: 30, fontWeight: 800, padding: "16px 30px", borderRadius: 16 }}>Try the live demo</div>
          <div style={{ fontSize: 30, color: "#a7b4c2" }}>flightlineos.com</div>
        </div>
      </div>
    ),
    size,
  );
}
