import { Badge } from "@mui/material";
import type { RightPanelDefinition } from "@renderer/app/contracts/rightPanels";
import type { RightPaneTabDef } from "@renderer/app/features/workspace-tabs/RightPaneTabBar";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { availableRightPanels, rightPanels } from "../../registry/rightPanels";

function useNoBadge(): number {
  return 0;
}

function RightPanelIcon({ panel, workspaceId }: { panel: RightPanelDefinition; workspaceId: string }) {
  const count = (panel.useBadgeCount ?? useNoBadge)(workspaceId);
  const Icon = panel.icon;
  if (!panel.useBadgeCount) return <Icon size={18} />;
  return (
    <Badge
      badgeContent={count}
      color="primary"
      max={99}
      invisible={count <= 0}
      sx={{ "& .MuiBadge-badge": { minWidth: 14, height: 14, fontSize: 9, lineHeight: 1 } }}
    >
      <Icon size={18} />
    </Badge>
  );
}

/** Builds the right-pane tab buttons from the registered panels the workspace shows. */
export function useMainPaneRightTabs(input: { workspaceId: string; gitCapable: boolean }): RightPaneTabDef[] {
  const { t } = useTranslation();
  return useMemo(
    () =>
      availableRightPanels(rightPanels, input.gitCapable).map((panel) => ({
        value: panel.id,
        label: t(panel.labelKey),
        shortcutId: panel.shortcutId ?? "",
        icon: <RightPanelIcon panel={panel} workspaceId={input.workspaceId} />,
      })),
    [input.gitCapable, input.workspaceId, t],
  );
}
