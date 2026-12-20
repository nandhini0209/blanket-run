import { pool } from "./database.js";

const statements = [
  `CREATE TABLE IF NOT EXISTS \`user\` (
    id varchar(36) NOT NULL PRIMARY KEY,
    name varchar(255) NOT NULL,
    email varchar(255) NOT NULL,
    emailVerified boolean NOT NULL DEFAULT false,
    image text NULL,
    createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    role varchar(32) NOT NULL DEFAULT 'volunteer',
    UNIQUE KEY user_email_unique (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`session\` (
    id varchar(36) NOT NULL PRIMARY KEY,
    expiresAt timestamp NOT NULL,
    token varchar(255) NOT NULL,
    createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ipAddress varchar(255) NULL,
    userAgent text NULL,
    userId varchar(36) NOT NULL,
    UNIQUE KEY session_token_unique (token),
    KEY session_user_id_idx (userId)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`account\` (
    id varchar(36) NOT NULL PRIMARY KEY,
    accountId varchar(255) NOT NULL,
    providerId varchar(255) NOT NULL,
    userId varchar(36) NOT NULL,
    accessToken text NULL,
    refreshToken text NULL,
    idToken text NULL,
    accessTokenExpiresAt timestamp NULL,
    refreshTokenExpiresAt timestamp NULL,
    scope text NULL,
    password text NULL,
    createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY account_user_id_idx (userId)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS verification (
    id varchar(36) NOT NULL PRIMARY KEY,
    identifier varchar(255) NOT NULL,
    value varchar(255) NOT NULL,
    expiresAt timestamp NOT NULL,
    createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY verification_identifier_idx (identifier)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS user_profile (
    user_id varchar(36) NOT NULL PRIMARY KEY,
    phone varchar(64) NULL,
    address varchar(500) NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS collection_point (
    id varchar(64) NOT NULL PRIMARY KEY,
    name varchar(255) NOT NULL,
    address varchar(500) NOT NULL,
    latitude decimal(10,7) NOT NULL,
    longitude decimal(10,7) NOT NULL,
    contact_name varchar(255) NULL,
    contact_phone varchar(64) NULL,
    instructions text NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY collection_point_location_idx (latitude, longitude)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS shelter (
    id varchar(64) NOT NULL PRIMARY KEY,
    owner_user_id varchar(36) NULL,
    name varchar(255) NOT NULL,
    address varchar(500) NOT NULL,
    latitude decimal(10,7) NULL,
    longitude decimal(10,7) NULL,
    location_verified boolean NOT NULL DEFAULT false,
    contact_name varchar(255) NULL,
    contact_phone varchar(64) NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY shelter_owner_idx (owner_user_id),
    KEY shelter_location_idx (latitude, longitude)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS shelter_need (
    id varchar(64) NOT NULL PRIMARY KEY,
    shelter_id varchar(64) NOT NULL,
    item_type varchar(64) NOT NULL,
    required_quantity int unsigned NOT NULL DEFAULT 0,
    received_quantity int unsigned NOT NULL DEFAULT 0,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY shelter_item_unique (shelter_id, item_type),
    KEY shelter_need_shelter_idx (shelter_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS donation (
    id varchar(64) NOT NULL PRIMARY KEY,
    collection_point_id varchar(64) NOT NULL,
    item_type varchar(64) NOT NULL,
    quantity int unsigned NOT NULL,
    available_quantity int unsigned NOT NULL,
    status varchar(24) NOT NULL DEFAULT 'available',
    instructions text NULL,
    created_by varchar(36) NULL,
    reserved_by varchar(36) NULL,
    reserved_at timestamp NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY donation_status_type_idx (status, item_type),
    KEY donation_point_status_idx (collection_point_id, status),
    CHECK (available_quantity <= quantity)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS pickup (
    id varchar(64) NOT NULL PRIMARY KEY,
    donation_id varchar(64) NOT NULL,
    active_donation_id varchar(64) NULL,
    volunteer_id varchar(36) NOT NULL,
    shelter_id varchar(64) NOT NULL,
    quantity int unsigned NOT NULL,
    status varchar(24) NOT NULL,
    claimed_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    picked_up_at timestamp NULL,
    in_transit_at timestamp NULL,
    delivered_at timestamp NULL,
    cancelled_at timestamp NULL,
    idempotency_key varchar(128) NULL,
    updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY pickup_volunteer_history_idx (volunteer_id, claimed_at),
    KEY pickup_shelter_status_idx (shelter_id, status),
    KEY pickup_donation_status_idx (donation_id, status),
    UNIQUE KEY pickup_one_active_per_bundle (active_donation_id),
    UNIQUE KEY pickup_idempotency_key_unique (idempotency_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS activity (
    id varchar(64) NOT NULL PRIMARY KEY,
    actor_user_id varchar(36) NULL,
    entity_type varchar(32) NOT NULL,
    entity_id varchar(64) NOT NULL,
    action varchar(64) NOT NULL,
    details text NULL,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY activity_created_idx (created_at),
    KEY activity_actor_idx (actor_user_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const additiveStatements = [
  "ALTER TABLE shelter MODIFY latitude decimal(10,7) NULL",
  "ALTER TABLE shelter MODIFY longitude decimal(10,7) NULL",
  "ALTER TABLE shelter ADD COLUMN location_verified boolean NOT NULL DEFAULT false",
  "ALTER TABLE pickup ADD COLUMN idempotency_key varchar(128) NULL",
  "ALTER TABLE pickup ADD UNIQUE KEY pickup_idempotency_key_unique (idempotency_key)",
];

export async function migrate(): Promise<void> {
  const connection = await pool.getConnection();
  try {
    for (const statement of statements) await connection.query(statement);
    for (const statement of additiveStatements) {
      try { await connection.query(statement); }
      catch (error) {
        const code = error && typeof error === "object" && "code" in error ? String((error as { code?: string }).code) : "";
        if (!["ER_DUP_FIELDNAME", "ER_DUP_KEYNAME", "ER_DUP_ENTRY"].includes(code)) throw error;
      }
    }
  } finally {
    connection.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate().then(async () => {
    console.info("Database schema is ready.");
    await pool.end();
  }).catch(async (error: unknown) => {
    console.error("Database migration failed:", error instanceof Error ? error.message : "unknown error");
    await pool.end();
    process.exitCode = 1;
  });
}
