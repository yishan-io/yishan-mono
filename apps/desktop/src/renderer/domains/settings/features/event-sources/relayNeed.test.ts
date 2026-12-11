import type { ConnectionStatus } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import { relayNeedOf } from "./relayNeed";

const connected: ConnectionStatus = {
  enabled: true,
  url: "https://relay.test",
  remoteAccess: true,
  state: "connected",
  connected: true,
};

describe("relayNeedOf", () => {
  it("needs nothing while the relay is connected, or before its status is known", () => {
    expect(relayNeedOf(connected, false)).toBeNull();
    expect(relayNeedOf(undefined, true)).toBeNull();
  });

  it("asks for the account before remote access, which needs it", () => {
    const off = { ...connected, state: "off", remoteAccess: false, connected: false };
    expect(relayNeedOf(off, true)).toBe("signIn");
    expect(relayNeedOf(off, false)).toBe("remoteAccess");
    expect(relayNeedOf({ ...off, enabled: false, state: "disabled" }, true)).toBe("unavailable");
  });

  it("reports a connection that fails, not one still being made", () => {
    const connecting = { ...connected, state: "connecting", connected: false };
    expect(relayNeedOf(connecting, false)).toBeNull();
    expect(relayNeedOf({ ...connecting, lastError: "timeout" }, false)).toBe("connection");
  });
});
