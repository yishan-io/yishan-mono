import type { OpenTabInput, WorkbenchTab } from "./types";

/** Returns a tab in the target workspace that matches the open request identity. */
export function findExistingTab(
  tabs: WorkbenchTab[],
  input: OpenTabInput,
  targetWorkspaceId: string,
): WorkbenchTab | undefined {
  if (input.kind === "diff") {
    return tabs.find(
      (tab) => tab.workspaceId === targetWorkspaceId && tab.kind === "diff" && tab.data.path === input.path,
    );
  }

  if (input.reuseExisting === false) {
    return undefined;
  }
  return tabs.find(
    (tab) => tab.workspaceId === targetWorkspaceId && tab.kind === "browser" && tab.data.url === input.url,
  );
}
