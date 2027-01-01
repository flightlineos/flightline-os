"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AtSign, CheckCircle2, FileText, IdCard, KeyRound, Pencil, Phone, Search, ShieldCheck, Trash2, Upload, UserPlus, X } from "lucide-react";
import type { AppRole } from "@/lib/session";
import type { UserProfileRecord } from "@/lib/saas/store";
import { formatPhone, MEDICAL_CLASSES, type MedicalDetails } from "@/lib/people/contact";
import SpreadsheetImport, { type ImportResult } from "@/components/import/SpreadsheetImport";
import { PEOPLE_TEMPLATE, parsePeople, type ImportRole, type PersonImportRow } from "@/lib/import/table";

const ROLES: { value: AppRole; label: string; hint: string }[] = [
  { value: "student", label: "Student", hint: "Flight training" },
  { value: "cfi", label: "CFI", hint: "Flight instructor" },
  { value: "dispatcher", label: "Dispatcher", hint: "Front desk & ops" },
  { value: "admin", label: "Admin", hint: "School admin" },
];

export type TeamActionResult = { ok: true } | { ok: false; error: string };


async function uploadDoc(file: File, kind: "medical" | "license") {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("kind", kind);
  const res = await fetch("/api/people/documents", { method: "POST", body: fd });
  return res.json() as Promise<{ ok: boolean; path?: string; name?: string; message?: string }>;
}

export default function TeamManager({
  organizationId,
  initialMembers,
  onAddMember,
  onToggleStatus,
  onRemoveMember,
  onResetPassword,
  onUpdateMember,
  canAddAdmin = false,
  onImportPeople,
}: {
  organizationId: string;
  initialMembers: UserProfileRecord[];
  onAddMember: (input: Omit<UserProfileRecord, "id" | "status"> & { temporaryPassword: string }) => Promise<TeamActionResult>;
  onToggleStatus: (id: string) => Promise<TeamActionResult>;
  onRemoveMember: (id: string) => Promise<TeamActionResult>;
  onResetPassword: (id: string, temporaryPassword: string) => Promise<TeamActionResult>;
  onUpdateMember: (id: string, input: { fullName: string; email: string; phone: string; medical?: MedicalDetails }) => Promise<TeamActionResult>;
  canAddAdmin?: boolean;
  onImportPeople: (rows: PersonImportRow[], sendInvites: boolean) => Promise<ImportResult[]>;
}) {
  const [importRole, setImportRole] = useState<ImportRole>("student");
  const [sendInvites, setSendInvites] = useState(true);
  const parseImport = useCallback((t: string) => parsePeople(t, importRole), [importRole]);
  const [cardMsg, setCardMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [editing, setEditing] = useState<{ id: string; fullName: string; email: string; phone: string; medical?: MedicalDetails } | null>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [role, setRole] = useState<AppRole>("student");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [phoneE164, setPhoneE164] = useState("");
  const [certificateNumber, setCertificateNumber] = useState("");
  const [medicalClass, setMedicalClass] = useState("1st Class");
  const [medicalExpiresAt, setMedicalExpiresAt] = useState("");
  const [medicalFile, setMedicalFile] = useState<File | null>(null);
  const [driverLicenseExpiresAt, setDriverLicenseExpiresAt] = useState("");
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | AppRole>("all");

  const isPilot = role === "student" || role === "cfi";
  const [query, setQuery] = useState("");
  const shown = searchMembers(filter === "all" ? initialMembers : initialMembers.filter((m) => m.role === filter), query);

  return (
    <div className="space-y-4">
      <SpreadsheetImport<PersonImportRow>
        noun={{ one: "person", many: "people" }}
        buttonLabel="Import people from a spreadsheet"
        intro={<>Columns: <strong>Name</strong> (or First name + Last name), <strong>Email</strong>, and optionally Phone and Role (student, instructor or dispatcher). Admins can&apos;t be imported; add them below. Usernames are made from names.</>}
        template={{ name: "flightline-people.csv", csv: PEOPLE_TEMPLATE }}
        parse={parseImport}
        columns={["Name", "Email", "Phone", "Role"]}
        chunkSize={20}
        onImport={(rows) => onImportPeople(rows, sendInvites)}
        controls={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-2">
            <label className="flex items-center gap-2">Rows without a role are
              <select value={importRole} onChange={(e) => setImportRole(e.target.value as ImportRole)} className="h-9 rounded-lg border border-line bg-panel-2 px-2 text-sm text-ink">
                <option value="student">students</option><option value="cfi">instructors</option><option value="dispatcher">dispatchers</option>
              </select>
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={sendInvites} onChange={(e) => setSendInvites(e.target.checked)} className="h-4 w-4 accent-emerald-500" /> Email each person a link to set their password</label>
          </div>
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!fullName.trim() || !email.trim() || !username.trim() || !temporaryPassword) return;
          setErr(null);
          setNotice(null);
          start(async () => {
            let medicalDocUrl: string | undefined;
            let medicalDocName: string | undefined;
            let driverLicenseDocUrl: string | undefined;
            let driverLicenseDocName: string | undefined;

            if (medicalFile) {
              const u = await uploadDoc(medicalFile, "medical");
              if (!u.ok) return setErr(u.message || "Medical upload failed");
              medicalDocUrl = u.path;
              medicalDocName = u.name;
            }
            if (licenseFile) {
              const u = await uploadDoc(licenseFile, "license");
              if (!u.ok) return setErr(u.message || "License upload failed");
              driverLicenseDocUrl = u.path;
              driverLicenseDocName = u.name;
            }

            const result = await onAddMember({
              organizationId,
              fullName,
              email,
              username,
              temporaryPassword,
              phoneE164,
              role,
              smsEnabled: true,
              calendarInvitesEnabled: true,
              certificateNumber: isPilot ? certificateNumber : "",
              medicalClass: isPilot ? medicalClass : undefined,
              medicalExpiresAt: isPilot ? medicalExpiresAt : "",
              medicalDocUrl,
              medicalDocName,
              driverLicenseExpiresAt: isPilot ? driverLicenseExpiresAt : undefined,
              driverLicenseDocUrl,
              driverLicenseDocName,
            });
            if (!result.ok) return setErr(result.error);

            setNotice(`Added ${fullName.trim()}. Give them username "${username.trim().toLowerCase()}" and the temporary password; they'll choose their own at first sign-in.`);
            setFullName("");
            setUsername("");
            setTemporaryPassword("");
            setEmail("");
            setPhoneE164("");
            setCertificateNumber("");
            setMedicalExpiresAt("");
            setMedicalFile(null);
            setDriverLicenseExpiresAt("");
            setLicenseFile(null);
            router.refresh();
          });
        }}
        className="liquid-glass space-y-4 rounded-2xl p-4"
      >
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <UserPlus className="h-4 w-4 text-emerald-400" /> Add Person
        </h2>

        <div role="radiogroup" aria-label="Role" className={`grid grid-cols-2 gap-2 ${canAddAdmin ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          {ROLES.filter((r) => canAddAdmin || r.value !== "admin").map((r) => (
            <button
              key={r.value}
              type="button"
              role="radio"
              aria-checked={role === r.value}
              onClick={() => setRole(r.value)}
              className={
                role === r.value
                  ? "flex min-h-[48px] flex-col items-start justify-center rounded-xl border border-emerald-500 bg-emerald-500/15 px-3 py-2 text-left text-ink transition"
                  : "flex min-h-[48px] flex-col items-start justify-center rounded-xl border border-line bg-panel-2/70 px-3 py-2 text-left text-ink-2 transition hover:text-ink"
              }
            >
              <span className="text-sm font-bold">{r.label}</span>
              <span className="text-[11px] text-ink-3">{r.hint}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className="liquid-glass-pill h-11 rounded-xl px-3 text-sm text-ink" />
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="liquid-glass-pill h-11 rounded-xl px-3 text-sm text-ink" />
          <input type="tel" value={phoneE164} onChange={(e) => setPhoneE164(e.target.value)} placeholder="Phone (608) 555-0199" className="liquid-glass-pill h-11 rounded-xl px-3 font-mono text-sm text-ink" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username (e.g. arivera)" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}" title="3-32 characters: letters, numbers, dots, dashes or underscores" className="liquid-glass-pill h-11 rounded-xl px-3 font-mono text-sm text-ink" />
          <input required value={temporaryPassword} onChange={(e) => setTemporaryPassword(e.target.value)} placeholder="Temporary password (8+ characters)" autoComplete="new-password" minLength={8} className="liquid-glass-pill h-11 rounded-xl px-3 font-mono text-sm text-ink" />
        </div>

        {isPilot && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-panel-2/50 p-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-2">Certificate #</label>
              <input value={certificateNumber} onChange={(e) => setCertificateNumber(e.target.value)} placeholder={role === "cfi" ? "CFI-492810" : "Optional pre-solo"} className="liquid-glass-pill h-11 w-full rounded-xl px-3 font-mono text-sm text-ink" />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-2">Medical Certificate</label>
              <div className="flex gap-2">
                <select value={medicalClass} onChange={(e) => setMedicalClass(e.target.value)} className="liquid-glass-pill h-11 rounded-xl px-2 text-xs font-semibold text-ink">
                  {MEDICAL_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="date" value={medicalExpiresAt} onChange={(e) => setMedicalExpiresAt(e.target.value)} className="liquid-glass-pill h-11 flex-1 rounded-xl px-2 font-mono text-xs text-ink" />
              </div>
              <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-canvas/60 px-3 py-1.5 text-xs text-ink-2 hover:border-emerald-500">
                <span className="flex items-center gap-1.5 truncate"><Upload className="h-3.5 w-3.5 text-emerald-400" /> {medicalFile ? medicalFile.name : "Upload Medical"}</span>
                {medicalFile && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setMedicalFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-2">Driver&apos;s License</label>
              <input type="date" value={driverLicenseExpiresAt} onChange={(e) => setDriverLicenseExpiresAt(e.target.value)} className="liquid-glass-pill h-11 w-full rounded-xl px-3 font-mono text-xs text-ink" />
              <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-canvas/60 px-3 py-1.5 text-xs text-ink-2 hover:border-emerald-500">
                <span className="flex items-center gap-1.5 truncate"><IdCard className="h-3.5 w-3.5 text-emerald-400" /> {licenseFile ? licenseFile.name : "Upload Driver's License"}</span>
                {licenseFile && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setLicenseFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>
          </div>
        )}

        {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-xs font-medium text-red-300">{err}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200">{notice}</p>}

        <div className="flex justify-end">
          <button type="submit" disabled={pending} className="h-11 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-canvas disabled:opacity-50">
            {pending ? "Saving..." : "Add Person"}
          </button>
        </div>
      </form>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
          placeholder="Search by name, email, username or phone"
          aria-label="Search people"
          autoComplete="off"
          className="h-10 w-full rounded-xl border border-line bg-panel pl-9 pr-9 text-sm text-ink placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-3 hover:text-ink">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <div className="-mt-1 flex flex-wrap gap-2">
        {(["all", "student", "cfi", "dispatcher", "admin"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={filter === f ? "rounded-xl border border-emerald-500 bg-emerald-500 px-3 py-1.5 text-xs font-semibold capitalize text-canvas" : "rounded-xl border border-line bg-panel px-3 py-1.5 text-xs font-semibold capitalize text-ink-2"}>
            {f === "all" ? `All (${initialMembers.length})` : f === "cfi" ? "CFIs" : `${f}s`}
          </button>
        ))}
      </div>

      {shown.length === 0 && query.trim() && (
        <p className="rounded-2xl border border-line bg-panel p-4 text-sm text-ink-2">
          No one matches &ldquo;{query.trim()}&rdquo;{filter !== "all" ? " in this group" : ""}.{" "}
          {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className="font-semibold text-emerald-400 hover:text-emerald-300">Search everyone</button>}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((m) => (
          <div key={m.id} className="liquid-glass flex flex-col justify-between gap-3 rounded-2xl p-4">
            {editing?.id === m.id ? (
              <form
                aria-label={`Edit ${m.fullName}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = editing;
                  setCardMsg(null);
                  start(async () => {
                    const r = await onUpdateMember(m.id, { fullName: v.fullName, email: v.email, phone: v.phone, medical: v.medical });
                    if (!r.ok) return setCardMsg({ id: m.id, text: r.error, ok: false });
                    setEditing(null);
                    setCardMsg({ id: m.id, text: "Saved.", ok: true });
                    router.refresh();
                  });
                }}
                className="space-y-2"
              >
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">Name
                  <input value={editing.fullName} onChange={(e) => setEditing({ ...editing, fullName: e.target.value })} required maxLength={120} className="mt-1 h-10 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm normal-case tracking-normal text-ink focus:border-emerald-500 focus:outline-none" />
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">Email
                  <input type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} required className="mt-1 h-10 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm normal-case tracking-normal text-ink focus:border-emerald-500 focus:outline-none" />
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">Phone
                  <input type="tel" value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} placeholder="(608) 555-1234" className="mt-1 h-10 w-full rounded-lg border border-line bg-panel-2 px-3 font-mono text-sm normal-case tracking-normal text-ink focus:border-emerald-500 focus:outline-none" />
                </label>
                {editing.medical && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">Medical
                      <select value={editing.medical.medicalClass} onChange={(e) => setEditing({ ...editing, medical: { ...editing.medical!, medicalClass: e.target.value as MedicalDetails["medicalClass"] } })} className="mt-1 h-10 w-full rounded-lg border border-line bg-panel-2 px-3 text-sm normal-case tracking-normal text-ink focus:border-emerald-500 focus:outline-none">
                        <option value="">Not set</option>
                        {MEDICAL_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-3">Medical expires
                      <input type="date" value={editing.medical.medicalExpiresAt} onChange={(e) => setEditing({ ...editing, medical: { ...editing.medical!, medicalExpiresAt: e.target.value } })} className="mt-1 h-10 w-full rounded-lg border border-line bg-panel-2 px-2 font-mono text-sm normal-case tracking-normal text-ink focus:border-emerald-500 focus:outline-none" />
                    </label>
                  </div>
                )}
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={pending} className="h-10 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas hover:bg-emerald-400 disabled:opacity-60">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="h-10 rounded-lg px-3 text-sm font-semibold text-ink-3 hover:text-ink">Cancel</button>
                </div>
              </form>
            ) : (
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-ink">{m.fullName}</h3>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] uppercase text-emerald-300">{m.role}</span>
              </div>
              {m.username && <p className="mt-1 flex items-center gap-1 font-mono text-xs text-ink"><AtSign className="h-3 w-3 text-emerald-400" />{m.username}</p>}
              <p className="mt-1 text-xs text-ink-2">{m.email}</p>
              {m.phoneE164 && <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-ink-3"><Phone className="h-3 w-3 text-emerald-400" /> {formatPhone(m.phoneE164)}</p>}
              <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] text-ink-3">
                {m.certificateNumber && <span>Cert: {m.certificateNumber}</span>}
                {(m.medicalClass || m.medicalExpiresAt) && <span>Med: {[m.medicalClass, m.medicalExpiresAt].filter(Boolean).join(" · ")}</span>}
                {m.driverLicenseExpiresAt && <span>DL: {m.driverLicenseExpiresAt}</span>}
              </div>
              {(m.medicalDocUrl || m.driverLicenseDocUrl) && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {m.medicalDocUrl && <a href={m.medicalDocUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-200"><ShieldCheck className="h-3.5 w-3.5" /> Medical on file</a>}
                  {m.driverLicenseDocUrl && <a href={m.driverLicenseDocUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-200"><FileText className="h-3.5 w-3.5" /> Driver&apos;s license</a>}
                </div>
              )}
            </div>
            )}
            {cardMsg?.id === m.id && <p role={cardMsg.ok ? "status" : "alert"} className={`rounded-lg px-3 py-2 text-xs font-medium ${cardMsg.ok ? "bg-emerald-500/15 text-emerald-200" : "bg-red-500/15 text-red-300"}`}>{cardMsg.text}</p>}
            <div className="flex items-center justify-between border-t border-white/10 pt-3">
              <button type="button" onClick={() => start(async () => { setCardMsg(null); const r = await onToggleStatus(m.id); if (!r.ok) setCardMsg({ id: m.id, text: r.error, ok: false }); router.refresh(); })} className={m.status === "active" ? "rounded-xl bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-300" : "rounded-xl bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-amber-300"}>{m.status === "active" ? "Active" : "Suspended"}</button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Edit details"
                  aria-label={`Edit ${m.fullName}`}
                  onClick={() => { setCardMsg(null); setEditing({ id: m.id, fullName: m.fullName, email: m.email, phone: formatPhone(m.phoneE164),
                    medical: m.role === "student" || m.role === "cfi" ? { medicalClass: MEDICAL_CLASSES.find((c) => c === m.medicalClass) ?? "", medicalExpiresAt: m.medicalExpiresAt } : undefined }); }}
                  className="rounded-xl p-1.5 text-ink-3 hover:bg-white/10 hover:text-ink"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Reset password"
                  aria-label={`Reset password for ${m.fullName}`}
                  onClick={() => {
                    const pw = window.prompt(`New temporary password for ${m.fullName} (8+ characters). They'll be asked to change it at next sign-in.`);
                    if (!pw) return;
                    setCardMsg(null);
                    start(async () => {
                      const r = await onResetPassword(m.id, pw);
                      if (!r.ok) return setCardMsg({ id: m.id, text: r.error, ok: false });
                      setCardMsg({ id: m.id, text: "Password reset. Share the new temporary password with them.", ok: true });
                    });
                  }}
                  className="rounded-xl p-1.5 text-ink-3 hover:bg-white/10 hover:text-ink"
                >
                  <KeyRound className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${m.fullName}`}
                  onClick={() => {
                    if (!window.confirm(`Remove ${m.fullName}? They will no longer be able to sign in.`)) return;
                    setCardMsg(null); start(async () => { const r = await onRemoveMember(m.id); if (!r.ok) setCardMsg({ id: m.id, text: r.error, ok: false }); router.refresh(); });
                  }}
                  className="rounded-xl p-1.5 text-ink-3 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Case-insensitive match on name, email or username; phone matches on digits, so "(608) 555" finds +16085551234. */
function searchMembers(members: UserProfileRecord[], query: string): UserProfileRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return members;
  const words = q.split(/\s+/);
  const digits = q.replace(/\D/g, "");
  return members.filter((m) => {
    const text = `${m.fullName} ${m.email} ${m.username ?? ""}`.toLowerCase();
    if (words.every((w) => text.includes(w))) return true;
    return digits.length >= 3 && m.phoneE164.replace(/\D/g, "").includes(digits);
  });
}
