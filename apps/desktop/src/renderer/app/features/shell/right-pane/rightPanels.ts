import type { RightPanel } from "@renderer/app/contracts/rightPanels";
import { filesRightPanel } from "@renderer/domains/files";
import { changesRightPanel, pullRequestRightPanel, useChangeKinds } from "@renderer/domains/git";
import { tasksRightPanel } from "@renderer/domains/local-task";

/** The right pane's panels, in tab order. */
export const rightPanels: readonly RightPanel[] = [
  filesRightPanel(useChangeKinds),
  tasksRightPanel,
  changesRightPanel,
  pullRequestRightPanel,
];

/** The panels a workspace shows; git panels only exist for git-capable workspaces. */
export function availableRightPanels(panels: readonly RightPanel[], gitCapable: boolean): readonly RightPanel[] {
  return panels.filter((panel) => gitCapable || !panel.requiresGit);
}

/** The panel to show for a stored selection: the selected one if available, else the first panel (files). */
export function pickPanelId(panels: readonly RightPanel[], selectedId: string, gitCapable: boolean): string {
  const available = availableRightPanels(panels, gitCapable);
  return available.find((panel) => panel.id === selectedId)?.id ?? available[0]?.id ?? selectedId;
}

/** The right pane's two tabs: Progress follows a workspace from task to changes to pull request; Files browses. */
export type RightPaneTabId = "progress" | "files";

export const RIGHT_PANE_TABS: readonly { id: RightPaneTabId; labelKey: string; panelIds: readonly string[] }[] = [
  { id: "progress", labelKey: "layout.rightTabs.progress", panelIds: ["tasks", "changes", "pr"] },
  { id: "files", labelKey: "files.files", panelIds: ["files"] },
];

/** The tab that shows a panel: the stored selection stays a panel id, so shortcuts that open a panel still work. */
export function tabOfPanel(panelId: string): RightPaneTabId {
  return panelId === "files" ? "files" : "progress";
}

/** The panels of one tab that a workspace has, in the tab's order. */
export function panelsOfTab(tabId: RightPaneTabId, gitCapable: boolean): readonly RightPanel[] {
  const tab = RIGHT_PANE_TABS.find((item) => item.id === tabId);
  const available = availableRightPanels(rightPanels, gitCapable);
  return (tab?.panelIds ?? []).flatMap((id) => available.filter((panel) => panel.id === id));
}
