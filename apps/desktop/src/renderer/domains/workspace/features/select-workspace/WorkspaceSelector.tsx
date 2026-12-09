import { Box, Typography } from "@mui/material";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { SearchMenu } from "@renderer/ui/common/SearchMenu";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight } from "react-icons/lu";
import { useSelectedWorkspace } from "../../hooks/useSelectedWorkspace";
import { useWorkspaces } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";
import { workspaceTone } from "../../state/workspaceStore";
import { WorkspaceKindIcon } from "./WorkspaceKindIcon";

/**
 * Shows the active workspace after a separator and picks another one of the same project. A folder project has one
 * workspace and nothing to pick, so it shows nothing.
 */
export function WorkspaceSelector() {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { projectId, workspace, workspaceId, isGit } = useSelectedWorkspace();
  const agentStatusById = workspaceStore((state) => state.agentStatusByWorkspaceId);
  const unreadToneById = workspaceStore((state) => state.unreadToneByWorkspaceId);
  const workspaces = useWorkspaces().filter((candidate) => candidate.projectId === projectId);

  const items = workspaces.map((candidate) => ({
    id: candidate.id,
    label: candidate.name,
    icon: <WorkspaceKindIcon workspace={candidate} />,
    iconColor: getNotificationColor(
      workspaceTone(agentStatusById[candidate.id] ?? "idle", unreadToneById[candidate.id]),
    ),
    selected: candidate.id === workspaceId,
    onSelect: () =>
      workspaceStore.getState().activateWorkspace({ workspaceId: candidate.id, projectId: candidate.projectId }),
  }));

  if (!isGit) return null;

  return (
    <>
      <LuChevronRight size={14} />
      <HoverOutlineButton
        aria-label={t("workspace.column")}
        data-testid="main-pane-workspace-selector"
        startIcon={
          <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
            <WorkspaceKindIcon workspace={workspace} />
          </Box>
        }
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ maxWidth: 220 }}
      >
        <Typography variant="body2" noWrap>
          {workspace?.name ?? t("workspace.emptySelection")}
        </Typography>
      </HoverOutlineButton>
      <SearchMenu
        anchorEl={anchorEl}
        placeholder={t("org.menu.search.workspace")}
        items={items}
        onClose={() => setAnchorEl(null)}
      />
    </>
  );
}
