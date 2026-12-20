import { auth } from "../auth.js";
import { execute, queryRows } from "../database.js";

const demoPassword = "WarmthDemo26!";
const demoUsers = [
  { email: "volunteer@blanketrun.demo", name: "Aarav Mehta", role: "volunteer", phone: "+91 90000 10001" },
  { email: "volunteer2@blanketrun.demo", name: "Ishaan Kapoor", role: "volunteer", phone: "+91 90000 10004" },
  { email: "volunteer3@blanketrun.demo", name: "Tara Menon", role: "volunteer", phone: "+91 90000 10005" },
  { email: "volunteer4@blanketrun.demo", name: "Kabir Joshi", role: "volunteer", phone: "+91 90000 10006" },
  { email: "volunteer5@blanketrun.demo", name: "Anaya Iyer", role: "volunteer", phone: "+91 90000 10007" },
  { email: "shelter@blanketrun.demo", name: "Mira Shah", role: "shelter", phone: "+91 90000 10002" },
  { email: "admin@blanketrun.demo", name: "Nandini Rao", role: "admin", phone: "+91 90000 10003" },
] as const;

export async function seedDemoData(): Promise<void> {
  if (process.env.APP_DEMO_MODE !== "true" || process.env.NODE_ENV === "production") return;

  const accountIds = new Map<string, string>();
  for (const demo of demoUsers) {
    const existing = (await queryRows<{ id: string; role: string }>("SELECT id, role FROM `user` WHERE email = ? LIMIT 1", [demo.email]))[0];
    if (existing) {
      accountIds.set(demo.email, existing.id);
      if (existing.role !== demo.role) await execute("UPDATE `user` SET role = ? WHERE id = ?", [demo.role, existing.id]);
    } else {
      const created = await auth.api.signUpEmail({ body: { name: demo.name, email: demo.email, password: demoPassword } });
      accountIds.set(demo.email, created.user.id);
      await execute("UPDATE `user` SET role = ?, emailVerified = true WHERE id = ?", [demo.role, created.user.id]);
    }
    await execute("INSERT INTO user_profile (user_id, phone, address) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE phone = VALUES(phone)", [accountIds.get(demo.email), demo.phone, "Bengaluru, Karnataka — demo profile"]);
  }

  const pointCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM collection_point"))[0]?.count ?? 0;
  if (Number(pointCount) === 0) {
    const points = [
      ["cp-indiranagar", "Warmth Hub · Indiranagar", "12th Main Road, Indiranagar, Bengaluru", 12.9784, 77.6408, "Front desk, 9am–6pm"],
      ["cp-mg-road", "Neighbourhood Pantry · MG Road", "Brigade Road, Ashok Nagar, Bengaluru", 12.9756, 77.6068, "Use the side entrance; ask for the winter shelf"],
      ["cp-whitefield", "Community Hall · Whitefield", "ITPL Main Road, Whitefield, Bengaluru", 12.9698, 77.7500, "Loading bay on the east side"],
      ["cp-jayanagar", "Southside Care Point · Jayanagar", "4th Block, Jayanagar, Bengaluru", 12.9250, 77.5838, "Ring bell at reception"],
    ] as const;
    for (const [id, name, address, lat, lng, instructions] of points) {
      await execute("INSERT INTO collection_point (id, name, address, latitude, longitude, instructions) VALUES (?, ?, ?, ?, ?, ?)", [id, name, address, lat, lng, instructions]);
    }
  }

  const shelterCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM shelter"))[0]?.count ?? 0;
  if (Number(shelterCount) === 0) {
    await execute("INSERT INTO shelter (id, owner_user_id, name, address, latitude, longitude, contact_name, contact_phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
      "sh-asha", accountIds.get("shelter@blanketrun.demo"), "Asha Winter Shelter", "5th Cross, Ashok Nagar, Bengaluru", 12.9719, 77.6075, "Mira Shah", "+91 90000 10002",
    ]);
    await execute("INSERT INTO shelter (id, owner_user_id, name, address, latitude, longitude, contact_name, contact_phone) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)", [
      "sh-night-haven", "Night Haven Collective", "Ulsoor Road, Bengaluru", 12.9916, 77.6740, "Community desk", "+91 90000 10012",
    ]);
    await execute("INSERT INTO shelter (id, owner_user_id, name, address, latitude, longitude, contact_name, contact_phone) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)", [
      "sh-sunrise", "Sunrise Night Care", "Koramangala 5th Block, Bengaluru", 12.9352, 77.6245, "Community desk", "+91 90000 10013",
    ]);
    await execute("INSERT INTO shelter (id, owner_user_id, name, address, latitude, longitude, contact_name, contact_phone) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)", [
      "sh-open-arms", "Open Arms Transit Home", "Malleshwaram, Bengaluru", 13.0035, 77.5700, "Community desk", "+91 90000 10014",
    ]);
  } else {
    await execute("UPDATE shelter SET owner_user_id = ? WHERE id = 'sh-asha' AND owner_user_id IS NULL", [accountIds.get("shelter@blanketrun.demo")]);
  }

  const needCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM shelter_need"))[0]?.count ?? 0;
  if (Number(needCount) === 0) {
    const needs = [
      ["need-asha-blankets", "sh-asha", "blankets", 100, 40],
      ["need-asha-jackets", "sh-asha", "jackets", 50, 20],
      ["need-asha-sweaters", "sh-asha", "sweaters", 35, 8],
      ["need-night-blankets", "sh-night-haven", "blankets", 80, 18],
      ["need-night-jackets", "sh-night-haven", "jackets", 45, 12],
      ["need-night-shawls", "sh-night-haven", "shawls", 30, 6],
      ["need-sunrise-blankets", "sh-sunrise", "blankets", 70, 0],
      ["need-sunrise-sweaters", "sh-sunrise", "sweaters", 40, 0],
      ["need-open-arms-jackets", "sh-open-arms", "jackets", 60, 0],
      ["need-open-arms-shawls", "sh-open-arms", "shawls", 35, 0],
    ] as const;
    for (const need of needs) await execute("INSERT INTO shelter_need (id, shelter_id, item_type, required_quantity, received_quantity) VALUES (?, ?, ?, ?, ?)", [...need]);
  }

  const donationCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM donation"))[0]?.count ?? 0;
  if (Number(donationCount) === 0) {
    const donations = [
      ["BR-2401", "cp-indiranagar", "blankets", 30, "Folded by size; pickup from the front desk"],
      ["BR-2402", "cp-mg-road", "blankets", 25, "Ask for the winter donation crate"],
      ["BR-2403", "cp-whitefield", "jackets", 20, "Mixed adult sizes, bagged and labelled"],
      ["BR-2404", "cp-jayanagar", "sweaters", 16, "Clean, sorted sweaters in two cartons"],
      ["BR-2405", "cp-indiranagar", "jackets", 12, "Mostly medium and large sizes"],
      ["BR-2406", "cp-mg-road", "shawls", 18, "New and gently used, individually wrapped"],
      ["BR-2407", "cp-whitefield", "blankets", 14, "Wool blankets, collected this morning"],
      ["BR-2408", "cp-jayanagar", "blankets", 22, "Cotton and fleece, packed together"],
      ["BR-2409", "cp-indiranagar", "sweaters", 24, "Sorted adult sweaters, demo delivery completed"],
      ["BR-2410", "cp-mg-road", "jackets", 18, "Warm jackets, reserved for demo route"],
      ["BR-2411", "cp-whitefield", "shawls", 15, "Wrapped shawls for shelter distribution"],
      ["BR-2412", "cp-jayanagar", "winter clothing", 28, "Mixed winter clothing, labelled by size"],
      ["BR-2413", "cp-indiranagar", "blankets", 35, "Fleece blankets, packed and ready"],
      ["BR-2414", "cp-mg-road", "sweaters", 20, "Clean sweaters in sealed bags"],
      ["BR-2415", "cp-whitefield", "jackets", 26, "Winter jackets, sorted by size"],
    ] as const;
    for (const [id, pointId, itemType, quantity, instructions] of donations) {
      await execute("INSERT INTO donation (id, collection_point_id, item_type, quantity, available_quantity, status, instructions) VALUES (?, ?, ?, ?, ?, 'available', ?)", [id, pointId, itemType, quantity, quantity, instructions]);
    }
  }

  const pickupCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM pickup"))[0]?.count ?? 0;
  if (Number(pickupCount) === 0) {
    const volunteerId = accountIds.get("volunteer@blanketrun.demo");
    const volunteer2Id = accountIds.get("volunteer2@blanketrun.demo");
    await execute("UPDATE donation SET status='delivered', available_quantity=0 WHERE id='BR-2409'");
    await execute("INSERT INTO pickup (id, donation_id, volunteer_id, shelter_id, quantity, status, delivered_at) VALUES (?, ?, ?, ?, ?, 'delivered', CURRENT_TIMESTAMP)", ["pk-demo-delivered", "BR-2409", volunteerId, "sh-asha", 24]);
    await execute("UPDATE shelter_need SET received_quantity=LEAST(required_quantity, received_quantity+24) WHERE shelter_id='sh-asha' AND item_type='sweaters'");
    await execute("UPDATE donation SET status='reserved', available_quantity=0, reserved_by=?, reserved_at=CURRENT_TIMESTAMP WHERE id='BR-2410'", [volunteer2Id]);
    await execute("INSERT INTO pickup (id, donation_id, volunteer_id, shelter_id, quantity, status, active_donation_id, idempotency_key) VALUES (?, ?, ?, ?, ?, 'claimed', ?, ?)", ["pk-demo-active", "BR-2410", volunteer2Id, "sh-night-haven", 18, "BR-2410", "demo-pk-2410"]);
  }

  const activityCount = (await queryRows<{ count: number }>("SELECT COUNT(*) AS count FROM activity"))[0]?.count ?? 0;
  if (Number(activityCount) === 0) {
    const adminId = accountIds.get("admin@blanketrun.demo");
    const sample = [
      ["act-demo-1", adminId, "donation", "BR-2401", "donation_added", "30 blankets added at Warmth Hub"],
      ["act-demo-2", adminId, "shelter", "sh-asha", "needs_updated", "Asha Winter Shelter needs refreshed"],
      ["act-demo-3", adminId, "donation", "BR-2403", "donation_added", "20 jackets added in Whitefield"],
    ] as const;
    for (const entry of sample) await execute("INSERT INTO activity (id, actor_user_id, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?, ?)", [...entry]);
  }
}
