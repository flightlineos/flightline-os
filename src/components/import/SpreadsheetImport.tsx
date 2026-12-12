"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import type { ParsedImport } from "@/lib/import/table";

export type ImportResult = { line: number; status: "created" | "skipped" | "error"; message: string };

type Props<T> = {
  noun: { one: string; many: string }; // "person" / "people"
  intro: React.ReactNode;
  template: { name: string; csv: string };
  parse: (text: string) => ParsedImport<T>;
  columns: string[];
  controls?: React.ReactNode; // e.g. default role, send invites
  chunkSize: number;
  onImport: (rows: T[]) => Promise<ImportResult[]>;
  buttonLabel?: string;
};

/**
 * Upload a CSV or paste cells from Excel / Google Sheets → preview with every problem explained →
 * import the good rows in small batches with progress → per-row results. Nothing is saved before Import.
 */
export default function SpreadsheetImport<T>({ noun, intro, template, parse, columns, controls, chunkSize, onImport, buttonLabel }: Props<T>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => (text.trim() ? parse(text) : null), [text, parse]);
  const ready = parsed?.rows.filter((r) => r.value) ?? [];
  const problems = parsed?.rows.filter((r) => r.error) ?? [];
  const busy = progress !== null && results === null;

  function reset() { setText(""); setFileNote(null); setProgress(null); setResults(null); if (fileRef.current) fileRef.current.value = ""; }
  function close() { if (busy) return; if (results?.some((r) => r.status === "created")) router.refresh(); reset(); setOpen(false); }

  async function onFile(f: File | undefined) {
    if (!f) return;
    setResults(null);
    if (/\.(xlsx|xls|numbers)$/i.test(f.name)) {
      setFileNote("That's a spreadsheet file, not CSV. In Excel or Google Sheets use File → Save As / Download → CSV, or just copy the cells and paste them below.");
      return;
    }
    if (f.size > 2_000_000) { setFileNote("That file is too big. Split it into smaller files."); return; }
    setFileNote(`Loaded ${f.name}`);
    setText(await f.text());
  }

  async function runImport() {
    const values = ready.map((r) => r.value as T);
    setProgress({ done: 0, total: values.length });
    const out: ImportResult[] = [];
    for (let i = 0; i < values.length; i += chunkSize) {
      const chunk = values.slice(i, i + chunkSize);
      try {
        out.push(...(await onImport(chunk)));
      } catch {
        out.push(...ready.slice(i, i + chunkSize).map((r) => ({ line: r.line, status: "error" as const, message: "Connection problem. Not imported." })));
      }
      setProgress({ done: Math.min(i + chunkSize, values.length), total: values.length });
    }
    setResults(out);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-panel px-3 text-sm font-semibold text-ink-2 hover:border-emerald-500 hover:text-ink">
        <FileSpreadsheet className="h-4 w-4 text-emerald-400" aria-hidden /> {buttonLabel ?? "Import from spreadsheet"}
      </button>
    );
  }

  const created = results?.filter((r) => r.status === "created").length ?? 0;
  const notCreated = results?.filter((r) => r.status !== "created") ?? [];
  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(template.csv)}`;

  return (
    <section aria-label={`Import ${noun.many}`} className="rounded-2xl border border-emerald-500/30 bg-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink"><FileSpreadsheet className="h-5 w-5 text-emerald-400" aria-hidden /> Import {noun.many} from a spreadsheet</h2>
          <div className="mt-1 text-xs text-ink-3">{intro}</div>
        </div>
        <button type="button" onClick={close} disabled={busy} aria-label="Close import" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-3 hover:bg-white/5 hover:text-ink disabled:opacity-40"><X className="h-5 w-5" aria-hidden /></button>
      </div>

      {results ? (
        <div className="mt-4 space-y-3">
          <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-500/15 p-3 text-sm font-semibold text-emerald-200"><CheckCircle2 className="h-5 w-5" aria-hidden /> Added {created} {created === 1 ? noun.one : noun.many}{notCreated.length ? `. ${notCreated.length} not added (below).` : "."}</p>
          {notCreated.length > 0 && (
            <ul className="max-h-64 divide-y divide-line overflow-auto rounded-lg border border-line text-sm">
              {notCreated.map((r) => <li key={r.line} className="flex justify-between gap-3 px-3 py-2"><span className="text-ink-3">Row {r.line}</span><span className={r.status === "skipped" ? "text-amber-200" : "text-red-300"}>{r.message}</span></li>)}
            </ul>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={close} className="min-h-[44px] rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-canvas hover:bg-emerald-400">Done</button>
            <button type="button" onClick={reset} className="min-h-[44px] rounded-lg px-4 text-sm font-semibold text-ink-3 hover:text-ink">Import another file</button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-canvas hover:bg-emerald-400">
              <Upload className="h-4 w-4" aria-hidden /> Choose CSV file
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,.xlsx,.xls" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} disabled={busy} />
            </label>
            <a href={templateHref} download={template.name} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-2 hover:text-ink"><Download className="h-4 w-4" aria-hidden /> Download a template</a>
            {fileNote && <span className="text-xs text-ink-3">{fileNote}</span>}
          </div>
          <textarea value={text} onChange={(e) => { setText(e.target.value); setFileNote(null); }} disabled={busy} rows={4} spellCheck={false}
            placeholder="…or copy the cells (including the header row) from Excel or Google Sheets and paste them here."
            aria-label="Paste spreadsheet cells" className="w-full rounded-lg border border-line bg-canvas p-3 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-3 focus:border-emerald-500 focus:outline-none" />
          {controls}

          {parsed && (
            <>
              {parsed.missing.length > 0 ? (
                <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-500/15 p-3 text-sm text-red-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />The first row needs column names. Missing: {parsed.missing.join(", ")}. Download the template to see the layout.</p>
              ) : (
                <p className="text-sm text-ink-2"><strong className="text-emerald-300">{ready.length} ready</strong>{problems.length > 0 && <> · <strong className="text-amber-200">{problems.length} with problems</strong> (they&apos;ll be skipped; fix them in your file and import again)</>}{parsed.tooMany && <> · only the first 500 rows are read</>}</p>
              )}
              {parsed.rows.length > 0 && parsed.missing.length === 0 && (
                <div className="max-h-80 overflow-auto rounded-lg border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-panel-2 text-ink-3"><tr><th className="px-2 py-1.5 font-semibold">Row</th>{columns.map((c) => <th key={c} className="px-2 py-1.5 font-semibold">{c}</th>)}<th className="px-2 py-1.5 font-semibold">Status</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {parsed.rows.map((r) => (
                        <tr key={r.line} className={r.error ? "bg-amber-500/5" : ""}>
                          <td className="px-2 py-1.5 font-mono text-ink-3">{r.line}</td>
                          {columns.map((c) => <td key={c} className="max-w-[14rem] truncate px-2 py-1.5 text-ink">{r.cells[c] || <span className="text-ink-3">—</span>}</td>)}
                          <td className={`whitespace-nowrap px-2 py-1.5 ${r.error ? "text-amber-200" : "text-emerald-300"}`}>{r.error ?? "Ready"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {ready.length > 0 && parsed.missing.length === 0 && (
                <button type="button" onClick={runImport} disabled={busy} className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-bold text-canvas hover:bg-emerald-400 disabled:opacity-60">
                  {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Importing {progress!.done} of {progress!.total}…</> : `Import ${ready.length} ${ready.length === 1 ? noun.one : noun.many}`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
