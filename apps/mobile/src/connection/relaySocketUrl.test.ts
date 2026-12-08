import { describe, expect, it } from "vitest";

import { buildRelaySocketUrl } from "@/connection/relaySocketUrl";

describe("buildRelaySocketUrl", () => {
  it("turns the https base into wss and encodes the query", () => {
    expect(buildRelaySocketUrl("https://relay.yishan.io/", "node 1", "a.b+c")).toBe(
      "wss://relay.yishan.io/client/ws?nodeId=node%201&token=a.b%2Bc",
    );
  });

  it("turns an http base into ws for a local relay", () => {
    expect(buildRelaySocketUrl("http://192.168.1.2:8787", "n", "t")).toBe(
      "ws://192.168.1.2:8787/client/ws?nodeId=n&token=t",
    );
  });
});
