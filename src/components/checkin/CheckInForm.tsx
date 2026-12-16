"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Receipt, TriangleAlert } from "lucide-react";
import { finalizeCheckinBilling, type CheckinBill } from "@/lib/billing/actions";
import { estimateCharges, money, parseDollars } from "@/lib/billing/pricing";
import { checkMeter, meterMismatchWarning, round1 } from "@/lib/checkin/meters";
import type { CheckInTarget } from "@/lib/checkin/types";
import { fmtTime } from "@/lib/dispatch/time";
import { checkInFlight } from "@/lib/flights/actions";
import { SquawkInput } from "@/lib/flights/schemas";
import PhotoPicker from "./PhotoPicker";
import SquawkFields from "./SquawkFields";
import { uploadPhotos, type PhotoItem, type SquawkDraft } from "./drafts";
import { demoStep } from "@/lib/demo/guide";

type Props = {
  target: CheckInTarget;
  timezone: string;
  /** Students can only check in their own solo flights and cannot set instructor minutes. */
  mode: "staff" | "student";
  onFinished: () => void; // check-in committed and all uploads settled (or the user chose Done)
  onCancel?: () => void;
};

type Done = {
  hobbsDelta: number | null; tachDelta: number | null; aircraftStatus: string | null; groundedReason: string | null;
  squawks: { id: string; description: string; severity: "minor" | "grounding"; photos: PhotoItem[] }[];
  bill: CheckinBill | null;
  billError: string | null;
};

const input = "h-14 w-full rounded-lg border border-line bg-panel px-3 font-mono text-xl font-semibold tabular-nums text-ink";
const lbl = "mb-1 block text-sm font-medium text-ink-2";

export default function CheckInForm({ target, timezone, mode, onFinished, onCancel }: Props) {
  const ac = target.aircraft;
  const [hobbs, setHobbs] = useState("");
  const [tach, setTach] = useState("");
  const [cfiMin, setCfiMin] = useState("");
  const [drafts, setDrafts] = useState<SquawkDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Done | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fuel, setFuel] = useState("");
  const [discount, setDiscount] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const pricing = mode === "staff" ? target.pricing : undefined;
  const dryFuel = pricing?.aircraft?.fuelBilling === "dry" && (pricing.aircraft.fuelPriceCentsPerGal ?? 0) > 0;

  const h = useMemo(() => (ac ? checkMeter("Hobbs", hobbs, ac.currentHobbs) : null), [ac, hobbs]);
  const t = useMemo(() => (ac ? checkMeter("Tach", tach, ac.currentTach) : null), [ac, tach]);
  const warn = h?.ok && t?.ok ? meterMismatchWarning(h.delta, t.delta) : null;

  const fuelGal = dryFuel && /^\d{1,3}(\.\d)?$/.test(fuel.trim()) ? Number(fuel) : null;
  const discountCents = (() => { const v = parseDollars(discount); return typeof v === "number" ? v : null; })();
  const estimate = useMemo(() => {
    if (!pricing) return null;
    if (ac && !(h?.ok && t?.ok)) return null; // wait for both meters
    return estimateCharges({
      flightType: target.flightType, aircraft: pricing.aircraft,
      hobbsDelta: h?.ok ? h.delta : null, tachDelta: t?.ok ? t.delta : null,
      instructor: pricing.instructor, cfiMinutes: /^\d{1,4}$/.test(cfiMin.trim()) ? Number(cfiMin) : null,
      scheduledMinutes: (target.endMs - target.startMs) / 60_000, fuelGallons: fuelGal, discountCents,
    });
  }, [pricing, ac, h, t, target, cfiMin, fuelGal, discountCents]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    const errs: Record<string, string> = {};
    if (ac) {
      if (h && !h.ok) errs.hobbs = h.message;
      if (t && !t.ok) errs.tach = t.message;
    }
    const sq: { description: string; severity: "minor" | "grounding" }[] = [];
    for (const d of drafts) {
      const p = SquawkInput.safeParse({ description: d.description, severity: d.severity });
      if (!p.success) errs[d.key] = "Describe the problem (or remove this squawk)";
      else sq.push(p.data);
    }
    if (mode === "staff" && cfiMin.trim() !== "" && !/^\d{1,4}$/.test(cfiMin.trim())) errs.cfiMin = "Whole minutes, like 90";
    if (dryFuel && fuel.trim() !== "" && fuelGal === null) errs.fuel = "Gallons, like 8.5";
    if (pricing?.canDiscount && discount.trim() !== "") {
      if (discountCents === null) errs.discount = "Dollars, like 20 or 12.50";
      else if (discountReason.trim().length < 3) errs.discountReason = "Say why (required for discounts)";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;

    start(async () => {
      const res = await checkInFlight({
        reservationId: target.reservationId,
        hobbsEnd: ac && h?.ok ? h.value : null,
        tachEnd: ac && t?.ok ? t.value : null,
        cfiMinutes: mode === "staff" && cfiMin.trim() !== "" ? Number(cfiMin) : null,
        squawks: sq,
      });
      if (!res.ok) {
        setServerError(res.message);
        if (res.fieldErrors?.hobbsEnd) setErrors((p) => ({ ...p, hobbs: res.fieldErrors!.hobbsEnd![0] }));
        if (res.fieldErrors?.tachEnd) setErrors((p) => ({ ...p, tach: res.fieldErrors!.tachEnd![0] }));
        return;
      }
      demoStep("checkin");
      // Charges for the aircraft and instructor were written by the database with the check-in.
      // Add any extras (fuel, discount) and fetch the bill. The check-in stands even if this fails.
      let bill: CheckinBill | null = null;
      let billError: string | null = null;
      if (pricing) {
        const b = await finalizeCheckinBilling({
          checkinId: res.checkinId, fuelGallons: fuelGal,
          discountCents: pricing.canDiscount ? discountCents : null, discountReason: discountReason.trim() || undefined,
        });
        if (b.ok) bill = b; else billError = b.message;
      }
      // The flight is checked in. Squawk ids come back in the order we sent them: now attach photos.
      const state: Done = {
        hobbsDelta: res.hobbsDelta, tachDelta: res.tachDelta, aircraftStatus: res.aircraftStatus, groundedReason: res.groundedReason,
        squawks: drafts.map((d, i) => ({ id: res.squawkIds[i] ?? "", description: d.description.trim(), severity: d.severity, photos: d.photos })),
        bill, billError,
      };
      setDone(state);
      void runUploads(state);
    });
  }

  const patchPhoto = (squawkId: string, photoId: string, patch: Partial<PhotoItem>) =>
    setDone((d) => d && { ...d, squawks: d.squawks.map((s) => (s.id === squawkId ? { ...s, photos: s.photos.map((p) => (p.id === photoId ? { ...p, ...patch } : p)) } : s)) });

  async function runUploads(state: Done) {
    setUploading(true);
    try {
      for (const s of state.squawks) {
        if (!s.id || s.photos.length === 0) continue;
        await uploadPhotos(s.id, s.photos, (pid, patch) => patchPhoto(s.id, pid, patch));
      }
    } finally {
      setUploading(false);
    }
  }

  // ------------------------------------------------------------------ result screen
  if (done) {
    const failed = done.squawks.some((s) => s.photos.some((p) => p.status === "failed"));
    const grounded = done.aircraftStatus === "grounded";
    return (
      <div className="space-y-3" role="status">
        <div className="flex items-start gap-3 rounded-lg bg-emerald-500/10 p-3 text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
          <div>
            <p className="text-base font-bold">Checked in</p>
            {done.hobbsDelta !== null && <p className="font-mono tabular-nums text-sm">Hobbs +{round1(done.hobbsDelta).toFixed(1)} h · Tach +{round1(done.tachDelta ?? 0).toFixed(1)} h</p>}
          </div>
        </div>
        {done.bill && (
          <div className="rounded-lg border border-line p-3">
            <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink"><Receipt className="h-4 w-4 text-emerald-400" aria-hidden /> {done.bill.lines.length ? "Charged to student account" : "No charges"}</p>
            {done.bill.lines.length > 0 ? (
              <>
                <ul className="space-y-0.5 text-sm">
                  {done.bill.lines.map((l, i) => <li key={i} className="flex justify-between gap-3"><span className="text-ink-2">{l.description}</span><span className="font-mono tabular-nums">{money(l.amountCents)}</span></li>)}
                </ul>
                <p className="mt-1 flex justify-between border-t border-line pt-1 text-sm font-bold"><span>Total</span><span className="font-mono tabular-nums">{money(done.bill.totalCents)}</span></p>
                {(done.bill.autopay.status === "paid" || done.bill.autopay.status === "pending") && <p className="mt-1 text-sm font-semibold text-emerald-300">{done.bill.autopay.status === "paid" ? "Paid" : "Charging"} {money(done.bill.autopay.amountCents)} · auto-pay {done.bill.autopay.card}</p>}
                {done.bill.autopay.status === "declined" && <p className="mt-1 text-sm font-semibold text-amber-200">Auto-pay declined ({done.bill.autopay.card}). Left on the student&apos;s account; they&apos;ve been emailed.</p>}
                {done.bill.balanceCents !== null && <p className="mt-1 text-xs text-ink-3">Account balance now {money(done.bill.balanceCents)}</p>}
                <Link href={`/receipt/${done.bill.reservationId}`} target="_blank" className="mt-2 inline-block text-sm font-semibold text-emerald-400 hover:underline">View receipt</Link>
              </>
            ) : (
              <p className="text-sm text-ink-2">No rates are set for this aircraft or instructor. Set them on the Billing page, or add a charge to the student&apos;s account there.</p>
            )}
          </div>
        )}
        {done.billError && <p role="alert" className="rounded-lg bg-amber-400/10 p-3 text-sm text-amber-200">Checked in, but the fuel or discount wasn&apos;t added ({done.billError}). Add it from the Billing page.</p>}
        {grounded && (
          <div className="flex items-start gap-3 rounded-lg bg-red-500/10 p-3 text-red-300" role="alert">
            <TriangleAlert className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
            <div>
              <p className="text-base font-bold">{target.tail} is now grounded</p>
              {done.groundedReason && <p className="text-sm">{done.groundedReason}</p>}
              <p className="text-sm">The school has been notified.</p>
            </div>
          </div>
        )}
        {done.squawks.map((s, i) => (
          <div key={s.id || i} className="rounded-lg border border-line p-3">
            <p className="text-sm font-semibold">Squawk {i + 1} · {s.severity === "grounding" ? "Grounding" : "Minor"}</p>
            <p className="text-sm text-ink-2">{s.description}</p>
            {s.photos.length > 0 && (
              <div className="mt-2">
                <PhotoPicker locked photos={s.photos} onChange={() => undefined} onRetry={() => void runUploads(done)} />
              </div>
            )}
          </div>
        ))}
        {uploading && <p className="flex items-center gap-2 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Uploading photos…</p>}
        {failed && !uploading && <p className="text-sm text-amber-200">Some photos didn&apos;t upload. The check-in is saved; retry now or tell the school.</p>}
        <button type="button" disabled={uploading} onClick={onFinished} className="inline-flex min-h-[56px] w-full items-center justify-center rounded-lg bg-emerald-500 px-4 text-base font-semibold text-canvas disabled:opacity-60">Done</button>
      </div>
    );
  }

  // ------------------------------------------------------------------ entry form
  const showSquawks = !!ac;
  return (
    <form onSubmit={submit} className="space-y-4" aria-label="Check in">
      <div className="rounded-lg bg-panel-2 p-3 text-sm">
        <p className="font-semibold text-ink"><span className="font-mono">{target.tail ?? "Ground / sim session"}</span> · {target.studentName}</p>
        <p className="text-ink-2"><span className="font-mono tabular-nums">{fmtTime(target.startMs, timezone)} – {fmtTime(target.endMs, timezone)}</span>{target.cfiName ? ` · ${target.cfiName}` : ""}</p>
      </div>

      {ac ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ci-hobbs" className={lbl}>Hobbs end</label>
            <input id="ci-hobbs" inputMode="decimal" autoComplete="off" className={input} value={hobbs} onChange={(e) => setHobbs(e.target.value)} placeholder={ac.currentHobbs.toFixed(1)} aria-invalid={!!errors.hobbs} />
            <p className="mt-1 font-mono tabular-nums text-xs text-ink-3">Last {ac.currentHobbs.toFixed(1)}{h?.ok ? ` · +${h.delta.toFixed(1)} h` : ""}</p>
            {errors.hobbs && <p role="alert" className="mt-1 text-sm text-red-300">{errors.hobbs}</p>}
          </div>
          <div>
            <label htmlFor="ci-tach" className={lbl}>Tach end</label>
            <input id="ci-tach" inputMode="decimal" autoComplete="off" className={input} value={tach} onChange={(e) => setTach(e.target.value)} placeholder={ac.currentTach.toFixed(1)} aria-invalid={!!errors.tach} />
            <p className="mt-1 font-mono tabular-nums text-xs text-ink-3">Last {ac.currentTach.toFixed(1)}{t?.ok ? ` · +${t.delta.toFixed(1)} h` : ""}</p>
            {errors.tach && <p role="alert" className="mt-1 text-sm text-red-300">{errors.tach}</p>}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-2">Ground and simulator sessions have no Hobbs or Tach readings.</p>
      )}
      {warn && <p role="status" className="flex items-start gap-2 rounded-lg bg-amber-400/10 p-3 text-sm text-amber-200"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {warn}</p>}

      {mode === "staff" && target.cfiName && (
        <div>
          <label htmlFor="ci-cfi" className={lbl}>Instructor minutes <span className="font-normal text-ink-3">(optional; defaults to the flight time)</span></label>
          <input id="ci-cfi" inputMode="numeric" className="h-14 w-full rounded-lg border border-line px-3 text-lg" value={cfiMin} onChange={(e) => setCfiMin(e.target.value)} />
          {errors.cfiMin && <p role="alert" className="mt-1 text-sm text-red-300">{errors.cfiMin}</p>}
        </div>
      )}

      {dryFuel && (
        <div>
          <label htmlFor="ci-fuel" className={lbl}>Fuel added <span className="font-normal text-ink-3">(gallons · dry rate, {money(pricing!.aircraft!.fuelPriceCentsPerGal!)}/gal)</span></label>
          <input id="ci-fuel" inputMode="decimal" className="h-14 w-full rounded-lg border border-line px-3 text-lg" value={fuel} onChange={(e) => setFuel(e.target.value)} placeholder="0.0" />
          {errors.fuel && <p role="alert" className="mt-1 text-sm text-red-300">{errors.fuel}</p>}
        </div>
      )}

      {pricing?.canDiscount && (
        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <div>
            <label htmlFor="ci-discount" className={lbl}>Discount $</label>
            <input id="ci-discount" inputMode="decimal" className="h-12 w-full rounded-lg border border-line px-3" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
          </div>
          <div>
            <label htmlFor="ci-discount-reason" className={lbl}>Reason <span className="font-normal text-ink-3">(if discounting)</span></label>
            <input id="ci-discount-reason" className="h-12 w-full rounded-lg border border-line px-3" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="e.g. Cut short for weather" />
          </div>
          {(errors.discount || errors.discountReason) && <p role="alert" className="col-span-2 text-sm text-red-300">{errors.discount ?? errors.discountReason}</p>}
        </div>
      )}

      {pricing && (
        <section aria-label="Charges" className="rounded-lg border border-line bg-panel-2 p-3 text-sm">
          <p className="mb-1 font-semibold text-ink">Charges</p>
          {!estimate ? (
            <p className="text-ink-3">Enter the Hobbs and Tach readings to see the total.</p>
          ) : estimate.lines.length === 0 ? (
            <p className="text-ink-3">No rates set for this aircraft or instructor, so nothing will be charged.</p>
          ) : (
            <>
              <ul className="space-y-0.5">
                {estimate.lines.map((l) => <li key={l.key} className="flex justify-between gap-3"><span className="text-ink-2">{l.description}</span><span className="font-mono tabular-nums">{money(l.amountCents)}</span></li>)}
              </ul>
              <p className="mt-1 flex justify-between border-t border-line pt-1 font-bold"><span>Total to student account</span><span className="font-mono tabular-nums">{money(estimate.totalCents)}</span></p>
            </>
          )}
        </section>
      )}

      {showSquawks && (
        <section aria-label="Squawks">
          <h3 className="mb-2 text-sm font-semibold text-ink">Anything wrong with the aircraft?</h3>
          <SquawkFields drafts={drafts} onChange={setDrafts} disabled={pending} errors={errors} />
        </section>
      )}

      {serverError && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{serverError}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-base font-bold text-white disabled:opacity-60">
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Check in
        </button>
        {onCancel && <button type="button" disabled={pending} onClick={onCancel} className="inline-flex min-h-[56px] items-center justify-center rounded-lg border border-line bg-panel px-4 text-base font-semibold">Back</button>}
      </div>
    </form>
  );
}
