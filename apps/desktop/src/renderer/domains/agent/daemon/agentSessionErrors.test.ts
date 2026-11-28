import { describe, expect, it } from "vitest";
import { getAgentSessionErrorReason } from "./agentSessionErrors";

function rpcError(data: unknown): Error {
  return Object.assign(new Error("daemon said no"), { code: -32004, data });
}

describe("getAgentSessionErrorReason", () => {
  it("reads a known reason from the error data", () => {
    expect(getAgentSessionErrorReason(rpcError({ reason: "SESSION_NOT_FOUND" }))).toBe("SESSION_NOT_FOUND");
  });

  it("returns null for unknown reasons, missing data and non-errors", () => {
    expect(getAgentSessionErrorReason(rpcError({ reason: "SOMETHING_NEW" }))).toBeNull();
    expect(getAgentSessionErrorReason(rpcError(undefined))).toBeNull();
    expect(getAgentSessionErrorReason(rpcError("SESSION_NOT_FOUND"))).toBeNull();
    expect(getAgentSessionErrorReason(new Error("plain"))).toBeNull();
    expect(getAgentSessionErrorReason("SESSION_NOT_FOUND")).toBeNull();
    expect(getAgentSessionErrorReason(null)).toBeNull();
  });
});
