const base = process.env.MANUS_WEBDEV_TEST_BASE_URL;
if (!base) throw new Error("Run inside manus-webdev-test --server.");

function cookieFrom(response) {
  const values = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get("set-cookie") ?? ""];
  const cookie = values.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
  if (!cookie) throw new Error(`No session cookie returned (HTTP ${response.status}).`);
  return cookie;
}
async function call(path, { cookie, method = "GET", body } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
}
async function register(email, name, role, extra = {}) {
  const result = await call("/api/register", { method: "POST", body: { name, email, password: "ReserveTest21!", role, ...extra } });
  if (result.status !== 201) throw new Error(`Registration failed (${result.status}): ${result.json.error}`);
  return { user: result.json.user, cookie: cookieFrom({ headers: { getSetCookie: () => [result.json.cookie ?? ""] } }) };
}
// Register API returns Set-Cookie; keep the Response itself to extract it.
async function createAccount(email, name, role, extra = {}) {
  const response = await fetch(`${base}/api/register`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ name, email, password: "ReserveTest21!", role, ...extra }) });
  const json = await response.json();
  if (response.status !== 201) throw new Error(`Registration failed (${response.status}): ${json.error}`);
  return { user: json.user, cookie: cookieFrom(response) };
}
async function signIn(email, password = "WarmthDemo26!") {
  const response = await fetch(`${base}/api/auth/sign-in/email`, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const json = await response.json();
  if (!response.ok) throw new Error(`Sign-in failed for ${email}: ${json.message ?? response.status}`);
  return cookieFrom(response);
}
function assert(ok, message) { if (!ok) throw new Error(message); }

const health = await call("/api/health");
assert(health.status === 200 && health.json.ok, "API health check failed.");
const tag = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
const admin = await signIn("admin@blanketrun.demo");
const seededStock = await call("/api/donations?status=available", { cookie: admin });
for (const donation of seededStock.json.filter((row) => row.itemType === "blankets")) {
  const removed = await call(`/api/admin/donations/${encodeURIComponent(donation.id)}`, { cookie: admin, method: "DELETE" });
  assert(removed.status === 200, `Could not isolate preseeded blanket stock: ${removed.json.error}`);
}
const shelter = await createAccount(`hackathon-shelter-${tag}@example.test`, "Hackathon Shelter", "shelter", { shelterName: `100 Blanket Demo ${tag}`, address: "1 Winter Drive, Bengaluru", phone: "9000012345" });
const volunteerA = await createAccount(`hackathon-a-${tag}@example.test`, "Volunteer A", "volunteer");
const volunteerB = await createAccount(`hackathon-b-${tag}@example.test`, "Volunteer B", "volunteer");
const shelterRows = await call("/api/shelters", { cookie: shelter.cookie });
const destination = shelterRows.json.find((row) => row.ownerUserId === shelter.user.id);
assert(destination, "New shelter account did not create its owned shelter profile.");
const needs = await call(`/api/shelters/${encodeURIComponent(destination.id)}/needs`, { cookie: shelter.cookie, method: "PATCH", body: { needs: [{ itemType: "blankets", requiredQuantity: 100 }] } });
assert(needs.status === 200, `Shelter could not request 100 blankets: ${needs.json.error}`);
const pointA = await call("/api/admin/collection-points", { cookie: admin, method: "POST", body: { name: `Demo North ${tag}`, address: "10 Winter Drive, Bengaluru", latitude: 12.9500, longitude: 77.6000 } });
const pointB = await call("/api/admin/collection-points", { cookie: admin, method: "POST", body: { name: `Demo South ${tag}`, address: "20 Winter Drive, Bengaluru", latitude: 12.9510, longitude: 77.6010 } });
assert(pointA.status === 201 && pointB.status === 201, "Could not create the two demo collection points.");
for (const [pointId, quantity] of [[pointA.json.id, 60], [pointB.json.id, 40]]) {
  const donation = await call("/api/admin/donations", { cookie: admin, method: "POST", body: { collectionPointId: pointId, itemType: "blankets", quantity, instructions: "Hackathon demonstration bundle" } });
  assert(donation.status === 201, `Could not create ${quantity}-blanket demo bundle: ${donation.json.error}`);
}
const matches = await call("/api/matches", { cookie: volunteerA.cookie });
const match = matches.json.find((row) => row.shelterId === destination.id && row.itemType === "blankets");
assert(match && match.totalMatchedQuantity === 100 && match.bundles.length === 2, `Matcher did not combine 60 + 40 for 100: ${JSON.stringify(match)}`);
const selected = match.bundles.find((bundle) => bundle.suggestedQuantity === 60);
assert(selected, "Matcher did not recommend the 60-blanket point as a bundle.");
const [claimA, claimB] = await Promise.all([
  call("/api/pickups", { cookie: volunteerA.cookie, method: "POST", body: { donationId: selected.id, shelterId: destination.id } }),
  call("/api/pickups", { cookie: volunteerB.cookie, method: "POST", body: { donationId: selected.id, shelterId: destination.id } }),
]);
assert([claimA.status, claimB.status].sort().join(",") === "201,409", `Concurrent claims did not yield exactly one 201 and one 409: ${claimA.status},${claimB.status}`);
const winnerCookie = claimA.status === 201 ? volunteerA.cookie : volunteerB.cookie;
const pickupId = claimA.status === 201 ? claimA.json.pickupId : claimB.json.pickupId;
for (const status of ["picked_up", "in_transit"]) {
  const step = await call(`/api/pickups/${encodeURIComponent(pickupId)}/status`, { cookie: winnerCookie, method: "PATCH", body: { status } });
  assert(step.status === 200 && step.json.status === status, `Could not progress to ${status}: ${step.json.error}`);
}
const receipt = await call(`/api/pickups/${encodeURIComponent(pickupId)}/status`, { cookie: shelter.cookie, method: "PATCH", body: { status: "delivered" } });
assert(receipt.status === 200, `Shelter receipt failed: ${receipt.json.error}`);
const afterShelter = await call("/api/shelters", { cookie: shelter.cookie });
const updatedShelter = afterShelter.json.find((row) => row.id === destination.id);
const received = updatedShelter?.needs.find((need) => need.itemType === "blankets")?.receivedQuantity;
assert(Number(received) === 60, `Shelter received quantity should rise by 60, observed ${received}.`);
const summary = await call("/api/summary", { cookie: admin });
const analytics = await call("/api/admin/analytics", { cookie: admin });
assert(summary.status === 200 && Number(summary.json.totalBundles) >= 2 && Number(summary.json.completedDeliveries) >= 1, "Admin summary did not reflect the new bundles and completed receipt.");
assert(analytics.status === 200 && analytics.json.categories.some((row) => row.itemType === "blankets"), `Admin analytics did not include the blanket donation mix: ${JSON.stringify(analytics)}`);

console.log(JSON.stringify({ result: "PASS", scenario: "100 blanket need matched with 60 + 40 across two collection points", assertions: ["volunteer and shelter registrations created role-owned workspaces", "two collection points contributed exactly 60 and 40 blankets", "distance matcher combined both points to satisfy the 100 blanket requirement", "simultaneous Volunteer A/B claims produced one HTTP 201 and one HTTP 409", "winner progressed through pickup and transit; destination shelter confirmed delivery", "shelter received quantity increased by exactly 60", "admin summary and category analytics reflected persisted records"] }, null, 2));
