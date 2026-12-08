import { describe, expect, it } from "vitest";

import { isS256CodeChallenge, parseCliRedirectUri, parseMobileRedirectUri } from "@/auth/redirects";

describe("parseCliRedirectUri", () => {
  it.each([
    ["http://127.0.0.1:53682/callback", "http://127.0.0.1:53682/callback"],
    ["http://localhost:8080/cb", "http://localhost:8080/cb"],
  ])("accepts the loopback redirect %s", (input, expected) => {
    expect(parseCliRedirectUri(input)).toBe(expected);
  });

  it.each([
    undefined,
    "not a url",
    "https://127.0.0.1:53682/callback",
    "http://example.com:53682/callback",
    "http://127.0.0.1/callback",
    "yishan://auth/callback",
  ])("rejects %s", (input) => {
    expect(parseCliRedirectUri(input)).toBeNull();
  });
});

describe("parseMobileRedirectUri", () => {
  it("accepts the app deep link exactly", () => {
    expect(parseMobileRedirectUri("yishan://auth/callback")).toBe("yishan://auth/callback");
  });

  it.each([
    undefined,
    "yishan://auth/callback/",
    "yishan://auth/callback?x=1",
    "other://auth/callback",
    "http://127.0.0.1:53682/callback",
  ])("rejects %s", (input) => {
    expect(parseMobileRedirectUri(input)).toBeNull();
  });
});

describe("isS256CodeChallenge", () => {
  it("accepts a 43-character base64url value", () => {
    expect(isS256CodeChallenge("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
  });

  it.each([undefined, "", "short", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw+cM", `${"a".repeat(43)}=`])(
    "rejects %s",
    (input) => {
      expect(isS256CodeChallenge(input)).toBe(false);
    },
  );
});
