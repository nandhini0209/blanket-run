import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Clock3, Compass, Flame, HeartHandshake, MapPin, Package, PackageCheck, ShieldCheck, Truck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth, useToast } from "../App";
import { MapPanel } from "../components/MapPanel";
import { EmptyState, ItemGlyph, LoadingState, MetricCard, PageHeading, StatusPill } from "../components/Shell";
import type { CollectionPoint, Donation, Match, Pickup, Shelter, Summary } from "../types";

export default function Dashboard() {
  const { user, demoMode } = useAuth();
  const toast = useToast();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [points, setPoints] = useState<CollectionPoint[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([api.summary(), api.collectionPoints(), api.shelters(), api.donations({ status: "available" }), api.matches(), api.pickups()])
      .then(([a, b, c, d, e, f]) => { setSummary(a); setPoints(b); setShelters(c); setDonations(d); setMatches(e); setPickups(f); })
      .catch((error) => toast({ message: error instanceof Error ? error.message : "Couldn't load the dashboard.", tone: "error" }))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <LoadingState />;
  if (!summary) return <EmptyState title="Dashboard unavailable" description="Please refresh in a moment." />;
  const nextPickup = pickups.find((pickup) => ["claimed", "picked_up", "in_transit"].includes(pickup.status));
  const firstMatch = matches.find((match) => match.bundles.length > 0);
  const displayCount = Number(summary.availableItems ?? 0);
  return <>
    <section className="metric-grid">
      <MetricCard icon={Package} label="Essentials ready to move" value={displayCount} note={`${summary.totalBundles} donation bundles in the drive`} accent="green" trend="LIVE INVENTORY" />
      <MetricCard icon={HeartHandshake} label="Shelter partners" value={summary.shelters} note="Local organizations in the drive" accent="orange" />
      <MetricCard icon={Truck} label="Active pickups" value={summary.activePickups} note={`${summary.completedDeliveries} deliveries completed`} accent="sage" />
      <MetricCard icon={Users} label={user?.role === "volunteer" ? "Your delivered pickups" : "Volunteer network"} value={user?.role === "volunteer" ? pickups.filter((p) => p.status === "delivered" && p.volunteerId === user.id).length : summary.volunteers} note={user?.role === "volunteer" ? "One route at a time" : "People moving local warmth"} accent="blue" />
    </section>
    <div className="dashboard-main-grid">
      <section className="dashboard-left">
        <MapPanel points={points} shelters={shelters} />
        <div className="quick-actions"><Link to="/inventory" className="quick-action"><PackageCheck size={15}/>Browse available bundles <ArrowRight size={13}/></Link><Link to="/shelters" className="quick-action"><MapPin size={15}/>See nearby shelter needs <ArrowRight size={13}/></Link></div>
        <PageHeading kicker="SUGGESTED FOR YOUR DRIVE" title="A match worth a look" subtitle="Nearby available bundles matched to a shelter’s outstanding need." action={<Link className="pill-button" to="/shelters">See all matches <ArrowRight size={13}/></Link>} />
        {firstMatch ? <article className="match-card"><div className="match-card-top"><div><strong>{firstMatch.shelterName}</strong><small>{firstMatch.itemType} · needs {Math.max(0, firstMatch.requiredQuantity - firstMatch.receivedQuantity)} more</small></div><div className="match-total">{firstMatch.totalMatchedQuantity}<small>matched nearby</small></div></div><div className="match-bundles">{firstMatch.bundles.slice(0, 2).map((bundle) => <div className="match-bundle" key={bundle.id}><strong>{bundle.pointName}</strong><span>{bundle.suggestedQuantity} suggested · {bundle.distanceKm.toFixed(1)} km away</span></div>)}</div><div className="match-card-foot"><span>{firstMatch.remainingShortage ? <span className="shortage-label">{firstMatch.remainingShortage} still needed after this match</span> : "This recommendation covers the remaining need"}</span><Link to="/inventory" className="pill-button">Browse stock <ArrowRight size={12}/></Link></div></article> : <div className="panel"><EmptyState icon={HeartHandshake} title="All caught up" description="There are no current shelter shortages with matching inventory." /></div>}
      </section>
      <aside className="dashboard-right">
        <PageHeading kicker="UP NEXT" title="Your pickup path" />
        {nextPickup ? <article className="next-pickup-card"><div className="next-card-top"><span>NEXT ACTION</span><StatusPill status={nextPickup.status}/></div><div className="next-card-content"><ItemGlyph item={nextPickup.itemType}/><div><strong>{nextPickup.quantity} {nextPickup.itemType}</strong><small>{nextPickup.pointName}</small><small>For {nextPickup.shelterName}</small></div></div><div className="next-card-bottom"><span><Clock3 size={12}/> Claimed {new Date(nextPickup.claimedAt).toLocaleDateString()}</span><Link to="/pickups">Open pickup <ArrowRight size={13}/></Link></div></article> : <div className="next-pickup-card"><div className="next-card-top"><span>{user?.role === "volunteer" ? "READY WHEN YOU ARE" : "DELIVERY PROGRESS"}<StatusPill status="available"/></span></div><div className="next-card-content"><div className="item-glyph"><Flame size={17}/></div><div><strong>{user?.role === "volunteer" ? "No active pickup" : "No active delivery"}</strong><small>{user?.role === "volunteer" ? "Choose a bundle that works for you." : "Incoming pickups will appear here."}</small></div></div><div className="next-card-bottom"><span><ShieldCheck size={12}/> Every bundle is tracked</span><Link to={user?.role === "volunteer" ? "/inventory" : "/pickups"}>{user?.role === "volunteer" ? "Find a pickup" : "View pickups"} <ArrowRight size={13}/></Link></div></div>}
        <PageHeading kicker="SHELTER NEEDS" title="Where warmth is needed" action={<Link className="pill-button" to="/shelters">All shelters</Link>} />
        <article className="panel mini-shelter-list">{shelters.slice(0, 3).map((shelter) => { const total = shelter.needs.reduce((sum, need) => sum + need.requiredQuantity, 0); const received = shelter.needs.reduce((sum, need) => sum + need.receivedQuantity, 0); return <div className="mini-shelter-row" key={shelter.id}><div className="mini-shelter-top"><strong>{shelter.name}</strong><span>{Math.max(0, total - received)} items needed</span></div><div className="progress-track"><span style={{ width: `${total ? Math.min(100, Math.round(received / total * 100)) : 0}%` }}/></div><div className="shelter-card-sub">{received} of {total} essentials delivered · {shelter.address.split(",")[0]}</div></div>})}</article>
        <PageHeading kicker="THE COMMUNITY IN MOTION" title="Recent activity" />
        <article className="panel activity-list">{summary.recentActivity.length ? summary.recentActivity.slice(0, 4).map((activity) => <div className="activity-row" key={activity.id}><span className="activity-dot"><PackageCheck size={13}/></span><div><strong>{activity.details}</strong><small>{activity.actorName || "Blanket Run team"}</small></div><span className="activity-time">{new Date(activity.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></div>) : <div className="activity-row"><span className="activity-dot"><PackageCheck size={13}/></span><div><strong>Everything is ready for the next handoff.</strong><small>Blanket Run</small></div></div>}</article>
      </aside>
    </div>
    {user?.role === "admin" && <><PageHeading kicker="OPERATIONS SNAPSHOT" title="Stock mix" subtitle="Available blankets and jackets in the current sample inventory."/><section className="metric-grid"><MetricCard icon={Package} label="Blankets available" value={summary.blanketsAvailable} note="Across collection points" accent="green"/><MetricCard icon={Package} label="Jackets available" value={summary.jacketsAvailable} note="Across collection points" accent="orange"/><MetricCard icon={ShieldCheck} label="Completed deliveries" value={summary.completedDeliveries} note="Verified with the destination" accent="sage"/><MetricCard icon={ArrowUpRight} label="Matching options" value={matches.filter((m)=>m.bundles.length>0).length} note="Shelter needs with available stock" accent="blue"/></section></>}
    <p className="dashboard-footnote">{demoMode ? "Sample dashboard · All counts, addresses and people are illustrative demo data." : "A clear view of what’s moving and where help is needed."}</p>
  </>;
}
