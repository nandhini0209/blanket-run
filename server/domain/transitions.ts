export type PickupStatus = "claimed" | "picked_up" | "in_transit" | "delivered" | "cancelled";
export type ActorRole = "volunteer" | "shelter" | "admin";

const allowed: Record<PickupStatus, PickupStatus[]> = {
  claimed: ["picked_up", "cancelled"],
  picked_up: ["in_transit"],
  in_transit: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function canTransitionPickup(current: PickupStatus, next: PickupStatus, actor: ActorRole): boolean {
  if (actor === "admin" && next === "cancelled" && current !== "delivered" && current !== "cancelled") return true;
  if (actor === "volunteer" && next === "cancelled") return current === "claimed";
  if (actor === "volunteer" && (next === "picked_up" || next === "in_transit" || next === "cancelled")) return allowed[current].includes(next);
  if (actor === "shelter" && next === "delivered") return current === "in_transit";
  return false;
}
