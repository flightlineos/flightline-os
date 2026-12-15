"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, Plus, RotateCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { addEndorsement, revokeEndorsement } from "@/lib/training/actions";
import {
  defaultExpiry, endorsementTitle, ENDORSEMENT_KINDS, kindInfo, validOn,
  type CurrencyItem, type EndorsementKind, type EndorsementRecord,
} from "@/lib/training/endorsements";
import type { TrainingOverview, TrainingStudent } from "@/lib/training/load";
import { isStalled, STALLED_DAYS } from "@/lib/training/stalled";
import GuardianSection from "./GuardianSection";
import LessonNotes from "./LessonNotes";
import PriorTimeForm from "./PriorTimeForm";
import PilotProfile from "./PilotProfile";
import { certLabel } from "@/lib/training/progress";
import ProgressCard from "./ProgressCard";

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const field = "h-12 w-full rounded-lg border border-line bg-panel px-3 text-base text-ink";
const lbl = "mb-1 block text-sm font-medium text-ink-2";

function Pill({ item, name }: { item: CurrencyItem; name: string }) {
  const tone = {
    ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    soon: "border-amber-400/50 bg-amber-400/10 text-amber-200",
    expired: "border-red-500/50 bg-red-500/15 text-red-200",
    missing: "border-line bg-panel-2 text-ink-3",
  }[item.state];
  const text = {
    ok: item.expiresOn ? `until ${fmt(item.expiresOn)}` : "current",
    soon: `expires ${fmt(item.expiresOn!)}`,
    expired: item.expiresOn ? `expired ${fmt(item.expiresOn)}` : "expired",
    missing: "not on file",
  }[item.state];
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${tone}`}>{name} {text}</span>;
}

type Draft = { kind: EndorsementKind; label: string; aircraft: string; issuedOn: string; expiresOn: string; cfiId: string; notes: string };

function AddForm({ student, today, cfis, canPickCfi, initial, onDone, onCancel }: {
  student: TrainingStudent; today: string; cfis: TrainingOverview["cfis"]; canPickCfi: boolean; initial: Partial<Draft>; onDone: () => void; onCancel: () => void;
}) {
  const start0: Draft = { kind: "solo", label: "", aircraft: "", issuedOn: today, expiresOn: defaultExpiry("solo", today) ?? "", cfiId: "", notes: "", ...initial };
  const [d, setD] = useState<Draft>(start0);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const info = kindInfo(d.kind);
  const set = (patch: Partial<Draft>) => setD((cur) => {
    const next = { ...cur, ...patch };
    // Keep the suggested expiration in step with the kind and issue date.
    if (patch.kind !== undefined || patch.issuedOn !== undefined) next.expiresOn = defaultExpiry(next.kind, next.issuedOn) ?? "";
    return next;
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    start(async () => {
      const res = await addEndorsement({
        studentId: student.id, kind: d.kind, label: d.label || undefined, aircraft: d.aircraft || undefined,
        issuedOn: d.issuedOn, expiresOn: d.expiresOn, cfiId: d.cfiId || undefined, notes: d.notes || undefined,
      });
      if (!res.ok) { setError(res.message); setFieldErrors(res.fieldErrors ?? {}); return; }
      onDone();
    });
  }
  const err = (k: string) => fieldErrors[k]?.[0];

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-line bg-panel-2 p-3" aria-label={`Add endorsement for ${student.name}`}>
      <div>
        <label htmlFor={`k-${student.id}`} className={lbl}>Endorsement</label>
        <select id={`k-${student.id}`} value={d.kind} onChange={(e) => set({ kind: e.target.value as EndorsementKind })} className={field}>
          {ENDORSEMENT_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}{k.reg ? ` (${k.reg})` : ""}</option>)}
        </select>
      </div>
      {d.kind === "other" && (
        <div>
          <label htmlFor={`l-${student.id}`} className={lbl}>Name</label>
          <input id={`l-${student.id}`} value={d.label} maxLength={120} onChange={(e) => set({ label: e.target.value })} className={field} placeholder="e.g. Night flight training" />
          {err("label") && <p className="mt-1 text-sm text-red-300">{err("label")}</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`i-${student.id}`} className={lbl}>Signed on</label>
          <input id={`i-${student.id}`} type="date" required max={today} value={d.issuedOn} onChange={(e) => set({ issuedOn: e.target.value })} className={field} />
          {err("issuedOn") && <p className="mt-1 text-sm text-red-300">{err("issuedOn")}</p>}
        </div>
        <div>
          <label htmlFor={`x-${student.id}`} className={lbl}>Valid through</label>
          <input id={`x-${student.id}`} type="date" min={d.issuedOn} value={d.expiresOn} onChange={(e) => setD((c) => ({ ...c, expiresOn: e.target.value }))} className={field} />
          {err("expiresOn") && <p className="mt-1 text-sm text-red-300">{err("expiresOn")}</p>}
        </div>
      </div>
      <p className="-mt-1 text-xs text-ink-3">
        {info.validity ? `Filled in from ${info.reg}. Change it if the logbook says otherwise.` : "Leave blank if it doesn't expire."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`a-${student.id}`} className={lbl}>Make and model <span className="font-normal text-ink-3">(optional)</span></label>
          <input id={`a-${student.id}`} value={d.aircraft} maxLength={60} onChange={(e) => setD((c) => ({ ...c, aircraft: e.target.value }))} className={field} placeholder="e.g. Cessna 172" />
        </div>
        {canPickCfi && (
          <div>
            <label htmlFor={`c-${student.id}`} className={lbl}>Signed by</label>
            <select id={`c-${student.id}`} value={d.cfiId} onChange={(e) => setD((c) => ({ ...c, cfiId: e.target.value }))} className={field}>
              <option value="">Choose an instructor…</option>
              {cfis.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
      </div>
      <div>
        <label htmlFor={`n-${student.id}`} className={lbl}>Notes <span className="font-normal text-ink-3">(optional)</span></label>
        <input id={`n-${student.id}`} value={d.notes} maxLength={1000} onChange={(e) => setD((c) => ({ ...c, notes: e.target.value }))} className={field} placeholder="Limitations, e.g. winds under 10 kt" />
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-base font-bold text-canvas disabled:opacity-60">
          {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} Save
        </button>
        <button type="button" onClick={onCancel} className="min-h-[48px] rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink">Cancel</button>
      </div>
    </form>
  );
}

function EndorsementRow({ e, today, onRemove, pending }: { e: EndorsementRecord; today: string; onRemove: () => void; pending: boolean }) {
  const current = validOn(e, today);
  return (
    <li className={`flex items-start justify-between gap-3 py-2 ${current ? "" : "opacity-60"}`}>
      <div className="min-w-0">
        <p className="font-semibold text-ink">{endorsementTitle(e)}{e.aircraft ? <span className="font-normal text-ink-2"> · {e.aircraft}</span> : null}</p>
        <p className="text-xs text-ink-3">
          Signed {fmt(e.issuedOn)}{e.cfiName ? ` by ${e.cfiName}` : ""} · {e.expiresOn ? (current ? `valid through ${fmt(e.expiresOn)}` : `expired ${fmt(e.expiresOn)}`) : "no expiration"}
        </p>
        {e.notes && <p className="text-xs text-ink-2">{e.notes}</p>}
      </div>
      <button type="button" disabled={pending} onClick={onRemove} className="min-h-[40px] shrink-0 rounded-lg px-2 text-xs font-semibold text-ink-3 hover:bg-white/5 hover:text-ink">Remove</button>
    </li>
  );
}

function StudentCard({ s, data, canPickCfi }: { s: TrainingStudent; data: TrainingOverview; canPickCfi: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!s.check.block);
  const [adding, setAdding] = useState<Partial<Draft> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);
  const [editingPrior, setEditingPrior] = useState(false);
  const [pending, start] = useTransition();
  const active = s.endorsements.filter((e) => !e.revoked);
  const current = active.filter((e) => validOn(e, data.today));
  const past = active.filter((e) => !validOn(e, data.today));
  const lastSolo = active.find((e) => e.kind === "solo");
  const needsRenew = s.check.solo.state === "expired" || s.check.solo.state === "soon";

  function remove(e: EndorsementRecord) {
    if (!window.confirm(`Remove "${endorsementTitle(e)}" from ${s.name}'s record?`)) return;
    setError(null);
    start(async () => {
      const r = await revokeEndorsement({ id: e.id });
      if (!r.ok) setError(r.message); else router.refresh();
    });
  }

  return (
    <li className={`rounded-xl border p-3 ${s.check.block ? "border-red-500/50 bg-red-500/[0.06]" : "border-line bg-panel"}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-base font-bold text-ink">
            {s.check.block ? <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" aria-label="Not current for solo" /> : s.check.solo.state === "ok" ? <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Current for solo" /> : null}
            {s.name}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            <Pill item={s.check.solo} name="Solo" />
            <Pill item={s.check.medical} name="Medical" />
            {isStalled(s) && <span className="inline-flex items-center rounded-md border border-amber-400/50 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-200">{s.daysSinceFlown === null ? "No flights yet" : `No lesson in ${s.daysSinceFlown} days`} · nothing booked</span>}
            {s.guardian?.isMinor && <span className="inline-flex items-center rounded-md border border-line bg-panel-2 px-2 py-0.5 text-xs font-semibold text-ink-2">Under 18</span>}
            {s.progress && s.progress.certificates.length > 0 && <span className="inline-flex items-center rounded-md border border-line bg-panel-2 px-2 py-0.5 text-xs font-semibold text-ink-2">{s.progress.certificates.map(certLabel).join(" · ")}</span>}
            {s.progress && s.progress.goal !== "none" && (s.progress.totals.flights > 0 || s.progress.hasPrior) && <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-200">PPL {s.progress.progress.pct}% · {s.progress.totals.total.toFixed(1)} hr</span>}
            {s.lessons[0] && <span className="inline-flex items-center rounded-md border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-xs font-semibold text-sky-200">Last lesson {fmt(s.lessons[0].lessonDate)}</span>}
          </span>
        </span>
        <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-ink-3 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div className="mt-3 border-t border-line pt-2">
          {current.length === 0 && <p className="py-2 text-sm text-ink-3">No current endorsements on file.</p>}
          {current.length > 0 && <ul className="divide-y divide-line">{current.map((e) => <EndorsementRow key={e.id} e={e} today={data.today} pending={pending} onRemove={() => remove(e)} />)}</ul>}
          {past.length > 0 && (
            <>
              <button type="button" onClick={() => setShowOld((v) => !v)} className="mt-1 min-h-[40px] text-sm font-semibold text-ink-2 underline-offset-2 hover:underline">
                {showOld ? "Hide" : "Show"} {past.length} expired
              </button>
              {showOld && <ul className="divide-y divide-line">{past.map((e) => <EndorsementRow key={e.id} e={e} today={data.today} pending={pending} onRemove={() => remove(e)} />)}</ul>}
            </>
          )}
          <GuardianSection key={`${s.guardian?.email ?? ""}:${s.guardian?.linkVersion ?? 0}:${s.guardian?.linkSentAt ?? ""}`} studentId={s.id} studentName={s.name} guardian={s.guardian} />
          {s.progress && <PilotProfile key={`${s.progress.goal}:${s.progress.certificates.join(",")}`} studentId={s.id} goal={s.progress.goal} certificates={s.progress.certificates} />}
          {s.progress && (
            <details className="mt-2">
              <summary className="min-h-[40px] cursor-pointer py-2 text-sm font-semibold text-ink-2">{s.progress.goal === "none" ? `Flight log (${s.progress.totals.total.toFixed(1)} hr)` : `Private Pilot progress (${s.progress.progress.pct}%)`}</summary>
              <div className="rounded-xl border border-line bg-panel-2 p-3">
                <ProgressCard p={s.progress} compact csvHref={`/api/training/flight-log?student=${s.id}`} />
              </div>
              <div className="mt-2">
                {editingPrior
                  ? <PriorTimeForm studentId={s.id} studentName={s.name} initial={s.progress.prior} onDone={() => setEditingPrior(false)} />
                  : <button type="button" onClick={() => setEditingPrior(true)} className="min-h-[44px] text-sm font-semibold text-ink-2 underline-offset-2 hover:underline">{s.progress.hasPrior ? "Edit hours before FlightLine" : "Add hours from before FlightLine"}</button>}
              </div>
            </details>
          )}
          {s.lessons.length > 0 && (
            <details className="mt-2">
              <summary className="min-h-[40px] cursor-pointer py-2 text-sm font-semibold text-ink-2">Recent lessons ({s.lessons.length})</summary>
              <div className="space-y-2">{s.lessons.map((d) => <LessonNotes key={d.id} d={d} />)}</div>
            </details>
          )}
          {s.check.medical.state === "missing" && <p className="mt-2 text-xs text-ink-3">No medical date on file. Add it on the People page.</p>}
          {error && <p role="alert" className="mt-2 rounded-lg bg-red-500/10 p-3 text-sm font-medium text-red-300">{error}</p>}
          {adding ? (
            <AddForm student={s} today={data.today} cfis={data.cfis} canPickCfi={canPickCfi} initial={adding} onCancel={() => setAdding(null)} onDone={() => { setAdding(null); router.refresh(); }} />
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {needsRenew && (
                <button type="button" onClick={() => setAdding({ kind: "solo", aircraft: lastSolo?.aircraft ?? "", notes: lastSolo?.notes ?? "" })} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-canvas">
                  <RotateCw className="h-4 w-4" aria-hidden /> Renew solo
                </button>
              )}
              <button type="button" onClick={() => setAdding({})} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink hover:bg-white/5">
                <Plus className="h-4 w-4" aria-hidden /> Add endorsement
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function TrainingBoard({ data, viewerRole }: { data: TrainingOverview; viewerRole: "admin" | "dispatcher" | "cfi" }) {
  const [filter, setFilter] = useState<"attention" | "all" | "stalled">("all");
  const [q, setQ] = useState("");
  const attention = (s: TrainingStudent) => !!s.check.block || s.check.solo.state === "soon" || s.check.medical.state === "soon";
  const counts = useMemo(() => ({ blocked: data.students.filter((s) => s.check.block).length, soon: data.students.filter((s) => !s.check.block && attention(s)).length }), [data]);
  const stalledCount = data.students.filter(isStalled).length;
  const shown = data.students.filter((s) => (filter === "all" || (filter === "stalled" ? isStalled(s) : attention(s))) && (!q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-3">
      <div>
        <h1 className="text-xl font-bold text-ink">Training</h1>
        <p className="mt-1 text-sm text-ink-2">Endorsements, medicals and lesson notes for your students. FlightLine won&apos;t book a solo flight when either is expired on the day of the flight.</p>
      </div>

      {(counts.blocked > 0 || counts.soon > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {counts.blocked > 0 && <span className="rounded-lg border border-red-500/50 bg-red-500/10 px-3 py-2 font-semibold text-red-200">{counts.blocked} not current for solo</span>}
          {counts.soon > 0 && <span className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-2 font-semibold text-amber-200">{counts.soon} expiring within 14 days</span>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="group" aria-label="Filter">
          {(["all", "attention", "stalled"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[48px] rounded-lg border px-4 text-sm font-semibold ${filter === f ? "border-emerald-500 bg-emerald-500 text-canvas" : "border-line bg-panel text-ink"}`}>{f === "all" ? "All students" : f === "attention" ? "Needs attention" : `Stalled (${stalledCount})`}</button>
          ))}
        </div>
        <label htmlFor="tr-search" className="sr-only">Search students</label>
        <input id="tr-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-12 min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 text-base text-ink" />
      </div>

      {data.students.length === 0 && <p className="rounded-lg bg-panel-2 p-4 text-ink-2">No students yet. Add them on the People page.</p>}
      {data.students.length > 0 && shown.length === 0 && <p className="rounded-lg bg-panel-2 p-4 text-ink-2">{filter === "attention" ? "Nothing needs attention." : filter === "stalled" ? `Everyone has flown in the last ${STALLED_DAYS} days or has a lesson booked.` : "No students match."}</p>}
      <ul className="space-y-3">
        {shown.map((s) => <StudentCard key={s.id} s={s} data={data} canPickCfi={viewerRole !== "cfi"} />)}
      </ul>

      <p className="text-xs text-ink-3">
        FlightLine keeps a record of endorsements a CFI has signed in the student&apos;s logbook, so you can see what&apos;s expiring. The signed logbook endorsement is the official one. Suggested expirations follow 14 CFR Part 61; check them against the logbook.
      </p>
    </main>
  );
}
