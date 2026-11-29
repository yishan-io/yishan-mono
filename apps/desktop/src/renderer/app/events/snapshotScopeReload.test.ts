import type { QueryScope } from "@renderer/domains/session";
import { describe, expect, it, vi } from "vitest";
import { reloadSnapshotOnIdentityChange } from "./snapshotScopeReload";

function harness(initial: QueryScope) {
  let scope = initial;
  let listener = () => {};
  const loadSnapshot = vi.fn(async () => undefined);
  reloadSnapshotOnIdentityChange({
    getScope: () => scope,
    subscribe: (next) => {
      listener = next;
      return () => {};
    },
    loadSnapshot,
  });
  return {
    loadSnapshot,
    change: (next: Partial<QueryScope>) => {
      scope = { ...scope, ...next };
      listener();
    },
  };
}

describe("reloadSnapshotOnIdentityChange", () => {
  it("reloads when the daemon identity arrives after the first load", () => {
    const { loadSnapshot, change } = harness({ userId: "u", daemonId: null, organizationId: "org" });

    change({ daemonId: "node" });

    expect(loadSnapshot).toHaveBeenCalledOnce();
  });

  it("leaves organization switches and unrelated session changes to their own reloads", () => {
    const { loadSnapshot, change } = harness({ userId: "u", daemonId: "node", organizationId: "org" });

    change({ organizationId: "org-2" });
    change({});

    expect(loadSnapshot).not.toHaveBeenCalled();
  });

  it("does not load without an organization", () => {
    const { loadSnapshot, change } = harness({ userId: "u", daemonId: null, organizationId: null });

    change({ daemonId: "node" });

    expect(loadSnapshot).not.toHaveBeenCalled();
  });
});
