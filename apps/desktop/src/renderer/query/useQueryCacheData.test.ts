// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { rendererQueryClient } from "./queryClient";

afterEach(() => {
  rendererQueryClient.clear();
});

describe("useQueryCacheData subscription", () => {
  it("notifies only for its own query, and not synchronously (no store update during another render)", async () => {
    const { hashKey } = await import("@tanstack/react-query");
    const { subscribeToQuery } = await import("./useQueryCacheData");
    const onChange = vi.fn();
    const unsubscribe = subscribeToQuery(hashKey(["watched"]), onChange);

    // A component that mounts a query builds it in the cache during its render.
    rendererQueryClient.getQueryCache().build(rendererQueryClient, { queryKey: ["other"] });
    rendererQueryClient.setQueryData(["watched"], "value");
    expect(onChange).not.toHaveBeenCalled();

    await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
    unsubscribe();
  });

  it("follows the watched query's data", async () => {
    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useQueryCacheData } = await import("./useQueryCacheData");
    const { result } = renderHook(() => useQueryCacheData<string>(["watched"]));
    expect(result.current).toBeUndefined();

    rendererQueryClient.setQueryData(["watched"], "value");
    await waitFor(() => expect(result.current).toBe("value"));
  });
});
