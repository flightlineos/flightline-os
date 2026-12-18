"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isFounder } from "@/lib/founder/session";
import { createServiceClient } from "@/lib/supabase/service";

const Hide = z.object({ kind: z.enum(["school", "email"]), value: z.string().trim().min(1).max(320) });

async function only() {
  if (!(await isFounder())) throw new Error("Forbidden");
}

/** Leave a school (by tenant key) or a person (by email) out of the dashboard's numbers, or bring it back. */
export async function setHidden(kind: "school" | "email", value: string, hidden: boolean): Promise<void> {
  await only();
  const v = Hide.parse({ kind, value: kind === "email" ? value.toLowerCase() : value });
  const svc = createServiceClient();
  const { error } = hidden
    ? await svc.from("hq_hidden").upsert({ kind: v.kind, value: v.value }, { onConflict: "kind,value", ignoreDuplicates: true })
    : await svc.from("hq_hidden").delete().eq("kind", v.kind).eq("value", v.value);
  if (error) throw new Error(error.message);
  revalidatePath("/hq");
}

export async function setFeedbackStatus(id: string, status: "new" | "read"): Promise<void> {
  await only();
  const v = z.object({ id: z.string().uuid(), status: z.enum(["new", "read"]) }).parse({ id, status });
  const { error } = await createServiceClient().from("feedback").update({ status: v.status }).eq("id", v.id);
  if (error) throw new Error(error.message);
  revalidatePath("/hq");
}
