import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { requirePageSession } from "@/lib/session";
import { safeNext } from "@/lib/auth/landing";
import PasswordForm from "@/components/account/PasswordForm";

export const dynamic = "force-dynamic";

/** First sign-in with a temporary password. Everyday password changes live on the Profile page. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ first?: string; next?: string; error?: string }> }) {
  await requirePageSession("/account/password");
  const { first, next, error } = await searchParams;
  if (first !== "1") redirect("/account#password");
  return (
    <main className="mx-auto max-w-sm space-y-5 p-6">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink"><KeyRound className="h-5 w-5 text-emerald-400" aria-hidden /> Set your password</h1>
        <p className="text-sm text-ink-2">You signed in with a temporary password from your school. Choose your own to continue.</p>
      </div>
      <PasswordForm first next={safeNext(next)} error={error} />
    </main>
  );
}
