import { getErrorMessage } from "@yishan-io/core";
import * as SecureStore from "expo-secure-store";

import type { TokenStorage } from "@/auth/tokenManager";
import { parseStoredTokens } from "@/auth/tokens";

const TOKENS_KEY = "yishan.auth.tokens";

/** Keeps the API tokens in the iOS Keychain / Android Keystore through expo-secure-store. */
export const secureTokenStorage: TokenStorage = {
  async load() {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    if (!raw) {
      return null;
    }
    try {
      return parseStoredTokens(JSON.parse(raw));
    } catch (error) {
      console.warn(`Stored sign-in is unreadable and is ignored: ${getErrorMessage(error)}`);
      return null;
    }
  },

  async save(tokens) {
    await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },

  async clear() {
    await SecureStore.deleteItemAsync(TOKENS_KEY);
  },
};
