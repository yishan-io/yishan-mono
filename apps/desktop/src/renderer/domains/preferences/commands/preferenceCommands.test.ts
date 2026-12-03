// @vitest-environment jsdom

import { toastStore } from "@renderer/toast/toastStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cachedPreference } from "../preference.testUtils";
import { workspacePreference } from "../workspacePreference";
import { getPreference, updatePreference } from "./preferenceCommands";

const daemon = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.get": daemon.get, "preferences.set": daemon.set });
});

const LEGACY_KEY = "yishan-workspace-settings-store";
const stored = { isDefaultContextEnabled: false, prefixMode: "custom", customPrefix: "team" };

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
    daemon.get.mockResolvedValue({ found: true, value: { ...stored, prefixMode: "other" } });
    expect(await getPreference(workspacePreference)).toEqual({ ...stored, prefixMode: "none" });
  });

  it("imports the old localStorage value when the daemon has none", async () => {
    daemon.get.mockResolvedValue({ found: false });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ state: stored, version: 0 }));

    expect(await getPreference(workspacePreference)).toEqual(stored);
    expect(daemon.set).toHaveBeenCalledWith({
      scope: "user",
      key: "workspace.settings",
      value: stored,
      initializeOnly: true,
    });
  });

  it("uses the defaults, and writes nothing, when nothing is stored", async () => {
    daemon.get.mockResolvedValue({ found: false });
    expect(await getPreference(workspacePreference)).toMatchObject({ isDefaultContextEnabled: true });
    expect(daemon.set).not.toHaveBeenCalled();
  });
});

describe("updatePreference", () => {
  it("changes a loaded value at once and writes every change in order", async () => {
    await getPreference(workspacePreference);
    const writes: string[] = [];
    let release = () => {};
    daemon.set.mockImplementationOnce(async ({ value }) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      writes.push(value.customPrefix);
    });
    daemon.set.mockImplementationOnce(async ({ value }) => {
      writes.push(value.customPrefix);
    });

    const first = updatePreference(workspacePreference, { customPrefix: "a" });
    const second = updatePreference(workspacePreference, { customPrefix: "ab" });
    expect(cachedPreference(workspacePreference)?.customPrefix).toBe("ab");
    await vi.waitFor(() => expect(daemon.set).toHaveBeenCalledOnce());
    release();
    await Promise.all([first, second]);

    expect(writes).toEqual(["a", "ab"]);
  });

  it("keeps the other stored fields when nothing was loaded yet", async () => {
    await updatePreference(workspacePreference, { customPrefix: "core" });
    expect(daemon.set).toHaveBeenCalledWith(expect.objectContaining({ value: { ...stored, customPrefix: "core" } }));
  });

  it("shows a failed write and stops showing the value it did not store", async () => {
    await getPreference(workspacePreference);
    daemon.set.mockRejectedValue(new Error("offline"));

    await updatePreference(workspacePreference, { customPrefix: "core" });

    expect(toastStore.getState().queue).toMatchObject([{ severity: "error", message: "offline" }]);
    expect((await getPreference(workspacePreference)).customPrefix).toBe("team");
  });
});
