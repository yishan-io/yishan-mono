import { Box, Typography } from "@mui/material";
import { resolveWorkspaceNotificationTone } from "@renderer/app/selectors";
import { chatStore } from "@renderer/domains/agent";
import {
  isFolderWorkspace,
  resolveWorkspaceProjectId,
  useWorkspaces,
  workspaceName,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { SearchMenu } from "@renderer/ui/common/SearchMenu";
import { getNotificationColor } from "@renderer/ui/notification/notificationTone";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TitleBarButton } from "./TitleBarButton";
import { renderWorkspaceKindIcon, resolvePrimaryWorkspaceId } from "./mainPaneTitleBar";
import { useTitleBarSelection } from "./useTitleBarSelection";

/** Shows the active workspace and picks another one of the same project. */
export function WorkspaceSelector() {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const { project, workspace, workspaceId, isLocalFolder } = useTitleBarSelection();
  const agentStatusById = chatStore((state) => state.workspaceAgentStatusByWorkspaceId);
  const unreadToneById = chatStore((state) => state.workspaceUnreadToneByWorkspaceId);
  const workspaces = useWorkspaces().filter((candidate) =>
    isLocalFolder ? isFolderWorkspace(candidate) : candidate.projectId === project?.id,
  );
  const primaryWorkspaceId = resolvePrimaryWorkspaceId(project, workspaces);

  const items = workspaces.map((candidate) => ({
    id: candidate.id,
    label: workspaceName(candidate),
    icon: renderWorkspaceKindIcon(candidate, candidate.id === primaryWorkspaceId, 14),
    iconColor: getNotificationColor(
      resolveWorkspaceNotificationTone({
        runtimeStatus: agentStatusById[candidate.id] ?? "idle",
        unreadTone: unreadToneById[candidate.id],
      }),
    ),
    selected: candidate.id === workspaceId,
    onSelect: () =>
      workspaceSelectionStore
        .getState()
        .activateWorkspace({ workspaceId: candidate.id, projectId: resolveWorkspaceProjectId(candidate) }),
  }));

  return (
    <>
      <TitleBarButton
        aria-label={t("workspace.column")}
        data-testid="main-pane-workspace-selector"
        startIcon={
          <Box component="span" sx={{ display: "inline-flex", color: "text.secondary" }}>
            {renderWorkspaceKindIcon(workspace, workspace?.id === primaryWorkspaceId, 14)}
          </Box>
        }
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{ maxWidth: 220 }}
      >
        <Typography variant="body2" noWrap>
          {workspace ? workspaceName(workspace) : t("workspace.emptySelection")}
        </Typography>
      </TitleBarButton>
      <SearchMenu
        anchorEl={anchorEl}
        placeholder={t("org.menu.search.workspace")}
        items={items}
        onClose={() => setAnchorEl(null)}
      />
    </>
  );
}
