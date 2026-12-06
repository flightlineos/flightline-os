import type { AppRole } from "@/lib/session";
import AppNavLinks from "./AppNavLinks";

const OWNER_LINKS = [
  { href: "/admin/clients", label: "Clients" },
  { href: "/team", label: "People" },
];

const SCHOOL_ADMIN_LINKS = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/flight-line", label: "Flight line" },
  { href: "/squawks", label: "Squawks" },
  { href: "/maintenance", label: "Maintenance" },
  { href: "/team", label: "People" },
];

const CFI_LINKS = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/flight-line", label: "Flight line" },
  { href: "/squawks", label: "Squawks" },
  { href: "/maintenance", label: "Maintenance" },
];

const STUDENT_LINKS = [
  { href: "/", label: "Home" },
  { href: "/squawks", label: "Squawks" },
];

export default function AppNav({ role, isOwner = false }: { role: AppRole; isOwner?: boolean }) {
  if (isOwner) {
    return <AppNavLinks links={OWNER_LINKS} roleLabel="owner" />;
  }
  if (role === "student") {
    return <AppNavLinks links={STUDENT_LINKS} roleLabel={role} />;
  }
  if (role === "cfi") {
    return <AppNavLinks links={CFI_LINKS} roleLabel={role} />;
  }
  return <AppNavLinks links={SCHOOL_ADMIN_LINKS} roleLabel={role} />;
}
