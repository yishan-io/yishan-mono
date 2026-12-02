import { Box, Divider, Menu, MenuItem, Typography } from "@mui/material";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { useTranslation } from "react-i18next";
import { LuPlay } from "react-icons/lu";

type ProjectCommand = { name: string; command: string };

type ProjectCommandsMenuProps = {
  open: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  projectCommands: ProjectCommand[];
  selectedWorkspaceId: string;
  terminalTitle: string;
  onOpenAddDialog: () => void;
};

export function ProjectCommandsMenu({
  open,
  anchorEl,
  onClose,
  projectCommands,
  selectedWorkspaceId,
  terminalTitle,
  onOpenAddDialog,
}: ProjectCommandsMenuProps) {
  const { t } = useTranslation();
  return (
    <Menu
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      slotProps={{ paper: { sx: { border: 1, borderColor: "divider" } } }}
    >
      {projectCommands.length === 0 ? (
        <MenuItem disabled>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
            }}
          >
            {t("project.commands.empty")}
          </Typography>
        </MenuItem>
      ) : null}
      {projectCommands.map((projectCommand) => (
        <MenuItem
          key={`${projectCommand.name}:${projectCommand.command}`}
          sx={{ color: "text.primary", "&:hover": { bgcolor: "action.hover" } }}
          onClick={() => {
            if (selectedWorkspaceId) {
              terminalSessionStore.getState().open({
                workspaceId: selectedWorkspaceId,
                title: terminalTitle,
                launchCommand: projectCommand.command,
              });
            }
            onClose();
          }}
        >
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", mr: 1, color: "text.secondary" }}>
            <LuPlay size={13} />
          </Box>
          <Typography variant="body2" noWrap sx={{ maxWidth: 280 }}>
            {projectCommand.name}
          </Typography>
        </MenuItem>
      ))}
      <Divider />
      <MenuItem sx={{ color: "text.secondary", "&:hover": { bgcolor: "action.hover" } }} onClick={onOpenAddDialog}>
        <Typography variant="body2">{t("project.commands.add")}</Typography>
      </MenuItem>
    </Menu>
  );
}
