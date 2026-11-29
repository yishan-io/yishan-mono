import { QueryClient } from "@tanstack/react-query";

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
