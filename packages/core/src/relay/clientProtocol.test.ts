import { describe, expect, it } from "vitest";
import { parseRelayNodeStatus } from "./clientProtocol";

describe("parseRelayNodeStatus", () => {
  it("reads online and offline params", () => {
    expect(parseRelayNodeStatus({ status: "online", clientId: "c_1" })).toEqual({ status: "online", clientId: "c_1" });
    expect(parseRelayNodeStatus({ status: "offline", clientId: "c_1" })).toEqual({
      status: "offline",
      clientId: "c_1",
    });
  });

  it("rejects params that are not a node status", () => {
    expect(parseRelayNodeStatus(undefined)).toBeNull();
    expect(parseRelayNodeStatus({ status: "gone", clientId: "c_1" })).toBeNull();
    expect(parseRelayNodeStatus({ status: "online" })).toBeNull();
  });
});
