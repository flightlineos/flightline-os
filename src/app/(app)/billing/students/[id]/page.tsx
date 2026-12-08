import { notFound, redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";
import { homeFor } from "@/lib/auth/landing";
import { loadStudentAccount } from "@/lib/billing/load";
import StudentAccountClient from "@/components/billing/StudentAccountClient";

export const dynamic = "force-dynamic";

export default async function StudentAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePageSession(`/billing/students/${id}`);
  if (session.appRole !== "admin" && session.appRole !== "dispatcher") redirect(homeFor(session.appRole));
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const account = await loadStudentAccount(session.locationId, id);
  if (!account) notFound();
  return <StudentAccountClient account={account} />;
}
