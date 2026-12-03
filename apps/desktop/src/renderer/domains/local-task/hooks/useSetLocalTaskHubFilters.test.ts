// @vitest-environment jsdom
import { getQueryScope, sessionStore } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { LocalTaskListParams } from "@shared/contracts/generated/daemon";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { type ReactNode, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskHubFilterIntent } from "../mutations/hubFilterMutations";
import { deleteLocalTaskTag } from "../mutations/tagMutations";
import { localTaskKeys, localTaskQueries } from "../queries/localTaskQueries";
import { useLocalTaskMutation, useSetLocalTaskHubFilters } from "./useLocalTaskMutation";
import { useLocalTaskMutationState } from "./useLocalTaskMutationState";

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: rendererQueryClient }, children);
const setLocalTaskHubFilters = (intent: TaskHubFilterIntent) =>
  renderHook(() => useSetLocalTaskHubFilters(), { wrapper }).result.current(intent);

const preferenceIO = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
const rpc = vi.hoisted(() => ({
  "localTask.listProjection": vi.fn(),
  "localTask.list": vi.fn(),
  "localTask.listTagCatalog": vi.fn(),
  "localTask.deleteTag": vi.fn(),
}));
vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    call: async (method: string, params: { scope: string; value?: { filters: LocalTaskListParams } }) => {
      if (method.startsWith("localTask.")) return await rpc[method as keyof typeof rpc](params);
      const preference =
        method === "preferences.get"
          ? await preferenceIO.load(params.scope)
          : await preferenceIO.save(params.scope, params.value?.filters);
      return preference.isInitialized ? { found: true, value: preference } : { found: false };
    },
  },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const filtersKey = () => localTaskKeys.hubFilters(getQueryScope());
const cachedFilters = () => rendererQueryClient.getQueryData<LocalTaskListParams>(filtersKey());
const fetchFilters = () => rendererQueryClient.fetchQuery(localTaskQueries.hubFilters(getQueryScope()));
const fetchHub = (filters: LocalTaskListParams, searchQuery = "") =>
  rendererQueryClient.fetchQuery(localTaskQueries.hub(getQueryScope(), filters, searchQuery));
const latestWriteError = () =>
  rendererQueryClient
    .getMutationCache()
    .findAll({ mutationKey: localTaskKeys.mutation(getQueryScope()) })
    .at(-1)?.state.error;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  sessionStore.setState({ currentUser: null, daemonId: "daemon", selectedOrganizationId: "org-a" });
  vi.mocked(preferenceIO.load).mockResolvedValue({ isInitialized: false, filters: {} });
  vi.mocked(preferenceIO.save).mockImplementation(async (_org, filters) => ({ isInitialized: true, filters }));
  vi.mocked(rpc["localTask.listProjection"]).mockResolvedValue({ tasks: [], projectsById: {}, total: 0 });
  vi.mocked(rpc["localTask.listTagCatalog"]).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  rendererQueryClient.clear();
});

describe("Task Hub filters", () => {
  it("loads the organization's saved filters, normalized, without writing a missing preference", async () => {
    vi.mocked(preferenceIO.load).mockResolvedValueOnce({
      isInitialized: true,
      filters: { status: [], priority: "high" },
    });
    expect(await fetchFilters()).toEqual({ priority: "high" });
    expect(preferenceIO.load).toHaveBeenCalledWith("org-a");

    rendererQueryClient.clear();
    expect(await fetchFilters()).toEqual({});
    expect(preferenceIO.save).not.toHaveBeenCalled();
  });

  it("evaluates queued intents in order, each on the result of the one before", async () => {
    let persisted: LocalTaskListParams = { status: ["new"], tagIds: ["source", "other"] };
    vi.mocked(preferenceIO.load).mockImplementation(async () => ({ isInitialized: true, filters: persisted }));
    vi.mocked(preferenceIO.save).mockImplementation(async (_org, filters) => {
      persisted = filters;
      return { isInitialized: true, filters };
    });

    await Promise.all([
      setLocalTaskHubFilters((current) => ({ ...current, status: [...(current.status ?? []), "done"] })),
      setLocalTaskHubFilters((current) => ({ ...current, priority: "high" })),
    ]);

    expect(persisted).toEqual({ status: ["new", "done"], tagIds: ["source", "other"], priority: "high" });
    expect(cachedFilters()).toEqual(persisted);
  });

  it("publishes only acknowledged writes and keeps the filters when a write fails", async () => {
    const firstWrite = deferred<{ isInitialized: boolean; filters: LocalTaskListParams }>();
    vi.mocked(preferenceIO.save).mockReturnValueOnce(firstWrite.promise);
    const first = setLocalTaskHubFilters({ priority: "high" });
    const second = setLocalTaskHubFilters({ status: ["done"] });
    await vi.waitFor(() => expect(preferenceIO.save).toHaveBeenCalledTimes(1));
    expect(cachedFilters()).toEqual({});
    firstWrite.resolve({ isInitialized: true, filters: { priority: "high" } });
    await Promise.all([first, second]);
    expect(cachedFilters()).toEqual({ status: ["done"] });

    vi.mocked(preferenceIO.save).mockRejectedValueOnce(new Error("disk full"));
    await setLocalTaskHubFilters({ priority: "low" });
    expect(cachedFilters()).toEqual({ status: ["done"] });
    expect(latestWriteError()).toEqual(new Error("disk full"));
  });

  it.each([null, {}, { isInitialized: true }, { filters: "bad" }])(
    "treats a stored value of another shape (%j) as no filters",
    async (value) => {
      vi.mocked(preferenceIO.load).mockResolvedValueOnce({ isInitialized: true, ...value });
      expect(await fetchFilters()).toEqual({});
    },
  );

  it("stores only filter fields", async () => {
    await setLocalTaskHubFilters({ priority: "high", query: "memory-only" } as LocalTaskListParams);
    expect(preferenceIO.save).toHaveBeenCalledWith("org-a", { priority: "high" });
  });

  it("does not write when the saved filters cannot be loaded", async () => {
    vi.mocked(preferenceIO.load).mockRejectedValueOnce(new Error("offline"));

    await setLocalTaskHubFilters({ priority: "high" });

    expect(preferenceIO.save).not.toHaveBeenCalled();
    expect(latestWriteError()).toEqual(new Error("offline"));
  });

  it("keeps filters in memory without an organization", async () => {
    sessionStore.setState({ selectedOrganizationId: undefined });

    await setLocalTaskHubFilters({ tagIds: ["deleted"], status: [] });

    expect(cachedFilters()).toEqual({ tagIds: ["deleted"] });
    expect(preferenceIO.load).not.toHaveBeenCalled();
    expect(preferenceIO.save).not.toHaveBeenCalled();
  });

  it("keeps each scope's filters apart", async () => {
    await setLocalTaskHubFilters({ priority: "high" });
    sessionStore.setState({ selectedOrganizationId: "org-b" });

    expect(cachedFilters()).toBeUndefined();
    sessionStore.setState({ selectedOrganizationId: "org-a" });
    expect(cachedFilters()).toEqual({ priority: "high" });
  });

  it("reloads the saved filters after a tag deletion", async () => {
    rendererQueryClient.setQueryData(filtersKey(), { tagIds: ["source"] });

    await deleteLocalTaskTag("source");

    expect(rendererQueryClient.getQueryState(filtersKey())?.isInvalidated).toBe(true);
    expect(preferenceIO.save).not.toHaveBeenCalled();
  });
});

describe("the shared write state", () => {
  it("is busy until every write settles, and keeps the latest error", async () => {
    const first = deferred<void>();
    const { result } = renderHook(
      () => ({ write: useLocalTaskMutation((run: () => Promise<void>) => run()), state: useLocalTaskMutationState() }),
      { wrapper },
    );

    let pending = Promise.resolve();
    await act(async () => {
      pending = result.current.write.mutateAsync(() => first.promise);
      await result.current.write.mutateAsync(() => Promise.reject(new Error("offline"))).catch(() => undefined);
    });
    await vi.waitFor(() => expect(result.current.state).toEqual({ isMutationLoading: true, mutationError: "offline" }));

    await act(async () => {
      first.resolve();
      await pending;
    });
    await vi.waitFor(() => expect(result.current.state.isMutationLoading).toBe(false));
  });
});

describe("Task Hub list", () => {
  it("lists with the filters and trimmed search text it is keyed by", async () => {
    await fetchHub({ tagIds: [] }, "desktop");
    expect(rpc["localTask.listProjection"]).toHaveBeenCalledWith({ tagIds: [], query: "desktop" });
  });

  it("checks tag IDs against the catalog and lists nothing for a missing tag", async () => {
    vi.mocked(rpc["localTask.listTagCatalog"]).mockResolvedValue([
      { id: "present", key: "renamed", name: "Renamed", aliases: ["Old"], color: null },
    ]);

    await fetchHub({ tagIds: ["present"] });
    expect(rpc["localTask.listProjection"]).toHaveBeenCalledWith({ tagIds: ["present"] });

    vi.mocked(rpc["localTask.listProjection"]).mockClear();
    expect(await fetchHub({ tagIds: ["present", "deleted"] })).toEqual({ tasks: [], projectsById: {} });
    expect(rpc["localTask.listProjection"]).not.toHaveBeenCalled();
  });
});
