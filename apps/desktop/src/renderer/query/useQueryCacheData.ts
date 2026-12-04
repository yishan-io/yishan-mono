import { type QueryKey, hashKey, notifyManager } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { rendererQueryClient } from "./queryClient";

/**
 * Subscribes to the cached data of one query without fetching it. For data
 * that an owner loads explicitly (the workspace snapshot), so readers need
 * neither a QueryClientProvider nor their own observer. Returns undefined
 * until the data is cached.
 *
 * Not an observer, so it does not keep the data alive: the query needs an
 * infinite `gcTime`, or it is collected five minutes after its last load.
 */
export function useQueryCacheData<T>(queryKey: QueryKey): T | undefined {
  const hash = hashKey(queryKey);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash identifies it.
  const read = useCallback(() => rendererQueryClient.getQueryData<T>(queryKey), [hash]);
  const subscribe = useCallback((onChange: () => void) => subscribeToQuery(hash, onChange), [hash]);
  return useSyncExternalStore(subscribe, read);
}

/** Subscribes to the cached status of one query: whether its data has loaded. */
export function useQueryCacheLoaded(queryKey: QueryKey): boolean {
  const hash = hashKey(queryKey);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash identifies it.
  const read = useCallback(() => rendererQueryClient.getQueryState(queryKey)?.status === "success", [hash]);
  const subscribe = useCallback((onChange: () => void) => subscribeToQuery(hash, onChange), [hash]);
  return useSyncExternalStore(subscribe, read);
}

/**
 * Calls `onChange` after cache events of the one query, batched the way
 * TanStack's own observers are: the cache notifies synchronously, also while
 * another component renders and creates a query, and a store update then
 * would update this component during that render.
 */
export function subscribeToQuery(hash: string, onChange: () => void): () => void {
  const notify = notifyManager.batchCalls(onChange);
  return rendererQueryClient.getQueryCache().subscribe((event) => {
    if (event.query.queryHash === hash) notify();
  });
}
