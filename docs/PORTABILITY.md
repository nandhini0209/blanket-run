# Continue Blanket Run without a paid Manus plan

The repository is portable. The application can be developed locally, stored in GitHub, or deployed to any Node.js 20 + MySQL-compatible host. The current codebase already contains the React/Vite client, Express API, Better Auth, database migrations, domain tests, and a Dockerfile.

## Safely export the source

From the project root:

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm export:source
```

The export script creates a timestamped ZIP while excluding `.env*`, `node_modules`, `dist`, `.git`, and local platform metadata. Never include real database URLs, authentication secrets, AWS keys, or tokens in an archive.

## Continue with GitHub

1. Create a private GitHub repository.
2. From the project root, run:

```bash
git init
git add .
git commit -m "Import Blanket Run source"
git branch -M main
git remote add origin https://github.com/<account>/<repository>.git
git push -u origin main
```

3. Add repository secrets or deployment environment variables in the hosting provider, not in committed files:
   - `DATABASE_URL`
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL`
   - `TRUSTED_ORIGIN`
   - `APP_DEMO_MODE=false`

The existing `.gitignore` is intended to keep local environment files out of Git. Review it before the first push and verify with `git status --ignored`.

## Run locally

Use Node.js 20 or newer, pnpm 11, and a MySQL-compatible database:

```bash
cp .env.example .env
# edit DATABASE_URL and BETTER_AUTH_SECRET
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

For a production-like run:

```bash
pnpm build
NODE_ENV=production APP_DEMO_MODE=false pnpm start
```

The demo seed accounts are development-only. Keep `APP_DEMO_MODE=false` for any public deployment.

## Deploy with Docker

The included multi-stage `Dockerfile` builds the client and bundles the server:

```bash
docker build -t blanket-run .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL='mysql://...' \
  -e BETTER_AUTH_SECRET='use-a-long-random-secret' \
  -e BETTER_AUTH_URL='https://your-domain.example' \
  -e TRUSTED_ORIGIN='https://your-domain.example' \
  -e APP_DEMO_MODE=false \
  blanket-run
```

Run database migrations as a controlled release step before starting the new application version. Do not point tests at a production database.

## AWS status

The repository includes a target AWS design, but this archive does not contain AWS credentials or deployed AWS resources. Cognito, API Gateway/Lambda, DynamoDB, SNS, Step Functions, EventBridge, S3, and Amplify therefore remain documented integration targets rather than live integrations. Connecting them requires an AWS account, IAM permissions, environment-specific resources, and a deliberate data migration plan. The existing Express/MySQL implementation remains the runnable source of truth until that migration is completed and tested.
