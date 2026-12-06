"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Plus, ArrowUpRight, CreditCard } from "lucide-react";
import type { PlanTier, SaasOrganization, SubscriptionStatus } from "@/lib/saas/store";

export default function ClientsDashboard({ initialOrgs, activeLocationId, onCreateOrg, onUpdateOrg }: {
  initialOrgs: SaasOrganization[]; activeLocationId: string;
  onCreateOrg: (fd: FormData) => Promise<void>;
  onUpdateOrg: (id: string, p: { planTier?: PlanTier; subscriptionStatus?: SubscriptionStatus }) => Promise<void>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [homeIcao, setHomeIcao] = useState("KLSE");
  const [planTier, setPlanTier] = useState<PlanTier>("pro");
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus>("trialing");
  const [contactEmail, setContactEmail] = useState("");
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const mrr = initialOrgs.filter((o) => o.subscriptionStatus === "active" || o.subscriptionStatus === "trialing").reduce((s, o) => s + o.monthlyPriceCents / 100, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="liquid-glass rounded-2xl p-4"><p className="text-xs text-ink-3">Flight School Clients</p><p className="mt-1 font-mono text-2xl font-bold text-ink">{initialOrgs.length}</p></div>
        <div className="liquid-glass rounded-2xl p-4"><p className="text-xs text-ink-3">Pipeline / Active MRR</p><p className="mt-1 font-mono text-2xl font-bold text-emerald-400">${mrr.toLocaleString("en-US")}/mo</p></div>
        <div className="liquid-glass rounded-2xl p-4"><p className="text-xs text-ink-3">Active Tenant Key</p><p className="mt-1 truncate font-mono text-sm font-semibold text-emerald-300">{activeLocationId}</p></div>
      </div>

      <form onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        startTransition(async () => {
          const fd = new FormData();
          fd.set("name", name); fd.set("homeIcao", homeIcao); fd.set("planTier", planTier);
          fd.set("subscriptionStatus", subscriptionStatus); fd.set("contactEmail", contactEmail);
          await onCreateOrg(fd);
          setName(""); setContactEmail(""); router.refresh();
        });
      }} className="liquid-glass rounded-2xl p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Plus className="h-4 w-4 text-emerald-400" /> Add Flight School Client</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Flight school name" className="liquid-glass-pill h-11 rounded-xl px-3 text-sm text-ink lg:col-span-2" />
          <input value={homeIcao} onChange={(e) => setHomeIcao(e.target.value.toUpperCase())} maxLength={4} placeholder="ICAO" className="liquid-glass-pill h-11 rounded-xl px-3 font-mono text-sm uppercase text-ink" />
          <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="Owner email" className="liquid-glass-pill h-11 rounded-xl px-3 text-sm text-ink" />
          <select value={planTier} onChange={(e) => setPlanTier(e.target.value as PlanTier)} className="liquid-glass-pill h-11 rounded-xl px-3 text-sm text-ink">
            <option value="starter">Starter ($99/mo)</option><option value="pro">Pro ($199/mo)</option><option value="fleet">Fleet ($349/mo)</option>
          </select>
          <div className="flex gap-2">
            <select value={subscriptionStatus} onChange={(e) => setSubscriptionStatus(e.target.value as SubscriptionStatus)} className="liquid-glass-pill h-11 flex-1 rounded-xl px-2.5 text-sm text-ink">
              <option value="trialing">Trialing</option><option value="active">Active</option><option value="past_due">Past Due</option><option value="canceled">Canceled</option>
            </select>
            <button type="submit" disabled={pending} className="h-11 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-canvas">Create</button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {initialOrgs.map((org) => (
          <div key={org.id} className="liquid-glass flex flex-col justify-between gap-3 rounded-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-emerald-400" /><h3 className="text-base font-semibold text-ink">{org.name}</h3>
                  {org.tenantKey === activeLocationId && <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">ACTIVE</span>}
                </div>
                <p className="mt-1 font-mono text-xs text-ink-3">Home: {org.homeIcao} · Tenant: {org.tenantKey}</p>
              </div>
              <div className="text-right font-mono"><p className="text-sm font-bold text-ink">${(org.monthlyPriceCents / 100).toFixed(0)}/mo</p><p className="text-[11px] uppercase text-ink-3">{org.planTier}</p></div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-3.5 w-3.5 text-ink-3" />
                <select value={org.subscriptionStatus} onChange={(e) => startTransition(async () => { await onUpdateOrg(org.id, { subscriptionStatus: e.target.value as SubscriptionStatus }); router.refresh(); })} className="liquid-glass-pill h-9 rounded-xl px-2.5 text-xs text-ink">
                  <option value="trialing">Trialing</option><option value="active">Active</option><option value="past_due">Past Due</option><option value="canceled">Canceled</option>
                </select>
              </div>
              <button type="button" disabled={switchingId === org.id} onClick={async () => {
                setSwitchingId(org.id);
                const r = await fetch("/api/saas/switch-org", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantKey: org.tenantKey }) });
                setSwitchingId(null);
                if (r.ok) { router.push("/dispatch"); router.refresh(); }
              }} className="liquid-glass-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-emerald-300">
                {switchingId === org.id ? "Switching…" : "Open School Dispatch"} <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
