import type { QueryScope } from "@renderer/domains/session";
import { describe, expect, it, vi } from "vitest";
import { reloadListsOnIdentityChange } from "./workspaceScopeReload";

function harness(initial: QueryScope) {
  let scope = initial;
  let listener = () => {};
  const reload = vi.fn(async () => undefined);
  reloadListsOnIdentityChange({
    getScope: () => scope,
    subscribe: (next) => {
      listener = next;
      return () => {};
    },
    reload,
  });
  return {
    reload,
    change: (next: Partial<QueryScope>) => {
      scope = { ...scope, ...next };
      listener();
    },
  };
}

describe("reloadListsOnIdentityChange", () => {
  it("reloads when the daemon identity arrives after the first load", () => {
    const { reload, change } = harness({ userId: "u", daemonId: null, organizationId: "org" });

    change({ daemonId: "node" });

    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves organization switches and unrelated session changes to their own reloads", () => {
    const { reload, change } = harness({ userId: "u", daemonId: "node", organizationId: "org" });

    change({ organizationId: "org-2" });
    change({});

    expect(reload).not.toHaveBeenCalled();
  });

  it("does not load without an organization", () => {
    const { reload, change } = harness({ userId: "u", daemonId: null, organizationId: null });

    change({ daemonId: "node" });

    expect(reload).not.toHaveBeenCalled();
  });
});
