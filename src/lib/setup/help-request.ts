/** "We'll set it up for you": limits shared by the upload form (browser) and the route (server). */
export const HELP_MAX_FILES = 5;
export const HELP_MAX_TOTAL_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at ~4.5 MB
export const HELP_EXTENSIONS = ["csv", "tsv", "txt", "xlsx", "xls", "ods", "numbers", "pdf", "png", "jpg", "jpeg"];

export function helpFileProblem(files: { name: string; size: number }[]): string | null {
  if (files.length === 0) return "Attach at least one file.";
  if (files.length > HELP_MAX_FILES) return `Attach up to ${HELP_MAX_FILES} files.`;
  const bad = files.find((f) => !HELP_EXTENSIONS.includes((f.name.split(".").pop() ?? "").toLowerCase()));
  if (bad) return `${bad.name} isn't a file type we take. Send spreadsheets (CSV, Excel, Numbers), PDFs or photos.`;
  if (files.reduce((t, f) => t + f.size, 0) > HELP_MAX_TOTAL_BYTES) return "Those files are over 4 MB together. Email bigger files to support@flightlineos.com.";
  return null;
}

/** Keeps a file name safe to use as an email attachment name. */
export function safeFileName(name: string): string {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  const base = name.slice(0, name.length - ext.length - 1).replace(/[^\w .()-]/g, "").trim().slice(0, 80) || "file";
  return `${base}.${ext}`;
}
