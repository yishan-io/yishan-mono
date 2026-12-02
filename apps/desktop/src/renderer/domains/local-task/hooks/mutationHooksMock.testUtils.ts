import { vi } from "vitest";

// Imports nothing from the hooks module: it is used inside that module's vi.mock factory.

type WriteName =
  | "createLocalTask"
  | "updateLocalTask"
  | "updateLocalTaskStatus"
  | "linkLocalTaskWorkspace"
  | "unlinkLocalTaskWorkspace"
  | "createLocalTaskTag"
  | "renameLocalTaskTag"
  | "deleteLocalTaskTag"
  | "updateLocalTaskTagColor"
  | "setLocalTaskHubFilters"
  | "createAndLinkLocalTask";
type AnyFn = (...args: never[]) => unknown;
type WriteMocks = Partial<Record<WriteName, AnyFn>>;

/**
 * A mock of the mutation hooks module that routes each hook to a view test's
 * positional write mock, so the tests keep asserting the same calls.
 */
export function mutationHooksFrom(writes: WriteMocks) {
  const call =
    (name: keyof WriteMocks, toArgs: (variables: never) => unknown[] = (variables) => [variables]) =>
    () => {
      const write = (variables: never) => (writes[name] ?? vi.fn())(...(toArgs(variables) as never[]));
      return { mutateAsync: write, mutate: write, isPending: false };
    };
  return {
    useCreateLocalTask: call("createLocalTask"),
    useUpdateLocalTask: call("updateLocalTask", (v: { taskId: string; input: unknown }) => [v.taskId, v.input]),
    useUpdateLocalTaskStatus: call("updateLocalTaskStatus", (v: { taskId: string; status: unknown }) => [
      v.taskId,
      v.status,
    ]),
    useLinkLocalTaskWorkspace: call("linkLocalTaskWorkspace", (v: { taskId: string; workspaceId: string }) => [
      v.taskId,
      v.workspaceId,
    ]),
    useUnlinkLocalTaskWorkspace: call("unlinkLocalTaskWorkspace"),
    useCreateLocalTaskTag: call("createLocalTaskTag"),
    useRenameLocalTaskTag: call("renameLocalTaskTag", (v: { id: string; name: string }) => [v.id, v.name]),
    useDeleteLocalTaskTag: call("deleteLocalTaskTag"),
    useUpdateLocalTaskTagColor: call("updateLocalTaskTagColor", (v: { id: string; color: unknown }) => [v.id, v.color]),
    useSetLocalTaskHubFilters: () => (intent: unknown) =>
      Promise.resolve((writes.setLocalTaskHubFilters ?? vi.fn())(...([intent] as never[]))),
    useCreateAndLinkLocalTask: () => (input: unknown, workspaceId: string) =>
      (writes.createAndLinkLocalTask ?? vi.fn())(...([input, workspaceId] as never[])),
  };
}
