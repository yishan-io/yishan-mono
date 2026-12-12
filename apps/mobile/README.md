# Yishan Mobile

Expo (SDK 58) + TypeScript app. Routes live in `src/app` (expo-router).

## Run on a phone (dev build)

The sign-in redirect is the `yishan://` app link, so use a development build, not Expo Go.

```bash
bun install                      # from the repo root
cd apps/mobile
bunx expo run:ios --device       # or: bunx expo run:android --device
```

`EXPO_PUBLIC_API_BASE_URL` points the app at another api-service (default `https://api.yishan.io`),
`EXPO_PUBLIC_RELAY_BASE_URL` at another relay (default `https://relay.yishan.io`).

## Checks

```bash
bun run typecheck
bun run test
bunx biome check .
```

## Sign-in

1. The app creates a PKCE verifier and `state`, then opens
   `{api}/auth/google?mode=mobile&redirect_uri=yishan://auth/callback&state=…&code_challenge=…&code_challenge_method=S256`
   in the system auth browser.
2. api-service sends a short-lived code (never tokens) back to `yishan://auth/callback`.
3. The app checks `state` and trades the code plus its verifier at `POST {api}/auth/mobile/token`.
4. Tokens are kept in `expo-secure-store`. The access token is refreshed before use; when the
   30-day refresh token has expired, the app shows a "sign in again" screen.

## Computers and the connection

1. The picker lists the computers from the relay (`GET {relay}/api/v1/me/nodes`) and refreshes their
   online status every 15 s. The chosen computer is remembered (expo-secure-store) and opened on the next start.
   Holding an offline computer offers to forget it; it is listed again when its daemon connects.
2. The app reaches the daemon with the `@yishan-io/core` `DaemonClient` over a WebSocket to
   `{relay}/client/ws?nodeId=…&token=…` (React Native cannot set headers). Every connect and reconnect first
   gets a valid access token, refreshing it when needed. Failed attempts are spaced out up to 10 s.
3. A heartbeat (`relay.ping` every 25 s, 10 s for the `relay.pong`, and at once when the app returns to the
   foreground) replaces a connection that died without a close event.
4. `relay.nodeStatus` says whether the computer's daemon is connected. When it comes back, the client registers
   its daemon subscriptions again and daemon queries are refetched.
5. States: connecting, connected, computer offline, and sign in again (the refresh token expired; the app stops
   trying and shows the sign-in screen, then reopens the same computer).
