import { Badge, Box, IconButton, Tooltip } from "@mui/material";
import { useWorkspacePaneVisibilityContext } from "@renderer/app/contracts/paneVisibility";
import type { RightPanelDefinition } from "@renderer/app/contracts/rightPanels";
import { DEFAULT_RIGHT_PANE_TAB, layoutStore } from "@renderer/app/state/layoutStore";
import { getRendererPlatform } from "@renderer/platform/platform";
import { PANE_HEADER_MIN_HEIGHT } from "@renderer/ui/common/PaneHeader";
import { DARK_SURFACE_COLORS } from "@renderer/ui/theme";
import { useTranslation } from "react-i18next";
import { getShortcutDisplayLabelById } from "../../../shortcuts/shortcutDisplay";
import { availableRightPanels, rightPanels } from "../../registry/rightPanels";

type Props = { workspaceId: string; gitCapable: boolean };

function useNoBadge(): number {
  return 0;
}

function PanelIcon({ panel, workspaceId }: { panel: RightPanelDefinition; workspaceId: string }) {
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

/**
 * The vertical tabs on the right edge of the main pane, shown even while the right pane is collapsed.
 * A tab opens the right pane on its panel; the tab that is already open collapses it.
 */
export function RightPaneTabBar({ workspaceId, gitCapable }: Props) {
  const { t } = useTranslation();
  const { rightCollapsed, onToggleRightPane, showRightPane } = useWorkspacePaneVisibilityContext();
  const activeTab = layoutStore((state) => state.rightPaneTabByWorkspaceId[workspaceId] ?? DEFAULT_RIGHT_PANE_TAB);

  const handleTabClick = (panelId: string) => {
    if (!rightCollapsed && activeTab === panelId) {
      onToggleRightPane?.();
      return;
    }
    layoutStore.getState().setRightPaneTab(workspaceId, panelId);
    if (rightCollapsed) showRightPane?.();
  };

  const platform = getRendererPlatform();

  return (
    <Box
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        width: 44,
        minWidth: 44,
        borderLeft: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        pt: `${PANE_HEADER_MIN_HEIGHT}px`,
        gap: 0.5,
        py: 0.5,
      }}
    >
      {availableRightPanels(rightPanels, gitCapable).map((panel) => {
        const isActive = !rightCollapsed && activeTab === panel.id;
        const label = t(panel.labelKey);
        const shortcutLabel = getShortcutDisplayLabelById(panel.shortcutId ?? "", platform);
        const tooltipText = shortcutLabel ? `${label} (${shortcutLabel})` : label;
        return (
          <Tooltip key={panel.id} title={tooltipText} placement="left">
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                mx: 0.5,
                ...(isActive
                  ? {
                      mx: 0,
                      ml: "-1px",
                      pl: "1px",
                      bgcolor: (theme) =>
                        theme.palette.mode === "dark" ? DARK_SURFACE_COLORS.mainPane : theme.palette.background.default,
                      boxShadow: (theme) => `inset 0 -1px 0 0 ${theme.palette.divider}99`,
                      borderTopLeftRadius: 0,
                      borderBottomLeftRadius: 0,
                      borderTopRightRadius: 4,
                      borderBottomRightRadius: 4,
                    }
                  : {}),
              }}
            >
              <IconButton
                aria-label={label}
                onClick={() => handleTabClick(panel.id)}
                sx={{
                  width: 34,
                  height: 42,
                  borderRadius: 1,
                  color: isActive ? "text.primary" : "text.secondary",
                  "&:hover": {
                    bgcolor: isActive ? "transparent" : "action.hover",
                  },
                }}
              >
                <PanelIcon panel={panel} workspaceId={workspaceId} />
              </IconButton>
            </Box>
          </Tooltip>
        );
      })}

      <Box sx={{ flex: 1 }} />
    </Box>
  );
}
