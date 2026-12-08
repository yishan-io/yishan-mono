import { getErrorMessage } from "@yishan-io/core";

import { authApi, signInDependencies, tokenManager } from "@/auth/authClient";
import { SessionExpiredError } from "@/auth/errors";
import { runSignIn } from "@/auth/signIn";
import type { SignInProvider } from "@/auth/signInUrl";
import type { CurrentUser } from "@/auth/tokens";
import { type AuthStatus, useAuthStore } from "@/state/authStore";

function setStatus(status: AuthStatus): void {
  useAuthStore.getState().setStatus(status);
}

/** Reads the stored sign-in when the app starts; unreadable storage counts as signed out. */
export async function restoreSession(): Promise<void> {
  try {
    setStatus(await tokenManager.loadSessionState());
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
  setStatus("signedIn");
  return true;
}

/** Forgets the tokens (and revokes them when the server is reachable). */
export async function signOut(): Promise<void> {
  await tokenManager.signOut();
  setStatus("signedOut");
}

/** Loads the signed-in user; switches to the sign-in-again screen when the session has expired. */
export async function loadCurrentUser(): Promise<CurrentUser> {
  try {
    return await tokenManager.withAccessToken((accessToken) => authApi.fetchCurrentUser(accessToken));
  } catch (error) {
    if (error instanceof SessionExpiredError) {
      setStatus("expired");
    }
    throw error;
  }
}
