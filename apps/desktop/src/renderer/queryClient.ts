import { type FetchQueryOptions, QueryClient } from "@tanstack/react-query";

/**
 * Shared renderer query client. Daemon request/response data lives here (see
 * ARCHITECTURE.md, "Server data"). Daemon calls are local, so a failure is
 * reported at once instead of retried; REST callers opt into retries.
 */
export const rendererQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: 30_000,
    },
  },
});

/**
 * Fetches fresh data for a query, cancelling a fetch of the same key still in
 * flight, so the latest request wins. A cancelled caller's promise rejects
 * with CancelledError.
 */
export async function fetchLatestQuery<T, Key extends readonly unknown[]>(
  options: FetchQueryOptions<T, Error, T, Key>,
): Promise<T> {
  await rendererQueryClient.cancelQueries({ queryKey: options.queryKey });
  return rendererQueryClient.fetchQuery({ ...options, staleTime: 0 });
}
