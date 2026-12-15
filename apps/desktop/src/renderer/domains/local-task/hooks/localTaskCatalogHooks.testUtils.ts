import type { Tag } from "@yishan-io/core/daemon/generated";
import { vi } from "vitest";
import { create } from "zustand";

/**
 * Test double for hooks/useLocalTaskCatalogs. Register it with
 *   vi.mock("<path>/hooks/useLocalTaskCatalogs", async () =>
 *     (await import("<path>/hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks);
 * and drive it with setMockTagCatalog. State is reactive, so
 * rendered components update when a test changes it.
 */
type CatalogStatus = "pending" | "error" | "success";

const mockState = create<{
  catalog: Tag[];
  catalogStatus: CatalogStatus;
  catalogError: Error | null;
}>()(() => ({ catalog: [], catalogStatus: "success", catalogError: null }));

export const refetchTagCatalogMock = vi.fn();

export function setMockTagCatalog(catalog: Tag[], status: CatalogStatus = "success", error: Error | null = null): void {
  mockState.setState({ catalog, catalogStatus: status, catalogError: error });
}

export function resetMockLocalTaskCatalogs(): void {
  mockState.setState({ catalog: [], catalogStatus: "success", catalogError: null });
  refetchTagCatalogMock.mockReset();
}

export const mockLocalTaskCatalogHooks = {
  useLocalTaskTagCatalog: () => {
    const { catalog, catalogStatus, catalogError } = mockState();
    return {
      catalog,
      data: catalog,
      status: catalogStatus,
      fetchStatus: catalogStatus === "pending" ? "fetching" : "idle",
      error: catalogError,
      isPending: catalogStatus === "pending",
      refetch: refetchTagCatalogMock,
    };
  },
};
