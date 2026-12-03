// @vitest-environment jsdom

import { toastStore } from "@renderer/toast/toastStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Preference, toFields } from "./preference";
import { cachedPreference } from "./preference.testUtils";
import { getPreference, updatePreference } from "./preferenceValues";

const daemon = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.get": daemon.get, "preferences.set": daemon.set });
});

const LEGACY_KEY = "example-store";
const stored = { enabled: false, mode: "b", name: "team" };

const examplePreference: Preference<{ enabled: boolean; mode: string; name: string }> = {
  key: "example",
  parse: (value) => {
    const { enabled, mode, name } = toFields(value);
    return { enabled: enabled !== false, mode: mode === "b" ? "b" : "a", name: typeof name === "string" ? name : "" };
  },
  legacyStorageKey: LEGACY_KEY,
};

beforeEach(() => {
  daemon.get.mockResolvedValue({ found: true, value: stored });
  daemon.set.mockImplementation(async ({ value }) => ({ found: true, value }));
});

afterEach(() => {
  localStorage.clear();
  toastStore.setState({ queue: [] });
  vi.resetAllMocks();
});

describe("getPreference", () => {
  it("returns the stored value, with defaults for what is invalid", async () => {
    daemon.get.mockResolvedValue({ found: true, value: { ...stored, mode: "other" } });
    expect(await getPreference(examplePreference)).toEqual({ ...stored, mode: "a" });
  });

  it("imports the old localStorage value when the daemon has none", async () => {
    daemon.get.mockResolvedValue({ found: false });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ state: stored, version: 0 }));

    expect(await getPreference(examplePreference)).toEqual(stored);
    expect(daemon.set).toHaveBeenCalledWith({
      scope: "user",
      key: "example",
      value: stored,
      initializeOnly: true,
    });
  });

  it("uses the defaults, and writes nothing, when nothing is stored", async () => {
    daemon.get.mockResolvedValue({ found: false });
    expect(await getPreference(examplePreference)).toMatchObject({ enabled: true });
    expect(daemon.set).not.toHaveBeenCalled();
  });
});

describe("updatePreference", () => {
  it("changes a loaded value at once and writes every change in order", async () => {
    await getPreference(examplePreference);
    const writes: string[] = [];
    let release = () => {};
    daemon.set.mockImplementationOnce(async ({ value }) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      writes.push(value.name);
    });
    daemon.set.mockImplementationOnce(async ({ value }) => {
      writes.push(value.name);
    });

    const first = updatePreference(examplePreference, { name: "a" });
    const second = updatePreference(examplePreference, { name: "ab" });
    expect(cachedPreference(examplePreference)?.name).toBe("ab");
    await vi.waitFor(() => expect(daemon.set).toHaveBeenCalledOnce());
    release();
    await Promise.all([first, second]);

    expect(writes).toEqual(["a", "ab"]);
  });

  it("keeps the other stored fields when nothing was loaded yet", async () => {
    await updatePreference(examplePreference, { name: "core" });
    expect(daemon.set).toHaveBeenCalledWith(expect.objectContaining({ value: { ...stored, name: "core" } }));
  });

  it("shows a failed write and stops showing the value it did not store", async () => {
    await getPreference(examplePreference);
    daemon.set.mockRejectedValue(new Error("offline"));

    await updatePreference(examplePreference, { name: "core" });

    expect(toastStore.getState().queue).toMatchObject([{ severity: "error", message: "offline" }]);
    expect((await getPreference(examplePreference)).name).toBe("team");
  });
});
