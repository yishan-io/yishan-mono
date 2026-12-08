import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { SignInError } from "@/auth/errors";
import { type SignInDependencies, runSignIn } from "@/auth/signIn";
import { buildTokens, createFakeAuthApi, nodePkceCrypto } from "@/auth/testSupport";

const REDIRECT_URI = "yishan://auth/callback";

function createDependencies(overrides: Partial<SignInDependencies>): SignInDependencies {
  return {
    apiBaseUrl: "https://api.yishan.test",
    redirectUri: REDIRECT_URI,
    crypto: nodePkceCrypto,
    openAuthSession: async () => ({ type: "cancelled" }),
    api: createFakeAuthApi(),
    ...overrides,
  };
}

describe("runSignIn", () => {
  it("exchanges the returned code with the verifier that matches the challenge it sent", async () => {
    const tokens = buildTokens(Date.now(), 60_000, 86_400_000);
    const exchangeCode = vi.fn(async (_request: { code: string; codeVerifier: string; redirectUri: string }) => tokens);
    const deps = createDependencies({
      api: createFakeAuthApi({ exchangeCode }),
      openAuthSession: async (signInUrl) => {
        const state = new URL(signInUrl).searchParams.get("state");
        return { type: "success", url: `${REDIRECT_URI}?code=one-time&state=${state}` };
      },
    });
    const openSpy = vi.spyOn(deps, "openAuthSession");

    expect(await runSignIn("github", deps)).toBe(tokens);

    const signInUrl = new URL(openSpy.mock.calls[0]?.[0] ?? "");
    const [exchange] = exchangeCode.mock.calls[0] ?? [];
    expect(exchange).toEqual(expect.objectContaining({ code: "one-time", redirectUri: REDIRECT_URI }));
    expect(
      createHash("sha256")
        .update(exchange?.codeVerifier ?? "")
        .digest("base64url"),
    ).toBe(signInUrl.searchParams.get("code_challenge"));
  });

  it("returns null when the user closes the browser", async () => {
    expect(await runSignIn("google", createDependencies({}))).toBeNull();
  });

  it("refuses a callback answered for another sign-in", async () => {
    const exchangeCode = vi.fn();
    const deps = createDependencies({
      api: createFakeAuthApi({ exchangeCode }),
      openAuthSession: async () => ({ type: "success", url: `${REDIRECT_URI}?code=x&state=forged` }),
    });

    await expect(runSignIn("github", deps)).rejects.toBeInstanceOf(SignInError);
    expect(exchangeCode).not.toHaveBeenCalled();
  });
});
