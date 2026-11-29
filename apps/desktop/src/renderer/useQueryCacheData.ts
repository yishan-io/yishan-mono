import type { QueryKey } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { rendererQueryClient } from "./queryClient";

/**
 * Subscribes to the cached data of one query without fetching it. For data
 * that an owner loads explicitly (the workspace snapshot), so readers need
 * neither a QueryClientProvider nor their own observer. Returns undefined
 * until the data is cached.
 */
export function useQueryCacheData<T>(queryKey: QueryKey): T | undefined {
  const hash = JSON.stringify(queryKey);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash identifies it.
  const read = useCallback(() => rendererQueryClient.getQueryData<T>(queryKey), [hash]);
  return useSyncExternalStore(subscribeToQueryCache, read);
}

/** Subscribes to the cached status of one query: whether its data has loaded. */
export function useQueryCacheLoaded(queryKey: QueryKey): boolean {
  const hash = JSON.stringify(queryKey);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash identifies it.
  const read = useCallback(() => rendererQueryClient.getQueryState(queryKey)?.status === "success", [hash]);
  return useSyncExternalStore(subscribeToQueryCache, read);
}

function subscribeToQueryCache(onChange: () => void): () => void {
  return rendererQueryClient.getQueryCache().subscribe(onChange);
}
