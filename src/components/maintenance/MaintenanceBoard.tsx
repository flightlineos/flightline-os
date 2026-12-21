"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, Loader2, Plane, RotateCcw, Save, Wrench } from "lucide-react";
import { updateAircraftMaintenance } from "@/lib/maintenance/actions";
import { importAircraft } from "@/lib/fleet/actions";
import SpreadsheetImport from "@/components/import/SpreadsheetImport";
import { AIRCRAFT_TEMPLATE, parseAircraft, type AircraftImportRow } from "@/lib/import/table";
import type { MaintenanceAircraft, MaintenanceData } from "@/lib/maintenance/load";
import AddAircraftForm from "./AddAircraftForm";
import RemoveAircraft, { type Removed } from "./RemoveAircraft";

const field = "h-11 w-full rounded-lg border border-line bg-panel-2 px-3 font-mono text-sm tabular-nums text-ink focus:border-emerald-500 focus:outline-none disabled:opacity-60";
const lbl = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3";

function CountdownPill({ label, valueText, warn, overdue }: { label: string; valueText: string; warn: boolean; overdue: boolean }) {
  const tone = overdue ? "border-red-500/40 bg-red-500/15 text-red-300" : warn ? "border-amber-500/40 bg-amber-500/15 text-amber-200" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  return (
    <div className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${tone}`}>
      <span className="font-semibold">{label}</span>
      <span className="font-mono font-bold tabular-nums">{valueText}</span>
    </div>
  );
}

function AircraftCard({ ac, canEdit, onRemoved }: { ac: MaintenanceAircraft; canEdit: boolean; onRemoved: (r: Removed) => void }) {
  const router = useRouter();
  const [makeModel, setMakeModel] = useState(ac.makeModel ?? "");
  const [status, setStatus] = useState<MaintenanceAircraft["status"]>(ac.status);
  const [groundedReason, setGroundedReason] = useState(ac.groundedReason ?? "");
  const [isForHire, setIsForHire] = useState(ac.isForHire);
  const [currentHobbs, setCurrentHobbs] = useState(ac.currentHobbs.toFixed(1));
  const [currentTach, setCurrentTach] = useState(ac.currentTach.toFixed(1));
  const [next100, setNext100] = useState(ac.next100hrTach !== null ? ac.next100hrTach.toFixed(1) : "");
  const [annualDue, setAnnualDue] = useState(ac.annualDueDate ?? "");
  const [eltDue, setEltDue] = useState(ac.eltDueDate ?? "");
  const [xpdrDue, setXpdrDue] = useState(ac.transponderDueDate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const parsedTach = Number(currentTach);
  const parsedNext100 = next100.trim() === "" ? null : Number(next100);
  const liveHoursTo100 = isForHire && Number.isFinite(parsedTach) && parsedNext100 !== null && Number.isFinite(parsedNext100) ? Math.round((parsedNext100 - parsedTach) * 10) / 10 : null;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setSavedMsg(null);
    const hobbsNum = Number(currentHobbs); const tachNum = Number(currentTach);
    const next100Num = next100.trim() === "" ? null : Number(next100);
    if (!Number.isFinite(hobbsNum) || !Number.isFinite(tachNum)) { setError("Hobbs and Tach must be valid numbers."); return; }
    if (next100Num !== null && !Number.isFinite(next100Num)) { setError("Next 100-hr Tach must be a valid number or blank."); return; }
    start(async () => {
      const res = await updateAircraftMaintenance({
        aircraftId: ac.id, makeModel: makeModel.trim() || null, status, groundedReason: groundedReason.trim() || null, isForHire,
        currentHobbs: hobbsNum, currentTach: tachNum, next100hrTach: next100Num,
        annualDueDate: annualDue.trim() || null, eltDueDate: eltDue.trim() || null, transponderDueDate: xpdrDue.trim() || null,
      });
      if (!res.ok) { setError(res.message); return; }
      setStatus(res.status as MaintenanceAircraft["status"]);
      setGroundedReason(res.groundedReason ?? "");
      setSavedMsg("Saved");
      router.refresh();
    });
  }

  const statusBadge = status === "available" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : status === "maintenance" ? "border-amber-500/40 bg-amber-500/15 text-amber-200" : "border-red-500/40 bg-red-500/15 text-red-300";

  return (
    <form onSubmit={handleSave} className="rounded-xl border border-line bg-panel p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <div className="flex items-center gap-2.5">
            <Plane className="h-5 w-5 text-emerald-400" aria-hidden />
            <h2 className="font-mono text-lg font-bold tracking-wide text-ink">{ac.tail}</h2>
            <span className={`rounded-md border px-2 py-0.5 font-mono text-xs font-bold uppercase ${statusBadge}`}>{status}</span>
          </div>
          {canEdit ? (
            <input aria-label={`${ac.tail} make / model`} type="text" maxLength={80} disabled={pending} placeholder="Add make / model (e.g. Cessna 172S)" value={makeModel} onChange={(e) => { setMakeModel(e.target.value); setSavedMsg(null); }} className="mt-1 h-8 w-64 max-w-full rounded-md border border-line bg-panel-2 px-2 text-xs text-ink-2 placeholder:text-ink-3 hover:border-line focus:border-emerald-500 focus:bg-panel-2 focus:outline-none" />
          ) : (
            <p className="mt-0.5 text-xs text-ink-3">{ac.makeModel ?? "Aircraft"}</p>
          )}
        </div>
        <Link href="/squawks" className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${ac.openSquawksCount > 0 ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25" : "border-line bg-panel-2 text-ink-2 hover:text-ink"}`}>
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
          {ac.openSquawksCount} Open {ac.openSquawksCount === 1 ? "Squawk" : "Squawks"}
        </Link>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <CountdownPill label="100-Hr Inspection" valueText={!isForHire ? "Not required" : liveHoursTo100 === null ? "Not set" : liveHoursTo100 <= 0 ? `${Math.abs(liveHoursTo100).toFixed(1)}h overdue` : `${liveHoursTo100.toFixed(1)}h left`} warn={liveHoursTo100 !== null && liveHoursTo100 > 0 && liveHoursTo100 <= 10} overdue={liveHoursTo100 !== null && liveHoursTo100 <= 0} />
        <CountdownPill label="Annual" valueText={ac.daysToAnnual === null ? "Not set" : ac.daysToAnnual < 0 ? `${Math.abs(ac.daysToAnnual)}d overdue` : `${ac.daysToAnnual}d left`} warn={ac.daysToAnnual !== null && ac.daysToAnnual >= 0 && ac.daysToAnnual <= 30} overdue={ac.daysToAnnual !== null && ac.daysToAnnual < 0} />
        <CountdownPill label="ELT" valueText={ac.daysToElt === null ? "Not set" : ac.daysToElt < 0 ? `${Math.abs(ac.daysToElt)}d overdue` : `${ac.daysToElt}d left`} warn={ac.daysToElt !== null && ac.daysToElt >= 0 && ac.daysToElt <= 30} overdue={ac.daysToElt !== null && ac.daysToElt < 0} />
        <CountdownPill label="Transponder" valueText={ac.daysToTransponder === null ? "Not set" : ac.daysToTransponder < 0 ? `${Math.abs(ac.daysToTransponder)}d overdue` : `${ac.daysToTransponder}d left`} warn={ac.daysToTransponder !== null && ac.daysToTransponder >= 0 && ac.daysToTransponder <= 30} overdue={ac.daysToTransponder !== null && ac.daysToTransponder < 0} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor={`status-${ac.id}`} className={lbl}>Airworthiness Status</label>
          <select id={`status-${ac.id}`} disabled={!canEdit || pending} value={status} onChange={(e) => { setStatus(e.target.value as MaintenanceAircraft["status"]); setSavedMsg(null); }} className="h-11 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm font-semibold text-ink focus:border-emerald-500 focus:outline-none disabled:opacity-60">
            <option value="available">Available</option>
            <option value="maintenance">In Maintenance</option>
            <option value="grounded">Grounded</option>
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor={`reason-${ac.id}`} className={lbl}>Grounded / Maintenance Note</label>
          <input id={`reason-${ac.id}`} type="text" disabled={!canEdit || pending || status === "available"} placeholder={status === "available" ? "Cleared for flight" : "e.g. 100-hr inspection in progress"} value={status === "available" ? "" : groundedReason} onChange={(e) => { setGroundedReason(e.target.value); setSavedMsg(null); }} className="h-11 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm text-ink placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none disabled:opacity-50" />
        </div>
        <div className="flex items-end">
          <label className="flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-panel-2 px-3 text-sm font-medium text-ink">
            <input type="checkbox" disabled={!canEdit || pending} checked={isForHire} onChange={(e) => { setIsForHire(e.target.checked); setSavedMsg(null); }} className="h-4 w-4 accent-emerald-500" />
            100-Hr Required (For Hire)
          </label>
        </div>
        <div>
          <label htmlFor={`hobbs-${ac.id}`} className={lbl}>Current Hobbs</label>
          <input id={`hobbs-${ac.id}`} type="number" step="0.1" disabled={!canEdit || pending} value={currentHobbs} onChange={(e) => { setCurrentHobbs(e.target.value); setSavedMsg(null); }} className={field} />
        </div>
        <div>
          <label htmlFor={`tach-${ac.id}`} className={lbl}>Current Tach</label>
          <input id={`tach-${ac.id}`} type="number" step="0.1" disabled={!canEdit || pending} value={currentTach} onChange={(e) => { setCurrentTach(e.target.value); setSavedMsg(null); }} className={field} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`next100-${ac.id}`} className={lbl}>Next 100-Hr Tach Due</label>
          <div className="flex gap-2">
            <input id={`next100-${ac.id}`} type="number" step="0.1" disabled={!canEdit || pending || !isForHire} placeholder={isForHire ? "e.g. 1250.0" : "N/A"} value={next100} onChange={(e) => { setNext100(e.target.value); setSavedMsg(null); }} className={field} />
            {canEdit && isForHire && (
              <button type="button" disabled={pending} onClick={() => { const b = Number.isFinite(parsedTach) ? parsedTach : ac.currentTach; setNext100((b + 100).toFixed(1)); setSavedMsg(null); }} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-panel-2 px-3 text-xs font-semibold text-ink hover:border-emerald-500 hover:text-emerald-400 disabled:opacity-50">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />+100.0h
              </button>
            )}
          </div>
        </div>
        <div>
          <label htmlFor={`annual-${ac.id}`} className={lbl}>Annual Due Date</label>
          <input id={`annual-${ac.id}`} type="date" disabled={!canEdit || pending} value={annualDue} onChange={(e) => { setAnnualDue(e.target.value); setSavedMsg(null); }} className={field} />
        </div>
        <div>
          <label htmlFor={`elt-${ac.id}`} className={lbl}>ELT Due Date</label>
          <input id={`elt-${ac.id}`} type="date" disabled={!canEdit || pending} value={eltDue} onChange={(e) => { setEltDue(e.target.value); setSavedMsg(null); }} className={field} />
        </div>
        <div>
          <label htmlFor={`xpdr-${ac.id}`} className={lbl}>Transponder Due Date</label>
          <input id={`xpdr-${ac.id}`} type="date" disabled={!canEdit || pending} value={xpdrDue} onChange={(e) => { setXpdrDue(e.target.value); setSavedMsg(null); }} className={field} />
        </div>
        {canEdit && (
          <div className="flex items-end justify-end">
            <button type="submit" disabled={pending} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-canvas transition hover:brightness-110 disabled:opacity-60">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save {ac.tail}
            </button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300">{error}</p>}
      {savedMsg && !error && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" aria-hidden />{savedMsg} — dispatch and student availability updated.</p>}
      {canEdit && <RemoveAircraft aircraftId={ac.id} tail={ac.tail} onRemoved={onRemoved} />}
    </form>
  );
}

export default function MaintenanceBoard({ data }: { data: MaintenanceData }) {
  const [removed, setRemoved] = useState<Removed | null>(null);
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
      {removed && (
        <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {removed.tail} was removed from your fleet.
          {removed.canSwitchDown && <> You&apos;re down to 4 airplanes or fewer, so you can <Link href="/billing" className="font-semibold underline">switch to FlightLine at $99/mo</Link> on the Billing page.</>}
        </p>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink"><Wrench className="h-5 w-5 text-emerald-400" aria-hidden />Fleet &amp; Maintenance</h1>
          <p className="text-sm text-ink-3">Add your aircraft, then track 100-hour, annual, ELT and transponder deadlines and airworthiness.</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <Clock className="h-4 w-4" aria-hidden />
          <span>School date: <strong className="font-mono text-ink">{data.today}</strong></span>
        </div>
      </header>
      {data.canEdit && <AddAircraftForm startOpen={data.aircraft.length === 0} />}
      {data.canEdit && (
        <SpreadsheetImport<AircraftImportRow>
          noun={{ one: "aircraft", many: "aircraft" }}
          buttonLabel="Import aircraft from a spreadsheet"
          intro={<>Columns: <strong>Tail</strong>, and optionally Make / model, Hobbs, Tach and hourly Rate. Tails already in your fleet are skipped. Inspection dates can be added on each card afterwards.</>}
          template={{ name: "flightline-aircraft.csv", csv: AIRCRAFT_TEMPLATE }}
          parse={parseAircraft}
          columns={["Tail", "Make / model", "Hobbs", "Tach", "Rate"]}
          chunkSize={50}
          onImport={importAircraft}
        />
      )}
      {!data.canEdit && <p className="rounded-lg border border-line bg-panel px-4 py-3 text-xs text-ink-2">Read-only view: only admins and dispatchers can modify aircraft maintenance deadlines or return grounded aircraft to service.</p>}
      {data.aircraft.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-panel p-6 text-center text-sm text-ink-2">{data.canEdit ? "No aircraft yet. Add your first one above and it will appear on the Dispatch board." : "No aircraft yet. An admin or dispatcher can add them here."}</div>
      ) : (
        <div className="space-y-4">{data.aircraft.map((ac) => <AircraftCard key={ac.id} ac={ac} canEdit={data.canEdit} onRemoved={setRemoved} />)}</div>
      )}
    </main>
  );
}
