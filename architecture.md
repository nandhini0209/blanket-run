# Blanket Run — Architecture & Design

## Implementation architecture
- **Client:** React + TypeScript, Vite, React Router, responsive CSS design tokens, Recharts, Leaflet + OpenStreetMap tiles (with attribution). Browser routes remain relative.
- **API:** Express 5 REST API. Better Auth owns email/password hashing and session lifecycle; API authorization resolves roles from persisted user records. Routes enforce role and ownership checks.
- **Demo persistence:** Managed MySQL-compatible project database via `mysql2` and Drizzle adapter for Better Auth. Product data uses parameterized SQL and explicit transactions. Idempotent `CREATE TABLE IF NOT EXISTS` setup precedes the separately gated, development-only demo seed.
- **AWS boundary:** `server/adapters/aws` exposes narrow notification/storage integration points. Its current implementation is an explicit mock for development. Product repository design and the documented target architecture are not represented as deployed AWS services.
- **Concurrency:** Claim performs a conditional update of an `available` donation inside a database transaction, then inserts exactly one pickup. The affected-row count is checked before the transaction can commit. A unique active-pickup constraint is an additional guard.
- **Testing:** pure unit tests for matching and pickup transitions plus isolated integration tests for database writes/migrations. Do not use the shared managed database for destructive test flows.

## Product structure
`src/pages` owns user-facing routes; `src/components` owns shared navigation, stat cards, forms and the map. `server/routes` owns HTTP endpoints; `server/services` owns matching and seed orchestration; `server/adapters/aws` owns mock external effects; `server/migrate.ts` owns additive database schema setup.

## Product data entities
- `user` (Better Auth): identity, verified email, role (`volunteer`, `shelter`, `admin`). Public registration cannot set admin.
- `user_profile`: phone, address and account metadata.
- `collection_point`: name, address, latitude/longitude, contact and instructions.
- `donation`: collection point, item type, total/available quantity, status and added timestamp.
- `shelter`: profile and coordinates.
- `shelter_need`: per-shelter item requirement and received quantity.
- `pickup`: one volunteer, donation and shelter; state and timestamps.
- `activity`: auditable operational event used by the dashboards.

## Design system
### Design movement
**Contemporary civic editorial**—the calm precision of a neighborhood service with the tactile warmth of a winter community campaign.

### Core principles
1. Show actionable availability before abstract impact.
2. Use reassuring, plain language around status and ownership.
3. Keep every workflow legible on a phone, in the field.
4. Treat shelter demand and donor inventory as equal sides of the same story.

### Color philosophy
Cream backgrounds keep long dashboards warm and readable; deep forest green signals reliable action; muted orange marks warmth and urgency without turning needs into alarm; ink and sage neutrals preserve data contrast. Brand green: `#183F31`; warm cream: `#F7F5EF`; ember: `#E58348`; soft sage: `#E6EEE7`.

### Layout paradigm
A left-rail operations workspace opens into a broad, asymmetrical main column: compact metrics sit above an expansive live map and the next action. The landing page uses a human-scale split hero and small editorial sections rather than a centered template grid. On mobile, the rail becomes a bottom tab bar and data cards stack in task order.

### Signature elements
A rounded woven-knot/snowflake mark; small orange “warmth” status dots; progress tracks that resemble stitched seams.

### Interaction philosophy
Actions confirm their consequence, stale inventory is handled by the server rather than a disabled button, and users receive clear recovery options. Motion is brief and restrained; all state changes remain accessible without animation.

### Typography
Manrope for headlines and display numerals; DM Sans for interface copy, controls, and tables. Use a compact label hierarchy, comfortable body line-height, and tabular numerals in quantities.

### Brand essence and voice
A neighborhood logistics layer that turns winter supplies into verified deliveries. Personality: neighborly, capable, transparent. Headlines are direct and hopeful; action copy says what happens next. Examples: “A warmer night starts with one pickup.” “The bundle is reserved for you—here’s where to collect it.”

### Logo and signature color
A custom simple snowflake/stitched-blanket glyph inside a forest-green roundel, paired with the BLANKET RUN wordmark. Signature color: deep forest green `#183F31`.

## AWS integration boundary
See `docs/AWS_ARCHITECTURE.md` for the architecture diagram, DynamoDB item/key patterns, atomic reservation condition, and credentialed deployment checklist. Live AWS services require the project owner’s AWS account/configuration and are intentionally not claimed as connected here.
