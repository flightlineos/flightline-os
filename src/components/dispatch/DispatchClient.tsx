"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plane, Plus } from "lucide-react";
import { TONE_STYLES, type Tone } from "@/lib/dispatch/grid";
import type { DispatchData, ReservationLite } from "@/lib/dispatch/types";
import AutoRefresh from "./AutoRefresh";
import DispatchGrid, { type GridHeightMode, type SlotPick } from "./DispatchGrid";
import ReservationModal, { type ModalState } from "./ReservationModal";
import ReadyToCheckIn from "./ReadyToCheckIn";
import MyDay from "./MyDay";
import ReservationSheet from "./ReservationSheet";
import UpcomingFlightsStrip from "./UpcomingFlightsStrip";

const LEGEND: { tone: Tone; text: string }[] = [
  { tone: "booked", text: "Booked" }, { tone: "hold", text: "Weather hold" }, { tone: "done", text: "Checked in" },
];

const VIEW_KEY = "flightline:cfi-view";

/**
 * viewerPersonId: the signed-in instructor's own dispatch row. Instructors on phones get "My day"
 * (their flights in order) by default, with the full board one tap away; desktops always show the board.
 */
export default function DispatchClient({ data, viewerPersonId = null }: { data: DispatchData; viewerPersonId?: string | null }) {
  const canMyDay = data.viewerRole === "cfi" && !!viewerPersonId;
  const [view, setView] = useState<"mine" | "board">("mine");
  useEffect(() => {
    try { if (window.localStorage.getItem(VIEW_KEY) === "board") setView("board"); } catch {}
  }, []);
  const changeView = useCallback((v: "mine" | "board") => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
  }, []);
  const mine = canMyDay && view === "mine";
  /** Board-only parts: hidden on phones while My day is showing. */
  const boardOnly = mine ? "hidden md:block" : "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkInId, setCheckInId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  // ?checkin=<id> (from the guided demo) opens that flight's check-in right away.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("checkin");
    const r = id ? data.reservations.find((x) => x.id === id) : undefined;
    if (r?.status === "booked") { setSelectedId(r.id); setCheckInId(r.id); }
    else if (r) setSelectedId(r.id); // already checked in: the sheet offers lesson notes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [gridHeight, setGridHeight] = useState<GridHeightMode>("split");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("flightline:dispatch-grid-height");
      if (saved === "compact" || saved === "split" || saved === "full") setGridHeight(saved);
    } catch {}
  }, []);

  const changeGridHeight = useCallback((mode: GridHeightMode) => {
    setGridHeight(mode);
    try { window.localStorage.setItem("flightline:dispatch-grid-height", mode); } catch {}
  }, []);

  // Always show the freshest copy of the selected reservation after a server refresh.
  const selected: ReservationLite | null = useMemo(() => data.reservations.find((r) => r.id === selectedId) ?? null, [data.reservations, selectedId]);

  const closeModal = useCallback(() => setModal(null), []);
  const selectFlight = useCallback((id: string | null) => { setCheckInId(null); setSelectedId(id); }, []);
  const onSlot = useCallback((s: SlotPick) => { setSelectedId(null); setModal({ mode: "new", prefill: s }); }, []);

  return (
    <div id="schedule" className="scroll-mt-16 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { setSelectedId(null); setModal({ mode: "new" }); }} className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-emerald-500 px-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_20px_-4px_rgba(16,185,129,0.45)] transition hover:brightness-110 text-base font-semibold text-canvas">
          <Plus className="h-5 w-5" aria-hidden /> New reservation
        </button>
        <AutoRefresh />
        {canMyDay && (
          <div className="inline-flex rounded-xl border border-line bg-panel p-0.5 text-sm md:hidden" role="group" aria-label="View">
            {([["mine", "My day"], ["board", "Full board"]] as const).map(([v, label]) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => changeView(v)} className={`min-h-[40px] rounded-lg px-3 font-semibold transition ${view === v ? "bg-emerald-500 text-canvas" : "text-ink-2 hover:text-ink"}`}>{label}</button>
            ))}
          </div>
        )}
        <div className={`${mine ? "hidden md:inline-flex" : "inline-flex"} rounded-xl border border-line bg-panel p-0.5 text-xs`} role="group" aria-label="Calendar height">
          {([["compact", "Compact"], ["split", "Split"], ["full", "Full"]] as const).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => changeGridHeight(mode)}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${gridHeight === mode ? "bg-emerald-500 text-canvas" : "text-ink-2 hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <ul className={`${mine ? "hidden md:flex" : "flex"} ml-auto flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2`} aria-label="Legend">
          {LEGEND.map((l) => (
            <li key={l.tone} className="flex items-center gap-1.5"><span className={`inline-block h-3 w-3 rounded border-2 ${TONE_STYLES[l.tone].block}`} aria-hidden />{l.text}</li>
          ))}
        </ul>
      </div>

      {/* Admins get the setup checklist instead. */}
      {data.aircraft.length === 0 && data.viewerRole === "dispatcher" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="flex items-center gap-2 text-sm text-ink-2"><Plane className="h-5 w-5 text-emerald-400" aria-hidden /> Your fleet is empty. Add your aircraft so they show up as columns on this board.</p>
          <Link href="/maintenance" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-canvas hover:bg-emerald-400"><Plus className="h-4 w-4" aria-hidden /> Add aircraft</Link>
        </div>
      )}

      {mine && (
        <div className="md:hidden">
          <MyDay data={data} personId={viewerPersonId!} onOpen={(id) => { setModal(null); selectFlight(id); }} onCheckIn={(id) => { setModal(null); setCheckInId(id); setSelectedId(id); }} />
        </div>
      )}

      <div key={mine ? "board-behind-my-day" : "board"} className={`space-y-3 ${boardOnly}`}>
        <ReadyToCheckIn data={data} onCheckIn={(id) => { setModal(null); setCheckInId(id); setSelectedId(id); }} />

        <DispatchGrid data={data} selectedId={selectedId} gridHeight={gridHeight} onSelect={selectFlight} onSlot={onSlot} />

        <UpcomingFlightsStrip data={data} selectedId={selectedId} onSelect={selectFlight} />
      </div>

      {selected && !modal && (
        <ReservationSheet key={`${selected.id}:${checkInId === selected.id}`} data={data} reservation={selected} startCheckIn={checkInId === selected.id} onClose={() => { setSelectedId(null); setCheckInId(null); }} onEdit={(r) => setModal({ mode: "edit", reservation: r })} />
      )}
      {modal && <ReservationModal key={modal.mode === "edit" ? modal.reservation.id : `new:${modal.prefill?.id ?? ""}:${modal.prefill?.startMs ?? ""}`} data={data} state={modal} onClose={closeModal} />}
    </div>
  );
}
