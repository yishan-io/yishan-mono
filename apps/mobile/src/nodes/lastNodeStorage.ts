import * as SecureStore from "expo-secure-store";

const LAST_NODE_KEY = "yishan.nodes.last";

/**
 * The computer the user chose last, opened again on the next start. Kept in
 * expo-secure-store because the app has no other local storage; the id is not a secret.
 */
export const lastNodeStorage = {
  load(): Promise<string | null> {
    return SecureStore.getItemAsync(LAST_NODE_KEY);
  },

  save(nodeId: string): Promise<void> {
    return SecureStore.setItemAsync(LAST_NODE_KEY, nodeId);
  },

  clear(): Promise<void> {
    return SecureStore.deleteItemAsync(LAST_NODE_KEY);
  },
};
