import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type RenderResult, render } from "@testing-library/react";
import type { ReactElement } from "react";

/** A query client for tests: no retries, and nothing is garbage-collected mid-test. */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY }, mutations: { retry: false } },
  });
}

/** Renders `ui` inside a QueryClientProvider and returns the client with the render result. */
export function renderWithQueryClient(
  ui: ReactElement,
  client: QueryClient = createTestQueryClient(),
): RenderResult & { queryClient: QueryClient } {
  return { queryClient: client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}
