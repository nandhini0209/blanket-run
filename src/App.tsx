import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Eye, EyeOff, HeartHandshake, LockKeyhole, Mail, ShieldCheck, Snowflake, UserRound, Users } from "lucide-react";
import { api } from "./api";
import type { Role, User } from "./types";
import { AppShell, LoadingState } from "./components/Shell";
const Landing = lazy(() => import("./pages/Landing"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Shelters = lazy(() => import("./pages/Shelters"));
const Pickups = lazy(() => import("./pages/Pickups"));
const Deliveries = lazy(() => import("./pages/Deliveries"));
const Admin = lazy(() => import("./pages/Admin"));

export type Notice = { message: string; tone?: "success" | "error" };
type AuthContextValue = { user: User | null; ready: boolean; demoMode: boolean; signIn: (email: string, password: string) => Promise<User>; signUp: (body: { name: string; email: string; password: string; role: "volunteer" | "shelter"; phone?: string; shelterName?: string; address?: string; latitude?: number; longitude?: number }) => Promise<User>; signOut: () => Promise<void>; refresh: () => Promise<void>; notify: (notice: string | Notice) => void };
const AuthContext = createContext<AuthContextValue | null>(null);
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error("useAuth must be used inside App"); return value; }
const ToastContext = createContext<(notice: string | Notice) => void>(() => undefined);
export function useToast() { return useContext(ToastContext); }

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [toast, setToast] = useState<Notice | null>(null);
  const refresh = async () => { try { const result = await api.me(); setUser(result.user); } catch { setUser(null); } finally { setReady(true); } };
  useEffect(() => { void refresh(); void api.config().then((result) => setDemoMode(result.demoMode)).catch(() => undefined); }, []);
  const notify = (notice: string | Notice) => { setToast(typeof notice === "string" ? { message: notice } : notice); window.setTimeout(() => setToast(null), 3900); };
  const value = useMemo<AuthContextValue>(() => ({
    user, ready, demoMode,
    signIn: async (email, password) => { await api.signIn(email, password); const result = await api.me(); setUser(result.user); return result.user; },
    signUp: async (body) => { await api.register(body); const result = await api.me(); setUser(result.user); return result.user; },
    signOut: async () => { try { await api.signOut(); } finally { setUser(null); } },
    refresh, notify,
  }), [user, ready, demoMode]);
  return <AuthContext.Provider value={value}><ToastContext.Provider value={notify}>{children}{toast && <div role="status" className={`toast toast-${toast.tone ?? "success"}`}><span className="toast-mark">{toast.tone === "error" ? "!" : "✓"}</span>{toast.message}</div>}</ToastContext.Provider></AuthContext.Provider>;
}

function ProtectedRoutes() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="full-loading"><LoadingState /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
function homeForRole(role: Role): string { return role === "admin" ? "/admin" : role === "shelter" ? "/shelters" : "/dashboard"; }
function AdminOnly() { const { user } = useAuth(); return user?.role === "admin" ? <Admin /> : <Navigate to={homeForRole(user?.role ?? "volunteer")} replace />; }

function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const { signIn, signUp, demoMode, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState<"volunteer" | "shelter">("volunteer");
  const [showPassword, setShowPassword] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "", shelterName: "", address: "", latitude: "", longitude: "" });
  const isSignup = mode === "signup";
  const destination = (location.state as { from?: string } | null)?.from;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setWorking(true);
    try {
      const signedInUser = isSignup ? await signUp({ ...form, role, latitude: form.latitude ? Number(form.latitude) : undefined, longitude: form.longitude ? Number(form.longitude) : undefined }) : await signIn(form.email, form.password);
      navigate(destination ?? homeForRole(signedInUser.role), { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong. Please try again."); }
    finally { setWorking(false); }
  };
  const demoLogin = async (demoRole: Role) => {
    const email = `${demoRole}@blanketrun.demo`;
    const workspace = demoRole === "admin" ? "/admin" : demoRole === "shelter" ? "/shelters" : "/dashboard";
    setForm((old) => ({ ...old, email, password: "WarmthDemo26!" }));
    setError(""); setWorking(true);
    try { await signIn(email, "WarmthDemo26!"); navigate(workspace, { replace: true }); }
    catch (e) { setError(e instanceof Error ? e.message : "Demo sign-in is unavailable."); }
    finally { setWorking(false); }
  };
  return <div className="auth-page">
    <div className="auth-left"><Link to="/" className="auth-back"><ArrowLeft size={15}/> Back to Blanket Run</Link><div className="auth-brand"><img src="/blanket-mark.svg" alt=""/><span>BLANKET<span> RUN</span></span></div><div className="auth-story"><span className="auth-season"><Snowflake size={13}/> A LITTLE WARMTH GOES A LONG WAY</span><h1>{isSignup ? <>Be part of<br/>the <em>warmth.</em></> : <>Good to have<br/>you <em>back.</em></>}</h1><p>{isSignup ? "Join the people helping winter essentials find their way to nearby shelters." : "The next right pickup is just around the corner."}</p><div className="auth-assurance"><div className="assurance-mark"><HeartHandshake size={18}/></div><div><strong>Neighbourhood care, connected.</strong><span>Every account helps keep one winter drive moving.</span></div></div></div><div className="auth-bottom"><span>LOCAL PEOPLE. WARMER NIGHTS.</span><span>© 2026 Blanket Run</span></div></div>
    <div className="auth-right"><div className="auth-card-wrap"><div className="auth-card-header"><span className="auth-card-icon"><LockKeyhole size={17}/></span><span className="secure-label"><ShieldCheck size={13}/> SECURE ACCOUNT</span></div><p className="section-kicker">{isSignup ? "JOIN THE WINTER DRIVE" : "YOUR COMMUNITY WORKSPACE"}</p><h2>{isSignup ? "Create your account" : "Sign in to continue"}</h2><p className="auth-card-subtitle">{isSignup ? "A few details, and you’re in." : "Enter the details linked to your Blanket Run account."}</p>
      <form onSubmit={submit} className="form-stack">
        {isSignup && <><label className="field-label">I’m joining as</label><div className="role-select"><button type="button" className={role === "volunteer" ? "selected" : ""} onClick={() => setRole("volunteer")}><span className="role-select-icon"><Users size={16}/></span><span><strong>Volunteer</strong><small>Help move donations</small></span><span className="radio-dot"/></button><button type="button" className={role === "shelter" ? "selected" : ""} onClick={() => setRole("shelter")}><span className="role-select-icon"><HeartHandshake size={16}/></span><span><strong>Shelter / NGO</strong><small>Share your winter needs</small></span><span className="radio-dot"/></button></div>
          <label className="field-label" htmlFor="name">{role === "shelter" ? "Your name" : "Full name"}</label><div className="input-wrap"><UserRound size={16}/><input id="name" autoComplete="name" required minLength={2} maxLength={100} placeholder="e.g. Nandini Rao" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}/></div>
          {role === "shelter" && <><label className="field-label" htmlFor="shelterName">Shelter / NGO name</label><div className="input-wrap"><HeartHandshake size={16}/><input id="shelterName" required placeholder="Organisation name" value={form.shelterName} onChange={(e) => setForm({ ...form, shelterName: e.target.value })}/></div><label className="field-label" htmlFor="address">Shelter address</label><div className="input-wrap"><Mail size={16}/><input id="address" required placeholder="Street, neighbourhood, city" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}/></div><div className="form-two"><div><label className="field-label" htmlFor="latitude">Latitude</label><input id="latitude" className="admin-input" required type="number" step="any" min="-90" max="90" placeholder="12.9716" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })}/></div><div><label className="field-label" htmlFor="longitude">Longitude</label><input id="longitude" className="admin-input" required type="number" step="any" min="-180" max="180" placeholder="77.5946" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })}/></div></div><p className="password-rule">Use coordinates from a trusted map source. Blanket Run does not guess shelter locations.</p></>}
          <label className="field-label" htmlFor="phone">Phone number <span className="optional-label">Optional</span></label><div className="input-wrap"><span className="input-text-icon">+91</span><input id="phone" autoComplete="tel" placeholder="90000 00000" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}/></div></>}
        <label className="field-label" htmlFor="email">Email address</label><div className="input-wrap"><Mail size={16}/><input id="email" type="email" autoComplete="email" required maxLength={255} placeholder="you@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}/></div>
        <label className="field-label" htmlFor="password">Password {isSignup && <span className="optional-label">10+ characters</span>}</label><div className="input-wrap"><LockKeyhole size={16}/><input id="password" type={showPassword ? "text" : "password"} autoComplete={isSignup ? "new-password" : "current-password"} required minLength={isSignup ? 10 : undefined} maxLength={128} placeholder={isSignup ? "Create a strong password" : "Enter your password"} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}/><button className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
        {isSignup && <p className="password-rule">Use an uppercase and lowercase letter, a number and a symbol.</p>}
        {error && <div role="alert" className="form-error">{error}</div>}
        <button className="button button-primary auth-submit" type="submit" disabled={working}>{working ? "One moment…" : isSignup ? "Create my account" : "Sign in"}<ArrowRight size={16}/></button>
      </form>
      <div className="auth-switch">{isSignup ? "Already part of the drive?" : "New to Blanket Run?"} <Link to={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Create an account"}</Link></div>
      {demoMode && !isSignup && <div className="demo-access"><div className="demo-access-title"><span><span className="demo-indicator"/> DEMO ACCESS</span><small>sample accounts · shared password</small></div><div className="demo-access-grid">{(["volunteer", "shelter", "admin"] as Role[]).map((demoRole) => <button key={demoRole} onClick={() => void demoLogin(demoRole)} disabled={working}><span className={`demo-role-icon demo-${demoRole}`}>{demoRole === "admin" ? <ShieldCheck size={14}/> : demoRole === "shelter" ? <HeartHandshake size={14}/> : <Users size={14}/>}</span><span><strong>{demoRole === "admin" ? "Admin" : demoRole === "shelter" ? "Shelter" : "Volunteer"}</strong><small>Open demo</small></span><ArrowRight size={13}/></button>)}</div><p className="demo-password-note">Demo password: <code>WarmthDemo26!</code></p></div>}
      <div className="auth-privacy"><ShieldCheck size={14}/> Your password is securely handled by the account service. Never reuse a personal password in a demo.</div>
      <Link to="/" className="auth-mobile-home"><ArrowLeft size={14}/> Return to homepage</Link>
    </div></div></div>;
}

export default function App() {
  return <BrowserRouter><AuthProvider><Suspense fallback={<div className="full-loading"><LoadingState /></div>}><Routes>
    <Route path="/" element={<Landing/>}/><Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/signup" element={<AuthPage mode="signup"/>}/>
    <Route element={<ProtectedRoutes/>}><Route element={<AppShell/>}>
      <Route path="/dashboard" element={<Dashboard/>}/><Route path="/inventory" element={<Inventory/>}/><Route path="/shelters" element={<Shelters/>}/><Route path="/pickups" element={<Pickups/>}/><Route path="/deliveries" element={<Deliveries/>}/><Route path="/admin" element={<AdminOnly/>}/>
    </Route></Route>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></Suspense></AuthProvider></BrowserRouter>;
}
