# Blanket Run

A responsive winter-donation coordination app for volunteers, collection points, and shelters. This repository includes a working React/Express demo, authenticated role-aware API, persistent MySQL-compatible demo data, duplicate-safe pickup reservations, matching, an interactive sample map, and AWS connection documentation.

## Current integration status
AWS credentials were not configured for this build. The current preview uses the project-managed MySQL-compatible database and an explicit mock integration boundary for notifications and future AWS services. It is not connected to Cognito, DynamoDB, Lambda, API Gateway, SNS, Step Functions, EventBridge, S3, or Amplify. See [`docs/AWS_ARCHITECTURE.md`](docs/AWS_ARCHITECTURE.md) for the target design and migration steps.

## Development

Prerequisites: Node.js 20+, pnpm 11+, and a MySQL-compatible database. In the managed project runtime, `DATABASE_URL` is provided by the project database capability.

```bash
pnpm install
pnpm db:migrate
pnpm dev
```

The dev server runs the API and Vite on port 3000. It creates development demo users/sample rows only when `APP_DEMO_MODE=true`; `pnpm dev` sets this flag. Use `pnpm typecheck`, `pnpm test`, and `pnpm build` for checks.

For migration and full-stack HTTP checks, use the isolated database runner so validation never writes to the shared managed database:

```bash
manus-webdev-test run --empty-db --setup "pnpm db:migrate" --server "pnpm dev" -- node tests/atomic-reservation.mjs
```

The race test concurrently submits two volunteer claims for one bundle and asserts exactly one success and one HTTP 409 conflict. It then exercises pickup progression, shelter receipt, volunteer cancellation restrictions, and administrator release of an uncollected reservation. See [`tests/README.md`](tests/README.md).

For a standalone local setup, create a local MySQL database and set `DATABASE_URL` in a private `.env` file. `.env.example` contains placeholders only. Do not commit real database URLs, AWS keys, passwords or tokens.

## Demo data and accounts
Development-only one-click demo accounts are shown on sign-in when demo mode is active: `volunteer@blanketrun.demo`, `shelter@blanketrun.demo`, and `admin@blanketrun.demo`. The shared development password is `WarmthDemo26!`. These accounts and Bengaluru sample locations are illustrative only. They must never be enabled in a public production deployment. The production server command forces `APP_DEMO_MODE=false`.

Public registration supports volunteer and shelter roles only. Admin is deliberately excluded from self-registration. A production admin must be provisioned by an authorized operator after configuring secure deployment access.

## App routes
`/` landing, `/login`, `/signup`, `/dashboard`, `/inventory`, `/shelters`, `/pickups`, `/deliveries`, and `/admin`.

## Data and behavior
The API validates session roles and resource ownership. Claiming updates a donation only when its status is still available inside a transaction and inserts a pickup in that same transaction. A unique nullable `active_donation_id` index is an additional guard against duplicate active pickups; stale/contending requests receive HTTP 409. Matching greedily selects nearest eligible bundles using Haversine distance and can combine points; it is deterministic, not AI.

Sample map tiles use OpenStreetMap and include attribution. Replace or validate all demo names, coordinates, contact values and quantities before real operations.

## Security and operations
- Better Auth handles password hashing and server-side sessions; passwords are never logged or stored in application tables.
- Use HTTPS, configure proper session secrets and real allowed origins for deployments. Keep cookies secure and do not enable demo seed accounts in production.
- The project-managed database is shared by preview and production environments; tests that mutate database state must use the isolated test runner.
- Current AWS service calls are mock-only. Follow the AWS architecture document before using this application with real donation data.
