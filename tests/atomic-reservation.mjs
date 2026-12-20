const base = process.env.MANUS_WEBDEV_TEST_BASE_URL;
if (!base) throw new Error("MANUS_WEBDEV_TEST_BASE_URL is required; run this script inside manus-webdev-test --server.");

function cookieFrom(response) {
  const setCookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""];
  const cookie = setCookies.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
  if (!cookie) throw new Error(`Authentication response did not set a cookie (HTTP ${response.status}).`);
  return cookie;
}

async function call(path, { cookie, method = "GET", body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json().catch(() => ({}));
  return { response, json };
}

async function register(email, name) {
  const { response, json } = await call("/api/register", {
    method: "POST",
    body: { name, email, password: "ReserveTest21!", role: "volunteer", phone: "9000012345" },
  });
  if (response.status !== 201) throw new Error(`Volunteer registration failed (${response.status}): ${json.error ?? "no error detail"}`);
  return { id: json.user.id, cookie: cookieFrom(response) };
}

async function signIn(email, password) {
  const { response, json } = await call("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
  if (!response.ok) throw new Error(`Sign-in failed for a seeded test account (${response.status}): ${json.message ?? json.error ?? "unknown"}`);
  return cookieFrom(response);
}

const health = await call("/api/health");
if (!health.response.ok || health.json.ok !== true) throw new Error("Isolated API health endpoint is not ready.");

const unique = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const [volunteerA, volunteerB] = await Promise.all([
  register(`claim-a-${unique}@example.test`, "Claim Test A"),
  register(`claim-b-${unique}@example.test`, "Claim Test B"),
]);
const shelterCookie = await signIn("shelter@blanketrun.demo", "WarmthDemo26!");
const ownShelter = await call("/api/me", { cookie: shelterCookie });
const shelterList = await call("/api/shelters", { cookie: shelterCookie });
const destination = shelterList.json.find((shelter) => shelter.ownerUserId === ownShelter.json.user.id);
if (!destination) throw new Error("The seeded shelter account has no owned destination in the isolated database.");

const inventory = await call("/api/donations?status=available", { cookie: volunteerA.cookie });
const target = inventory.json.find((donation) => donation.status === "available");
if (!target) throw new Error("The isolated demo seed did not provide an available donation bundle.");

const [claimA, claimB] = await Promise.all([
  call("/api/pickups", { cookie: volunteerA.cookie, method: "POST", body: { donationId: target.id, shelterId: destination.id } }),
  call("/api/pickups", { cookie: volunteerB.cookie, method: "POST", body: { donationId: target.id, shelterId: destination.id } }),
]);
const outcomes = [claimA, claimB];
const winners = outcomes.filter((result) => result.response.status === 201);
const conflicts = outcomes.filter((result) => result.response.status === 409);
if (winners.length !== 1 || conflicts.length !== 1) {
  throw new Error(`Atomic claim failed: expected one HTTP 201 and one HTTP 409; received ${outcomes.map((r) => r.response.status).join(", ")}.`);
}
if (!/already been reserved|already been claimed/i.test(conflicts[0].json.error ?? "")) throw new Error("The losing volunteer did not receive the expected reservation conflict message.");
const winnerIndex = outcomes.indexOf(winners[0]);
const winner = winnerIndex === 0 ? volunteerA : volunteerB;
const loser = winnerIndex === 0 ? volunteerB : volunteerA;
const pickupId = winners[0].json.pickupId;
if (!pickupId) throw new Error("Successful reservation did not return a pickup ID.");

const loserHistory = await call("/api/pickups", { cookie: loser.cookie });
if (!loserHistory.response.ok || loserHistory.json.length !== 0) throw new Error("The losing volunteer unexpectedly received a pickup record.");
for (const status of ["picked_up", "in_transit"]) {
  const advanced = await call(`/api/pickups/${encodeURIComponent(pickupId)}/status`, { cookie: winner.cookie, method: "PATCH", body: { status } });
  if (!advanced.response.ok || advanced.json.status !== status) throw new Error(`Volunteer could not move the pickup to ${status}: ${advanced.json.error ?? advanced.response.status}.`);
}
const lateCancel = await call(`/api/pickups/${encodeURIComponent(pickupId)}/cancel`, { cookie: winner.cookie, method: "POST" });
if (lateCancel.response.status !== 409) throw new Error("A volunteer was allowed to cancel after marking the bundle collected.");
const received = await call(`/api/pickups/${encodeURIComponent(pickupId)}/status`, { cookie: shelterCookie, method: "PATCH", body: { status: "delivered" } });
if (!received.response.ok || received.json.status !== "delivered") throw new Error(`The destination shelter could not confirm receipt: ${received.json.error ?? received.response.status}.`);

const remaining = await call("/api/donations?status=available", { cookie: loser.cookie });
const releasable = remaining.json.find((donation) => donation.id !== target.id);
if (!releasable) throw new Error("No second donation available to verify administrator release.");
const secondClaim = await call("/api/pickups", { cookie: loser.cookie, method: "POST", body: { donationId: releasable.id, shelterId: destination.id } });
if (secondClaim.response.status !== 201) throw new Error(`Second isolated reservation failed: ${secondClaim.json.error ?? secondClaim.response.status}.`);
const adminCookie = await signIn("admin@blanketrun.demo", "WarmthDemo26!");
const release = await call(`/api/pickups/${encodeURIComponent(secondClaim.json.pickupId)}/cancel`, { cookie: adminCookie, method: "POST" });
if (!release.response.ok || release.json.released !== true) throw new Error(`Admin could not release an uncollected reservation: ${release.json.error ?? release.response.status}.`);
const restored = await call(`/api/donations?status=available`, { cookie: adminCookie });
if (!restored.json.some((donation) => donation.id === releasable.id)) throw new Error("Released reservation was not restored to available inventory.");

console.log(JSON.stringify({
  result: "PASS",
  assertions: [
    "empty database migrations and sample seeding complete",
    "two simultaneous volunteer claims: exactly one success and one clear 409 conflict",
    "losing volunteer has no pickup record",
    "pickup advances through collection and transit",
    "volunteer cannot cancel after collection",
    "destination shelter confirms receipt",
    "administrator releases an uncollected reservation and inventory is restored",
  ],
}, null, 2));
