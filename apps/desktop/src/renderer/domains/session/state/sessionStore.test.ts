import { afterEach, describe, expect, it } from "vitest";
import { sessionStore } from "./sessionStore";

const initialSessionState = sessionStore.getState();
const user = { id: "user-1", email: "a@yishan.io", name: null, avatarUrl: null };
const organizations = [
  { id: "org-1", name: "One" },
  { id: "org-2", name: "Two" },
];

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
});

describe("sessionStore", () => {
  it("selects the first organization of the account", () => {
    sessionStore.getState().setAccount({ currentUser: user, organizations });

    expect(sessionStore.getState().selectedOrganizationId).toBe("org-1");
  });

  it("forgets the account but not the daemon on sign-out", () => {
    sessionStore.getState().setStatus("signed-in");
    sessionStore.getState().setDaemonId("daemon-1");
    sessionStore.getState().setAccount({ currentUser: user, organizations });

    sessionStore.getState().signOut();

    expect(sessionStore.getState()).toMatchObject({
      status: "signed-out",
      currentUser: null,
      organizations: [],
      selectedOrganizationId: undefined,
      daemonId: "daemon-1",
    });
  });
});
