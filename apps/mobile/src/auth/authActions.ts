import { getErrorMessage } from "@yishan-io/core";

import { authApi, signInDependencies, tokenManager } from "@/auth/authClient";
import { SessionExpiredError } from "@/auth/errors";
import { ACCOUNT_QUERY_KEY } from "@/auth/queryKeys";
import { runSignIn } from "@/auth/signIn";
import type { SignInProvider } from "@/auth/signInUrl";
import type { CurrentUser } from "@/auth/tokens";
import { forgetNode, restoreLastNode } from "@/connection/connectionActions";
import { registerForPush, unregisterFromPush } from "@/push/pushActions";
import { queryClient } from "@/queryClient";
import { type AuthStatus, useAuthStore } from "@/state/authStore";

function setStatus(status: AuthStatus): void {
  useAuthStore.getState().setStatus(status);
}

/** Reads the stored sign-in when the app starts; unreadable storage counts as signed out. */
export async function restoreSession(): Promise<void> {
  try {
    const state = await tokenManager.loadSessionState();
    if (state === "signedIn") {
      // Before the status, so the app opens on the last computer instead of flashing the picker.
      await restoreLastNode();
      // fire-and-forget: keeps the push token and language current; it logs its own failures.
      void registerForPush();
    }
    setStatus(state);
  } catch (error) {
    console.warn(`Reading the stored sign-in failed: ${getErrorMessage(error)}`);
    setStatus("signedOut");
  }
}

/** Signs in through the browser. Resolves false when the user closed the browser. */
export async function signIn(provider: SignInProvider): Promise<boolean> {
  const tokens = await runSignIn(provider, signInDependencies);
  if (!tokens) {
    return false;
  }
  await tokenManager.saveTokens(tokens);
  await restoreLastNode();
  setStatus("signedIn");
  // fire-and-forget: asks for notification permission after sign-in; it logs its own failures.
  void registerForPush();
  return true;
}

/** Forgets the tokens (and revokes them when the server is reachable). */
export async function signOut(): Promise<void> {
  await unregisterFromPush();
  await forgetNode();
  await tokenManager.signOut();
  queryClient.removeQueries({ queryKey: ACCOUNT_QUERY_KEY });
  setStatus("signedOut");
}

/**
 * Runs a request with a valid access token (refreshed and retried once when refused);
 * switches to the sign-in-again screen when the session has expired.
 */
export async function runAuthorized<T>(request: (accessToken: string) => Promise<T>): Promise<T> {
  try {
    return await tokenManager.withAccessToken(request);
  } catch (error) {
    if (error instanceof SessionExpiredError) {
      setStatus("expired");
    }
    throw error;
  }
}

/** Loads the signed-in user. */
export function loadCurrentUser(): Promise<CurrentUser> {
  return runAuthorized((accessToken) => authApi.fetchCurrentUser(accessToken));
}
