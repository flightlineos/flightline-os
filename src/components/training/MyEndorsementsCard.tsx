import { ShieldAlert, ShieldCheck } from "lucide-react";
import { endorsementTitle } from "@/lib/training/endorsements";
import type { MyTraining } from "@/lib/training/load";

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Student home: what they're endorsed for, and a heads-up before the solo endorsement or medical runs out. */
export default function MyEndorsementsCard({ t }: { t: MyTraining }) {
  const { solo, medical } = t.check;
  if (t.current.length === 0 && solo.state === "missing" && medical.state !== "expired" && medical.state !== "soon") return null;
  const alerts: string[] = [];
  if (solo.state === "expired") alerts.push("Your solo endorsement has expired. Ask your instructor to renew it before you book a solo flight.");
  else if (solo.state === "soon") alerts.push(`Your solo endorsement expires ${fmt(solo.expiresOn!)}. Ask your instructor to renew it.`);
  if (medical.state === "expired") alerts.push("Your medical has expired. You can't fly solo until the school has your new one.");
  else if (medical.state === "soon") alerts.push(`Your medical expires ${fmt(medical.expiresOn!)}.`);
  const bad = solo.state === "expired" || medical.state === "expired";

  return (
    <section aria-labelledby="my-endorsements" className="rounded-2xl border border-line bg-panel p-4">
      <h2 id="my-endorsements" className="flex items-center gap-2 text-base font-bold text-ink">
        {bad ? <ShieldAlert className="h-5 w-5 text-red-400" aria-hidden /> : <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden />}
        My endorsements
      </h2>
      {alerts.map((a) => (
        <p key={a} role={bad ? "alert" : "status"} className={`mt-2 rounded-lg p-3 text-sm font-medium ${bad ? "bg-red-500/10 text-red-200" : "bg-amber-400/10 text-amber-100"}`}>{a}</p>
      ))}
      {t.current.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {t.current.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="font-semibold text-ink">{endorsementTitle(e)}{e.aircraft ? <span className="font-normal text-ink-2"> · {e.aircraft}</span> : null}</span>
              <span className="shrink-0 text-xs text-ink-3">{e.expiresOn ? `through ${fmt(e.expiresOn)}` : `since ${fmt(e.issuedOn)}`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-3">No current endorsements on file.</p>
      )}
    </section>
  );
}
