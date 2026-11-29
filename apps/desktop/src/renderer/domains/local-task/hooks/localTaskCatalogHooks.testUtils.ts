import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTaskSetTemplatesInput, LocalTaskTagCatalogEntry, LocalTaskTemplatesResult } from "../localTaskTypes";

/**
 * Test double for hooks/useLocalTaskCatalogs. Register it with
 *   vi.mock("<path>/hooks/useLocalTaskCatalogs", async () =>
 *     (await import("<path>/hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks);
 * and drive it with setMockTagCatalog / setMockTemplates. State is reactive, so
 * rendered components update when a test changes it.
 */
type CatalogStatus = "pending" | "error" | "success";

const mockState = create<{
  catalog: LocalTaskTagCatalogEntry[];
  catalogStatus: CatalogStatus;
  catalogError: Error | null;
  templates: LocalTaskTemplatesResult | undefined;
}>()(() => ({ catalog: [], catalogStatus: "success", catalogError: null, templates: undefined }));

export const refetchTagCatalogMock = vi.fn();
export const saveTemplatesMock = vi.fn(async (input: LocalTaskSetTemplatesInput) => {
  const saved = { templates: input.templates, agentDefaultId: input.agentDefaultId };
  mockState.setState({ templates: saved });
  return saved;
});

export function setMockTagCatalog(
  catalog: LocalTaskTagCatalogEntry[],
  status: CatalogStatus = "success",
  error: Error | null = null,
): void {
  mockState.setState({ catalog, catalogStatus: status, catalogError: error });
}

export function setMockTemplates(templates: LocalTaskTemplatesResult | undefined): void {
  mockState.setState({ templates });
}

export function resetMockLocalTaskCatalogs(): void {
  mockState.setState({ catalog: [], catalogStatus: "success", catalogError: null, templates: undefined });
  refetchTagCatalogMock.mockReset();
  saveTemplatesMock.mockClear();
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
  useLocalTaskTemplates: () => {
    const templates = mockState((state) => state.templates);
    return { data: templates, isFetching: false, isPending: templates === undefined };
  },
  useSaveLocalTaskTemplates: () => ({ mutateAsync: saveTemplatesMock, isPending: false }),
};
