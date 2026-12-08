import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { createPkcePair, toBase64Url } from "@/auth/pkce";
import { nodePkceCrypto } from "@/auth/testSupport";

describe("createPkcePair", () => {
  it("makes a 43-character verifier whose S256 hash is the challenge", async () => {
    const pair = await createPkcePair(nodePkceCrypto);

    expect(pair.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pair.codeChallenge).toBe(createHash("sha256").update(pair.codeVerifier).digest("base64url"));
    expect(pair.state).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("makes a new verifier and state every time", async () => {
    const first = await createPkcePair(nodePkceCrypto);
    const second = await createPkcePair(nodePkceCrypto);

    expect(second.codeVerifier).not.toBe(first.codeVerifier);
    expect(second.state).not.toBe(first.state);
  });
});

describe("toBase64Url", () => {
  it("swaps URL-unsafe characters and drops padding", () => {
    expect(toBase64Url("a+b/c==")).toBe("a-b_c");
  });
});
