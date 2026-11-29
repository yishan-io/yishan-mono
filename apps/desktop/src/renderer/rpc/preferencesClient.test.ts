import { describe, expect, it, vi } from "vitest";
import type { DaemonRequest } from "./client";
import { PreferencesClient } from "./preferencesClient";

describe("generic preferences transport", () => {
  it("distinguishes missing and null and returns the authoritative initialization winner", async () => {
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ found: false })
      .mockResolvedValueOnce({ found: true, value: null })
      .mockResolvedValueOnce({ found: true, value: { winner: true } });
    const client = new PreferencesClient(invoke as DaemonRequest);
    await expect(client.get("org", "key")).resolves.toEqual({ found: false });
    await expect(client.get("org", "key")).resolves.toEqual({ found: true, value: null });
    await expect(client.set("org", "key", null, true)).resolves.toEqual({ found: true, value: { winner: true } });
    expect(invoke.mock.calls).toEqual([
      ["preferences.get", { scope: "org", key: "key" }],
      ["preferences.get", { scope: "org", key: "key" }],
      ["preferences.set", { scope: "org", key: "key", value: null, initializeOnly: true }],
    ]);
  });
});
