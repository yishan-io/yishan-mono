import { describe, expect, it } from "vitest";
import { connectionPhase } from "./useDaemonConnectionPhase";

describe("connectionPhase", () => {
  it.each([
    ["connecting", false, "starting"],
    ["disconnected", false, "unreachable"],
    ["connected", false, "connected"],
    ["connected", true, "connected"],
    ["connecting", true, "reconnecting"],
    ["disconnected", true, "reconnecting"],
  ] as const)("is %s, ever connected %s: %s", (status, everConnected, phase) => {
    expect(connectionPhase(status, everConnected)).toBe(phase);
  });
});
