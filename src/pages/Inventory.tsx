import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, Check, Filter, MapPin, PackagePlus, Search, SlidersHorizontal, Truck, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth, useToast } from "../App";
import { EmptyState, ItemGlyph, LoadingState, PageHeading, StatusPill } from "../components/Shell";
import type { Donation, Shelter } from "../types";

function ClaimModal({ donation, shelters, onClose, onClaim }: { donation: Donation; shelters: Shelter[]; onClose: () => void; onClaim: (shelterId: string) => Promise<void> }) {
  const [shelterId, setShelterId] = useState(shelters[0]?.id ?? "");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => { event.preventDefault(); setWorking(true); setError(""); try { await onClaim(shelterId); onClose(); } catch (e) { setError(e instanceof Error ? e.message : "Could not claim this bundle."); } finally { setWorking(false); } };
  return <div className="modal-backdrop" role="presentation" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="claim-title" onClick={(e) => e.stopPropagation()}><div className="modal-header"><div><h2 id="claim-title">Claim this pickup</h2><p>{donation.quantity} {donation.itemType} · {donation.pointName}</p></div><button className="modal-close" onClick={onClose} aria-label="Close"><X/></button></div><form onSubmit={submit}><div className="modal-fields"><label className="field-label" htmlFor="destination">Choose a shelter destination</label><select id="destination" className="admin-input" value={shelterId} onChange={(e) => setShelterId(e.target.value)} required>{shelters.map((shelter) => <option value={shelter.id} key={shelter.id}>{shelter.name} · {shelter.address.split(",")[0]}</option>)}</select><div className="modal-tip"><strong>Pickup instructions:</strong> {donation.instructions || "Please contact the collection point before setting out."}<br/><br/>This donation is reserved as one bundle. A confirmed reservation cannot be claimed by another volunteer.</div>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Not now</button><button type="submit" className="button button-primary" disabled={working || !shelterId}>{working ? "Reserving…" : "Confirm pickup"}<Check size={14}/></button></div></form></section></div>;
}

export default function Inventory() {
  const { user } = useAuth();
  const notify = useToast();
  const [items, setItems] = useState<Donation[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [itemFilter, setItemFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<Donation | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { setLoading(true); Promise.all([api.donations({ item: itemFilter === "all" ? undefined : itemFilter, status: statusFilter === "all" ? undefined : statusFilter, search }), api.shelters()]).then(([d, s]) => { setItems(d); setShelters(s); }).catch((e) => notify({ message: e.message, tone: "error" })).finally(() => setLoading(false)); }, [itemFilter, statusFilter, search, refresh]);
  const filtered = useMemo(() => items, [items]);
  const claim = async (shelterId: string) => {
    if (!selected) return;
    const result = await api.claim(selected.id, shelterId);
    notify({ message: result.message, tone: "success" });
    setSelected(null); setRefresh((n) => n + 1);
  };
  return <>
    <PageHeading kicker="WINTER ESSENTIALS" title="Bundles ready to move" subtitle="Every card represents one reserved-as-a-unit donation bundle." action={<span className="pill-button"><PackagePlus size={14}/>{items.filter((item) => item.status === "available").length} available</span>} />
    <div className="filters-bar"><label className="search-box"><Search size={14}/><input placeholder="Search item, point or address" aria-label="Search donations" value={search} onChange={(e) => setSearch(e.target.value)}/><SlidersHorizontal size={13}/></label><select className="filter-select" aria-label="Filter item category" value={itemFilter} onChange={(e) => setItemFilter(e.target.value)}><option value="all">All essentials</option><option value="blankets">Blankets</option><option value="jackets">Jackets</option><option value="sweaters">Sweaters</option><option value="shawls">Shawls</option><option value="winter clothing">Winter clothing</option><option value="other">Other</option></select><select className="filter-select" aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="available">Available</option><option value="reserved">Reserved</option><option value="picked_up">Picked up</option><option value="in_transit">In transit</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select><span className="filter-count"><Filter size={12}/> {filtered.length} bundles</span></div>
    {loading ? <LoadingState label="Loading current inventory…"/> : filtered.length === 0 ? <div className="panel"><EmptyState icon={PackagePlus} title="No bundles match those filters" description="Try another category or search. Available stock changes as pickups are reserved." action={<button className="pill-button" onClick={() => { setItemFilter("all"); setStatusFilter("all"); setSearch(""); }}>Clear filters</button>}/></div> : <div className="donation-grid">{filtered.map((donation) => <article className="donation-card" key={donation.id}><div className="donation-card-top"><ItemGlyph item={donation.itemType}/><span className="donation-id">{donation.id}</span><StatusPill status={donation.status}/></div><h3>{donation.itemType}</h3><div className="donation-qty">{donation.status === "available" ? donation.availableQuantity : donation.quantity}<small>items in this bundle</small></div><div className="donation-meta"><MapPin size={13}/><span><strong>{donation.pointName}</strong><br/>{donation.pointAddress}</span></div><div className="donation-meta"><CalendarDays size={13}/><span>Added {new Date(donation.createdAt).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})} · {donation.contactPhone || "Contact on arrival"}</span></div><div className="donation-meta"><Truck size={13}/><span>{donation.instructions || "Please check with the collection point on arrival."}</span></div><div className="donation-card-bottom"><small>{donation.status === "available" ? "One bundle · 1 volunteer" : "Pickup lifecycle"}</small>{user?.role === "volunteer" && donation.status === "available" ? <button className="button button-primary" onClick={() => setSelected(donation)}>Claim pickup <ArrowRight size={13}/></button> : <Link className="pill-button" to="/pickups">View pickups <ArrowRight size={12}/></Link>}</div></article>)}</div>}
    {selected && <ClaimModal donation={selected} shelters={shelters} onClose={() => setSelected(null)} onClaim={claim}/>}
  </>;
}
