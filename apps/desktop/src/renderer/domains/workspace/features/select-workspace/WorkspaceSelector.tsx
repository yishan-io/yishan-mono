import { Box, Typography } from "@mui/material";
import { HoverOutlineButton } from "@renderer/ui/common/HoverOutlineButton";
import { SearchMenu } from "@renderer/ui/common/SearchMenu";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { workspaceName } from "../../display/workspaceDisplayNames";
import { workspaceTone } from "../../display/workspaceTone";
import { useSelectedWorkspace } from "../../hooks/useSelectedWorkspace";
import { isFolderWorkspace } from "../../project/localFolder";
import { resolveWorkspaceProjectId } from "../../project/workspaceProject";
import { useWorkspaces } from "../../state/workspaceLookups";
import { workspaceSelectionStore } from "../../state/workspaceSelectionStore";
import { workspaceStatusStore } from "../../state/workspaceStatusStore";
import { WorkspaceKindIcon } from "./WorkspaceKindIcon";

/** Shows the active workspace and picks another one of the same project. */
export function WorkspaceSelector() {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { project, workspace, workspaceId, isLocalFolder } = useSelectedWorkspace();
  const agentStatusById = workspaceStatusStore((state) => state.agentStatusByWorkspaceId);
  const unreadToneById = workspaceStatusStore((state) => state.unreadToneByWorkspaceId);
  const workspaces = useWorkspaces().filter((candidate) =>
    isLocalFolder ? isFolderWorkspace(candidate) : candidate.projectId === project?.id,
  );

  const items = workspaces.map((candidate) => ({
    id: candidate.id,
    label: workspaceName(candidate),
    icon: <WorkspaceKindIcon workspace={candidate} />,
    iconColor: getNotificationColor(
      workspaceTone(agentStatusById[candidate.id] ?? "idle", unreadToneById[candidate.id]),
    ),
    selected: candidate.id === workspaceId,
    onSelect: () =>
      workspaceSelectionStore
        .getState()
        .activateWorkspace({ workspaceId: candidate.id, projectId: resolveWorkspaceProjectId(candidate) }),
  }));

  return (
    <>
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
          {workspace ? workspaceName(workspace) : t("workspace.emptySelection")}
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
