// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startWorkspaceListReloadOnIdentityChange } from "./workspaceScopeReload";

const refreshWorkspaceLists = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../queries/workspaceCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../queries/workspaceCache")>()),
  refreshWorkspaceLists,
}));

const initialSession = sessionStore.getState();
let stop = () => {};

function start(session: { daemonId?: string; selectedOrganizationId?: string }) {
  sessionStore.setState({ currentUser: { id: "u" } as never, ...session });
  stop = startWorkspaceListReloadOnIdentityChange();
}

afterEach(() => {
  stop();
  sessionStore.setState(initialSession, true);
  vi.clearAllMocks();
});

describe("startWorkspaceListReloadOnIdentityChange", () => {
  it("reloads when the daemon identity arrives after the first load", () => {
    start({ selectedOrganizationId: "org" });
    sessionStore.setState({ daemonId: "node" });
    expect(refreshWorkspaceLists).toHaveBeenCalledOnce();
  });

  it("leaves organization switches and unrelated session changes to their own reloads", () => {
    start({ daemonId: "node", selectedOrganizationId: "org" });
    sessionStore.setState({ selectedOrganizationId: "org-2" });
    sessionStore.setState({});
    expect(refreshWorkspaceLists).not.toHaveBeenCalled();
  });

  it("does not load without an organization", () => {
    start({});
    sessionStore.setState({ daemonId: "node" });
    expect(refreshWorkspaceLists).not.toHaveBeenCalled();
  });
});
