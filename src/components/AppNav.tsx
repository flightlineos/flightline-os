import type { AppRole } from "@/lib/session";
import AppNavLinks from "./AppNavLinks";
import AppSidebar from "./AppSidebar";

const OWNER_LINKS = [
  { href: "/admin/clients", label: "Clients" },
  { href: "/team", label: "People" },
];

const MANAGER_LINKS = [
  { href: "/dispatch", label: "Dispatch" },
  { href: "/maintenance", label: "Fleet" },
  { href: "/team", label: "People" },
  { href: "/training", label: "Training" },
  { href: "/billing", label: "Billing" },
  { href: "/squawks", label: "Squawks" },
];

// Revenue is on the dashboard, so only admins get it.
const SCHOOL_ADMIN_LINKS = [{ href: "/dashboard", label: "Dashboard" }, ...MANAGER_LINKS];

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

export default function AppNav({ role, isOwner = false, name, startMini = false }: { role: AppRole; isOwner?: boolean; name?: string; startMini?: boolean }) {
  if (isOwner) {
    return <AppNavLinks links={OWNER_LINKS} roleLabel="owner" name={name} />;
  }
  if (role === "student") {
    return <AppNavLinks links={STUDENT_LINKS} roleLabel={role} name={name} />;
  }
  if (role === "cfi") {
    return <AppNavLinks links={CFI_LINKS} roleLabel={role} name={name} />;
  }
  if (role === "admin") {
    return (
      <>
        <AppSidebar links={SCHOOL_ADMIN_LINKS} roleLabel={role} name={name || "Account"} startMini={startMini} />
        <div className="relative z-40 md:hidden"><AppNavLinks links={SCHOOL_ADMIN_LINKS} roleLabel={role} name={name} /></div>
      </>
    );
  }
  return <AppNavLinks links={MANAGER_LINKS} roleLabel={role} name={name} />;
}
