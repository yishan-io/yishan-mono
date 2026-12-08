/** The two crypto primitives PKCE needs; expo-crypto in the app, node:crypto in tests. */
export type PkceCrypto = {
  getRandomBytes(byteCount: number): Uint8Array;
  /** SHA-256 of the UTF-8 text, as standard base64. */
  sha256Base64(text: string): Promise<string>;
};

/** A PKCE verifier, its S256 challenge, and the `state` for one sign-in attempt. */
export type PkcePair = {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
};

/** 32 random bytes give a 43-character verifier, the RFC 7636 minimum length. */
const VERIFIER_BYTES = 32;
const STATE_BYTES = 16;

/** Converts standard base64 to unpadded base64url. */
export function toBase64Url(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return toBase64Url(btoa(binary));
}

/** Creates a fresh verifier, its S256 challenge and a random state. */
export async function createPkcePair(crypto: PkceCrypto): Promise<PkcePair> {
  const codeVerifier = bytesToBase64Url(crypto.getRandomBytes(VERIFIER_BYTES));
  const codeChallenge = toBase64Url(await crypto.sha256Base64(codeVerifier));
  const state = bytesToBase64Url(crypto.getRandomBytes(STATE_BYTES));
  return { codeVerifier, codeChallenge, state };
}
