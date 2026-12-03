import { Paper, Popper, Stack, Typography } from "@mui/material";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import type { ReactNode } from "react";
import { workspaceName } from "../../display/workspaceDisplayNames";

type WorkspaceInfoPopperViewProps = {
  open: boolean;
  anchorEl: HTMLElement | null;
  workspace: WorkspaceRecord | undefined;
  /** Quick-info rows contributed by other Domains (git branch and pull request, ...). */
  children?: ReactNode;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
};

/** Hover popper with a workspace's name and the quick-info rows passed as children. */
export function WorkspaceInfoPopperView({
  open,
  anchorEl,
  workspace,
  children,
  onMouseEnter,
  onMouseLeave,
}: WorkspaceInfoPopperViewProps) {
  return (
    <Popper
      open={open}
      anchorEl={anchorEl}
      placement="right-start"
      modifiers={[{ name: "offset", options: { offset: [8, 0] } }]}
      sx={{ zIndex: (theme) => theme.zIndex.tooltip }}
    >
      <Paper
        data-testid="workspace-info-popper"
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        elevation={4}
        sx={{ px: 1.25, py: 1, borderRadius: 1, minWidth: 220, maxWidth: 320 }}
      >
        <Stack spacing={0.75}>
          <Typography variant="subtitle2" sx={{ lineHeight: 1.2, color: "text.primary" }} noWrap>
            {workspace ? workspaceName(workspace) : ""}
          </Typography>
          {children}
        </Stack>
      </Paper>
    </Popper>
  );
}
