import { describe, expect, it } from "vitest";

import { SignInError } from "@/auth/errors";
import { buildSignInUrl, parseSignInCallback } from "@/auth/signInUrl";

describe("buildSignInUrl", () => {
  it("asks api-service for a mobile sign-in with the app link and an S256 challenge", () => {
    const url = new URL(
      buildSignInUrl("https://api.yishan.test/", "google", {
        redirectUri: "yishan://auth/callback",
        state: "s1",
        codeChallenge: "c1",
      }),
    );

    expect(`${url.origin}${url.pathname}`).toBe("https://api.yishan.test/auth/google");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      mode: "mobile",
      redirect_uri: "yishan://auth/callback",
      state: "s1",
      code_challenge: "c1",
      code_challenge_method: "S256",
    });
  });
});

describe("parseSignInCallback", () => {
  it("returns the code when the state matches", () => {
    expect(parseSignInCallback("yishan://auth/callback?code=abc.def%2Bx&state=s1", "s1")).toBe("abc.def+x");
  });

  it.each([
    ["another state", "yishan://auth/callback?code=abc&state=other"],
    ["no state", "yishan://auth/callback?code=abc"],
    ["no code", "yishan://auth/callback?state=s1"],
    ["no query", "yishan://auth/callback"],
  ])("rejects a callback with %s", (_name, url) => {
    expect(() => parseSignInCallback(url, "s1")).toThrow(SignInError);
  });
});
