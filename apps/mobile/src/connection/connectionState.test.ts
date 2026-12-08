import { describe, expect, it } from "vitest";

import { type ConnectionInputs, deriveConnectionState } from "@/connection/connectionState";

const CONNECTED_ONLINE: ConnectionInputs = { socketStatus: "connected", nodeStatus: "online", sessionExpired: false };

describe("deriveConnectionState", () => {
  it.each([
    ["online node on an open socket", CONNECTED_ONLINE, "connected"],
    ["offline node on an open socket", { ...CONNECTED_ONLINE, nodeStatus: "offline" }, "offline"],
    ["open socket before the first node status", { ...CONNECTED_ONLINE, nodeStatus: null }, "connecting"],
    ["socket being opened", { ...CONNECTED_ONLINE, socketStatus: "connecting" }, "connecting"],
    ["socket lost", { ...CONNECTED_ONLINE, socketStatus: "disconnected" }, "connecting"],
    ["expired sign-in", { ...CONNECTED_ONLINE, sessionExpired: true }, "signInAgain"],
  ] as const)("%s", (_name, inputs, expected) => {
    expect(deriveConnectionState(inputs)).toBe(expected);
  });
});
