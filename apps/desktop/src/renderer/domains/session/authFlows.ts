import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { rendererQueryClient } from "@renderer/queryClient";
import type { AuthStatusResult } from "@shared/contracts/desktopBridge/auth";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { resetAuthExpiredState } from "./api/authExpiry";
import { checkAuthStatus, finishLogin, logoutFromDaemon, startLogin } from "./daemon/daemonSessionProcedures";
import { sessionStore } from "./state/sessionStore";

/** Desktop auth flows: login, logout and the auth status read. */

/** Clears renderer and daemon auth state for one desktop logout flow. */
export async function logout(): Promise<void> {
  try {
    await logoutFromDaemon();
  } catch (error) {
    console.warn("Failed to clear daemon auth state during logout", error);
  }

  resetAuthExpiredState();
  sessionStore.getState().setAuthState(false, true);
  sessionStore.getState().clearSessionData();
  rendererQueryClient.clear();
}

/** Reads current desktop authentication status from the daemon; unknown counts as signed out. */
export async function getAuthStatus(): Promise<AuthStatusResult> {
  try {
    const result = await checkAuthStatus();
    return {
      authenticated: result.authenticated,
      expiresAt: result.accessTokenExpiresAt,
    };
  } catch {
    return { authenticated: false };
  }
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
    const { authorizationUrl } = await startLogin();
    const opened = await host.openExternalUrl({ url: authorizationUrl });
    if (!opened.opened) {
      return { authenticated: false, error: `Could not open the browser for login (${opened.reason}).` };
    }
    const { accountChanged } = await finishLogin();
    void host.focusMainWindow();
    if (accountChanged) {
      const restarted = await host.restartDaemon();
      if (!restarted.success) console.warn("Daemon restart after account switch failed:", restarted.error);
    }
    return { authenticated: true };
  } catch (error) {
    return { authenticated: false, error: getErrorMessage(error) };
  }
}
