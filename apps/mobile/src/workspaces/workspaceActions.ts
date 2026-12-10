import { getErrorMessage } from "@yishan-io/core";

import { type WorkspaceSheet, useWorkspaceStore } from "@/state/workspaceStore";
import { type DrawerProject, pickStartWorkspace } from "@/workspaces/drawerSections";
import { type StoredTabs, workspaceStorage } from "@/workspaces/workspaceStorage";

const EMPTY_TABS: StoredTabs = { order: [], selectedKey: null };

function warn(what: string, error: unknown): void {
  console.warn(`${what} failed: ${getErrorMessage(error)}`);
}

async function loadTabs(nodeId: string, workspaceId: string): Promise<void> {
  if (useWorkspaceStore.getState().tabsByWorkspace[workspaceId]) return;
  try {
    const tabs = await workspaceStorage.loadTabs(nodeId, workspaceId);
    // Tabs seen while reading win: they are newer than the stored ones.
    if (!useWorkspaceStore.getState().tabsByWorkspace[workspaceId]) {
      useWorkspaceStore.getState().setTabs(workspaceId, tabs);
    }
  } catch (error) {
    warn("Reading the workspace's tabs", error);
  }
}

function saveTabs(nodeId: string, workspaceId: string, tabs: StoredTabs): void {
  useWorkspaceStore.getState().setTabs(workspaceId, tabs);
  workspaceStorage.saveTabs(nodeId, workspaceId, tabs).catch((error) => warn("Remembering the tabs", error));
}

/** Opens the workspace used last on this computer, or the first one with the drawer open. */
export async function startWorkspace(nodeId: string, projects: DrawerProject[]): Promise<void> {
  let lastWorkspaceId: string | null = null;
  try {
    lastWorkspaceId = await workspaceStorage.loadLastWorkspace(nodeId);
  } catch (error) {
    warn("Reading the last workspace", error);
  }
  if (useWorkspaceStore.getState().hasStarted) return;
  const start = pickStartWorkspace(projects, lastWorkspaceId);
  if (start.workspaceId) await loadTabs(nodeId, start.workspaceId);
  useWorkspaceStore.getState().showWorkspace(start.workspaceId, start.openDrawer);
}

/** Shows a workspace, closes the drawer and remembers it for the next start. */
export async function openWorkspace(nodeId: string, workspaceId: string): Promise<void> {
  await loadTabs(nodeId, workspaceId);
  useWorkspaceStore.getState().showWorkspace(workspaceId, false);
  workspaceStorage.saveLastWorkspace(nodeId, workspaceId).catch((error) => warn("Remembering the workspace", error));
}

/** Opens a session's workspace on that session's tab (from the drawer's waiting list). */
export async function openSession(nodeId: string, workspaceId: string, sessionKey: string): Promise<void> {
  await openWorkspace(nodeId, workspaceId);
  selectTab(nodeId, workspaceId, sessionKey);
}

export function setDrawerOpen(isDrawerOpen: boolean): void {
  useWorkspaceStore.getState().setDrawerOpen(isDrawerOpen);
}

/** Shows a sheet over the workspace, or closes it with null. */
export function showSheet(sheet: WorkspaceSheet | null): void {
  useWorkspaceStore.getState().setSheet(sheet);
}

/** Shows a tab and remembers it as the workspace's last one. */
export function selectTab(nodeId: string, workspaceId: string, sessionKey: string): void {
  const tabs = useWorkspaceStore.getState().tabsByWorkspace[workspaceId] ?? EMPTY_TABS;
  if (tabs.selectedKey !== sessionKey) saveTabs(nodeId, workspaceId, { ...tabs, selectedKey: sessionKey });
}

/** Adds sessions the phone has not ordered yet at the end of the workspace's tab order. */
export function rememberTabOrder(nodeId: string, workspaceId: string, sessionKeys: string[]): void {
  const tabs = useWorkspaceStore.getState().tabsByWorkspace[workspaceId];
  if (!tabs) return; // not read yet: the stored order comes first
  const known = new Set(tabs.order);
  const added = sessionKeys.filter((key) => !known.has(key));
  if (added.length > 0) saveTabs(nodeId, workspaceId, { ...tabs, order: [...tabs.order, ...added] });
}

/** Drops a closed tab from the workspace's tab order and selection. */
export function forgetTab(nodeId: string, workspaceId: string, sessionKey: string): void {
  const tabs = useWorkspaceStore.getState().tabsByWorkspace[workspaceId] ?? EMPTY_TABS;
  saveTabs(nodeId, workspaceId, {
    order: tabs.order.filter((key) => key !== sessionKey),
    selectedKey: tabs.selectedKey === sessionKey ? null : tabs.selectedKey,
  });
}

/** Moves a tab to the front of the workspace's tab order. */
export function moveTabToFront(nodeId: string, workspaceId: string, sessionKey: string): void {
  const tabs = useWorkspaceStore.getState().tabsByWorkspace[workspaceId] ?? EMPTY_TABS;
  saveTabs(nodeId, workspaceId, { ...tabs, order: [sessionKey, ...tabs.order.filter((key) => key !== sessionKey)] });
}

/** Forgets what is shown (the phone left this computer); what is stored stays. */
export function resetWorkspace(): void {
  useWorkspaceStore.getState().reset();
}
