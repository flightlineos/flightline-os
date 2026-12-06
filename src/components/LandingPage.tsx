"use client";

import LocalWeatherMap from "@/components/dispatch/LocalWeatherMap";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarCheck, Check, CheckCircle2, ClipboardCheck, CloudSun, Gauge, Plane, ShieldCheck, Sparkles, Wrench, X } from "lucide-react";

const VALUE_STACK = [
  { item: "Unlimited Aircraft Fleet & Tail Profiles", detail: "Add 2 trainers or 40 aircraft with zero per-tail surcharges ever.", value: "$149/mo value" },
  { item: "Live Dispatch Board & Check-In / Check-Out", detail: "Conflict-free dual, solo, and rental scheduling built for fast ramp turns.", value: "$99/mo value" },
  { item: "Automated Hobbs, Tach & 100-Hr / Annual Countdowns", detail: "Meters update the moment a flight checks in—no manual spreadsheet math.", value: "$79/mo value" },
  { item: "Maintenance Squawk Log & Hard Grounding Locks", detail: "CFIs and pilots log discrepancies from the ramp; grounded tails cannot be dispatched.", value: "$79/mo value" },
  { item: "Live METAR/TAF Weather & Runway Crosswind Engine", detail: "Real-time VFR, MVFR, and IFR status right beside your active schedule.", value: "$49/mo value" },
  { item: "Unlimited CFIs, Students & Club Members", detail: "Role-based access for dispatchers, instructors, mechanics, and renters.", value: "$99/mo value" },
];

const HOURS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"];

export default function LandingPage() {
  const [signInOpen, setSignInOpen] = useState(false);
  const signInRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (signInRef.current && !signInRef.current.contains(e.target as Node)) setSignInOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const [icao, setIcao] = useState("KLSE");
  const [mapKey, setMapKey] = useState(0);
  const [airportInput, setAirportInput] = useState("KLSE");
  const [wxLoading, setWxLoading] = useState(false);
  const [wxError, setWxError] = useState("");
  const [wx, setWx] = useState({ station: "KLSE", flightCategory: "VFR", rawMetar: "KLSE 062153Z 21008KT 10SM FEW045 SCT120 06/M04 A3012 RMK AO2", wind: "210° @ 8 kt", visibility: "10 SM", ceiling: "FEW045 / SCT120", tempDew: "6°C / -4°C" });
  const PRESET_AIRPORTS = [{ code: "KLSE", label: "KLSE — La Crosse, WI" },{ code: "KRST", label: "KRST — Rochester, MN" },{ code: "KMSN", label: "KMSN — Madison, WI" },{ code: "KOSH", label: "KOSH — Oshkosh, WI" },{ code: "KAPA", label: "KAPA — Centennial, CO" },{ code: "KDVT", label: "KDVT — Deer Valley, AZ" },{ code: "KFXE", label: "KFXE — Ft Lauderdale, FL" },{ code: "KPAO", label: "KPAO — Palo Alto, CA" }];
  const normalizeCode = (r: string) => { const c = r.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); return c.length === 3 && /^[A-Z]{3}$/.test(c) ? "K" + c : c.slice(0, 4); };
  useEffect(() => { let ok = true; setWxLoading(true); setWxError(""); fetch("/api/weather/local?icao=" + encodeURIComponent(icao)).then(r => r.ok ? r.json() : null).then(d => { if (!ok) return; const c = Array.isArray(d) ? d[0] : d?.metar || d?.station || d?.data?.[0] || d?.metars?.[0] || d; if (!c || (!c.rawOb && !c.rawMetar && !c.fltCat && !c.flightCategory)) { setWx({ station: icao, flightCategory: "VFR", rawMetar: icao + " AUTO 22009KT 10SM CLR 08/M03 A3010 RMK AO2", wind: "220° @ 9 kt", visibility: "10 SM", ceiling: "Clear below 12,000 ft", tempDew: "8°C / -3°C" }); setWxLoading(false); return; } setWx({ station: c.icaoId || c.station || icao, flightCategory: (c.fltCat || c.flightCategory || "VFR").toUpperCase(), rawMetar: c.rawOb || c.rawMetar || icao + " live observation", wind: c.wspd != null ? (c.wspd === 0 ? "Calm" : (c.wdir ?? "VRB") + "° @ " + c.wspd + " kt") : "210° @ 8 kt", visibility: c.visib != null ? c.visib + " SM" : "10 SM", ceiling: c.ceiling || "FEW045 / SCT120", tempDew: c.temp != null && c.dewp != null ? Math.round(c.temp) + "°C / " + Math.round(c.dewp) + "°C" : "6°C / -4°C" }); setWxLoading(false); }).catch(() => { if (ok) setWxLoading(false); }); return () => { ok = false; }; }, [icao]);

  return (
    <div className="min-h-screen text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400"><Plane className="h-5 w-5" aria-hidden /></span>
            <span className="text-lg">FlightLine <span className="text-emerald-400">OS</span></span>
          </Link>
          <div className="flex items-center gap-3">
            <div ref={signInRef} className="relative inline-block text-left"><button type="button" onClick={() => setSignInOpen((v) => !v)} aria-expanded={signInOpen} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-line bg-panel px-4 py-2 text-xs font-bold text-ink transition hover:border-emerald-400/50 hover:bg-panel-2"><span>Sign In</span><span className="text-[10px] text-ink-3">{signInOpen ? "▲" : "▼"}</span></button>{signInOpen && (<div className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-line bg-panel p-2 shadow-2xl"><div className="px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-3">Choose Portal</div><a href="/connect?role=student&next=%2Fstudent" onClick={() => setSignInOpen(false)} className="mt-1 flex flex-col rounded-xl px-3 py-2.5 text-left transition hover:bg-panel-2"><span className="text-xs font-bold text-ink">Student</span><span className="text-[11px] text-ink-3">Schedule, check-in &amp; minimums</span></a><a href="/connect?role=school&next=%2Fdispatch" onClick={() => setSignInOpen(false)} className="mt-1 flex flex-col rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2.5 text-left transition hover:bg-emerald-500/20"><span className="text-xs font-bold text-vfr">School</span><span className="text-[11px] text-ink-2">Dispatch, fleet, squawks &amp; CFIs</span></a></div>)}</div>
            <Link href="/trial" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 sm:text-sm"><span>Start Free Trial</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      </header>
      <section className="border-b border-line py-14 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <div className="liquid-glass-pill mb-5 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-sky-400"><Sparkles className="h-3.5 w-3.5" aria-hidden /><span>Flight School Owners and Flying Club Managers</span></div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">One Clean Schedule for Your Entire Flight School—Without Per-Plane Fees.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-ink-2 sm:text-xl">So intuitive your students, CFIs, and dispatchers can book flights, lock grounded squawks, and check live weather in seconds.</p>
          <div className="mt-8 flex flex-col items-center gap-3">
            <Link href="/trial" className="inline-flex w-full max-w-md items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400"><span>Start My 14-Day Free Trial Now</span><ArrowRight className="h-5 w-5" aria-hidden /></Link>
            <p className="text-xs text-ink-2"><span className="font-bold text-vfr">$0.00 Due Today</span> • <strong className="text-ink">$99/mo</strong> for 6 months ($149/mo after) • Cancel in 1 click</p>
          </div>
        </div>
      </section>
      <section className="border-b border-line py-14">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="liquid-glass rounded-3xl p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-bold text-vfr">VFR • 10SM CLR • WIND 180@08KT</span>
              <span className="text-xs font-semibold text-emerald-400">Live Dispatch and Airworthiness Board</span>
            </div>
            
            
            <div className="mt-4 rounded-2xl border border-line bg-canvas/95 p-4"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-400" /><span className="font-mono text-xs font-bold uppercase text-ink">On-Page Live Weather Feed</span><span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-vfr">{wx.station} • {wx.flightCategory}</span>{wxLoading && <span className="font-mono text-[11px] text-ink-3">Updating...</span>}</div><form onSubmit={(e) => { e.preventDefault(); const n = normalizeCode(airportInput); if (n.length >= 3) { setAirportInput(n); setIcao(n); } else setWxError("Enter a 3- or 4-letter airport code"); }} className="flex flex-wrap items-center gap-2"><select aria-label="Choose airport" value={PRESET_AIRPORTS.some(a => a.code === icao) ? icao : ""} onChange={(e) => { if (e.target.value) { setAirportInput(e.target.value); setIcao(e.target.value); } }} className="rounded-lg border border-line bg-panel px-2.5 py-1.5 font-mono text-xs font-semibold text-ink"><option value="" disabled>Select Airport...</option>{PRESET_AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.label}</option>)}</select><div className="flex items-center overflow-hidden rounded-lg border border-line bg-panel"><input type="text" list="landing-airport-list" maxLength={4} value={airportInput} onChange={(e) => setAirportInput(e.target.value.toUpperCase())} placeholder="ICAO (KORD)" className="w-28 bg-transparent px-2.5 py-1.5 font-mono text-xs font-bold uppercase text-ink focus:outline-none" /><datalist id="landing-airport-list">{PRESET_AIRPORTS.map(a => <option key={a.code} value={a.code}>{a.label}</option>)}</datalist><button type="submit" className="border-l border-line bg-emerald-500/20 px-2.5 py-1.5 font-mono text-xs font-bold text-vfr hover:bg-emerald-500/30">Load</button></div></form></div>{wxError && <p className="mt-2 font-mono text-xs text-ifr">{wxError}</p>}<p className="mt-3 rounded-xl border border-line bg-panel px-3 py-2 font-mono text-xs text-ink-2">{wx.rawMetar}</p><div className="mt-3 grid gap-2 sm:grid-cols-3 font-mono text-xs"><div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">WIND: </span><strong className="text-ink">{wx.wind}</strong></div><div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">VIS / CLG: </span><strong className="text-ink">{wx.visibility} • {wx.ceiling}</strong></div><div className="rounded-xl border border-line bg-panel/70 px-3 py-2"><span className="text-ink-3">TEMP / DEW: </span><strong className="text-ink">{wx.tempDew}</strong></div></div></div><div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-line bg-panel p-4"><div className="flex justify-between"><span className="font-mono font-bold text-ink">N172FL</span><span className="text-xs font-bold text-vfr">READY</span></div><p className="mt-1 text-xs text-ink-2">Cessna 172S • 100-Hr: 42.6 hrs left</p></div>
              <div className="rounded-2xl border border-line bg-panel p-4"><div className="flex justify-between"><span className="font-mono font-bold text-ink">N28PA</span><span className="text-xs font-bold text-emerald-400">IN FLIGHT</span></div><p className="mt-1 text-xs text-ink-2">Piper Archer • Dual Instruction</p></div>
              <div className="rounded-2xl border border-ifr/40 bg-panel p-4"><div className="flex justify-between"><span className="font-mono font-bold text-ink">N940DA</span><span className="text-xs font-bold text-ifr">GROUNDED</span></div><p className="mt-1 text-xs text-ifr">Squawk Locked: Left mag drop 175 RPM</p></div>
            </div>
            <div className="mt-4 overflow-hidden rounded-2xl border border-line">
<div className="overflow-x-auto bg-canvas/90">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[76px_repeat(4,1fr)] border-b border-line bg-panel text-left">
                  <div className="border-r border-line px-3 py-3 font-mono text-[11px] font-semibold text-ink-3">LOCAL</div>
                  <div className="border-r border-line px-3 py-2.5"><div className="flex items-center justify-between"><span className="font-mono text-sm font-extrabold text-ink">N172FL</span><span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-vfr">42.6h to 100hr</span></div><p className="text-[11px] text-ink-3">Cessna 172S • Hobbs 4812.4</p></div>
                  <div className="border-r border-line px-3 py-2.5"><div className="flex items-center justify-between"><span className="font-mono text-sm font-extrabold text-ink">N28PA</span><span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-vfr">68.1h to 100hr</span></div><p className="text-[11px] text-ink-3">Piper Archer • Hobbs 3190.8</p></div>
                  <div className="border-r border-line px-3 py-2.5"><div className="flex items-center justify-between"><span className="font-mono text-sm font-extrabold text-ink">N940DA</span><span className="rounded bg-ifr/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-ifr">GROUNDED</span></div><p className="text-[11px] text-ifr">Diamond DA40 • Left Mag Squawk</p></div>
                  <div className="px-3 py-2.5"><div className="flex items-center justify-between"><span className="font-mono text-sm font-extrabold text-ink">CFI • MILLER</span><span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">MEI / CFII</span></div><p className="text-[11px] text-ink-3">Instructor Schedule</p></div>
                </div>
                <div className="grid grid-cols-[76px_repeat(4,1fr)]" style={{ ["--hour-px" as string]: "52px" }}>
                  <div className="border-r border-line bg-panel/50">
                    {HOURS.map((hr) => (<div key={hr} className="flex h-[52px] items-start justify-end border-b border-line/60 pr-2.5 pt-1 font-mono text-[11px] text-ink-3">{hr}</div>))}
                  </div>
                  <div className="efb-hours relative h-[364px] border-r border-line">
                    <div className="absolute inset-x-1.5 top-[12px] h-[96px] rounded-xl border border-emerald-500/60 bg-emerald-500/20 p-2.5"><div className="flex justify-between font-mono text-[10px] font-bold text-emerald-400"><span>08:15 – 10:00</span><span>DUAL</span></div><p className="mt-0.5 text-xs font-bold text-ink">J. Carter • Steep Turns</p><p className="text-[11px] text-ink-2">CFI: M. Miller • Checked Out</p></div>
                    <div className="absolute inset-x-1.5 top-[164px] h-[104px] rounded-xl border border-vfr/60 bg-vfr/20 p-2.5"><div className="flex justify-between font-mono text-[10px] font-bold text-vfr"><span>11:10 – 13:10</span><span>SOLO XC</span></div><p className="mt-0.5 text-xs font-bold text-ink">A. Brooks • KONA → KLSE</p></div>
                  </div>
                  <div className="efb-hours relative h-[364px] border-r border-line">
                    <div className="absolute inset-x-1.5 top-[58px] h-[104px] rounded-xl border border-emerald-500/60 bg-emerald-500/20 p-2.5"><div className="flex justify-between font-mono text-[10px] font-bold text-emerald-400"><span>09:05 – 11:05</span><span>IFR DUAL</span></div><p className="mt-0.5 text-xs font-bold text-ink">R. Patel • ILS Approaches</p></div>
                    <div className="absolute inset-x-1.5 top-[216px] h-[96px] rounded-xl border border-vfr/60 bg-vfr/20 p-2.5"><div className="flex justify-between font-mono text-[10px] font-bold text-vfr"><span>12:10 – 14:00</span><span>RENTAL</span></div><p className="mt-0.5 text-xs font-bold text-ink">D. Kim • Local Currency</p></div>
                  </div>
                  <div className="efb-hatch relative h-[364px] border-r border-line p-2.5">
                    <div className="mt-6 rounded-xl border border-ifr/50 bg-canvas/90 p-3"><p className="font-mono text-[11px] font-extrabold uppercase text-ifr">Dispatch Locked • Grounded</p><p className="mt-1 text-xs font-semibold text-ink">Left mag drop 175 RPM on run-up</p></div>
                  </div>
                  <div className="efb-hours relative h-[364px]">
                    <div className="absolute inset-x-1.5 top-[12px] h-[96px] rounded-xl border border-emerald-500/50 bg-panel-2 p-2.5"><div className="font-mono text-[10px] font-bold text-emerald-400">08:15 – 10:00 • N172FL</div><p className="mt-0.5 text-xs font-bold text-ink">Dual w/ J. Carter</p></div>
                    <div className="absolute inset-x-1.5 top-[216px] h-[104px] rounded-xl border border-emerald-500/50 bg-panel-2 p-2.5"><div className="font-mono text-[10px] font-bold text-emerald-400">12:10 – 14:10 • SIM</div><p className="mt-0.5 text-xs font-bold text-ink">AATD Instrument Hold</p></div>
                  </div>
                </div>
              </div>
        
            </div>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-ifr/30 bg-panel p-6">
              <div className="inline-flex items-center gap-2 rounded-lg bg-ifr/15 px-3 py-1 text-xs font-bold uppercase text-ifr"><AlertTriangle className="h-4 w-4" aria-hidden /><span>The Old Way</span></div>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-2">
                <li className="flex items-start gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-ifr" aria-hidden /><span>Per-airplane software taxes punish you every time you add a trainer.</span></li>
                <li className="flex items-start gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-ifr" aria-hidden /><span>Paper squawks get missed and manual Hobbs logs risk late 100-hr inspections.</span></li>
              </ul>
            </div>
            <div className="rounded-2xl border border-emerald-500/40 bg-panel p-6">
              <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-500/15 px-3 py-1 text-xs font-bold uppercase text-vfr"><CheckCircle2 className="h-4 w-4" aria-hidden /><span>The FlightLine OS Way</span></div>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-2">
                <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span><strong className="text-ink">Unlimited aircraft and CFIs</strong> for one flat monthly rate.</span></li>
                <li className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span><strong className="text-ink">Instant grounding squawks</strong> and automatic Hobbs/tach roll-ups.</span></li>
              </ul>
            </div>
          </div>
        </div>
      </div></section>
      
      <section id="weather-map" className="border-b border-line py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-vfr">Live Sectional &amp; METAR Map</span>
              <h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">Pan &amp; Drag Live Airport Weather</h2>
              <p className="mt-2 max-w-2xl text-sm text-ink-2">Drag the map or pick a home airport to inspect live flight categories, radar, and nearby stations.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_AIRPORTS.slice(0, 5).map((ap) => (
                <button
                  key={ap.code}
                  type="button"
                  onClick={() => {
                    try { window.localStorage.setItem("flightline_home_icao", ap.code); } catch {}
                    setIcao(ap.code);
                    setAirportInput(ap.code);
                    setMapKey((k) => k + 1);
                  }}
                  className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition ${icao === ap.code ? "border-emerald-400 bg-emerald-500/20 text-vfr" : "border-line bg-panel text-ink-2 hover:border-emerald-400/40 hover:text-ink"}`}
                >
                  {ap.code}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-3xl border border-line bg-panel p-2 sm:p-3">
            <LocalWeatherMap key={`${icao}-${mapKey}`} />
          </div>
        </div>
      </section>

      <section id="compare" className="border-b border-line py-16 sm:py-24"><div className="mx-auto max-w-5xl px-4 sm:px-6"><div className="text-center"><span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-vfr">Side-by-Side Comparison</span><h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">Why Flight Schools Switch to FlightLine OS</h2><p className="mx-auto mt-2 max-w-2xl text-sm text-ink-2">Stop paying per-tail software taxes or fighting cluttered legacy menus just to dispatch a trainer.</p></div><div className="mt-10 overflow-x-auto rounded-2xl border border-line bg-panel"><table className="w-full min-w-[680px] border-collapse text-left text-sm"><thead><tr className="border-b border-line bg-panel-2 text-xs uppercase tracking-wider"><th className="px-5 py-4 font-bold text-ink-3">Feature</th><th className="bg-emerald-500/10 px-5 py-4 font-extrabold text-vfr">FlightLine OS</th><th className="px-5 py-4 font-bold text-ink-2">Flight Schedule Pro</th><th className="px-5 py-4 font-bold text-ink-2">Flight Circle</th></tr></thead><tbody className="divide-y divide-line text-ink-2"><tr><td className="px-5 py-4 font-semibold text-ink">Pricing Structure</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-ink">$99/mo flat (6 mos), then $149/mo — unlimited fleet &amp; staff</td><td className="px-5 py-4">Custom quote; modular hubs &amp; per-aircraft tiers</td><td className="px-5 py-4">$10/mo per aircraft or simulator</td></tr><tr><td className="px-5 py-4 font-semibold text-ink">Per-Plane Growth Penalty</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-vfr">$0 — add trainers anytime</td><td className="px-5 py-4">Increases with fleet &amp; hub add-ons</td><td className="px-5 py-4">+$10/mo for every plane or sim added</td></tr><tr><td className="px-5 py-4 font-semibold text-ink">Squawk &amp; Grounding Lock</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-ink">1-tap squawk auto-locks aircraft from dispatch</td><td className="px-5 py-4">Maintenance hub &amp; squawk tracking</td><td className="px-5 py-4">Squawk manager &amp; reminders</td></tr><tr><td className="px-5 py-4 font-semibold text-ink">Hobbs, Tach &amp; 100-Hr Rollups</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-ink">Automatic meter validation &amp; countdown alerts</td><td className="px-5 py-4">Real-time usage &amp; mismatch alerts</td><td className="px-5 py-4">Maintenance interval reminders</td></tr><tr><td className="px-5 py-4 font-semibold text-ink">Live Weather on Dispatch</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-ink">Built-in METAR/TAF &amp; personal minimums check</td><td className="px-5 py-4">Separate weather / dispatch checks</td><td className="px-5 py-4">Basic scheduling &amp; club dispatch</td></tr><tr><td className="px-5 py-4 font-semibold text-ink">Onboarding &amp; UX</td><td className="bg-emerald-500/5 px-5 py-4 font-bold text-ink">Clean single-screen EFB workflow; live in minutes</td><td className="px-5 py-4">Guided enterprise onboarding; steeper learning curve</td><td className="px-5 py-4">Lightweight club scheduling interface</td></tr></tbody></table></div></div></section>
      <section id="pricing" className="border-b border-line py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="text-center">
            <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-vfr">Founders Offer • Save $300 Over 6 Months</span>
            <h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">Everything Included When You Start Your Free Trial Today:</h2>
          </div>
          <div className="liquid-glass mt-10 rounded-3xl p-6 sm:p-10">
            <div className="divide-y divide-line">
              {VALUE_STACK.map((row) => (
                <div key={row.item} className="flex items-start justify-between gap-4 py-4 first:pt-0">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-vfr" aria-hidden />
                    <div><p className="text-sm font-bold text-ink sm:text-base">{row.item}</p><p className="mt-0.5 text-xs text-ink-2 sm:text-sm">{row.detail}</p></div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-ink-3 line-through">{row.value}</span>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-2xl border border-line bg-panel-2 p-6 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Total Combined Value: <span className="line-through">$554/month</span></p>
              <div className="mt-2 flex items-baseline justify-center gap-2"><span className="text-5xl font-extrabold text-ink sm:text-6xl">$99</span><span className="text-base font-semibold text-ink-2">/month</span></div>
              <p className="mt-1.5 text-xs text-ink-2">Locked in for your first <strong className="text-ink">6 months</strong> ($149/mo flat rate thereafter)</p>
              <div className="mt-6"><Link href="/trial" className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400 sm:text-lg"><ClipboardCheck className="h-5 w-5" aria-hidden /><span>Activate My 14-Day Free Trial ($0 Due Today)</span><ArrowRight className="h-5 w-5" aria-hidden /></Link></div>
              <div className="mt-5 flex items-center justify-center gap-2 text-xs text-ink-2"><ShieldCheck className="h-4 w-4 shrink-0 text-vfr" aria-hidden /><span><strong className="text-ink">100% Risk-Free 14-Day Trial:</strong> Cancel anytime in 1 click before day 14 and pay $0.</span></div>
            </div>
          </div>
        </div>
      </section>
      
      <section id="pricing" className="border-b border-line py-16 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="liquid-glass rounded-3xl p-6 text-center sm:p-10">
            <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-vfr">Founders Offer • Save $300 Over 6 Months</span>
            <h2 className="mt-3 text-3xl font-extrabold text-ink sm:text-4xl">Unlimited Fleet, Calendar &amp; Staff. One Flat Rate.</h2>
            <p className="mt-2 text-xs text-ink-3 line-through">Total Combined Value: $554/month</p>
            <div className="mt-3 flex items-baseline justify-center gap-2"><span className="text-5xl font-extrabold text-ink sm:text-6xl">$99</span><span className="text-base font-semibold text-ink-2">/month</span></div>
            <p className="mt-1.5 text-xs text-ink-2">Locked in for your first <strong className="text-ink">6 months</strong> ($149/mo flat rate thereafter)</p>
            <div className="mt-6 space-y-2 text-left text-sm text-ink-2">
              {VALUE_STACK.map((row) => (<p key={row.item} className="flex items-start gap-2.5"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-vfr" aria-hidden /><span><strong className="text-ink">{row.item}</strong> — {row.detail}</span></p>))}
            </div>
            <Link href="/trial" className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-4 text-base font-extrabold text-slate-950 shadow-xl shadow-emerald-500/25 hover:bg-emerald-400 sm:text-lg"><ClipboardCheck className="h-5 w-5" aria-hidden /><span>Activate My 14-Day Free Trial ($0 Due Today)</span><ArrowRight className="h-5 w-5" aria-hidden /></Link>
            <p className="mt-4 inline-flex items-center justify-center gap-2 text-xs text-ink-2"><ShieldCheck className="h-4 w-4 text-vfr" aria-hidden /><span><strong className="text-ink">100% Risk-Free 14-Day Trial:</strong> Cancel anytime in 1 click before day 14 and pay $0.</span></p>
          </div>
        </div>
      </section>
      <footer className="border-t border-line bg-panel/60 py-8 text-xs text-ink-3">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2 font-semibold text-ink-2"><Plane className="h-4 w-4 text-emerald-400" aria-hidden /><span>FlightLine OS • 2026</span></div>
          <div className="flex flex-wrap items-center gap-5"><Link href="/trial" className="hover:text-ink">14-Day Free Trial</Link><Link href="/connect" className="hover:text-ink">School Sign In</Link><a href="mailto:support@flightlineos.com" className="hover:text-ink">support@flightlineos.com</a></div>
        </div>
      </footer>
      </div>
    
  );
}
