import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Post-login landing for students; the student portal itself renders at "/".
export default async function StudentPage() {
  const session = await requirePageSession("/student");
  redirect(session.appRole === "student" ? "/" : "/dispatch");
}
