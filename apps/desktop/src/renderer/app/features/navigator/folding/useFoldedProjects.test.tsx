// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFoldedProjects } from "./useFoldedProjects";

const EMPTY_PREFERENCES = {
  version: 1,
  by_project: { foldedProjectIds: [] as string[] },
};

const mocked = vi.hoisted(() => {
  const getPreference = vi.fn(async (_params?: unknown) => EMPTY_PREFERENCES);
  const setPreference = vi.fn(async (_params?: unknown) => ({ ok: true }));
  const sessionState = { selectedOrganizationId: "org-1" };
  const workspaceState = {
    displayProjectIds: ["project-1", "project-2"] as string[],
  };
  return { getPreference, setPreference, sessionState, workspaceState };
});

vi.mock("../../../../domains/session/state/sessionStore", () => ({
  sessionStore: vi.fn((selector: (state: { selectedOrganizationId: string }) => unknown) =>
    selector(mocked.sessionState),
  ),
}));

vi.mock("../../../../domains/workspace/state/projectStore", () => {
  const projectStore = (
    selector: (state: {
      projects: unknown[];
      displayProjectIds: string[];
    }) => unknown,
  ) =>
    selector({
      projects: (mocked.workspaceState as { projects?: unknown[] }).projects ?? [],
      displayProjectIds: (mocked.workspaceState as { displayProjectIds?: string[] }).displayProjectIds ?? [],
    });
  (projectStore as unknown as { getState: () => { projects: unknown[] } }).getState = () => ({
    projects: (mocked.workspaceState as { projects?: unknown[] }).projects ?? [],
  });
  return { projectStore };
});

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
    call: async (method: string, params?: { scope?: string; value?: unknown }) => {
      if (method === "preferences.get") {
        return { found: true, value: await mocked.getPreference(params) };
      }
      if (method === "preferences.set") {
        await mocked.setPreference(params);
        return { found: true, value: params?.value };
      }
      return undefined;
    },
  },
}));

describe("useFoldedProjects", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocked.sessionState.selectedOrganizationId = "org-1";
    mocked.workspaceState.displayProjectIds = [];
    mocked.getPreference.mockResolvedValue(EMPTY_PREFERENCES);
    mocked.setPreference.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("seeds the fold state from persisted daemon preferences", async () => {
    mocked.getPreference.mockResolvedValueOnce({
      version: 1,
      by_project: { foldedProjectIds: ["project-2"] },
    });

    const { result } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocked.getPreference).toHaveBeenCalledWith({ scope: "org-1", key: "project.navigator" });
    expect(result.current.foldedProjectIds).toEqual(["project-2"]);
  });

  it("does not push the seeded state straight back after load", async () => {
    mocked.getPreference.mockResolvedValueOnce({
      version: 1,
      by_project: { foldedProjectIds: ["project-2", "project-1"] },
    });

    renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocked.setPreference).not.toHaveBeenCalled();
  });

  it("pushes a debounced snapshot after a user change", async () => {
    const { result } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    mocked.setPreference.mockClear();

    act(() => {
      result.current.setProjectFolded("project-2", true);
      result.current.setProjectFolded("project-1", true);
    });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocked.setPreference).toHaveBeenCalledTimes(1);
    expect(mocked.setPreference).toHaveBeenCalledWith({
      scope: "org-1",
      key: "project.navigator",
      value: expect.objectContaining({
        by_project: expect.objectContaining({ foldedProjectIds: ["project-2", "project-1"] }),
      }),
    });
  });

  it("refetches and resets state when the organization switches", async () => {
    mocked.getPreference.mockResolvedValueOnce({
      version: 1,
      by_project: { foldedProjectIds: ["project-1"] },
    });

    const { result, rerender } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(result.current.foldedProjectIds).toEqual(["project-1"]);

    mocked.sessionState.selectedOrganizationId = "org-2";
    mocked.getPreference.mockResolvedValueOnce(EMPTY_PREFERENCES);
    rerender();
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(mocked.getPreference).toHaveBeenLastCalledWith({ scope: "org-2", key: "project.navigator" });
    expect(result.current.foldedProjectIds).toEqual([]);
  });

  it("does not push while the daemon is unreachable, and retries the fetch until it succeeds", async () => {
    mocked.getPreference.mockRejectedValueOnce(new Error("daemon down"));

    const { result } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    // First fetch failed; the retry (1s backoff) then succeeded and seeded.
    expect(mocked.getPreference).toHaveBeenCalledTimes(2);
    expect(result.current.foldedProjectIds).toEqual([]);

    // Changes are still pushed once hydration completed via the retry.
    act(() => {
      result.current.setProjectFolded("project-3", true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(mocked.setPreference).toHaveBeenCalledTimes(1);
    expect(mocked.setPreference).toHaveBeenCalledWith({
      scope: "org-1",
      key: "project.navigator",
      value: expect.objectContaining({
        version: 1,
        by_project: expect.objectContaining({ foldedProjectIds: ["project-3"] }),
      }),
    });
  });

  it("never pushes before a successful fetch so persisted state is not overwritten", async () => {
    mocked.getPreference.mockRejectedValue(new Error("daemon down"));

    const { result } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    act(() => {
      result.current.setProjectFolded("project-3", true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    // Fetch never succeeded: the change stays in memory but must not be
    // written over the daemon's previously persisted blob.
    expect(mocked.setPreference).not.toHaveBeenCalled();
  });

  it("coalesces rapid changes into a single debounced push", async () => {
    const { result } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    mocked.setPreference.mockClear();

    act(() => {
      result.current.setProjectFolded("project-1", true);
    });
    act(() => {
      result.current.setProjectFolded("project-2", true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    expect(mocked.setPreference).toHaveBeenCalledTimes(1);
    expect(mocked.setPreference).toHaveBeenCalledWith({
      scope: "org-1",
      key: "project.navigator",
      value: expect.objectContaining({
        by_project: expect.objectContaining({ foldedProjectIds: ["project-1", "project-2"] }),
      }),
    });
  });

  it("cancels a pending push when the organization switches", async () => {
    const { result, rerender } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    mocked.setPreference.mockClear();

    act(() => {
      result.current.setProjectFolded("project-1", true);
    });
    expect(mocked.setPreference).not.toHaveBeenCalled();

    mocked.sessionState.selectedOrganizationId = "org-2";
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });

    // The org-1 push must have been cancelled, and org-2 is empty.
    expect(mocked.setPreference).not.toHaveBeenCalled();
    expect(result.current.foldedProjectIds).toEqual([]);
  });

  it("flushes a pending push on unmount so the last fold change survives a restart", async () => {
    const { result, unmount } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    mocked.setPreference.mockClear();

    act(() => {
      result.current.setProjectFolded("project-1", true);
    });
    expect(mocked.setPreference).not.toHaveBeenCalled();

    unmount();
    await act(async () => {});

    expect(mocked.setPreference).toHaveBeenCalledTimes(1);
    expect(mocked.setPreference).toHaveBeenCalledWith({
      scope: "org-1",
      key: "project.navigator",
      value: expect.objectContaining({
        by_project: expect.objectContaining({ foldedProjectIds: ["project-1"] }),
      }),
    });
  });

  it("saves nothing on unmount when a change was undone before it was saved", async () => {
    const { result, unmount } = renderHook(() => useFoldedProjects());
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    act(() => result.current.setProjectFolded("project-1", true));
    act(() => result.current.setProjectFolded("project-1", false));
    unmount();
    await act(async () => {});

    expect(mocked.setPreference).not.toHaveBeenCalled();
  });
});
