export type MatchDonation = {
  id: string;
  itemType: string;
  availableQuantity: number;
  collectionPointId: string;
  pointName: string;
  pointAddress: string;
  pointLatitude: number;
  pointLongitude: number;
};

export type MatchNeed = {
  shelterId: string;
  shelterName: string;
  itemType: string;
  requiredQuantity: number;
  receivedQuantity: number;
  latitude: number;
  longitude: number;
};

export type SuggestedBundle = MatchDonation & { distanceKm: number; suggestedQuantity: number };
export type MatchResult = {
  shelterId: string;
  shelterName: string;
  itemType: string;
  requiredQuantity: number;
  receivedQuantity: number;
  remainingShortage: number;
  totalMatchedQuantity: number;
  bundles: SuggestedBundle[];
};

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (n: number) => (n * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function validCoordinate(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

/**
 * Globally allocates recommendations without reserving stock.
 *
 * Priority is explicit and deterministic: larger unmet quantity first, then the
 * lower fulfillment ratio, then shelter id. Within each need, nearest stock is
 * selected first, with quantity and id as stable tie-breakers. A shared map is
 * decremented as stock is assigned, so one donation can never be recommended
 * to more than one shelter or exceed its available quantity.
 */
export function buildMatches(needs: MatchNeed[], donations: MatchDonation[]): MatchResult[] {
  const inventory = new Map(donations.map((donation) => [donation.id, Math.max(0, Math.floor(donation.availableQuantity))]));
  const eligibleNeeds = needs
    .filter((need) => need.requiredQuantity > need.receivedQuantity)
    .filter((need) => validCoordinate(need.latitude, -90, 90) && validCoordinate(need.longitude, -180, 180));

  const allocationOrder = [...eligibleNeeds].sort((a, b) => {
    const aShortage = Math.max(0, a.requiredQuantity - a.receivedQuantity);
    const bShortage = Math.max(0, b.requiredQuantity - b.receivedQuantity);
    if (bShortage !== aShortage) return bShortage - aShortage;
    const aRatio = a.requiredQuantity > 0 ? a.receivedQuantity / a.requiredQuantity : 1;
    const bRatio = b.requiredQuantity > 0 ? b.receivedQuantity / b.requiredQuantity : 1;
    return aRatio - bRatio || a.shelterId.localeCompare(b.shelterId);
  });

  const results = allocationOrder.map((need): MatchResult => {
    let remaining = Math.max(0, need.requiredQuantity - need.receivedQuantity);
    const candidates = donations
      .filter((donation) => donation.itemType === need.itemType && (inventory.get(donation.id) ?? 0) > 0)
      .filter((donation) => validCoordinate(donation.pointLatitude, -90, 90) && validCoordinate(donation.pointLongitude, -180, 180))
      .map((donation) => ({ ...donation, distanceKm: haversineKm(need.latitude, need.longitude, donation.pointLatitude, donation.pointLongitude) }))
      .sort((a, b) => a.distanceKm - b.distanceKm || (inventory.get(b.id) ?? 0) - (inventory.get(a.id) ?? 0) || a.id.localeCompare(b.id));
    const bundles: SuggestedBundle[] = [];
    for (const candidate of candidates) {
      if (remaining <= 0) break;
      const available = inventory.get(candidate.id) ?? 0;
      const suggestedQuantity = Math.min(remaining, available);
      if (suggestedQuantity <= 0) continue;
      bundles.push({ ...candidate, suggestedQuantity });
      inventory.set(candidate.id, available - suggestedQuantity);
      remaining -= suggestedQuantity;
    }
    const totalMatchedQuantity = bundles.reduce((sum, bundle) => sum + bundle.suggestedQuantity, 0);
    return {
      shelterId: need.shelterId,
      shelterName: need.shelterName,
      itemType: need.itemType,
      requiredQuantity: need.requiredQuantity,
      receivedQuantity: need.receivedQuantity,
      remainingShortage: Math.max(0, need.requiredQuantity - need.receivedQuantity - totalMatchedQuantity),
      totalMatchedQuantity,
      bundles,
    };
  });

  return results.sort((a, b) => b.remainingShortage - a.remainingShortage || b.totalMatchedQuantity - a.totalMatchedQuantity || a.shelterId.localeCompare(b.shelterId));
}
