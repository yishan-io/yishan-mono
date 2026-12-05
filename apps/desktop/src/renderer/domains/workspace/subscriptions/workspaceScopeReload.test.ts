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

function start(session: { daemonId?: string }) {
  sessionStore.setState(session);
  stop = startWorkspaceListReloadOnIdentityChange();
}

afterEach(() => {
  stop();
  sessionStore.setState(initialSession, true);
  vi.clearAllMocks();
});

describe("startWorkspaceListReloadOnIdentityChange", () => {
  it("reloads when the daemon identity arrives after the first load", () => {
    start({});
    sessionStore.setState({ daemonId: "node" });
    expect(refreshWorkspaceLists).toHaveBeenCalledOnce();
  });

  it("leaves unrelated session changes alone", () => {
    start({ daemonId: "node" });
    sessionStore.setState({ status: "signed-in" });
    sessionStore.setState({});
    expect(refreshWorkspaceLists).not.toHaveBeenCalled();
  });
});
