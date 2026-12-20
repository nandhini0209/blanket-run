export type Role = "volunteer" | "shelter" | "admin";
export type ItemType = "blankets" | "jackets" | "sweaters" | "shawls" | "winter clothing" | "other";
export type DonationStatus = "available" | "reserved" | "picked_up" | "in_transit" | "delivered" | "cancelled";
export type PickupStatus = "claimed" | "picked_up" | "in_transit" | "delivered" | "cancelled";

export type User = { id: string; name: string; email: string; role: Role };
export type CollectionPoint = {
  id: string; name: string; address: string; latitude: number; longitude: number;
  contactName?: string; contactPhone?: string; instructions?: string;
  availableBundles?: number; availableItems?: number;
};
export type Donation = {
  id: string; collectionPointId: string; itemType: ItemType; quantity: number; availableQuantity: number;
  status: DonationStatus; instructions: string; createdAt: string; pointName: string; pointAddress: string;
  pointLatitude: number; pointLongitude: number; contactName?: string; contactPhone?: string; reservedBy?: string | null;
};
export type ShelterNeed = { id: string; itemType: ItemType; requiredQuantity: number; receivedQuantity: number; remaining: number; updatedAt?: string };
export type Shelter = {
  id: string; canManage?: boolean; name: string; address: string; latitude: number | null; longitude: number | null; locationVerified?: boolean;
  contactName?: string; contactPhone?: string; needs: ShelterNeed[];
};
export type Pickup = {
  id: string; donationId: string; volunteerId: string; shelterId: string; quantity: number; status: PickupStatus;
  claimedAt: string; pickedUpAt?: string | null; inTransitAt?: string | null; deliveredAt?: string | null; cancelledAt?: string | null;
  itemType: ItemType; instructions?: string; pointName: string; pointAddress: string; pointLatitude: number; pointLongitude: number;
  pointPhone?: string; shelterName: string; shelterAddress: string; shelterLatitude: number; shelterLongitude: number;
  shelterPhone?: string; volunteerName: string; volunteerEmail: string;
};
export type SuggestedBundle = Donation & { distanceKm: number; suggestedQuantity: number };
export type Match = {
  shelterId: string; shelterName: string; itemType: ItemType; requiredQuantity: number; receivedQuantity: number;
  remainingShortage: number; totalMatchedQuantity: number; bundles: SuggestedBundle[];
};
export type Summary = {
  totalBundles: number; availableItems: number; blanketsAvailable: number; jacketsAvailable: number;
  shelters: number; volunteers: number; activePickups: number; completedDeliveries: number;
  myPickups: Array<{ id: string; donationId: string; status: PickupStatus; claimedAt: string }>;
  recentActivity: Array<{ id: string; action: string; details: string; createdAt: string; actorName?: string }>;
};
