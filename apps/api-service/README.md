# Yishan API Service

API service built with Hono, deployed to Cloudflare Workers. It keeps only what has to live on a server: sign-in, users, organizations and voice transcription. Projects, workspaces, tasks, scheduled jobs and token usage live in each machine's daemon.

## Stack

- Runtime: Cloudflare Workers
- Router/API: Hono
- Storage: Cloudflare D1 (`DB` binding, SQLite); schema in `migrations/`
- Auth: Google OAuth + GitHub OAuth

## Storage

Layering: handlers → services → store interfaces (`src/store/*-store.ts`) → D1 implementation (`src/store/sql/`).

| Table | Content |
|---|---|
| `users` | user, including `default_organization_id` |
| `oauth_accounts`, `user_emails` | login lookups; login falls back to email, so a user keeps their id across providers |
| `organizations`, `organization_members`, `organization_invites` | orgs with plan, members and invites |
| `sessions`, `refresh_tokens` | web sessions and refresh tokens, keyed by token hash |
| `voice_usage` | voice seconds and requests per (org, user, month); `user_id` is `''` for premium's org-wide quota |

Read-modify-write updates of a user or an org compare and bump a `version` column and retry on conflict; an org and its members and invites are written in one D1 batch (a transaction). Expired sessions and refresh tokens are rejected on read and deleted by the daily cron.

Tests run the same stores and migrations on `node:sqlite` (`src/store/sql/node-sqlite-database.ts`).

The earlier R2 implementation (`createStores` over `src/store/blob`, `TokenUsageStore`, `S3BlobBucket`) is kept but not wired. The `yishan-data` bucket still exists.

## Environment Variables

Copy `.dev.vars.example` to `.dev.vars` (Wrangler local dev):

- `APP_BASE_URL`
- `SESSION_SECRET`
- `SESSION_TTL_DAYS` (default `30`)
- `JWT_ACCESS_SECRET`
- `JWT_ACCESS_TTL_SECONDS` (default `900`)
- `REFRESH_TOKEN_TTL_DAYS` (default `30`)
- `JWT_ISSUER` (optional, defaults to `APP_BASE_URL`)
- `JWT_AUDIENCE` (optional, defaults to `api-service`)
- `COOKIE_DOMAIN` (optional)
- `CORS_ORIGINS` (optional, comma-separated origins)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- `OPENROUTER_API_KEY` (voice transcription)

## Scripts

- `bun run dev:worker` - run the Worker locally with Wrangler (D1 is emulated locally; apply the schema with `wrangler d1 migrations apply yishan --local`)
- `bun run clean:wrangler` - delete the local Wrangler state, including the local D1 data; apply the schema again afterwards
- `bun run check` - typecheck
- `bun run test` - unit tests (stores run on in-memory SQLite)
- `bun run deploy:worker` - deploy to Cloudflare Workers

## Routes

- `GET /health`
- `GET /auth/google`, `GET /auth/google/callback`
- `GET /auth/github`, `GET /auth/github/callback`
- `POST /auth/token`, `POST /auth/refresh`, `POST /auth/revoke`, `POST /auth/logout`
- `GET /me`
- `GET /orgs`, `POST /orgs`
- `DELETE /orgs/:orgId`
- `GET /orgs/:orgId/members`
- `POST /orgs/:orgId/leave`
- `GET /orgs/:orgId/voice-transcribe/usage`, `POST /orgs/:orgId/voice-transcribe`

Notes:

- OAuth login only accepts provider accounts with verified email addresses.
- Account resolution order: provider account link, then user by email, else a new user. Every login makes sure the user has a default organization.
- `GET /auth/:provider` supports `mode=cli&redirect_uri=http://127.0.0.1:<port>/callback&state=<random>` and redirects back with API tokens for CLI login flows.
- `POST /orgs` accepts `{ "name": string, "memberUserIds"?: string[] }` and always includes the authenticated user as an `owner` member.
- `DELETE /orgs/:orgId` is owner-only and refuses the user's default organization.
- Org-scoped routes reject users who are not members of the org.
- The org plan (`free`, `pro`, `premium`) is set by hand: `wrangler d1 execute yishan --remote --command "UPDATE organizations SET plan = 'pro' WHERE id = '<orgId>'"`.

## Production Deployment

### 1. D1 database

```sh
wrangler d1 create yishan
wrangler d1 migrations apply yishan --remote
```

The `[[d1_databases]]` section in `wrangler.toml` binds it as `DB`. CI applies new migrations before each deploy. `scripts/seed-d1.ts` prints SQL that seeds a user and their default org with existing ids.

### 2. Set Worker Secrets

Secrets are stored encrypted in Cloudflare and injected at runtime. Set each required secret:

```sh
wrangler secret put SESSION_SECRET
wrangler secret put JWT_ACCESS_SECRET
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put GITHUB_CLIENT_ID
wrangler secret put GITHUB_CLIENT_SECRET
wrangler secret put RESEND_API_KEY
wrangler secret put OPENROUTER_API_KEY
```

Each command prompts for the value interactively.

### 3. Configure Environment Variables

Non-secret variables are defined in the `[vars]` section of `wrangler.toml`. Update the production values:

| Variable | Description |
|---|---|
| `APP_BASE_URL` | Public URL of the deployed Worker (e.g. `https://api.yishan.io`) |
| `SESSION_TTL_DAYS` | Session lifetime in days (default `30`) |
| `JWT_ACCESS_TTL_SECONDS` | Access token lifetime in seconds (default `900`) |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh token lifetime in days (default `30`) |
| `JWT_ISSUER` | JWT issuer claim (should match `APP_BASE_URL`) |
| `JWT_AUDIENCE` | JWT audience claim (default `api-service`) |
| `COOKIE_DOMAIN` | Domain for auth cookies (e.g. `yishan.io`) |
| `CORS_ORIGINS` | Comma-separated allowed origins |

### 4. Deploy

```sh
bun run deploy:worker
```

This runs `wrangler deploy`, which bundles `src/worker.ts` and publishes the Worker.

### 5. Verify

After deployment, confirm the Worker is healthy:

```sh
curl https://api.yishan.io/health
```

A successful response confirms the Worker is running. An authenticated request (e.g. `GET /me`) checks the D1 binding.

### CI/CD Pipeline

Pushes to `main` that change files under `apps/api-service/` automatically trigger the **Deploy API Service** workflow (`.github/workflows/deploy-api-service.yml`). The pipeline runs typecheck and tests, applies D1 migrations, then deploys. It can also be triggered manually via `workflow_dispatch`.

Required GitHub repository secret:

- `CLOUDFLARE_API_TOKEN` -- a Cloudflare API token with **Workers Scripts:Edit** and **D1:Edit** permissions. Create one at [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens).
