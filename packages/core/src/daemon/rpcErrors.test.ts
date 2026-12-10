import { describe, expect, it } from "vitest";

import { isForbiddenError } from "./rpcErrors";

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
