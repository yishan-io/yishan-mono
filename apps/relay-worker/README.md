# relay-worker

The relay on Cloudflare Workers: daemons and clients (mobile, web, the test page) meet here.
Protocol v2 is defined in `apps/cli/internal/rpc/relay/protocol` (Go) and `src/protocol.ts` (TS); both pass
`packages/relay-protocol/v2-fixtures.json`. Design: `.my-context/design/mobile-plan.md`.

| Route | Who | Auth |
| --- | --- | --- |
| `GET /healthz` | anyone | none |
| `GET /ws?nodeId=…&protocol=2` | daemon | user access token (`Authorization: Bearer` or `token` query) |
| `GET /client/ws?nodeId=…` | client | user access token; only the caller's own nodes |
| `GET /api/v1/me/nodes` | client | user access token |
| `DELETE /api/v1/me/nodes/<nodeId>` | client | user access token; 204 when forgotten or unknown, 409 while its daemon is connected |
| `POST /api/v1/me/hooks/secret` `{nodeId, hookId}` | daemon | user access token; returns `{url, secret}` |
| `POST /h/<userId>/<nodeId>/<hookId>` | GitHub, any webhook sender | `X-Hub-Signature-256` or `X-Yishan-Signature-256` |

Webhook ingress (`src/hooks.ts`, design: `.my-context/design/event-hub.md` §3): verify, then forward; nothing is stored.

- A hook's secret is `hex(HMAC-SHA256(HOOK_KEY, JSON.stringify([userId, nodeId, hookId])))`. The daemon generates the hook id and
  fetches the secret once; editing any path segment fails the signature. Revoking a hook is the daemon's job (it answers
  `rejected`); rotating `HOOK_KEY` revokes every hook.
- Signatures: `sha256=<hex HMAC-SHA256 of the raw body>`, GitHub's scheme for both headers.
- Order: signature present (401) → body ≤ 1 MiB (413) → signature valid (401) → per-node rate limit, 60/min (429) →
  `event` frame to the node's daemon → its `eventAck`: `accepted` 202, `duplicate` 200, `rejected` 401. No daemon, or no
  ack within 8 s → 503.
- Frames: `event` / `eventAck` in `src/eventProtocol.ts` and `apps/cli/internal/rpc/relay/protocol/v2_events.go`, sharing the
  fixtures. The event carries the raw body (base64) and an allowlist of headers so the daemon verifies again.

Durable Objects:

- `NodeSession`, one per (user, node): the daemon socket and its clients, hibernation API,
  `relay.ping` answered by auto-response. Clients get `relay.nodeStatus` (`online` / `offline`, plus their `clientId`).
- `UserNodes`, one per user: nodes that have connected; `online` is asked live from each `NodeSession`.
  A forgotten node is listed again when its daemon connects.

## Commands

```bash
bun run typecheck
bun run lint
bun run test --maxWorkers=2   # runs inside workerd via @cloudflare/vitest-plugin
```

## Local test page

```bash
cp .dev.vars.example .dev.vars          # JWT_ACCESS_SECRET=dev-relay-secret
bunx wrangler dev --port 8788           # Worker + Durable Objects in local workerd (8787 is api-service)
python3 -m http.server 3333 -d test     # or: bunx serve test
```

Open http://127.0.0.1:3333. The page signs dev access tokens with the secret from `.dev.vars`
(or uses a pasted real token), opens several client columns, and can run a **fake daemon** that answers
every request with the client id it came from. Use it to check that replies and events stay with their
client, that clients see `offline` when the daemon stops, and that `/api/v1/me/nodes` follows.
"Show daemon token" prints the command for a real daemon (`--relay-token`, which counts as remote access
turned on); set Node ID to that daemon's id. The desktop dev daemon already uses `--relay-url http://127.0.0.1:8788`.
Against `wss://relay.yishan.io`, paste a real token from `yishan auth token` instead.

## Deploy

`.github/workflows/deploy-relay-worker.yml` deploys on pushes to `main` that touch this app or the shared
fixtures. The Worker serves `relay.yishan.io` (custom domain in `wrangler.toml`) and keeps its `workers.dev`
address for testing.
Secrets: `wrangler secret put JWT_ACCESS_SECRET` (same value as api-service) and `wrangler secret put HOOK_KEY`
(random, e.g. `openssl rand -hex 32`; without it the hook routes log `HOOK_KEY not set` and answer 503). Without it the Worker logs
`relay misconfigured: JWT_ACCESS_SECRET not set`, the authenticated routes answer 503 `relay misconfigured`,
and `/healthz` answers 503 `{ "ok": false, "error": "JWT_ACCESS_SECRET not set" }`, so `curl -f /healthz` fails.
