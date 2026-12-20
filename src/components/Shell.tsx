import { useMemo } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Activity, ArrowUpRight, Boxes, Building2, ChevronDown, ClipboardList, Compass, HeartHandshake, LayoutDashboard, LogOut, MapPinned, Package, PackageCheck, PackagePlus, Shirt, ShieldCheck, Snowflake, Sparkles, Truck, Users, type LucideIcon } from "lucide-react";
import { useAuth, useToast } from "../App";
import type { DonationStatus, PickupStatus, Role } from "../types";

const navigation = [
  { label: "Overview", to: "/dashboard", icon: LayoutDashboard, roles: ["volunteer", "shelter", "admin"] },
  { label: "Donation inventory", to: "/inventory", icon: Boxes, roles: ["volunteer", "shelter", "admin"] },
  { label: "Shelter needs", to: "/shelters", icon: Building2, roles: ["volunteer", "shelter", "admin"] },
  { label: "My pickups", to: "/pickups", icon: ClipboardList, roles: ["volunteer", "shelter", "admin"] },
  { label: "Deliveries", to: "/deliveries", icon: Truck, roles: ["volunteer", "shelter", "admin"] },
  { label: "Administration", to: "/admin", icon: ShieldCheck, roles: ["admin"] },
] as const;

const headings: Record<string, { title: string; subtitle: string }> = {
  "/dashboard": { title: "Your warmth dashboard", subtitle: "A clear view of what’s moving and where help is needed." },
  "/inventory": { title: "Donation inventory", subtitle: "Find a bundle, see where it’s waiting, and help it reach a shelter." },
  "/shelters": { title: "Shelter needs", subtitle: "Match what’s available with the winter essentials still needed." },
  "/pickups": { title: "Pickup management", subtitle: "Your claimed bundles and the next best step for each." },
  "/deliveries": { title: "Delivery tracking", subtitle: "Follow each bundle from collection to a warmer night." },
  "/admin": { title: "Platform operations", subtitle: "Keep donation supply, volunteer activity and shelter demand in sync." },
};

export function AppShell() {
  const { user, signOut, demoMode } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const title = headings[pathname] ?? headings["/dashboard"]!;
  const initials = useMemo(() => (user?.name ?? "BR").split(/\s+/).map((n) => n[0]).slice(0, 2).join("").toUpperCase(), [user?.name]);
  const userRole = user?.role ?? "volunteer";
  const greetingName = user?.name?.split(" ")[0] ?? "friend";

  const exit = async () => { await signOut(); navigate("/", { replace: true }); };
  return <div className="app-shell">
    <aside className="sidebar">
      <NavLink to="/dashboard" className="brand-lockup"><img src="/blanket-mark.svg" alt="" /><span>BLANKET<span className="brand-light"> RUN</span></span></NavLink>
      <div className="workspace-chip"><span className="workspace-dot" /> Winter drive <ChevronDown size={14} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {navigation.filter((item) => (item.roles as readonly string[]).includes(userRole)).map(({ label, to, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
          <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{to === "/inventory" && <span className="nav-indicator" />}
        </NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-impact"><div className="impact-icon"><HeartHandshake size={17} /></div><div><strong>Every pickup matters</strong><span>One warm delivery at a time.</span></div><ArrowUpRight size={15} /></div>
        <button className="profile-row" onClick={exit} aria-label="Sign out">
          <span className="avatar avatar-forest">{initials}</span><span className="profile-text"><strong>{user?.name ?? "Volunteer"}</strong><small>{userRole === "admin" ? "Platform admin" : userRole === "shelter" ? "Shelter partner" : "Volunteer"}</small></span><LogOut size={15} className="logout-icon" />
        </button>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{title.title}</strong></div>
        <div className="topbar-right"><span className="season-chip"><span className="tiny-sun" /> Winter drive · Bengaluru</span><button className="icon-button" title="Activity"><Activity size={17} /></button><button className="top-user" aria-label="Your profile"><span className="avatar avatar-cream">{initials}</span><ChevronDown size={14} /></button></div>
      </header>
      <div className="page-content">
        <div className="page-heading-row"><div><p className="eyebrow">{demoMode && <><span className="demo-pill"><span /> DEMO DATA</span> · </>}GOOD {new Date().getHours() < 12 ? "MORNING" : new Date().getHours() < 18 ? "AFTERNOON" : "EVENING"}, {greetingName.toUpperCase()}</p><h1>{title.title}</h1><p className="page-subtitle">{title.subtitle}</p></div><div className="heading-actions"><button className="button button-secondary" onClick={() => navigate("/shelters")}><Compass size={16} /> See shelter needs</button><button className="button button-primary" onClick={() => navigate(userRole === "admin" ? "/admin" : "/inventory")}><MapPinned size={16} /> {userRole === "admin" ? "Manage donations" : "Find a pickup"}</button></div></div>
        <Outlet />
        <footer className="app-footer"><span><img src="/blanket-mark.svg" alt="" /> Blanket Run · Neighbourhood warmth, coordinated.</span><span className="demo-footnote">{demoMode ? "Bengaluru sample locations · Demo data only" : "Community winter drive"}</span></footer>
      </div>
      <div className="mobile-nav">
        {navigation.filter((item) => (item.roles as readonly string[]).includes(userRole)).slice(0, 5).map(({ to, icon: Icon, label }) => <NavLink key={to} to={to} className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}><Icon size={19} /><span>{label === "Donation inventory" ? "Inventory" : label === "Shelter needs" ? "Shelters" : label === "My pickups" ? "Pickups" : label === "Administration" ? "Admin" : label === "Overview" ? "Home" : label}</span></NavLink>)}
      </div>
    </main>
  </div>;
}

export function PageHeading({ kicker, title, subtitle, action }: { kicker?: string; title: string; subtitle?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{kicker && <p className="eyebrow">{kicker}</p>}<h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>;
}

export function MetricCard({ icon: Icon, label, value, note, accent = "green", trend }: { icon: LucideIcon; label: string; value: string | number; note: string; accent?: "green" | "orange" | "sage" | "blue"; trend?: string }) {
  return <article className={`metric-card metric-${accent}`}><div className="metric-top"><span className="metric-icon"><Icon size={18} /></span>{trend && <span className="metric-trend">{trend}</span>}</div><div className="metric-value">{value}</div><div className="metric-label">{label}</div><div className="metric-note">{note}</div></article>;
}

export function StatusPill({ status }: { status: DonationStatus | PickupStatus | string }) {
  const labels: Record<string, string> = { available: "Available", reserved: "Reserved", claimed: "Claimed", picked_up: "Picked up", in_transit: "In transit", delivered: "Delivered", cancelled: "Cancelled" };
  return <span className={`status-pill status-${status}`}>{labels[status] ?? status}</span>;
}

export function ItemGlyph({ item }: { item: string }) {
  const Icon = item === "blankets" ? Snowflake : item === "jackets" ? Shirt : item === "sweaters" ? Package : item === "shawls" ? Sparkles : PackagePlus;
  return <span className={`item-glyph item-${item.replaceAll(" ", "-")}`}><Icon size={17} strokeWidth={1.8} aria-hidden="true" /></span>;
}

export function LoadingState({ label = "Loading your workspace…" }: { label?: string }) { return <div className="loading-state"><span className="spinner" /><span>{label}</span></div>; }
export function EmptyState({ icon: Icon = PackageCheck, title, description, action }: { icon?: LucideIcon; title: string; description: string; action?: React.ReactNode }) { return <div className="empty-state"><span className="empty-icon"><Icon size={22} aria-hidden="true" /></span><h3>{title}</h3><p>{description}</p>{action}</div>; }
