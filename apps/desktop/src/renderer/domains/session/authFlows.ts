import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { rendererQueryClient } from "@renderer/queryClient";
import type { AuthStatusResult } from "@shared/contracts/desktopBridge/auth";
import { resetAuthExpiredState } from "./api/authExpiry";
import { checkAuthStatus, logoutFromDaemon, reloadAuthConfig } from "./daemon/daemonSessionProcedures";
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

/** Runs one desktop login flow through main-process IPC, then reloads the daemon's auth config. */
export async function login() {
  const result = await getDesktopHostBridge().login();
  if (result.authenticated) {
    try {
      await reloadAuthConfig();
    } catch {}
  }
  return result;
}
