/** api-service base URL; `EXPO_PUBLIC_API_BASE_URL` overrides it for local or staging servers. */
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "https://api.yishan.io";

/** The app link api-service sends the sign-in code back to. It must match api-service's allowlist. */
export const SIGN_IN_REDIRECT_URI = "yishan://auth/callback";

/** Relay base URL (node list and the daemon socket); `EXPO_PUBLIC_RELAY_BASE_URL` overrides it. */
export const RELAY_BASE_URL = process.env.EXPO_PUBLIC_RELAY_BASE_URL ?? "https://relay.yishan.io";
