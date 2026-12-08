import * as WebBrowser from "expo-web-browser";

import { createAuthApi } from "@/auth/authApi";
import { expoPkceCrypto } from "@/auth/expoPkceCrypto";
import { secureTokenStorage } from "@/auth/secureTokenStorage";
import type { OpenAuthSession, SignInDependencies } from "@/auth/signIn";
import { TokenManager } from "@/auth/tokenManager";
import { API_BASE_URL, SIGN_IN_REDIRECT_URI } from "@/config";

const openAuthSession: OpenAuthSession = async (signInUrl, redirectUri) => {
  const result = await WebBrowser.openAuthSessionAsync(signInUrl, redirectUri);
  return result.type === "success" ? { type: "success", url: result.url } : { type: "cancelled" };
};

/** The app's one api-service auth client. */
export const authApi = createAuthApi(API_BASE_URL);

/** The app's one token manager, over expo-secure-store. */
export const tokenManager = new TokenManager(secureTokenStorage, authApi);

/** Everything `runSignIn` needs in the app. */
export const signInDependencies: SignInDependencies = {
  apiBaseUrl: API_BASE_URL,
  redirectUri: SIGN_IN_REDIRECT_URI,
  crypto: expoPkceCrypto,
  openAuthSession,
  api: authApi,
};
