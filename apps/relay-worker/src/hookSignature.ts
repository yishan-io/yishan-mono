// Webhook signatures. The relay stores no hooks: a hook's secret is derived
// from the Worker secret HOOK_KEY and the hook's path (user, node, hook id),
// so editing any path segment changes the secret and fails the signature.

import type { HookSource } from "./eventProtocol";

/** Signature headers by source; both use `sha256=<hex HMAC-SHA256 of the raw body>`. */
export const SIGNATURE_HEADERS = {
  github: "x-hub-signature-256",
  webhook: "x-yishan-signature-256",
} as const satisfies Record<HookSource, string>;

const SIGNATURE_PREFIX = "sha256=";
const SHA256_HEX_LENGTH = 64;
const HMAC_SHA256 = { name: "HMAC", hash: "SHA-256" } as const;
const textEncoder = new TextEncoder();

/** The source whose signature header the request carries (GitHub first), or null. */
export function signedSourceOf(headers: Headers): { source: HookSource; signature: string } | null {
  for (const source of ["github", "webhook"] as const) {
    const signature = headers.get(SIGNATURE_HEADERS[source]);
    if (signature) {
      return { source, signature };
    }
  }
  return null;
}

/**
 * A hook's signing secret: hex HMAC-SHA256(HOOK_KEY, JSON [userId, nodeId, hookId]).
 * JSON, not a joined path, so ids containing separators cannot collide.
 */
export async function deriveHookSecret(
  hookKey: string,
  userId: string,
  nodeId: string,
  hookId: string,
): Promise<string> {
  const key = await hmacKey(textEncoder.encode(hookKey), "sign");
  const mac = await crypto.subtle.sign("HMAC", key, textEncoder.encode(JSON.stringify([userId, nodeId, hookId])));
  return toHex(new Uint8Array(mac));
}

/** Checks `sha256=<hex>` against the body in constant time. */
export async function verifySignature(secret: string, body: ArrayBuffer, signature: string): Promise<boolean> {
  const expected = parseSignature(signature);
  if (!expected) {
    return false;
  }
  const key = await hmacKey(textEncoder.encode(secret), "verify");
  return crypto.subtle.verify("HMAC", key, expected, body);
}

function parseSignature(signature: string): Uint8Array | null {
  const value = signature.trim().toLowerCase();
  if (!value.startsWith(SIGNATURE_PREFIX)) {
    return null;
  }
  const hex = value.slice(SIGNATURE_PREFIX.length);
  if (hex.length !== SHA256_HEX_LENGTH || !/^[0-9a-f]+$/.test(hex)) {
    return null;
  }
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}

function hmacKey(secret: Uint8Array, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", secret, HMAC_SHA256, false, [usage]);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
