import { daemonClient } from "@renderer/transport/daemon";
import { RestApiError, requestJson } from "@renderer/transport/rest/client";
import { endSession } from "../mutations/authMutations";
import { type SessionOrganization, type SessionUser, sessionStore } from "../state/sessionStore";

/** Asks the daemon whether someone is signed in; a failed check counts as signed out. */
async function isSignedIn(): Promise<boolean> {
  try {
    return (await daemonClient.call("app.checkAuthStatus")).authenticated;
  } catch (error) {
    console.warn("Failed to check the sign-in status", error);
    return false;
  }
}

/** Loads who is signed in, with their organizations. A token the API refuses counts as signed out. */
export async function loadSession(): Promise<void> {
  const { status, setStatus } = sessionStore.getState();
  if (status === "unknown") setStatus((await isSignedIn()) ? "signed-in" : "signed-out");
  if (sessionStore.getState().status !== "signed-in") return;

  try {
    const [{ user }, { organizations }] = await Promise.all([
      requestJson<{ user: SessionUser }>("/me"),
      requestJson<{ organizations: SessionOrganization[] }>("/orgs"),
    ]);
    // Signed out meanwhile.
    if (sessionStore.getState().status !== "signed-in") return;
    sessionStore.getState().setAccount({ currentUser: user, organizations });
  } catch (error) {
    if (!(error instanceof RestApiError && error.status === 401)) throw error;
    endSession();
  }
}
