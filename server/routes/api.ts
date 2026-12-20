import { Router, type NextFunction, type Request, type Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { auth } from "../auth.js";
import { execute, newId, pool, queryRows } from "../database.js";
import { buildMatches, type MatchDonation, type MatchNeed } from "../domain/matching.js";
import { canTransitionPickup, type ActorRole, type PickupStatus } from "../domain/transitions.js";
import { notifyDonationEvent } from "../adapters/aws/mock.js";

const router = Router();
const itemTypes = ["blankets", "jackets", "sweaters", "shawls", "winter clothing", "other"] as const;
const itemSchema = z.enum(itemTypes);
const statusSchema = z.enum(["available", "reserved", "picked_up", "in_transit", "delivered", "cancelled"]);

type Account = { id: string; name: string; email: string; role: ActorRole };
type SecureRequest = Request & { account?: Account };
type SqlRow = Record<string, any>;

function fail(res: Response, status: number, message: string) {
  return res.status(status).json({ error: message });
}

async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session?.user) return fail(res, 401, "Sign in to continue.");
    const role = String((session.user as Record<string, unknown>).role ?? "volunteer");
    if (!["volunteer", "shelter", "admin"].includes(role)) return fail(res, 403, "This account does not have an application role.");
    (req as SecureRequest).account = { id: session.user.id, name: session.user.name, email: session.user.email, role: role as ActorRole };
    next();
  } catch {
    fail(res, 401, "Your session could not be verified. Please sign in again.");
  }
}

function requireRole(...roles: ActorRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const account = (req as SecureRequest).account;
    if (!account || !roles.includes(account.role)) return fail(res, 403, "You do not have permission to perform this action.");
    next();
  };
}

function account(req: Request): Account {
  return (req as SecureRequest).account!;
}

function safeError(res: Response, error: unknown, fallback = "The request could not be completed.") {
  if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") return fail(res, 409, "This record already exists.");
  console.error("Blanket Run API error:", error instanceof Error ? error.message : "unknown error");
  return fail(res, 500, fallback);
}

router.get("/config", (_req, res) => res.json({ demoMode: process.env.APP_DEMO_MODE === "true" && process.env.NODE_ENV !== "production" }));
router.get("/me", authenticate, (req, res) => res.json({ user: account(req) }));

router.get("/summary", authenticate, async (req, res) => {
  try {
    const current = account(req);
    const counts = (await queryRows<SqlRow>(`SELECT
      (SELECT COUNT(*) FROM donation) AS totalBundles,
      (SELECT COALESCE(SUM(available_quantity), 0) FROM donation WHERE status='available') AS availableItems,
      (SELECT COALESCE(SUM(quantity), 0) FROM donation WHERE item_type='blankets' AND status='available') AS blanketsAvailable,
      (SELECT COALESCE(SUM(quantity), 0) FROM donation WHERE item_type='jackets' AND status='available') AS jacketsAvailable,
      (SELECT COUNT(*) FROM shelter) AS shelters,
      (SELECT COUNT(*) FROM \`user\` WHERE role='volunteer') AS volunteers,
      (SELECT COUNT(*) FROM pickup WHERE status IN ('claimed','picked_up','in_transit')) AS activePickups,
      (SELECT COUNT(*) FROM pickup WHERE status='delivered') AS completedDeliveries`))[0] ?? {};
    const mine = current.role === "admin" ? [] : await queryRows<SqlRow>("SELECT id, donation_id AS donationId, status, claimed_at AS claimedAt FROM pickup WHERE volunteer_id=? ORDER BY claimed_at DESC LIMIT 4", [current.id]);
    const activity = await queryRows<SqlRow>(`SELECT a.id, a.action, a.details, a.created_at AS createdAt, u.name AS actorName
      FROM activity a LEFT JOIN \`user\` u ON u.id=a.actor_user_id ORDER BY a.created_at DESC LIMIT 6`);
    res.json({ ...counts, myPickups: mine, recentActivity: activity });
  } catch (error) { safeError(res, error); }
});

router.get("/collection-points", authenticate, async (_req, res) => {
  try {
    const points = await queryRows<SqlRow>(`SELECT cp.id, cp.name, cp.address, cp.latitude, cp.longitude, cp.contact_name AS contactName,
      cp.contact_phone AS contactPhone, cp.instructions,
      COUNT(CASE WHEN d.status='available' THEN 1 END) AS availableBundles,
      COALESCE(SUM(CASE WHEN d.status='available' THEN d.available_quantity ELSE 0 END),0) AS availableItems
      FROM collection_point cp LEFT JOIN donation d ON d.collection_point_id=cp.id GROUP BY cp.id ORDER BY cp.name`);
    res.json(points);
  } catch (error) { safeError(res, error); }
});

router.get("/donations", authenticate, async (req, res) => {
  try {
    const item = typeof req.query.item === "string" && itemTypes.includes(req.query.item as typeof itemTypes[number]) ? req.query.item : null;
    const status = typeof req.query.status === "string" && statusSchema.safeParse(req.query.status).success ? req.query.status : null;
    const search = typeof req.query.search === "string" ? `%${req.query.search.trim().slice(0, 80)}%` : null;
    const conditions = ["1=1"];
    const values: unknown[] = [];
    if (item) { conditions.push("d.item_type=?"); values.push(item); }
    if (status) { conditions.push("d.status=?"); values.push(status); }
    if (search) { conditions.push("(d.id LIKE ? OR cp.name LIKE ? OR cp.address LIKE ?)"); values.push(search, search, search); }
    const donations = await queryRows<SqlRow>(`SELECT d.id, d.collection_point_id AS collectionPointId, d.item_type AS itemType,
      d.quantity, d.available_quantity AS availableQuantity, d.status, d.instructions,
      d.created_at AS createdAt, cp.name AS pointName, cp.address AS pointAddress,
      cp.latitude AS pointLatitude, cp.longitude AS pointLongitude, cp.contact_name AS contactName, cp.contact_phone AS contactPhone
      FROM donation d JOIN collection_point cp ON cp.id=d.collection_point_id
      WHERE ${conditions.join(" AND ")} ORDER BY CASE WHEN d.status='available' THEN 0 ELSE 1 END, d.created_at DESC`, values);
    res.json(donations);
  } catch (error) { safeError(res, error); }
});

router.get("/shelters", authenticate, async (req, res) => {
  try {
    const currentAccount = account(req);
    const shelters = await queryRows<SqlRow>(`SELECT s.id, s.owner_user_id AS ownerUserId, s.name, s.address, s.latitude, s.longitude,
      s.location_verified AS locationVerified, s.contact_name AS contactName, s.contact_phone AS contactPhone,
      n.id AS needId, n.item_type AS itemType, n.required_quantity AS requiredQuantity,
      n.received_quantity AS receivedQuantity, n.updated_at AS updatedAt
      FROM shelter s LEFT JOIN shelter_need n ON n.shelter_id=s.id ORDER BY s.name, n.item_type`);
    const grouped = new Map<string, SqlRow>();
    for (const row of shelters) {
      const current = grouped.get(row.id) ?? { id: row.id, canManage: currentAccount.role === "admin" || (currentAccount.role === "shelter" && row.ownerUserId === currentAccount.id), name: row.name, address: row.address, latitude: row.latitude == null ? null : Number(row.latitude), longitude: row.longitude == null ? null : Number(row.longitude), locationVerified: Boolean(row.locationVerified), contactName: row.contactName, contactPhone: row.contactPhone, needs: [] as SqlRow[] };
      if (row.needId) current.needs.push({ id: row.needId, itemType: row.itemType, requiredQuantity: Number(row.requiredQuantity), receivedQuantity: Number(row.receivedQuantity), remaining: Math.max(0, Number(row.requiredQuantity) - Number(row.receivedQuantity)), updatedAt: row.updatedAt });
      grouped.set(row.id, current);
    }
    res.json([...grouped.values()]);
  } catch (error) { safeError(res, error); }
});

router.get("/matches", authenticate, async (_req, res) => {
  try {
    const needs = await queryRows<SqlRow>(`SELECT s.id AS shelterId,s.name AS shelterName,s.latitude,s.longitude,
      n.item_type AS itemType,n.required_quantity AS requiredQuantity,n.received_quantity AS receivedQuantity
      FROM shelter_need n JOIN shelter s ON s.id=n.shelter_id WHERE n.required_quantity > n.received_quantity`);
    const stock = await queryRows<SqlRow>(`SELECT d.id,d.item_type AS itemType,d.available_quantity AS availableQuantity,
      d.collection_point_id AS collectionPointId,cp.name AS pointName,cp.address AS pointAddress,
      cp.latitude AS pointLatitude,cp.longitude AS pointLongitude
      FROM donation d JOIN collection_point cp ON cp.id=d.collection_point_id
      WHERE d.status='available' AND d.available_quantity > 0`);
    const matches = buildMatches(
      needs.filter((n) => n.latitude != null && n.longitude != null).map((n): MatchNeed => ({ shelterId: n.shelterId, shelterName: n.shelterName, itemType: n.itemType, requiredQuantity: Number(n.requiredQuantity), receivedQuantity: Number(n.receivedQuantity), latitude: Number(n.latitude), longitude: Number(n.longitude) })),
      stock.map((d): MatchDonation => ({ id: d.id, itemType: d.itemType, availableQuantity: Number(d.availableQuantity), collectionPointId: d.collectionPointId, pointName: d.pointName, pointAddress: d.pointAddress, pointLatitude: Number(d.pointLatitude), pointLongitude: Number(d.pointLongitude) })),
    );
    res.json(matches);
  } catch (error) { safeError(res, error); }
});

router.get("/pickups", authenticate, async (req, res) => {
  try {
    const current = account(req);
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (current.role === "volunteer") { conditions.push("p.volunteer_id=?"); values.push(current.id); }
    if (current.role === "shelter") { conditions.push("s.owner_user_id=?"); values.push(current.id); }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const pickups = await queryRows<SqlRow>(`SELECT p.id,p.donation_id AS donationId,p.volunteer_id AS volunteerId,
      p.shelter_id AS shelterId,p.quantity,p.status,p.claimed_at AS claimedAt,p.picked_up_at AS pickedUpAt,
      p.in_transit_at AS inTransitAt,p.delivered_at AS deliveredAt,p.cancelled_at AS cancelledAt,
      d.item_type AS itemType,d.instructions,cp.name AS pointName,cp.address AS pointAddress,
      cp.latitude AS pointLatitude,cp.longitude AS pointLongitude,cp.contact_phone AS pointPhone,
      s.name AS shelterName,s.address AS shelterAddress,s.latitude AS shelterLatitude,s.longitude AS shelterLongitude,
      s.contact_phone AS shelterPhone,u.name AS volunteerName,u.email AS volunteerEmail
      FROM pickup p JOIN donation d ON d.id=p.donation_id
      JOIN collection_point cp ON cp.id=d.collection_point_id JOIN shelter s ON s.id=p.shelter_id
      JOIN \`user\` u ON u.id=p.volunteer_id ${where} ORDER BY p.claimed_at DESC`, values);
    res.json(pickups);
  } catch (error) { safeError(res, error); }
});

router.post("/register", async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(255),
    password: z.string().min(10).max(128).regex(/[A-Z]/, "Include an uppercase letter").regex(/[a-z]/, "Include a lowercase letter").regex(/[0-9]/, "Include a number").regex(/[^A-Za-z0-9]/, "Include a symbol"),
    role: z.enum(["volunteer", "shelter"]),
    phone: z.string().trim().max(64).optional().default(""),
    shelterName: z.string().trim().max(255).optional().default(""),
    address: z.string().trim().max(500).optional().default(""),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, parsed.error.issues[0]?.message ?? "Check your registration details.");
  const body = parsed.data;
  if (body.role === "shelter" && (!body.shelterName || !body.address || body.latitude === undefined || body.longitude === undefined)) return fail(res, 400, "Shelter name, address, latitude and longitude are required for an NGO account. Use coordinates from a trusted map source.");
  try {
    const { headers, response } = await auth.api.signUpEmail({
      returnHeaders: true,
      body: { name: body.name, email: body.email, password: body.password },
      headers: fromNodeHeaders(req.headers),
    });
    await execute("UPDATE `user` SET role=? WHERE id=?", [body.role, response.user.id]);
    await execute("INSERT INTO user_profile (user_id, phone, address) VALUES (?, ?, ?)", [response.user.id, body.phone, body.address]);
    if (body.role === "shelter") {
      const shelterId = `sh-${crypto.randomUUID()}`;
      await execute("INSERT INTO shelter (id, owner_user_id, name, address, latitude, longitude, location_verified, contact_name, contact_phone) VALUES (?, ?, ?, ?, ?, ?, true, ?, ?)", [shelterId, response.user.id, body.shelterName, body.address, body.latitude, body.longitude, body.name, body.phone]);
      for (const itemType of ["blankets", "jackets", "sweaters", "shawls"]) {
        await execute("INSERT INTO shelter_need (id, shelter_id, item_type, required_quantity, received_quantity) VALUES (?, ?, ?, 0, 0)", [`need-${crypto.randomUUID()}`, shelterId, itemType]);
      }
    }
    res.setHeader("Set-Cookie", headers.getSetCookie());
    res.status(201).json({ user: { id: response.user.id, name: response.user.name, email: response.user.email, role: body.role } });
  } catch (error) {
    if (error instanceof Error && /already exists|duplicate/i.test(error.message)) return fail(res, 409, "An account with this email already exists.");
    safeError(res, error, "We couldn't create your account. Check the email and try again.");
  }
});

router.patch("/shelters/:id/needs", authenticate, async (req, res) => {
  const needsSchema = z.object({ needs: z.array(z.object({ itemType: itemSchema, requiredQuantity: z.number().int().min(0).max(100000) })).max(6) });
  const parsed = needsSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Enter valid whole-number quantities.");
  const current = account(req);
  try {
    const shelter = (await queryRows<SqlRow>("SELECT id, owner_user_id AS ownerUserId FROM shelter WHERE id=?", [req.params.id]))[0];
    if (!shelter) return fail(res, 404, "Shelter not found.");
    if (current.role !== "admin" && !(current.role === "shelter" && shelter.ownerUserId === current.id)) return fail(res, 403, "Only this shelter or an administrator can update its needs.");
    const existing = await queryRows<SqlRow>("SELECT item_type AS itemType, received_quantity AS receivedQuantity FROM shelter_need WHERE shelter_id=?", [req.params.id]);
    for (const need of parsed.data.needs) {
      const received = Number(existing.find((row) => row.itemType === need.itemType)?.receivedQuantity ?? 0);
      if (need.requiredQuantity < received) return fail(res, 409, `${need.itemType} cannot be set below the ${received} items already received. Delivery history is preserved.`);
    }
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const need of parsed.data.needs) {
        await connection.execute("INSERT INTO shelter_need (id,shelter_id,item_type,required_quantity,received_quantity) VALUES (?,?,?, ?,0) ON DUPLICATE KEY UPDATE required_quantity=VALUES(required_quantity),updated_at=CURRENT_TIMESTAMP", [newId("need"), req.params.id, need.itemType, need.requiredQuantity]);
      }
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
    res.json({ ok: true });
  } catch (error) { safeError(res, error); }
});

router.patch("/shelters/:id/location", authenticate, async (req, res) => {
  const parsed = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Provide valid latitude and longitude from a trusted map source.");
  const current = account(req);
  try {
    const shelter = (await queryRows<SqlRow>("SELECT owner_user_id AS ownerUserId FROM shelter WHERE id=?", [req.params.id]))[0];
    if (!shelter) return fail(res, 404, "Shelter not found.");
    if (current.role !== "admin" && !(current.role === "shelter" && shelter.ownerUserId === current.id)) return fail(res, 403, "Only this shelter or an administrator can update its location.");
    await execute("UPDATE shelter SET latitude=?, longitude=?, location_verified=true WHERE id=?", [parsed.data.latitude, parsed.data.longitude, req.params.id]);
    await execute("INSERT INTO activity (id,actor_user_id,entity_type,entity_id,action,details) VALUES (?,?, 'shelter', ?, 'shelter_location_updated', ?)", [newId("act"), current.id, req.params.id, `Location updated to ${parsed.data.latitude}, ${parsed.data.longitude}`]);
    res.json({ ok: true, locationVerified: true });
  } catch (error) { safeError(res, error); }
});

router.post("/pickups", authenticate, requireRole("volunteer"), async (req, res) => {
  const schema = z.object({ donationId: z.string().min(1).max(64), shelterId: z.string().min(1).max(64), idempotencyKey: z.string().trim().min(16).max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Select a donation and a shelter destination.");
  const current = account(req);
  const existingClaim = (await queryRows<SqlRow>("SELECT id AS pickupId,status,quantity FROM pickup WHERE idempotency_key=? AND volunteer_id=?", [parsed.data.idempotencyKey, current.id]))[0];
  if (existingClaim) return res.status(200).json({ pickupId: existingClaim.pickupId, status: existingClaim.status, quantity: Number(existingClaim.quantity), message: "This pickup claim was already accepted." });
  const conflictingKey = (await queryRows<SqlRow>("SELECT id FROM pickup WHERE idempotency_key=?", [parsed.data.idempotencyKey]))[0];
  if (conflictingKey) return fail(res, 409, "This idempotency key belongs to another pickup request.");
  const connection = await pool.getConnection();
  let pickupId = "";
  try {
    await connection.beginTransaction();
    const [reservation] = await connection.execute<import("mysql2").ResultSetHeader>(
      "UPDATE donation SET status='reserved',available_quantity=0,reserved_by=?,reserved_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='available' AND available_quantity>0",
      [current.id, parsed.data.donationId],
    );
    if (reservation.affectedRows !== 1) {
      await connection.rollback();
      return fail(res, 409, "Sorry! This donation has already been reserved by another volunteer. Please choose another available pickup.");
    }
    const [donationRows] = await connection.query<import("mysql2").RowDataPacket[]>("SELECT quantity,item_type FROM donation WHERE id=?", [parsed.data.donationId]);
    const donation = donationRows[0];
    const shelter = (await queryRows<SqlRow>("SELECT id FROM shelter WHERE id=?", [parsed.data.shelterId]))[0];
    if (!donation || !shelter) {
      await connection.rollback();
      return fail(res, 404, "The donation or destination shelter could not be found.");
    }
    pickupId = newId("pk");
    await connection.execute(`INSERT INTO pickup (id,donation_id,volunteer_id,shelter_id,quantity,status,active_donation_id,idempotency_key)
      VALUES (?,?,?,?,?,'claimed',?,?)`, [pickupId, parsed.data.donationId, current.id, parsed.data.shelterId, Number(donation.quantity), parsed.data.donationId, parsed.data.idempotencyKey]);
    await connection.execute("INSERT INTO activity (id,actor_user_id,entity_type,entity_id,action,details) VALUES (?,?, 'pickup', ?, 'pickup_claimed', ?)", [newId("act"), current.id, pickupId, `${Number(donation.quantity)} ${donation.item_type} reserved`]);
    await connection.commit();
    void notifyDonationEvent({ kind: "reservation", pickupId, volunteerEmail: current.email });
    res.status(201).json({ pickupId, status: "claimed", quantity: Number(donation.quantity), message: "Pickup reserved for you." });
  } catch (error) {
    await connection.rollback();
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ER_DUP_ENTRY") {
      const retry = (await queryRows<SqlRow>("SELECT id AS pickupId,status,quantity,volunteer_id AS volunteerId FROM pickup WHERE idempotency_key=?", [parsed.data.idempotencyKey]))[0];
      if (retry?.volunteerId === current.id) return res.status(200).json({ pickupId: retry.pickupId, status: retry.status, quantity: Number(retry.quantity), message: "This pickup claim was already accepted." });
      return fail(res, 409, "Sorry! This donation has already been reserved by another volunteer. Please choose another available pickup.");
    }
    safeError(res, error, "The pickup could not be reserved. Please try again.");
  } finally { connection.release(); }
});

router.patch("/pickups/:id/status", authenticate, async (req, res) => {
  const parsed = z.object({ status: z.enum(["picked_up", "in_transit", "delivered"]) }).safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Choose a valid delivery status.");
  const current = account(req);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<import("mysql2").RowDataPacket[]>(`SELECT p.*,s.owner_user_id AS shelterOwner,d.item_type
      FROM pickup p JOIN shelter s ON s.id=p.shelter_id JOIN donation d ON d.id=p.donation_id WHERE p.id=? FOR UPDATE`, [req.params.id]);
    const pickup = rows[0] as SqlRow | undefined;
    if (!pickup) { await connection.rollback(); return fail(res, 404, "Pickup not found."); }
    if (current.role === "volunteer" && pickup.volunteer_id !== current.id) { await connection.rollback(); return fail(res, 403, "This pickup belongs to another volunteer."); }
    if (current.role === "shelter" && pickup.shelterOwner !== current.id) { await connection.rollback(); return fail(res, 403, "This delivery is not addressed to your shelter."); }
    if (!canTransitionPickup(pickup.status as PickupStatus, parsed.data.status as PickupStatus, current.role)) { await connection.rollback(); return fail(res, 409, "That status update is not allowed from the current stage."); }
    if (parsed.data.status === "picked_up") {
      await connection.execute("UPDATE pickup SET status='picked_up',picked_up_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='claimed'", [req.params.id]);
      await connection.execute("UPDATE donation SET status='picked_up',updated_at=CURRENT_TIMESTAMP WHERE id=?", [pickup.donation_id]);
    } else if (parsed.data.status === "in_transit") {
      await connection.execute("UPDATE pickup SET status='in_transit',in_transit_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='picked_up'", [req.params.id]);
      await connection.execute("UPDATE donation SET status='in_transit',updated_at=CURRENT_TIMESTAMP WHERE id=?", [pickup.donation_id]);
    } else {
      await connection.execute("UPDATE pickup SET status='delivered',delivered_at=CURRENT_TIMESTAMP,active_donation_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='in_transit'", [req.params.id]);
      await connection.execute("UPDATE donation SET status='delivered',reserved_by=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?", [pickup.donation_id]);
      await connection.execute("UPDATE shelter_need SET received_quantity=LEAST(required_quantity,received_quantity+?),updated_at=CURRENT_TIMESTAMP WHERE shelter_id=? AND item_type=?", [Number(pickup.quantity), pickup.shelter_id, pickup.item_type]);
    }
    await connection.execute("INSERT INTO activity (id,actor_user_id,entity_type,entity_id,action,details) VALUES (?,?, 'pickup', ?, ?, ?)", [newId("act"), current.id, req.params.id, `pickup_${parsed.data.status}`, `Delivery moved to ${parsed.data.status.replaceAll("_", " ")}`]);
    await connection.commit();
    if (parsed.data.status === "delivered") void notifyDonationEvent({ kind: "delivered", pickupId: String(req.params.id) });
    res.json({ ok: true, status: parsed.data.status });
  } catch (error) {
    await connection.rollback();
    safeError(res, error);
  } finally { connection.release(); }
});

router.post("/pickups/:id/cancel", authenticate, async (req, res) => {
  const current = account(req);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<import("mysql2").RowDataPacket[]>("SELECT * FROM pickup WHERE id=? FOR UPDATE", [req.params.id]);
    const pickup = rows[0] as SqlRow | undefined;
    if (!pickup) { await connection.rollback(); return fail(res, 404, "Pickup not found."); }
    if (current.role === "volunteer" && pickup.volunteer_id !== current.id) { await connection.rollback(); return fail(res, 403, "This pickup belongs to another volunteer."); }
    if (current.role !== "admin" && current.role !== "volunteer") { await connection.rollback(); return fail(res, 403, "Shelter accounts cannot cancel volunteer pickups."); }
    if (!canTransitionPickup(pickup.status as PickupStatus, "cancelled", current.role)) { await connection.rollback(); return fail(res, 409, "Only an active, not-yet-collected reservation can be cancelled."); }
    await connection.execute("UPDATE pickup SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP,active_donation_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?", [req.params.id]);
    await connection.execute("UPDATE donation SET status='available',available_quantity=quantity,reserved_by=NULL,reserved_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='reserved'", [pickup.donation_id]);
    await connection.execute("INSERT INTO activity (id,actor_user_id,entity_type,entity_id,action,details) VALUES (?,?, 'pickup', ?, 'pickup_cancelled', 'Reservation released to inventory')", [newId("act"), current.id, req.params.id]);
    await connection.commit();
    void notifyDonationEvent({ kind: "cancelled", pickupId: String(req.params.id) });
    res.json({ ok: true, status: "cancelled", released: true });
  } catch (error) {
    await connection.rollback();
    safeError(res, error);
  } finally { connection.release(); }
});

router.get("/admin/analytics", authenticate, requireRole("admin"), async (_req, res) => {
  try {
    const [categories, points, deliveryRows, demand] = await Promise.all([
      queryRows<SqlRow>("SELECT item_type AS itemType,COALESCE(SUM(quantity),0) AS quantity FROM donation GROUP BY item_type ORDER BY quantity DESC"),
      queryRows<SqlRow>("SELECT cp.name,COALESCE(SUM(d.quantity),0) AS quantity FROM collection_point cp LEFT JOIN donation d ON d.collection_point_id=cp.id GROUP BY cp.id ORDER BY quantity DESC"),
      queryRows<SqlRow>("SELECT delivered_at AS deliveredAt FROM pickup WHERE delivered_at IS NOT NULL ORDER BY delivered_at DESC LIMIT 1000"),
      queryRows<SqlRow>("SELECT n.item_type AS itemType,COALESCE(SUM(n.required_quantity),0) AS requiredQuantity,COALESCE(SUM(n.received_quantity),0) AS receivedQuantity FROM shelter_need n GROUP BY n.item_type ORDER BY requiredQuantity DESC"),
    ]);
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const deliveryCounts = new Map<string, number>();
    for (const row of deliveryRows) {
      const timestamp = new Date(row.deliveredAt);
      if (!Number.isNaN(timestamp.getTime()) && timestamp.getTime() >= cutoff) {
        const key = timestamp.toISOString().slice(0, 10);
        deliveryCounts.set(key, (deliveryCounts.get(key) ?? 0) + 1);
      }
    }
    const deliveries = [...deliveryCounts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date: new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" }), deliveries: count }));
    res.json({ categories, points, deliveries, demand });
  } catch (error) { safeError(res, error); }
});

router.post("/admin/donations", authenticate, requireRole("admin"), async (req, res) => {
  const schema = z.object({ collectionPointId: z.string().min(1), itemType: itemSchema, quantity: z.number().int().min(1).max(100000), instructions: z.string().max(2000).optional().default("") });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Enter a valid donation, type, quantity and collection point.");
  try {
    const id = `BR-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    await execute("INSERT INTO donation (id,collection_point_id,item_type,quantity,available_quantity,status,instructions,created_by) VALUES (?,?,?,?,?,'available',?,?)", [id, parsed.data.collectionPointId, parsed.data.itemType, parsed.data.quantity, parsed.data.quantity, parsed.data.instructions, account(req).id]);
    await execute("INSERT INTO activity (id,actor_user_id,entity_type,entity_id,action,details) VALUES (?,?, 'donation', ?, 'donation_added', ?)", [newId("act"), account(req).id, id, `${parsed.data.quantity} ${parsed.data.itemType} added`]);
    res.status(201).json({ id });
  } catch (error) { safeError(res, error); }
});

router.patch("/admin/donations/:id", authenticate, requireRole("admin"), async (req, res) => {
  const schema = z.object({ instructions: z.string().max(2000).optional(), quantity: z.number().int().min(1).max(100000).optional(), itemType: itemSchema.optional(), collectionPointId: z.string().min(1).optional() }).refine((v) => Object.keys(v).length > 0);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "No valid editable fields were provided.");
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const key of ["instructions", "quantity", "itemType", "collectionPointId"] as const) {
    const value = parsed.data[key];
    if (value === undefined) continue;
    sets.push(`${({ instructions: "instructions", quantity: "quantity", itemType: "item_type", collectionPointId: "collection_point_id" } as const)[key]}=?`);
    values.push(value);
    if (key === "quantity") sets.push("available_quantity=IF(status='available',?,available_quantity)"), values.push(value);
  }
  try {
    values.push(req.params.id);
    const result = await execute(`UPDATE donation SET ${sets.join(",")},updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='available'`, values);
    if (!result.affectedRows) return fail(res, 404, "Available donation not found; reserved or delivered inventory cannot be edited.");
    res.json({ ok: true });
  } catch (error) { safeError(res, error); }
});

router.delete("/admin/donations/:id", authenticate, requireRole("admin"), async (req, res) => {
  try {
    const result = await execute("DELETE FROM donation WHERE id=? AND status='available'", [req.params.id]);
    if (!result.affectedRows) return fail(res, 409, "Only an available donation can be removed. Release an active reservation first.");
    res.json({ ok: true });
  } catch (error) { safeError(res, error); }
});

router.post("/admin/collection-points", authenticate, requireRole("admin"), async (req, res) => {
  const schema = z.object({ name: z.string().trim().min(2).max(255), address: z.string().trim().min(5).max(500), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), contactName: z.string().max(255).optional().default(""), contactPhone: z.string().max(64).optional().default(""), instructions: z.string().max(2000).optional().default("") });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "Enter a point name, full address and valid map coordinates.");
  try {
    const id = newId("cp");
    await execute("INSERT INTO collection_point (id,name,address,latitude,longitude,contact_name,contact_phone,instructions) VALUES (?,?,?,?,?,?,?,?)", [id, parsed.data.name, parsed.data.address, parsed.data.latitude, parsed.data.longitude, parsed.data.contactName, parsed.data.contactPhone, parsed.data.instructions]);
    res.status(201).json({ id });
  } catch (error) { safeError(res, error); }
});

router.patch("/admin/collection-points/:id", authenticate, requireRole("admin"), async (req, res) => {
  const schema = z.object({ name: z.string().trim().min(2).max(255).optional(), address: z.string().trim().min(5).max(500).optional(), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), contactName: z.string().max(255).optional(), contactPhone: z.string().max(64).optional(), instructions: z.string().max(2000).optional() }).refine((v) => Object.keys(v).length > 0);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "No valid point changes were provided.");
  const columns: Record<string, string> = { name: "name", address: "address", latitude: "latitude", longitude: "longitude", contactName: "contact_name", contactPhone: "contact_phone", instructions: "instructions" };
  const entries = Object.entries(parsed.data).filter(([, value]) => value !== undefined);
  try {
    const result = await execute(`UPDATE collection_point SET ${entries.map(([key]) => `${columns[key]}=?`).join(",")} WHERE id=?`, [...entries.map(([, value]) => value), req.params.id]);
    if (!result.affectedRows) return fail(res, 404, "Collection point not found.");
    res.json({ ok: true });
  } catch (error) { safeError(res, error); }
});

router.delete("/admin/collection-points/:id", authenticate, requireRole("admin"), async (req, res) => {
  try {
    const count = (await queryRows<SqlRow>("SELECT COUNT(*) AS count FROM donation WHERE collection_point_id=?", [req.params.id]))[0]?.count ?? 0;
    if (Number(count) > 0) return fail(res, 409, "This point still has donation records. Move or resolve them before deleting it.");
    const result = await execute("DELETE FROM collection_point WHERE id=?", [req.params.id]);
    if (!result.affectedRows) return fail(res, 404, "Collection point not found.");
    res.json({ ok: true });
  } catch (error) { safeError(res, error); }
});

router.get("/admin/users", authenticate, requireRole("admin"), async (_req, res) => {
  try {
    const users = await queryRows<SqlRow>("SELECT u.id,u.name,u.email,u.role,u.createdAt,p.phone,p.address FROM `user` u LEFT JOIN user_profile p ON p.user_id=u.id ORDER BY u.createdAt DESC");
    res.json(users);
  } catch (error) { safeError(res, error); }
});

export { router as apiRouter };
