import { afterEach, describe, expect, it } from "vitest";
import { selectCloudOrganization, sessionStore } from "./sessionStore";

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
  it("uses the first organization of the account for voice", () => {
    sessionStore.getState().setAccount({ currentUser: user, organizations });

    expect(selectCloudOrganization(sessionStore.getState())?.id).toBe("org-1");
  });

  it.each(["signOut", "expire"] as const)("forgets the account but not the daemon on %s", (action) => {
    sessionStore.getState().setStatus("signed-in");
    sessionStore.getState().setDaemonId("daemon-1");
    sessionStore.getState().setAccount({ currentUser: user, organizations });

    sessionStore.getState()[action]();

    expect(sessionStore.getState()).toMatchObject({
      status: action === "signOut" ? "signed-out" : "expired",
      currentUser: null,
      organizations: [],
      daemonId: "daemon-1",
    });
  });
});
