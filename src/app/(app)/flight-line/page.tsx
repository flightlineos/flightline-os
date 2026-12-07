import { redirect } from "next/navigation";

/** Flight line was merged into Dispatch ("Ready to check in"); keep old bookmarks working. */
export default function FlightLinePage() {
  redirect("/dispatch");
}
