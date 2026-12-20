import { describe, expect, it } from "vitest";
import { buildMatches, haversineKm } from "../server/domain/matching.js";
import { canTransitionPickup } from "../server/domain/transitions.js";

const need = {
  shelterId: "s1", shelterName: "Asha Shelter", itemType: "blankets",
  requiredQuantity: 50, receivedQuantity: 0, latitude: 12.9716, longitude: 77.5946,
};
const bundle = (id: string, quantity: number, longitude: number) => ({
  id, itemType: "blankets", availableQuantity: quantity, collectionPointId: `p-${id}`,
  pointName: id, pointAddress: "Demo address", pointLatitude: 12.9716, pointLongitude: longitude,
});

describe("deterministic shelter matching", () => {
  it("combines nearby donation points to fill a shortage and reports remaining need", () => {
    const matches = buildMatches([need], [bundle("far", 25, 77.70), bundle("near", 30, 77.60)]);
    expect(matches[0]?.totalMatchedQuantity).toBe(50);
    expect(matches[0]?.remainingShortage).toBe(0);
    expect(matches[0]?.bundles.map((item) => item.id)).toEqual(["near", "far"]);
    expect(matches[0]?.bundles.map((item) => item.suggestedQuantity)).toEqual([30, 20]);
  });

  it("never recommends more than available and reports an unfilled shortage", () => {
    const result = buildMatches([need], [bundle("only", 12, 77.60)])[0];
    expect(result?.totalMatchedQuantity).toBe(12);
    expect(result?.remainingShortage).toBe(38);
  });

  it("allocates shared inventory once when multiple shelters compete", () => {
    const competingNeed = { ...need, shelterId: "s2", shelterName: "Bala Shelter", requiredQuantity: 30, longitude: 77.61 };
    const matches = buildMatches([need, competingNeed], [bundle("shared", 40, 77.60)]);
    const allocations = matches.flatMap((result) => result.bundles.map((item) => item.suggestedQuantity));
    expect(allocations.reduce((sum, quantity) => sum + quantity, 0)).toBe(40);
    expect(matches.find((result) => result.shelterId === "s1")?.totalMatchedQuantity).toBe(40);
    expect(matches.find((result) => result.shelterId === "s2")?.totalMatchedQuantity).toBe(0);
    expect(matches.find((result) => result.shelterId === "s2")?.remainingShortage).toBe(30);
  });

  it("prioritizes the larger explicit shortage before distance", () => {
    const smallerNeed = { ...need, shelterId: "s2", shelterName: "Nearby Shelter", requiredQuantity: 10, longitude: 77.60 };
    const matches = buildMatches([smallerNeed, need], [bundle("shared", 30, 77.60)]);
    expect(matches.find((result) => result.shelterId === "s1")?.totalMatchedQuantity).toBe(30);
    expect(matches.find((result) => result.shelterId === "s2")?.totalMatchedQuantity).toBe(0);
  });

  it("returns zero distance for the same coordinates", () => {
    expect(haversineKm(12, 77, 12, 77)).toBe(0);
  });
});

describe("pickup state machine", () => {
  it("requires a volunteer to advance pickup and in-transit steps", () => {
    expect(canTransitionPickup("claimed", "picked_up", "volunteer")).toBe(true);
    expect(canTransitionPickup("picked_up", "in_transit", "volunteer")).toBe(true);
    expect(canTransitionPickup("claimed", "in_transit", "volunteer")).toBe(false);
  });

  it("allows only the destination shelter to confirm delivery", () => {
    expect(canTransitionPickup("in_transit", "delivered", "shelter")).toBe(true);
    expect(canTransitionPickup("in_transit", "delivered", "volunteer")).toBe(false);
  });

  it("does not allow a delivered pickup to be cancelled or re-opened", () => {
    expect(canTransitionPickup("delivered", "cancelled", "admin")).toBe(false);
    expect(canTransitionPickup("delivered", "in_transit", "volunteer")).toBe(false);
  });

  it("lets a volunteer cancel only before collection and lets admins release active reservations", () => {
    expect(canTransitionPickup("claimed", "cancelled", "volunteer")).toBe(true);
    expect(canTransitionPickup("picked_up", "cancelled", "volunteer")).toBe(false);
    expect(canTransitionPickup("in_transit", "cancelled", "volunteer")).toBe(false);
    expect(canTransitionPickup("picked_up", "cancelled", "admin")).toBe(true);
    expect(canTransitionPickup("in_transit", "cancelled", "admin")).toBe(true);
  });
});
