import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { requestJson, resetAuthExpiredState } from "@renderer/transport/rest/client";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { type SessionOrganization, sessionStore } from "../state/sessionStore";

/** The daemon gives up waiting for the OAuth callback after two minutes. */
const FINISH_LOGIN_TIMEOUT_MS = 150_000;

/** Forgets the signed-in user and everything loaded for them, which shows the sign-in screen. */
export function endSession(): void {
  resetAuthExpiredState();
  sessionStore.getState().signOut();
  rendererQueryClient.clear();
}

/** Signs out on the daemon and in the app. */
export async function logout(): Promise<void> {
  try {
    await daemonClient.call("app.logout");
  } catch (error) {
    console.warn("Failed to clear daemon auth state during logout", error);
  }

  endSession();
}

export type LoginResult = { authenticated: boolean; error?: string };

/**
 * Runs one browser login owned by the daemon: the daemon serves the OAuth callback and
 * persists the tokens; the desktop opens the browser and comes back to the front. When the
 * signed-in account changed, the daemon restarts to reopen its account-scoped data.
 */
export async function login(): Promise<LoginResult> {
  const host = getDesktopHostBridge();
  try {
    const { authorizationUrl } = await daemonClient.call("app.startLogin", {});
    const opened = await host.apps.openUrl({ url: authorizationUrl });
    if (!opened.opened) {
      return { authenticated: false, error: `Could not open the browser for login (${opened.reason}).` };
    }
    const { accountChanged } = await daemonClient.call("app.finishLogin", undefined, FINISH_LOGIN_TIMEOUT_MS);
    void host.window.focus();
    if (accountChanged) {
      const restarted = await host.daemon.restart();
      if (!restarted.success) console.warn("Daemon restart after account switch failed:", restarted.error);
    }
    resetAuthExpiredState();
    sessionStore.getState().setStatus("signed-in");
    return { authenticated: true };
  } catch (error) {
    return { authenticated: false, error: getErrorMessage(error) };
  }
}

/** Creates the signed-in user's first organization and selects it. */
export async function createFirstOrganization(name: string): Promise<void> {
  const { organization } = await requestJson<{ organization: SessionOrganization }>("/orgs", {
    method: "POST",
    body: { name },
  });
  const { currentUser, setAccount } = sessionStore.getState();
  setAccount({ currentUser, organizations: [organization] });
}
