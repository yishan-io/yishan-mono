import { Divider, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { resolveWorkspaceAbsolutePath } from "@renderer/domains/files";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { useTranslation } from "react-i18next";
import { LuCopy, LuCornerUpLeft } from "react-icons/lu";
import { type ChangesMenuState, useChangesListContext } from "./ChangesListContext";
import { getTrackAction } from "./changesSections";

type Props = {
  /** What was right-clicked; null while closed. */
  menu: ChangesMenuState | null;
  onClose: () => void;
};

/** The context menu of one changed file. */
export function ChangeMenu({ menu, onClose }: Props) {
  const { t } = useTranslation();
  const { readOnly, worktreePath, toggleStaged, revert } = useChangesListContext();
  const sectionId = menu?.sectionId ?? "";
  const path = menu?.file.path ?? "";
  const { action, Icon } = getTrackAction(sectionId);
  const select = (run: () => void) => () => {
    if (menu) run();
    onClose();
  };
  const copy = async (text: string) => {
    try {
      await writeClipboardText(text);
    } catch (error) {
      console.error("Failed to copy changed file path", error);
    }
  };

  return (
    <Menu
      open={Boolean(menu)}
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={menu ? { top: menu.top, left: menu.left } : undefined}
    >
      {!readOnly && sectionId !== "staged" ? (
        <MenuItem onClick={select(() => revert([path]))}>
          <ListItemIcon>
            <LuCornerUpLeft size={14} />
          </ListItemIcon>
          <ListItemText>{t("files.git.discard")}</ListItemText>
        </MenuItem>
      ) : null}
      {readOnly ? null : (
        <MenuItem onClick={select(() => toggleStaged(sectionId, [path]))}>
          <ListItemIcon>
            <Icon size={14} />
          </ListItemIcon>
          <ListItemText>{t(`files.git.${action}`)}</ListItemText>
        </MenuItem>
      )}
      {readOnly ? null : <Divider component="li" />}
      {worktreePath ? (
        <MenuItem onClick={select(() => void copy(resolveWorkspaceAbsolutePath(worktreePath, path)))}>
          <ListItemIcon>
            <LuCopy size={14} />
          </ListItemIcon>
          <ListItemText>{t("files.preview.copyPath")}</ListItemText>
        </MenuItem>
      ) : null}
      <MenuItem onClick={select(() => void copy(path))}>
        <ListItemIcon>
          <LuCopy size={14} />
        </ListItemIcon>
        <ListItemText>{t("files.actions.copyRelativePath")}</ListItemText>
      </MenuItem>
    </Menu>
  );
}
