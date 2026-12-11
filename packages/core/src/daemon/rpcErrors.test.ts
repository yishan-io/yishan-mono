import { describe, expect, it } from "vitest";

import { isForbiddenError, isNotFoundError } from "./rpcErrors";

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
