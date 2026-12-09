import * as SecureStore from "expo-secure-store";

const PUSH_TOKEN_KEY = "yishan.push.token";

/** The push token registered with api-service, so sign-out can unregister it. Not a secret. */
export const pushStorage = {
  load(): Promise<string | null> {
    return SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  },

  save(token: string): Promise<void> {
    return SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
  },

  clear(): Promise<void> {
    return SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  },
};
