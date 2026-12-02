import { Box, Divider, Menu, MenuItem, Tooltip, Typography } from "@mui/material";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuPlay } from "react-icons/lu";
import { AddProjectCommandDialog } from "./AddProjectCommandDialog";
import { TitleBarButton } from "./TitleBarButton";
import { useTitleBarSelection } from "./useTitleBarSelection";

/** Button and menu that run or add the active project's commands. */
export function ProjectCommandsMenu() {
  const { t } = useTranslation();
  const { project, workspaceId } = useTitleBarSelection();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const commands = (project?.commands ?? []).filter((item) => item.name.trim() && item.command.trim());
  const close = () => setAnchorEl(null);
  const run = (launchCommand: string) => {
    close();
    if (!workspaceId) return;
    terminalSessionStore.getState().open({ workspaceId, title: t("terminal.title"), launchCommand });
  };

  return (
    <>
      <Tooltip title={t("project.commands.title")}>
        <span>
          <TitleBarButton
            aria-label={t("project.commands.runAria")}
            disabled={!project}
            onClick={(event) => setAnchorEl(event.currentTarget)}
            sx={{ minWidth: 32, px: 0.75 }}
          >
            <LuPlay size={14} />
          </TitleBarButton>
        </span>
      </Tooltip>
      <Menu
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={close}
        slotProps={{ paper: { sx: { border: 1, borderColor: "divider" } } }}
      >
        {commands.length === 0 ? (
          <MenuItem disabled>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("project.commands.empty")}
            </Typography>
          </MenuItem>
        ) : null}
        {commands.map(({ name, command }) => (
          <MenuItem key={`${name}:${command}`} onClick={() => run(command)}>
            <Box component="span" sx={{ display: "inline-flex", mr: 1, color: "text.secondary" }}>
              <LuPlay size={13} />
            </Box>
            <Typography variant="body2" noWrap sx={{ maxWidth: 280 }}>
              {name}
            </Typography>
          </MenuItem>
        ))}
        <Divider />
        <MenuItem
          sx={{ color: "text.secondary" }}
          onClick={() => {
            close();
            setIsAdding(true);
          }}
        >
          <Typography variant="body2">{t("project.commands.add")}</Typography>
        </MenuItem>
      </Menu>
      {isAdding && project ? <AddProjectCommandDialog project={project} onClose={() => setIsAdding(false)} /> : null}
    </>
  );
}
