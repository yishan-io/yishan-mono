import { describe, expect, it } from "vitest";

import { getAgentSessionErrorReason, isForbiddenError, isNotFoundError } from "./rpcErrors";

describe("isForbiddenError", () => {
  it("matches the daemon's forbidden code", () => {
    expect(isForbiddenError(Object.assign(new Error("method not available remotely"), { code: -32007 }))).toBe(true);
  });

  it("rejects other codes and values without one", () => {
    expect(isForbiddenError(Object.assign(new Error("not found"), { code: -32004 }))).toBe(false);
    expect(isForbiddenError(new Error("plain"))).toBe(false);
    expect(isForbiddenError(null)).toBe(false);
  });
});

describe("isNotFoundError", () => {
  it("matches only the daemon's not-found code", () => {
    expect(isNotFoundError(Object.assign(new Error("not found"), { code: -32004 }))).toBe(true);
    expect(isNotFoundError(Object.assign(new Error("forbidden"), { code: -32007 }))).toBe(false);
    expect(isNotFoundError(undefined)).toBe(false);
  });
});

describe("getAgentSessionErrorReason", () => {
  const rpcError = (data: unknown) => Object.assign(new Error("daemon said no"), { code: -32004, data });

  it("reads the reason from the error data", () => {
    expect(getAgentSessionErrorReason(rpcError({ reason: "SESSION_NOT_FOUND" }))).toBe("SESSION_NOT_FOUND");
  });

  it("returns null for missing data and non-errors", () => {
    expect(getAgentSessionErrorReason(rpcError(undefined))).toBeNull();
    expect(getAgentSessionErrorReason(rpcError("SESSION_NOT_FOUND"))).toBeNull();
    expect(getAgentSessionErrorReason(new Error("plain"))).toBeNull();
    expect(getAgentSessionErrorReason("SESSION_NOT_FOUND")).toBeNull();
    expect(getAgentSessionErrorReason(null)).toBeNull();
  });
});
