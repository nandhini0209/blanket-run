import type { Pickup } from "../types";

const steps = [
  { key: "claimed", label: "Reserved", timeKey: "claimedAt" },
  { key: "picked_up", label: "Picked up", timeKey: "pickedUpAt" },
  { key: "in_transit", label: "In transit", timeKey: "inTransitAt" },
  { key: "delivered", label: "Received", timeKey: "deliveredAt" },
] as const;

export function PickupTimeline({ pickup }: { pickup: Pickup }) {
  const statusOrder = ["claimed", "picked_up", "in_transit", "delivered"];
  const index = statusOrder.indexOf(pickup.status);
  const terminal = pickup.status === "cancelled";
  return <div className={`timeline-wrap ${terminal ? "timeline-cancelled" : ""}`} aria-label={`Pickup status: ${pickup.status.replaceAll("_", " ")}`}><div className="timeline">{steps.map((step, position) => {
    const timestamp = pickup[step.timeKey];
    const complete = !terminal && (pickup.status === "delivered" || position < index);
    const current = !terminal && pickup.status !== "delivered" && position === index;
    const date = timestamp ? new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
    return <div key={step.key} className={`timeline-step ${complete ? "complete" : ""} ${current ? "current" : ""}`}><span className="timeline-dot"/><span>{step.label}{date ? ` · ${date}` : ""}</span></div>;
  })}</div>{terminal && <p className="cancelled-caption">Reservation cancelled · bundle returned to available stock when not yet collected.</p>}</div>;
}
