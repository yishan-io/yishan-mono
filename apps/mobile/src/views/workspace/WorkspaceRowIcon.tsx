import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { Box, LoaderCircle } from "lucide-react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import BadgedIcon from "@/views/icon/BadgedIcon";
import Icon from "@/views/icon/Icon";
import ProjectIcon from "@/views/icon/ProjectIcon";
import type { DrawerProject } from "@/workspaces/drawerSections";
import type { SessionStatus } from "@/workspaces/workspaceSessions";

/** The primary workspace's cube is tinted inside, as the desktop's `PrimaryWorkspaceIcon`. */
const PRIMARY_FILL = 0.25;

type Props = { workspace: WorkspaceRecord; project: DrawerProject; status: SessionStatus };

/**
 * A workspace's icon in the drawer, as in the desktop's left pane: a tinted cube for the primary checkout, an
 * outlined cube otherwise, and a folder's own icon for a folder's row. A spinner takes its place while an agent works, and
 * an amber dot marks a session that waits for the user.
 */
export default function WorkspaceRowIcon({ workspace, project, status }: Props) {
  const tokens = useThemeTokens();
  if (status === "working") {
    return <Icon icon={LoaderCircle} color={tokens.colors.tag.blue} spin />;
  }
  return (
    <BadgedIcon badgeColor={status === "waiting" ? tokens.colors.tag.amber : undefined}>
      {project.isFolder ? (
        <ProjectIcon icon={project.icon} color={project.color} />
      ) : (
        <Icon
          icon={Box}
          color={tokens.colors.textSecondary}
          fillOpacity={workspace.kind === "primary" ? PRIMARY_FILL : undefined}
        />
      )}
    </BadgedIcon>
  );
}
