import { vi } from "vitest";

// Imports nothing from the hooks module: it is used inside that module's vi.mock factory.

type AnyFn = (...args: never[]) => unknown;

/**
 * A mock of hooks/useLocalTaskMutation that runs a view test's write mock, found
 * by the name of the real write and called with the values of its input.
 */
export function mutationHooksFrom(writes: Partial<Record<string, AnyFn>>) {
  const run = (name: string, input: unknown) => {
    const isObject = typeof input === "object" && input !== null;
    const args = isObject && name !== "createLocalTask" ? Object.values(input) : [input];
    return (writes[name] ?? vi.fn())(...(args as never[]));
  };
  return {
    useLocalTaskMutation: (write: { name: string }) => {
      const mutate = (input: unknown) => run(write.name, input);
      return { mutateAsync: mutate, mutate, isPending: false };
    },
    useSetLocalTaskHubFilters: () => async (intent: unknown) =>
      (writes.setLocalTaskHubFilters ?? vi.fn())(...([intent] as never[])),
  };
}
