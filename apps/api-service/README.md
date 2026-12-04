# Yishan API Service

API service built with Hono, deployed to Cloudflare Workers. It keeps only what has to live on a server: sign-in, users, organizations and voice transcription. Projects, workspaces, tasks, scheduled jobs and token usage live in each machine's daemon.

## Stack

- Runtime: Cloudflare Workers
- Router/API: Hono
- Storage: Cloudflare R2 (`DATA` binding), JSON objects with conditional writes (`src/store`)
- Auth: Google OAuth + GitHub OAuth

## Storage

Layering: handlers → services → `src/store` → R2. Keys are in `src/store/keys.ts`:

| Key | Content |
|---|---|
| `users/{userId}.json` | user record, including `defaultOrganizationId` |
| `users/{userId}/orgs.json` | org ids the user belongs to (index) |
| `idx/oauth/{provider}/{providerUserId}` | `{ userId }` |
| `idx/email/{email}` | `{ userId }`; login falls back to it, so a user keeps their id across providers |
| `orgs/{orgId}.json` | org with plan, members and invites |
| `auth/session/{tokenHash}.json`, `auth/refresh/{tokenHash}.json` | web sessions and refresh tokens |
| `voice/{orgId}/{yyyy-mm}.json`, `voice/{orgId}/u/{userId}/{yyyy-mm}.json` | voice usage (premium per org, pro per org and user) |

R2 has no cross-object transactions: the primary object is written first and indexes after, and readers re-check the primary object. Expired sessions and refresh tokens are rejected on read; add R2 lifecycle rules on `auth/session/` and `auth/refresh/` to delete them.

`TokenUsageStore` and `S3BlobBucket` are kept but not used by any route.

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
- `RELAY_URL`, `RELAY_API_TOKEN`

## Scripts

- `bun run dev:worker` - run the Worker locally with Wrangler (R2 is emulated locally)
- `bun run check` - typecheck
- `bun run test` - unit tests (stores run on an in-memory bucket)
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
- The org plan (`free`, `pro`, `premium`) is set by editing `orgs/{orgId}.json` in R2.

## Production Deployment

### 1. R2 bucket

```sh
wrangler r2 bucket create yishan-data
```

The `[[r2_buckets]]` section in `wrangler.toml` binds it as `DATA`.

### 2. Set Worker Secrets

Secrets are stored encrypted in Cloudflare and injected at runtime. Set each required secret:

```sh
wrangler secret put SESSION_SECRET
wrangler secret put JWT_ACCESS_SECRET
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put GITHUB_CLIENT_ID
wrangler secret put GITHUB_CLIENT_SECRET
wrangler secret put RELAY_API_TOKEN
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

A successful response confirms the Worker is running. An authenticated request (e.g. `GET /me`) checks the R2 binding.

### CI/CD Pipeline

Pushes to `main` that change files under `apps/api-service/` automatically trigger the **Deploy API Service** workflow (`.github/workflows/deploy-api-service.yml`). The pipeline runs typecheck and tests before deploying. It can also be triggered manually via `workflow_dispatch`.

Required GitHub repository secret:

- `CLOUDFLARE_API_TOKEN` -- a Cloudflare API token with **Workers Scripts:Edit** permission. Create one at [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens).
