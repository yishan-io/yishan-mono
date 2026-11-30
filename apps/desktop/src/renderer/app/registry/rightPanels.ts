import type { RightPanelDefinition } from "@renderer/app/contracts/rightPanels";
import { filesRightPanel } from "@renderer/domains/files";
import { changesRightPanel, pullRequestRightPanel } from "@renderer/domains/git";
import { tasksRightPanel } from "@renderer/domains/local-task";

/** The right pane's panels, in tab order. */
export const rightPanels: readonly RightPanelDefinition[] = [
  filesRightPanel,
  tasksRightPanel,
  changesRightPanel,
  pullRequestRightPanel,
];

/** The panels a workspace shows; git panels only exist for git-capable workspaces. */
export function availableRightPanels(
  panels: readonly RightPanelDefinition[],
  gitCapable: boolean,
): readonly RightPanelDefinition[] {
  return panels.filter((panel) => gitCapable || !panel.requiresGit);
}

/** The panel to show for a stored selection: the selected one if available, else the first panel (files). */
export function resolveActiveRightPanelId(
  panels: readonly RightPanelDefinition[],
  selectedId: string,
  gitCapable: boolean,
): string {
  const available = availableRightPanels(panels, gitCapable);
  return available.find((panel) => panel.id === selectedId)?.id ?? available[0]?.id ?? selectedId;
}
