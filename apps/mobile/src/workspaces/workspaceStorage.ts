import * as SecureStore from "expo-secure-store";

/** The phone's tabs of one workspace: their order and the one shown last. */
export type StoredTabs = { order: string[]; selectedKey: string | null };

const EMPTY_TABS: StoredTabs = { order: [], selectedKey: null };

// expo-secure-store keys allow letters, digits, ".", "-" and "_"; node and workspace ids are UUIDs.
const lastWorkspaceKey = (nodeId: string) => `yishan.workspace.last.${nodeId}`;
const tabsKey = (nodeId: string, workspaceId: string) => `yishan.workspace.tabs.${nodeId}.${workspaceId}`;

function parseTabs(raw: string | null): StoredTabs {
  if (!raw) return EMPTY_TABS;
  try {
    const value = JSON.parse(raw) as Partial<StoredTabs>;
    return {
      order: Array.isArray(value.order) ? value.order.filter((key) => typeof key === "string") : [],
      selectedKey: typeof value.selectedKey === "string" ? value.selectedKey : null,
    };
  } catch {
    return EMPTY_TABS;
  }
}

/**
 * What the phone remembers per computer: the workspace open last and each
 * workspace's tabs. Kept in expo-secure-store, the app's only local storage;
 * none of it is a secret.
 */
export const workspaceStorage = {
  loadLastWorkspace(nodeId: string): Promise<string | null> {
    return SecureStore.getItemAsync(lastWorkspaceKey(nodeId));
  },

  saveLastWorkspace(nodeId: string, workspaceId: string): Promise<void> {
    return SecureStore.setItemAsync(lastWorkspaceKey(nodeId), workspaceId);
  },

  async loadTabs(nodeId: string, workspaceId: string): Promise<StoredTabs> {
    return parseTabs(await SecureStore.getItemAsync(tabsKey(nodeId, workspaceId)));
  },

  saveTabs(nodeId: string, workspaceId: string, tabs: StoredTabs): Promise<void> {
    return SecureStore.setItemAsync(tabsKey(nodeId, workspaceId), JSON.stringify(tabs));
  },
};
