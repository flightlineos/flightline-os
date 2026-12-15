import type { AppRole } from "@/lib/session";
import AppNavLinks from "./AppNavLinks";

const OWNER_LINKS = [
  { href: "/admin/clients", label: "Clients" },
  { href: "/team", label: "People" },
];

const SCHOOL_ADMIN_LINKS = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/maintenance", label: "Fleet" },
  { href: "/team", label: "People" },
  { href: "/training", label: "Training" },
  { href: "/billing", label: "Billing" },
  { href: "/squawks", label: "Squawks" },
];

const CFI_LINKS = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/training", label: "Training" },
  { href: "/maintenance", label: "Fleet" },
  { href: "/squawks", label: "Squawks" },
];

const STUDENT_LINKS = [
  { href: "/", label: "Home" },
  { href: "/squawks", label: "Squawks" },
];

export default function AppNav({ role, isOwner = false, name }: { role: AppRole; isOwner?: boolean; name?: string }) {
  if (isOwner) {
    return <AppNavLinks links={OWNER_LINKS} roleLabel="owner" name={name} />;
  }
  if (role === "student") {
    return <AppNavLinks links={STUDENT_LINKS} roleLabel={role} name={name} />;
  }
  if (role === "cfi") {
    return <AppNavLinks links={CFI_LINKS} roleLabel={role} name={name} />;
  }
  return <AppNavLinks links={SCHOOL_ADMIN_LINKS} roleLabel={role} name={name} />;
}
