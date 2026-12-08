# Yishan Mobile

Expo (SDK 58) + TypeScript app. Routes live in `src/app` (expo-router).

## Run on a phone (dev build)

The sign-in redirect is the `yishan://` app link, so use a development build, not Expo Go.

```bash
bun install                      # from the repo root
cd apps/mobile
bunx expo run:ios --device       # or: bunx expo run:android --device
```

`EXPO_PUBLIC_API_BASE_URL` points the app at another api-service (default `https://api.yishan.io`).

## Checks

```bash
bun run typecheck
bun run test
bunx biome check .
```

## Sign-in

1. The app creates a PKCE verifier and `state`, then opens
   `{api}/auth/{github|google}?mode=mobile&redirect_uri=yishan://auth/callback&state=…&code_challenge=…&code_challenge_method=S256`
   in the system auth browser.
2. api-service sends a short-lived code (never tokens) back to `yishan://auth/callback`.
3. The app checks `state` and trades the code plus its verifier at `POST {api}/auth/mobile/token`.
4. Tokens are kept in `expo-secure-store`. The access token is refreshed before use; when the
   30-day refresh token has expired, the app shows a "sign in again" screen.
