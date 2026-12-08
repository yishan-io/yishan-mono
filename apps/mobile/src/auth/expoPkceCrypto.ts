import * as Crypto from "expo-crypto";

import type { PkceCrypto } from "@/auth/pkce";

/** PKCE crypto backed by expo-crypto (platform CSPRNG and SHA-256). */
export const expoPkceCrypto: PkceCrypto = {
  getRandomBytes: (byteCount) => Crypto.getRandomBytes(byteCount),
  sha256Base64: (text) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
};
