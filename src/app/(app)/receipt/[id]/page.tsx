import { notFound } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { loadReceipt, studentIdForUser } from "@/lib/billing/load";
import { money } from "@/lib/billing/pricing";
import { fmtDateLong, fmtTime } from "@/lib/dispatch/time";
import PrintButton from "@/components/billing/PrintButton";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = { dual: "Dual flight", solo: "Solo flight", ground: "Ground instruction", sim: "Simulator" };
const ymd = (ms: number, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

/** One flight's receipt. Staff of the school, or the student it belongs to. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePageSession(`/receipt/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await loadReceipt(session.locationId, id);
  if (!r) notFound();
  if (session.appRole === "student" && (await studentIdForUser(session.locationId, session.userId)) !== r.studentId) notFound();

  return (
    <main className="mx-auto max-w-xl p-4 print:max-w-none print:p-0">
      <div className="rounded-2xl border border-line bg-panel p-6 print:border-0 print:bg-white print:text-black">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-3 print:text-gray-500">Receipt</p>
            <h1 className="text-xl font-bold">{r.schoolName}</h1>
          </div>
          <PrintButton />
        </div>
        <dl className="mt-4 grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt className="text-ink-3 print:text-gray-500">Student</dt><dd className="font-medium">{r.studentName}</dd>
          <dt className="text-ink-3 print:text-gray-500">Date</dt><dd>{fmtDateLong(ymd(r.startMs, r.timezone))}</dd>
          <dt className="text-ink-3 print:text-gray-500">Flight</dt><dd>{TYPE[r.flightType] ?? r.flightType} · <span className="font-mono">{fmtTime(r.startMs, r.timezone)}–{fmtTime(r.endMs, r.timezone)}</span></dd>
          {r.tail && (<><dt className="text-ink-3 print:text-gray-500">Aircraft</dt><dd className="font-mono">{r.tail}</dd></>)}
          {r.cfiName && (<><dt className="text-ink-3 print:text-gray-500">Instructor</dt><dd>{r.cfiName}</dd></>)}
          {r.hobbs && (<><dt className="text-ink-3 print:text-gray-500">Hobbs</dt><dd className="font-mono tabular-nums">{r.hobbs.start.toFixed(1)} → {r.hobbs.end.toFixed(1)} ({(r.hobbs.end - r.hobbs.start).toFixed(1)})</dd></>)}
          {r.tach && (<><dt className="text-ink-3 print:text-gray-500">Tach</dt><dd className="font-mono tabular-nums">{r.tach.start.toFixed(1)} → {r.tach.end.toFixed(1)} ({(r.tach.end - r.tach.start).toFixed(1)})</dd></>)}
        </dl>
        <table className="mt-5 w-full text-sm">
          <tbody>
            {r.lines.length === 0 && <tr><td className="py-2 text-ink-3">No charges for this flight.</td></tr>}
            {r.lines.map((l) => (
              <tr key={l.id} className={`border-t border-line print:border-gray-200 ${l.voided ? "text-ink-3 line-through print:text-gray-400" : ""}`}>
                <td className="py-1.5 pr-3">{l.description}</td>
                <td className="py-1.5 text-right font-mono tabular-nums">{money(l.amountCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line font-bold print:border-gray-400">
              <td className="py-2">Total</td>
              <td className="py-2 text-right font-mono tabular-nums">{money(r.totalCents)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-4 text-xs text-ink-3 print:text-gray-500">Receipt {r.reservationId.slice(0, 8).toUpperCase()} · charged to the student&apos;s account</p>
      </div>
    </main>
  );
}
