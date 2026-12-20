import type { CollectionPoint, Donation, Match, Pickup, Shelter, Summary, User } from "./types";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  const content = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) throw new Error(content.error || `Request failed (${response.status}).`);
  return content as T;
}

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const api = {
  request,
  me: () => request<{ user: User }>("/api/me"),
  config: () => request<{ demoMode: boolean }>("/api/config"),
  summary: () => request<Summary>("/api/summary"),
  donations: (filters: { item?: string; status?: string; search?: string } = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    return request<Donation[]>(`/api/donations${params.size ? `?${params}` : ""}`);
  },
  collectionPoints: () => request<CollectionPoint[]>("/api/collection-points"),
  shelters: () => request<Shelter[]>("/api/shelters"),
  matches: () => request<Match[]>("/api/matches"),
  pickups: () => request<Pickup[]>("/api/pickups"),
  analytics: () => request<{
    categories: Array<{ itemType: string; quantity: number }>;
    points: Array<{ name: string; quantity: number }>;
    deliveries: Array<{ date: string; deliveries: number }>;
    demand: Array<{ itemType: string; requiredQuantity: number; receivedQuantity: number }>;
  }>("/api/admin/analytics"),
  users: () => request<Array<{ id: string; name: string; email: string; role: string; createdAt: string; phone?: string }>>("/api/admin/users"),
  register: (body: { name: string; email: string; password: string; role: "volunteer" | "shelter"; phone?: string; shelterName?: string; address?: string; latitude?: number; longitude?: number }) => request<{ user: User }>("/api/register", json("POST", body)),
  signIn: (email: string, password: string) => request<{ user: User }>("/api/auth/sign-in/email", json("POST", { email, password })),
  signOut: () => request<{ success: boolean }>("/api/auth/sign-out", json("POST")),
  claim: (donationId: string, shelterId: string, idempotencyKey = crypto.randomUUID()) => request<{ pickupId: string; status: string; message: string }>("/api/pickups", json("POST", { donationId, shelterId, idempotencyKey })),
  updatePickup: (id: string, status: "picked_up" | "in_transit" | "delivered") => request<{ ok: boolean; status: string }>(`/api/pickups/${encodeURIComponent(id)}/status`, json("PATCH", { status })),
  cancelPickup: (id: string) => request<{ ok: boolean; released: boolean }>(`/api/pickups/${encodeURIComponent(id)}/cancel`, json("POST")),
  updateNeeds: (id: string, needs: Array<{ itemType: string; requiredQuantity: number }>) => request<{ ok: boolean }>(`/api/shelters/${encodeURIComponent(id)}/needs`, json("PATCH", { needs })),
  addDonation: (body: { collectionPointId: string; itemType: string; quantity: number; instructions: string }) => request<{ id: string }>("/api/admin/donations", json("POST", body)),
  updateDonation: (id: string, body: Record<string, unknown>) => request<{ ok: boolean }>(`/api/admin/donations/${encodeURIComponent(id)}`, json("PATCH", body)),
  deleteDonation: (id: string) => request<{ ok: boolean }>(`/api/admin/donations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  addPoint: (body: Record<string, unknown>) => request<{ id: string }>("/api/admin/collection-points", json("POST", body)),
  updatePoint: (id: string, body: Record<string, unknown>) => request<{ ok: boolean }>(`/api/admin/collection-points/${encodeURIComponent(id)}`, json("PATCH", body)),
  deletePoint: (id: string) => request<{ ok: boolean }>(`/api/admin/collection-points/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
