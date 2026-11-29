import {
  requestDeleteSelection,
  requestFileSearch,
  requestSelectFolderInFileTree,
  requestUndo,
} from "@renderer/domains/files";
import { renameGitBranch } from "@renderer/domains/git";
import { getProjects, getVisibleProjectIds, saveWorkspaceOrder, supportsGitFeatures } from "@renderer/domains/project";
import { filterVisibleProjects } from "@renderer/domains/project";
import { sessionStore } from "@renderer/domains/session";

import {
  DEFAULT_RIGHT_PANE_TAB,
  type WorkspaceRightPaneTab,
  layoutStore,
  setIsRightPaneHidden,
  setLeftPaneHidden,
  setRightPaneTab,
  workbenchNavigationStore,
} from "@renderer/domains/workbench";
import { workspaceStore } from "../../../domains/workspace/state/workspaceStore";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";
import { isFolderWorkspace } from "../local-folder/localFolder";
import { getWorkspace, getWorkspaces } from "../state/workspaceLookups";
import { normalizeCreateWorkspaceInput } from "../state/workspaceStoreMutations";

export { createWorkspace } from "./workspaceCreateCommand";
export { closeWorkspace } from "./workspaceCloseCommand";
import { syncTabStoreWithWorkspace } from "../../../domains/workspace/commands/workspaceTabSync";
import type { WorkspaceItem } from "../workspaceTypes";
import { updateLocalFolders, updateProjectWorkspaces, updateWorkspace } from "./workspaceCaches";
export { deleteLocalFolder } from "./localFolderCommands";

export const OPEN_CREATE_WORKSPACE_DIALOG_EVENT = "workspace:open-create-workspace-dialog";

type OpenCreateWorkspaceDialogDetail = {
  projectId: string;
  repoId?: string;
};

/**
 * Subscribes one listener to create-workspace dialog open requests. Returns
 * a teardown. The event is dispatched by `openCreateWorkspaceDialog` (the
 * application command) and consumed by the LeftPane view; keeping the
 * request/subscribe pair on the command surface avoids a raw window-event
 * contract between features.
 */
export function subscribeOpenCreateWorkspaceDialog(
  listener: (detail: OpenCreateWorkspaceDialogDetail) => void,
): () => void {
  const handleEvent = (event: Event) => {
    const customEvent = event as CustomEvent<OpenCreateWorkspaceDialogDetail>;
    const projectId = customEvent.detail?.projectId?.trim() ?? customEvent.detail?.repoId?.trim();
    if (!projectId) {
      return;
    }
    listener({ projectId, repoId: projectId });
  };
  window.addEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, handleEvent);
  return () => {
    window.removeEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, handleEvent);
  };
}

/** Toggles left workspace pane manual visibility state. */
export function toggleLeftPaneVisibility() {
  setLeftPaneHidden(!layoutStore.getState().isLeftPaneManuallyHidden);
}

/** Toggles right workspace pane manual visibility state for the selected workspace. */
export function toggleRightPaneVisibility() {
  const workspaceId = workbenchNavigationStore.getState().activeWorkspaceId;
  const isHidden = layoutStore.getState().isRightPaneHiddenByWorkspaceId[workspaceId] ?? true;
  setIsRightPaneHidden(workspaceId, !isHidden);
}

/** Toggles a workspace pane: opens and switches to it, or collapses if already active. */
export function activateWorkspacePane(pane: "repo" | WorkspaceRightPaneTab) {
  if (pane === "repo") {
    setLeftPaneHidden(!layoutStore.getState().isLeftPaneManuallyHidden);
    return;
  }

  const workspaceId = workbenchNavigationStore.getState().activeWorkspaceId;
  // Folder workspaces have no git state: never open git tabs for them.
  const workspace = getWorkspaces().find((item) => item.id === workspaceId);
  if ((pane === "changes" || pane === "pr") && isFolderWorkspace(workspace)) {
    return;
  }

  const currentTab = layoutStore.getState().rightPaneTabByWorkspaceId[workspaceId] ?? DEFAULT_RIGHT_PANE_TAB;
  const isHidden = layoutStore.getState().isRightPaneHiddenByWorkspaceId[workspaceId] ?? true;

  if (!isHidden && currentTab === pane) {
    setIsRightPaneHidden(workspaceId, true);
  } else {
    setIsRightPaneHidden(workspaceId, false);
    setRightPaneTab(workspaceId, pane);
  }
}

/** Requests opening the create-workspace dialog for the currently selected project context. */
export function openCreateWorkspaceDialog() {
  if (typeof window === "undefined") {
    return;
  }

  const selectedWorkspace = getWorkspace(workbenchNavigationStore.getState().activeWorkspaceId);
  // Folder workspaces have no worktrees: never surface the create dialog.
  if (isFolderWorkspace(selectedWorkspace)) {
    return;
  }
  const selectedProjectId = workbenchNavigationStore.getState().activeProjectId.trim();
  const selectedWorkspaceProjectId = selectedWorkspace?.projectId;
  const selectedWorkspaceRepoId = selectedWorkspace?.repoId;
  const fallbackProjectId = filterVisibleProjects(getProjects(), getVisibleProjectIds())[0]?.id;
  const projectId = selectedProjectId || selectedWorkspaceProjectId || selectedWorkspaceRepoId || fallbackProjectId;

  if (!projectId) {
    return;
  }

  // Non-git projects have no worktrees: never surface the create dialog.
  const project = getProjects().find((item) => item.id === projectId);
  if (!supportsGitFeatures(project?.sourceType)) {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<OpenCreateWorkspaceDialogDetail>(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, {
      detail: { projectId, repoId: projectId },
    }),
  );
}

/** Focuses the repo file-tree area after making the files pane visible. */
export function focusWorkspaceFileTree() {
  activateWorkspacePane("files");

  if (typeof document === "undefined") {
    return;
  }

  const focusFileTreeArea = () => {
    if (typeof document === "undefined") {
      return false;
    }

    const fileTreeArea = document.querySelector<HTMLElement>('[data-testid="repo-file-tree-area"]');
    if (!fileTreeArea) {
      return false;
    }

    const activeTreeItem = fileTreeArea.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]');
    if (activeTreeItem) {
      activeTreeItem.focus();
      return true;
    }

    fileTreeArea.focus();
    return true;
  };

  focusFileTreeArea();
  requestAnimationFrame(() => {
    focusFileTreeArea();
  });
  setTimeout(() => {
    focusFileTreeArea();
  }, 16);
}

/** Opens workspace file search without changing file-tree pane visibility state. */
export function openWorkspaceFileSearch() {
  requestFileSearch();
}

/** Requests selecting a folder path in the file tree and ensures the files tab is visible. */
export function selectFolderInFileTree(path: string) {
  const workspaceId = workbenchNavigationStore.getState().activeWorkspaceId;
  setIsRightPaneHidden(workspaceId, false);
  setRightPaneTab(workspaceId, "files");
  requestSelectFolderInFileTree(path);
}

/** Requests deletion of the currently selected file-tree entry. */
export function deleteSelectedFileTreeEntry() {
  requestDeleteSelection();
}

/** Requests undo of the latest file-tree operation. */
export function undoFileTreeOperation() {
  requestUndo();
}

/**
 * Renames one workspace: the list shows the new name at once and the daemon
 * stores it; a failed write restores the previous name.
 */
export async function renameWorkspace(input: {
  projectId?: string;
  repoId?: string;
  workspaceId: string;
  name: string;
}): Promise<void> {
  const projectId = input.projectId ?? input.repoId ?? "";
  if (!projectId) {
    return;
  }
  const previous = getWorkspace(input.workspaceId);
  const showName = (name: string) =>
    updateWorkspace(input.workspaceId, (workspace) => {
      workspace.name = name;
      workspace.title = name;
    });
  showName(input.name.trim());
  try {
    const workspaceRpc = await getWorkspaceRpc();
    await workspaceRpc.rename(input.workspaceId, input.name.trim());
  } catch (error) {
    if (previous) showName(previous.name);
    throw error;
  }
}

/**
 * Moves a workspace before or after another one of the same project (or the
 * folder group). The list updates at once; the group's new order is then
 * stored on the daemon, and a failed write restores the previous order.
 */
export async function reorderWorkspace(input: {
  draggedWorkspaceId: string;
  targetWorkspaceId: string;
  position: "before" | "after";
}): Promise<void> {
  if (!input.draggedWorkspaceId || !input.targetWorkspaceId || input.draggedWorkspaceId === input.targetWorkspaceId) {
    return;
  }
  const dragged = getWorkspace(input.draggedWorkspaceId);
  const target = getWorkspace(input.targetWorkspaceId);
  const sameGroup =
    dragged && target && dragged.repoId === target.repoId && (dragged.nodeId ?? "") === (target.nodeId ?? "");
  if (!dragged || !sameGroup) return;

  const update = isFolderWorkspace(dragged) ? updateLocalFolders : updateProjectWorkspaces;
  let previousOrder: string[] = [];
  update((draft) => {
    previousOrder = draft.map((workspace) => workspace.id);
    const from = draft.findIndex((workspace) => workspace.id === input.draggedWorkspaceId);
    if (from < 0) return;
    const [moved] = draft.splice(from, 1);
    const to = draft.findIndex((workspace) => workspace.id === input.targetWorkspaceId);
    if (!moved || to < 0) return;
    draft.splice(input.position === "after" ? to + 1 : to, 0, moved);
  });

  const groupIds = getWorkspaces()
    .filter((workspace) => workspace.repoId === dragged.repoId && workspace.nodeId === dragged.nodeId)
    .map((workspace) => workspace.id);
  try {
    await saveWorkspaceOrder(groupIds);
  } catch (error) {
    update((draft) => {
      draft.sort((left, right) => previousOrder.indexOf(left.id) - previousOrder.indexOf(right.id));
    });
    console.error("Failed to save workspace order", error);
  }
}

/** Renames one managed workspace branch in git and mirrors the new branch in renderer store state. */
export async function renameWorkspaceBranch(input: {
  projectId?: string;
  repoId?: string;
  workspaceId: string;
  branch: string;
}) {
  const normalizedBranch = input.branch.trim();
  const projectId = input.projectId ?? input.repoId ?? "";
  if (!projectId || !input.workspaceId || !normalizedBranch) {
    return;
  }

  const workspace = getWorkspaces().find(
    (item) => item.id === input.workspaceId && (item.projectId ?? item.repoId) === projectId && item.kind !== "local",
  );
  if (!workspace) {
    return;
  }

  const workspaceWorktreePath = workspace.worktreePath?.trim();
  if (!workspaceWorktreePath || workspace.branch === normalizedBranch) {
    return;
  }

  try {
    await renameGitBranch({
      workspaceId: input.workspaceId,
      nextBranch: normalizedBranch,
    });
    updateWorkspace(input.workspaceId, (draft) => {
      draft.branch = normalizedBranch;
    });
  } catch (error) {
    console.error("Failed to rename workspace branch", error);
    throw error;
  }
}

/** Refreshes one workspace's pull request projection (git domain consumes this). */
export async function refreshWorkspacePullRequest(input: { workspaceId: string }) {
  const workspaceRpc = await getWorkspaceRpc();
  return await workspaceRpc.refreshPullRequest(input);
}

/** Lists one workspace's recorded pull request history from the daemon (git domain consumes this). */
export async function listWorkspacePullRequestHistory(workspaceId: string) {
  const workspaceRpc = await getWorkspaceRpc();
  return await workspaceRpc.listPullRequests(workspaceId);
}

/** Syncs project context links across the given worktree paths (project domain consumes this). */
export async function syncWorkspaceContextLinks(input: {
  repoKey: string;
  projectId?: string;
  nonGit?: boolean;
  enabled: boolean;
  worktreePaths: string[];
}) {
  const workspaceRpc = await getWorkspaceRpc();
  return await workspaceRpc.syncContextLink(input);
}

/** Resolves one workspace id from a worktree path / cwd / id (terminal domain consumes this). */
export async function resolveWorkspaceId(input: unknown): Promise<string> {
  const workspaceRpc = await getWorkspaceRpc();
  return workspaceRpc.resolveId(input);
}
